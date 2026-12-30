'use client';

import dynamic from 'next/dynamic';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import {
  Menu, Bell, Bookmark, User,
  Edit2, ChevronRight, LogOut,
  Settings as SettingsIcon, Ticket, X, Footprints, Sparkles, Hourglass, Store, FlaskConical, Wrench, UserCog, ShieldCheck, MessageSquare, Eye
} from 'lucide-react';
import { toast } from 'sonner';
import { createPublicClient } from '@/lib/supabase';
import { endSession } from '@/lib/auth';
import { isAuthSessionMissingError } from '@supabase/supabase-js';
// 소셜 identity 추림 — 이메일 없는 계정의 표시 신원 판정에 쓴다(단일 소스).
import { deriveAuthState, type OAuthProvider } from '@/lib/oauthFlow';
// 콘솔 진입점은 역할로 가른다 — 일반 유저에게는 노출하지 않는다(lib/account.tsx).
import {
  useAccount,
  canEnterMerchantConsole,
  canEnterAdminConsole,
  canEnterDevConsole,
} from '@/lib/account';
// 역할 변경 카드의 3상태 판정 — 순수 모듈에서 직접 가져온다(lib/account.tsx 는 React 컨텍스트를
// 얹은 재수출 계층일 뿐이고, 이 함수는 그 계층 없이도 테스트되는 쪽에 산다. postLoginDest 와 동일).
import { roleRequestEntryState } from '@/lib/accountRoles';
// 콘솔 카드의 목적지 — 레일·폰 줄과 같은 규칙(역할 없으면 데모).
import { consoleLinks } from '@/lib/consoleLinks';
import { apiClient, isAuthError, fetchLabPendingCount } from '@/lib/api-client';
import { getVisitCount } from '@/lib/visits';
import { readImpactSummary } from '@/lib/impactSummary';
// '내 문의' 배지의 읽음 판정 — 이 기기 기준(그 한계는 seen.ts 주석에 적어 뒀다).
import { countUnseenReplies } from './inquiries/seen';
import { clearUserScopedData } from '@/lib/userData';
const TasteRadar = dynamic(() => import('@/components/TasteRadar'), { ssr: false });
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { RegionSwitcher } from '@/components/RegionSwitcher';
import { useRegion } from '@/lib/regionContext';
import { CongestionAlertToggle } from '@/components/CongestionAlertToggle';
import { AccountSection } from '@/components/AccountSection';
// 최상단 나의 여행 임팩트 카드 — 실제 기록이 있을 때만 그린다. 탭하면 임팩트 상세로.
import ImpactSummaryCard from '@/components/ImpactSummaryCard';
import { useT } from '@/lib/i18n/I18nProvider';

// 2026년 최저시급(고용노동부 고시, 원/시간) — '줄인 예상 대기'를 기회비용으로 환산하는 기준.
// 화면에도 '최저시급 기준'을 명시한다(정직성 — 임의 환산이 아님을 알림).
const MIN_WAGE_KRW_PER_HOUR = 10320;

/**
 * 개발자 콘솔 진입 카드 — developer 에게만 렌더된다(그 외에는 아무것도 그리지 않는다).
 * 프로덕션에서는 역할과 무관하게 감춘다(벨트+멜빵): 외부 계정에 developer 가 잘못 붙어도
 * 관광객 화면에 내부 운영 도구 링크가 뜨지 않는다.
 */
function DevConsoleEntry() {
  const router = useRouter();
  const { account } = useAccount();
  if (!canEnterDevConsole(account) || process.env.NODE_ENV === 'production') return null;
  return (
    <button
      type="button"
      onClick={() => router.push('/dev')}
      className="mb-4 flex w-full items-center justify-between gap-3 rounded-3xl border border-jade/30 bg-jade/5 p-5 text-left toss-pressable hover:bg-jade/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
    >
      <span className="min-w-0">
        <span className="flex items-center gap-2 font-bold text-muk">
          <Wrench size={17} className="text-jade" /> 개발자 콘솔
        </span>
        <span className="mt-0.5 block text-xs text-muk-soft">
          역할 임명 · 가게 소유권 · 사업자 인증 심사 · 감사 로그
        </span>
      </span>
      <ChevronRight size={18} className="shrink-0 text-muk-soft" />
    </button>
  );
}

/** 관제 대시보드 진입 카드 — admin·developer 에게만 렌더된다(그 외에는 아무것도 그리지 않는다). */
function AdminConsoleEntry() {
  const router = useRouter();
  const t = useT();
  const { account } = useAccount();
  if (!canEnterAdminConsole(account)) return null;
  return (
    <button
      type="button"
      // `/admin` 이 아니라 `/admin/dashboard` 다 — `/admin` 은 정적 export 때문에 남겨 둔
      // 클라이언트 리다이렉트 껍데기라, 거쳐 가면 뒤로 가기에 빈 칸이 하나 낀다.
      onClick={() => router.push('/admin/dashboard')}
      className="flex w-full items-center justify-between gap-3 rounded-3xl border border-gold/30 bg-gold/5 p-5 text-left toss-pressable hover:bg-gold/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
    >
      <span className="min-w-0">
        <span className="flex items-center gap-2 font-bold text-muk">
          <ShieldCheck size={17} className="text-gold-deep" /> {t('console.openAdmin')}
        </span>
        <span className="mt-0.5 block text-xs text-muk-soft">
          {t('console.openAdminDesc')}
        </span>
      </span>
      <ChevronRight size={18} className="shrink-0 text-muk-soft" />
    </button>
  );
}

/** 콘솔 미리보기 — 사장님·관리자 권한이 없는 사람(게스트·관광객)에게 두 콘솔을 예시 데이터(?demo=1)로 열어 준다.
    실 콘솔 카드가 보이는 계정에는 그리지 않는다(실화면과 예시 화면이 나란히 있으면 헷갈린다). 데모는 서버를 부르지 않는다. */
function ConsolePreviewEntry() {
  const router = useRouter();
  const t = useT();
  const { account } = useAccount();
  const links = consoleLinks(account);
  const buttonClass = 'toss-pressable flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-gold/40 bg-white px-3 text-sm font-bold text-gold-deep hover:bg-hanji-deep focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60';
  return (
    <div className="rounded-3xl border border-gold/30 bg-gold/5 p-5">
      <p className="flex items-center gap-2 font-bold text-muk">
        <Eye size={17} className="text-gold-deep" /> {t('demo.previewTitle')}
      </p>
      <p className="mt-0.5 text-xs text-muk-soft">{t('demo.previewDesc')}</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button type="button" onClick={() => router.push(links.merchant)} className={buttonClass}>
          <Store size={16} /> {t('demo.previewMerchant')}
        </button>
        <button type="button" onClick={() => router.push(links.admin)} className={buttonClass}>
          <ShieldCheck size={16} /> {t('demo.previewAdmin')}
        </button>
      </div>
    </div>
  );
}

/** 사장님 콘솔 진입 카드 — 사업자·개발자에게만 렌더된다(그 외에는 아무것도 그리지 않는다). */
function MerchantConsoleEntry() {
  const router = useRouter();
  const t = useT();
  const { account } = useAccount();
  if (!canEnterMerchantConsole(account)) return null;
  return (
    <button
      type="button"
      onClick={() => router.push('/merchant')}
      className="group w-full rounded-3xl border border-gold/35 bg-gradient-to-r from-gold/15 via-hanji to-terracotta/10 p-5 text-left shadow-[0_2px_14px_rgba(43,35,32,0.06)] toss-pressable hover:border-gold/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
    >
      <div className="flex items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gold/15 text-gold-deep">
            <Store size={22} />
          </div>
          <div className="min-w-0">
            <p className="font-bold text-muk">{t('console.openMerchant')}</p>
            <p className="mt-0.5 text-xs text-muk-soft">{t('console.openMerchantDesc')}</p>
          </div>
        </div>
        <ChevronRight size={20} className="shrink-0 text-gold-deep transition-transform group-hover:translate-x-0.5" />
      </div>
    </button>
  );
}

/**
 * 콘솔 카드 묶음 — 프로필 바로 아래(2026-10-06 감사 I14: 예전에는 메뉴·로그아웃 근처 맨 아래라 기능 5 의 입구를
 * 아무도 못 찾았다). 역할이 있으면 실제 콘솔 카드, 없으면(게스트·관광객) 두 콘솔의 미리보기 하나.
 * 계정 판정이 끝나기 전에는 그리지 않는다 — 사장님·관리자에게 예시 카드가 잠깐 보였다 사라지면 안 된다.
 */
function ConsoleEntries() {
  const { account, status } = useAccount();
  if (status === 'loading') return null;
  if (!canEnterMerchantConsole(account) && !canEnterAdminConsole(account)) return <ConsolePreviewEntry />;
  return (
    <div className="flex flex-col gap-3">
      <RegionSwitchEntry />
      <MerchantConsoleEntry />
      <AdminConsoleEntry />
    </div>
  );
}

/**
 * 서비스 지역 카드(S3) — 내부 계정(developer)에게만, 서버가 내부 지역을 하나 이상 허락했을 때만 보인다.
 * 그 밖의 계정(관광객·게스트·사장님·관리자)에게는 아무것도 그리지 않고 아무것도 묻지 않는다(canSwitch 가 false).
 */
function RegionSwitchEntry() {
  const t = useT();
  const { canSwitch, availableRegions, requestRegions } = useRegion();
  useEffect(() => {
    if (canSwitch) requestRegions();
  }, [canSwitch, requestRegions]);
  if (!canSwitch || availableRegions.length === 0) return null;
  return (
    <div className="rounded-3xl border border-line bg-white/80 p-5">
      <p className="font-bold text-muk">{t('region.switchTitle')}</p>
      <p className="mt-0.5 text-xs text-muk-soft">{t('region.switchHint')}</p>
      <RegionSwitcher className="mt-3 min-h-11" />
    </div>
  );
}

interface UserProfile {
  /** null = 게스트(표시 이름은 렌더 때 현재 언어로 — 아래 effect 는 로케일이 정해지기 전에 돈다). */
  name: string | null;
  email: string;
  /** 이메일 없는 소셜 계정이 어디로 연결됐는가. 문구는 렌더 때 현재 언어로 만든다. */
  linkedProvider: OAuthProvider | null;
  /** 익명이 아닌 계정으로 로그인했는가(세션 기준). 게스트에게는 로그아웃을 보이지 않는다. */
  isMember: boolean;
  routes: number;
  saved: number;
  rating: number;
  avatar: string | null;
}

export default function MyPage() {
  const router = useRouter();
  const t = useT();
  const { account, status: accountStatus } = useAccount();
  // 지역(S3) — 내부 검증 지역을 보는 동안 프로필 알약은 경주가 아니라 그 지역 이름으로 말한다(경주는 오늘 문구 그대로).
  const { isPublic: regionIsPublic, regionName } = useRegion();
  // 역할 변경 카드: 숨김 / 신청 / 심사중. status 를 같이 넘겨야 첫 조회 전에 카드가 깜빡이지 않는다.
  const roleRequestEntry = roleRequestEntryState(account, accountStatus);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  // 프로필 수정 인라인 모달 — 로컬 즉시 반영 + public.users 저장으로 계정 기기 간 동기화한다.
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [nameInput, setNameInput] = useState('');
  // 방문한 곳 수 — 방문 확인 루프(nextspot_visit_history)의 실데이터. 하드코딩 0 통계와 분리한 새 실통계.
  const [visitCount, setVisitCount] = useState(0);
  useEffect(() => {
    try { setVisitCount(getVisitCount()); } catch { /* localStorage 차단 무시 */ }
  }, []);

  // 줄인 예상 대기(분) — 임팩트 API의 누적 집계(원래 장소와 고른 곳의 대기 예측이 둘 다 있는 수락만, score_breakdown
  // 실저장값). 백엔드 미가용/무세션이면 null 이고, 0 이어도 배너를 그리지 않는다(P0-5 b) — /main 수락에는 그 비교가 없어
  // 늘 0 이었고, 그 0 에 '지금부터 아낀 시간이 쌓입니다' 같은 약속 문구가 붙었다.
  // 첫 실패는 익명 세션 부트스트랩 레이스일 수 있어 2.5초 유예 1회 재시도(waiting/impact 와 동일 패턴).
  const [waitSaved, setWaitSaved] = useState<number | null>(null);
  useEffect(() => {
    let retried = false;
    let alive = true;
    const load = async () => {
      try {
        const d = await apiClient.get('/api/v1/impact/summary');
        if (alive) setWaitSaved(readImpactSummary(d).waitSavedMinutes);
      } catch {
        if (!retried) { retried = true; setTimeout(() => { void load(); }, 2500); }
      }
    };
    void load();
    return () => { alive = false; };
  }, []);

  // 나의 실험실 미응답 건수 — 실데이터(GET /api/v1/lab/pending/count)만 표시한다.
  // 조회 실패(서버 장애·401)면 null 을 유지해 카드를 아예 숨긴다 — 가짜 숫자·가짜 배지 금지(감사 계약 11).
  // 0건이면 다듬을 기록이 없다는 뜻이므로 역시 노출하지 않는다.
  // 첫 실패는 익명 세션 부트스트랩 레이스일 수 있어 2.5초 유예 1회 재시도(위 impact 타일과 동일 패턴).
  const [labPendingCount, setLabPendingCount] = useState<number | null>(null);
  useEffect(() => {
    let retried = false;
    let alive = true;
    const load = async () => {
      try {
        const count = await fetchLabPendingCount();
        if (alive) setLabPendingCount(Math.max(0, Math.round(Number(count) || 0)));
      } catch (err) {
        // 401 은 서버 장애가 아니다 — 재시도해도 성공할 수 없으므로 카드를 숨긴 채 종료(무한 재시도 금지).
        if (isAuthError(err)) return;
        if (!retried) { retried = true; setTimeout(() => { void load(); }, 2500); }
      }
    };
    void load();
    return () => { alive = false; };
  }, []);

  // 안 읽은 관리자 답변 건수 — '내 문의' 메뉴의 배지.
  // 관리자가 답해도 문의자에게 닿는 채널이 없어(메일·웹푸시 인프라 없음) 답변이 앱 안에
  // 조용히 쌓인다. 배지가 없으면 사용자는 답이 온 줄을 모른다 — 그게 이 배선의 요점이다.
  // 0 이거나 조회 실패면 null 을 유지해 배지를 아예 그리지 않는다(가짜 숫자 금지).
  // 읽음 여부는 이 기기에만 남는다(app/mypage/inquiries/seen.ts 의 한계 주석 참조).
  const [unseenReplies, setUnseenReplies] = useState<number | null>(null);
  useEffect(() => {
    let retried = false;
    let alive = true;
    const load = async () => {
      try {
        const data = await apiClient.get('/api/v1/inquiries/mine');
        const repliedIds: string[] = (data?.items || [])
          .filter((row: { replyBody?: string | null }) => row.replyBody?.trim())
          .map((row: { id: string }) => String(row.id));
        const unseen = countUnseenReplies(repliedIds);
        if (alive) setUnseenReplies(unseen > 0 ? unseen : null);
      } catch (err) {
        // 401(비로그인)은 서버 장애가 아니다 — 재시도해도 같은 결과라 배지를 숨긴 채 종료.
        if (isAuthError(err)) return;
        if (!retried) { retried = true; setTimeout(() => { void load(); }, 2500); }
      }
    };
    void load();
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    const fetchProfile = async () => {
      setIsLoading(true);
      try {
        // 프로필명/이메일은 하드코딩 실명 대신 로그인 세션에서 파생한다.
        // 비로그인·목 세션이면 user 가 null 이므로 게스트(null)로 둔다 — 문구는 렌더 때 고른다.
        // 이 effect 는 [] 라 첫 렌더의 t(정적 export 의 첫 렌더는 늘 ko)를 잡는다. 여기서 문장을 만들면
        // en·ja·zh 방문자에게도 '게스트 탐험가' 가 남는다(10-09 라이브 감사).
        let displayName: string | null = null;
        // 빈 문자열 = 표시할 신원이 없음(아래 렌더에서 줄 자체를 숨긴다).
        // 예전엔 'guest@nextspot.app' 을 기본값으로 뒀는데, 카카오처럼 이메일을 주지 않는
        // 소셜 계정으로 **로그인한** 사용자에게도 그 가짜 주소가 그대로 보였다(게스트가 아닌데 게스트 주소).
        let displayEmail = '';
        let linkedProvider: UserProfile['linkedProvider'] = null;
        let avatar: string | null = null;
        let hasRemoteName = false;
        let isMember = false;
        try {
          const supabase = createPublicClient();
          const { data: { user } } = await supabase.auth.getUser();
          isMember = deriveAuthState(user).status === 'linked';
          if (user?.email) {
            displayEmail = user.email;
            // 이메일 앞부분(@ 이전)을 표시 이름으로 사용
            displayName = user.email.split('@')[0];
          } else if (user) {
            // 이메일 없는 소셜 계정 — 가짜 주소 대신 '어디로 로그인했는지'를 정직하게 보여준다.
            // (카카오는 account_email 이 비즈 앱 전용이라 이메일이 없을 수 있다 — OAUTH_PLAN.)
            // 표시 이름은 handle_new_user 가 넣어 둔 public.users.nickname 이 아래에서 덮어쓴다.
            const [provider] = deriveAuthState(user).providers;
            if (provider) linkedProvider = provider;
          }
          // OAuth 연동 사용자면 public.users 의 nickname/avatar_url(트리거·백필로 채워짐)을 우선 사용한다.
          if (user) {
            const { data: profileRow } = await supabase
              .from('users')
              .select('nickname, avatar_url')
              .eq('id', user.id)
              .single();
            if (profileRow?.nickname) {
              displayName = profileRow.nickname;
              hasRemoteName = true;
            }
            if (profileRow?.avatar_url) avatar = profileRow.avatar_url;
          }
        } catch (authErr) {
          console.warn('Failed to fetch session user in mypage', authErr);
        }

        // 사용자가 프로필 수정에서 지정한 표시 이름이 있으면 세션·게스트 파생값보다 우선한다(이 기기 한정).
        try {
          const storedName = localStorage.getItem('nextspot_display_name');
          if (!hasRemoteName && storedName && storedName.trim()) {
            displayName = storedName.trim();
          }
        } catch {
          /* localStorage 차단 환경 — 파생 이름 유지 */
        }

        // 저장한 장소 수는 localStorage 북마크에서 실제 값을 파생한다(가짜 통계 제거).
        let savedCount = 0;
        try {
          const raw = localStorage.getItem('nextspot_saved_facilities');
          if (raw) {
            const arr = JSON.parse(raw);
            savedCount = Array.isArray(arr) ? arr.length : 0;
          }
        } catch {
          /* 파싱 실패 시 0 */
        }

        // 실제 소스가 있는 항목만 채운다(경로수·평점은 소스가 없어 0 → 통계에서 미표시).
        setProfile({
          name: displayName,
          email: displayEmail,
          linkedProvider,
          isMember,
          routes: 0,
          saved: savedCount,
          rating: 0,
          avatar,
        });
      } catch (error) {
        console.warn('Failed to fetch profile', error);
      } finally {
        setIsLoading(false);
      }
    };

    fetchProfile();
  }, []);

  // 게스트 이름과 '…로 연결됨' 은 지금 언어로 — effect 가 저장한 것은 사실(null·연결처)뿐이다.
  const profileName = profile?.name ?? t('mypage.guestName');
  const profileEmail = profile?.email
    || (profile?.linkedProvider
      ? t('auth.linkedVia', { provider: t(profile.linkedProvider === 'kakao' ? 'auth.providerKakao' : 'auth.providerGoogle') })
      : '');

  // 프로필 수정 모달 열기 — 현재 표시 이름을 입력값 초기값으로 채운다.
  const handleOpenEdit = () => {
    setNameInput(profile?.name ?? t('mypage.guestName'));
    setIsEditOpen(true);
  };

  // 표시 이름 저장 — 원격(public.users)에 먼저 쓰고, 성공한 뒤에 로컬 캐시를 갱신한다.
  //
  // 왜 '낙관적 갱신 + 롤백' 이 아니라 순서 바꾸기인가: 이 화면의 낙관적 갱신은 사용자에게
  // 보이는 이득이 하나도 없었다. 헤더의 이름은 setProfile 로 그리는데 그건 원래부터 원격 성공
  // 뒤에만 실행됐고, 먼저 쓰던 것은 localStorage 캐시뿐이라 저장하는 동안 화면은 어차피 옛 이름을
  // 보여줬다. 그러면서 원격이 실패하면 '저장하지 못했어요' 토스트를 띄운 채 캐시에는 새 이름이
  // 남아, 다음 진입에서 (원격 이름이 없는 계정은) 그 이름이 복원돼 저장된 것처럼 보였다
  // — 얻는 것 없이 거짓말만 남는 구조였다. 되돌릴 것을 만들지 않는 편이 더 단순하고 정직하다.
  const handleSaveProfile = async () => {
    const trimmed = nameInput.trim();
    if (!trimmed) return;
    try {
      const supabase = createPublicClient();
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      // 확인 실패를 '비로그인'으로 읽으면 기기에만 저장하고 성공으로 끝난다.
      if (userError && !isAuthSessionMissingError(userError)) throw userError;
      if (user) {
        // nickname_source='user' 가 핵심이다 — 이 표식이 없으면 다음 소셜 로그인에서
        // 프로바이더 이름으로 덮여 사용자가 정한 이름이 사라진다(lib/oauthFlow.ts).
        const { error } = await supabase
          .from('users')
          .update({ nickname: trimmed, nickname_source: 'user' })
          .eq('id', user.id);
        if (error) throw error;
      }
      // 여기까지 왔으면 저장은 끝났다(비로그인 사용자는 이 기기 저장이 전부다).
      // 캐시 쓰기 실패는 저장 실패가 아니다 — 로그인 사용자는 원격이 원본이고,
      // 비로그인 사용자는 이 세션 화면에만 반영된다.
      try {
        localStorage.setItem('nextspot_display_name', trimmed);
      } catch {
        /* localStorage 차단 환경 — 이 기기에 기억시키지 못한다(화면 상태만 갱신) */
      }
      setProfile((prev) => (prev ? { ...prev, name: trimmed } : prev));
      setIsEditOpen(false);
      toast.success(t('mypage.editNameSaved'));
    } catch {
      // 실패했으면 아무 데도 쓰지 않는다 — 다음 진입에서 되살아나 '저장된 것처럼' 보이면 안 된다.
      toast.error(t('mypage.editNameFailed'));
    }
  };

  // 로그아웃: 세션을 종료하고 이 기기에 남은 개인 데이터(저장 장소·취향·방문 등)를 지운 뒤 루트로 이동.
  // (localStorage 는 기기 단위라 지우지 않으면 다음 사용자에게 데이터가 샌다 — lib/userData.)
  const handleSignOut = async () => {
    try {
      await endSession();
    } catch (err) {
      console.warn('Sign out failed', err);
    } finally {
      clearUserScopedData();
      toast.success(t('mypage.signedOut'));
      router.push('/');
    }
  };



  return (
    <div className="relative w-full h-[100dvh] bg-hanji flex flex-col overflow-hidden">

      {/* 헤더 */}
      <header className="flex justify-between items-center p-5 z-10 relative">
        <button
          type="button"
          aria-label={t('mypage.menuAria')}
          onClick={() => router.push('/mypage/settings')}
          className="-m-2 rounded-full p-2 text-muk-soft toss-pressable hover:bg-hanji-deep hover:text-muk focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
        >
          <Menu size={24} />
        </button>
        <h1 className="flex items-center">
          <Image src="/nextspot-logo.png" alt="NextSpot" width={505} height={109} priority className="nextspot-logo-light h-7 w-auto" />
          <Image src="/nextspot-logo-dark.png" alt="NextSpot" width={505} height={109} priority className="nextspot-logo-dark h-7 w-auto" />
        </h1>
        <div className="flex items-center gap-2">
          <LanguageSwitcher />
          <button
            type="button"
            aria-label={t('mypage.bellAria')}
            onClick={() => router.push('/mypage/settings')}
            className="-m-2 rounded-full p-2 text-muk-soft toss-pressable hover:bg-hanji-deep hover:text-muk focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
          >
            <Bell size={24} />
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col relative z-10 px-6 overflow-y-auto pb-[calc(var(--tourist-nav-clearance)+env(safe-area-inset-bottom))] md:pb-6 no-scrollbar">
        {/* 맨 위 — 내 여행 기록이 실제로 쌓였을 때만 나의 임팩트 한 줄을 보여 준다(기록이 없으면 그리지 않는다 —
            예시 숫자를 '나의' 성과처럼 보이던 것을 걷어냈다, 2026-10-06 PM 결정 4.19a). */}
        <div className="mt-4 md:max-w-4xl md:mx-auto md:w-full">
          <ImpactSummaryCard />
        </div>
        {isLoading || !profile ? (
          // 프로필 블록 + 취향 레이더 + 통계 형태의 스켈레톤(스피너 대체) — 실제 콘텐츠와 동일한 중앙정렬 폭으로 폭 점프 최소화.
          <div className="flex flex-col mt-4 md:max-w-4xl md:mx-auto md:w-full" aria-hidden>
            {/* Profile 스켈레톤 */}
            <div className="bg-white border border-line rounded-3xl p-6 flex flex-col items-center shadow-[0_2px_14px_rgba(43,35,32,0.06)] mb-4 animate-pulse">
              <div className="w-20 h-20 rounded-full bg-hanji-deep mb-4" />
              <div className="h-6 bg-hanji-deep w-1/3 rounded-md mb-2" />
              <div className="h-4 bg-hanji-deep w-1/2 rounded-md mb-4" />
              <div className="h-6 bg-hanji-deep w-24 rounded-full" />
            </div>
            {/* 취향 레이더 스켈레톤 */}
            <div className="bg-white border border-line rounded-3xl p-6 flex flex-col items-center shadow-[0_2px_14px_rgba(43,35,32,0.06)] mb-4 animate-pulse">
              <div className="h-4 bg-hanji-deep w-2/5 rounded-md mb-4" />
              <div className="w-40 h-40 rounded-full bg-hanji-deep/60" />
            </div>
            {/* 통계 스켈레톤 */}
            <div className="bg-white border border-line rounded-2xl p-4 flex items-center justify-center gap-3 shadow-[0_2px_14px_rgba(43,35,32,0.06)] mb-6 animate-pulse">
              <div className="h-6 bg-hanji-deep w-24 rounded-md" />
            </div>
          </div>
        ) : (
          <div className="flex flex-col animate-fade-in mt-4 md:max-w-4xl md:mx-auto md:w-full">

            {/* PC(md+) 2단: 왼쪽=프로필+통계 / 오른쪽=AI 취향 프로필. 모바일은 세로 스택(순서 유지). */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:items-start mb-4 md:mb-6">
              {/* 왼쪽 열 — 프로필 + 통계. min-w-0: 긴 이메일 파생 이름이 grid 트랙을 밀어내지 않게. */}
              <div className="flex flex-col gap-4 min-w-0">
                {/* Profile Section */}
                <div className="bg-white border border-line rounded-3xl p-6 flex flex-col items-center shadow-[0_2px_14px_rgba(43,35,32,0.06)]">
                  <div className="w-20 h-20 rounded-full bg-gradient-to-tr from-gold to-terracotta p-0.5 mb-4">
                    <div className="w-full h-full rounded-full overflow-hidden bg-hanji">
                      {/* OAuth 연동 시 프로바이더 아바타, 아니면 기본 아이콘 */}
                      {profile.avatar ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={profile.avatar} alt={profileName} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-gold">
                          <User size={40} />
                        </div>
                      )}
                    </div>
                  </div>
                  <h2 className="text-2xl font-bold font-serif text-muk mb-1 break-words max-w-full text-center">{profileName}</h2>
                  {profileEmail && (
                    <p className="text-sm text-muk-soft mb-4 break-all max-w-full text-center">{profileEmail}</p>
                  )}

                  <div className="px-4 py-1 rounded-full bg-gold/15 border border-gold/30 text-gold-deep text-xs font-semibold mb-6">
                    {regionIsPublic ? t('mypage.roleTraveler') : t('region.roleTraveler', { region: regionName })}
                  </div>

                  <button
                    type="button"
                    onClick={handleOpenEdit}
                    className="flex min-h-11 items-center gap-2 px-5 rounded-xl border border-line bg-hanji text-muk text-sm font-medium toss-pressable hover:border-gold/40 hover:bg-hanji-deep focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
                  >
                    <Edit2 size={14} />
                    <span>{t('mypage.editProfile')}</span>
                  </button>
                </div>

                {/* 통계 — 실제 소스가 있는 항목만 표시(가짜 경로수·평점 제거). 저장 + 방문(방문 확인 루프).
                    줄인 예상 대기는 아래 배너가 값이 있을 때만 말한다(실패·0 이면 그리지 않는다). */}
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => router.push('/saved')}
                    aria-label={`${t('mypage.statSaved')} ${profile.saved}`}
                    className="bg-white border border-line rounded-2xl p-4 flex items-center justify-center gap-3 max-[420px]:gap-1.5 shadow-[0_2px_14px_rgba(43,35,32,0.06)] toss-pressable hover:bg-hanji-deep focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta/60"
                  >
                    <Bookmark size={20} className="text-terracotta shrink-0" fill="currentColor" />
                    <span className="text-xl font-bold text-muk tabular-nums">{profile.saved}</span>
                    <span className="text-xs text-muk-soft font-medium whitespace-nowrap">{t('mypage.statSaved')}</span>
                  </button>
                  <div className="bg-white border border-line rounded-2xl p-4 flex items-center justify-center gap-3 max-[420px]:gap-1.5 shadow-[0_2px_14px_rgba(43,35,32,0.06)]">
                    <Footprints size={20} className="text-jade shrink-0" />
                    <span className="text-xl font-bold text-muk tabular-nums">{visitCount}</span>
                    <span className="text-xs text-muk-soft font-medium whitespace-nowrap">{t('mypage.statVisited')}</span>
                  </div>
                </div>

                {/* 줄인 예상 대기 배너 — 원래 가려던 곳보다 예상 대기가 짧은 곳을 고른 분을 기회비용(최저시급 환산)으로
                    번역한다. 환산 기준은 화면에 명시. 탭하면 임팩트 카드 상세로.
                    값이 있을 때만 그린다(P0-5 b). 예전에는 0분이어도 '지금부터 아낀 시간이 쌓입니다' 로 남겼는데(당시 PM
                    지시), /main 수락에는 원래 장소와의 대기 비교가 없어 거의 모두에게 근거 없는 0 과 약속 문구가 붙었다. */}
                {waitSaved !== null && waitSaved > 0 && (
                  <button
                    type="button"
                    onClick={() => router.push('/mypage/impact')}
                    aria-label={t('mypage.savedBanner', { n: waitSaved })}
                    className="w-full mt-3 bg-gradient-to-r from-gold/15 via-hanji-deep/60 to-jade/10 border border-gold/30 rounded-2xl px-4 py-3.5 flex items-center gap-3 text-left shadow-[0_2px_14px_rgba(43,35,32,0.06)] toss-pressable hover:from-gold/25 focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
                  >
                    <Hourglass size={22} className="text-gold-deep shrink-0" />
                    <span className="min-w-0">
                      <span className="block text-sm font-bold text-muk leading-snug">
                        {t('mypage.savedBanner', { n: waitSaved })}
                      </span>
                      <span className="block text-[11px] text-muk-soft mt-0.5">
                        {t('mypage.savedValue', { won: (Math.round((waitSaved * MIN_WAGE_KRW_PER_HOUR) / 60 / 10) * 10).toLocaleString() })}
                      </span>
                    </span>
                  </button>
                )}

                {/* 콘솔 입구 — 프로필 바로 아래(기능 5). 게스트에게는 두 콘솔 미리보기, 역할 계정에는 실제 콘솔. */}
                <ConsoleEntries />
              </div>

              {/* 오른쪽 열 — AI 취향 프로필(8차원 선호 벡터 레이더). 과거 개발자용 float 배열 카드는 제거. */}
              <div className="min-w-0">
                <TasteRadar />
              </div>
            </div>

            {/* PC(md+): 아래 목록형 카드들은 위 프로필 그리드(4xl)보다 좁게 다시 중앙 정렬한다 —
                4xl 폭까지 그대로 늘어나면 라벨과 화살표 사이가 헐거워 보인다(Apple-급 절제).
                모바일은 md: 프리픽스라 영향 없음. */}
            <div className="md:mx-auto md:w-full md:max-w-2xl">

            {/* 계정 — 게스트면 소셜 연동 유도, 연동됐으면 프로바이더 뱃지(OAUTH_PLAN F5). */}
            <AccountSection />

            {/* 개발자 콘솔 진입 — developer 에게만 보인다.
                로그인 후 개발자는 /main 으로 오는데(관광객 화면을 가장 많이 보는 계정이라
                강제 이동하지 않기로 했다), 그러면 /dev 로 가는 길이 주소창밖에 없었다.
                BottomNav 는 5탭 폭에 맞춰 튜닝돼 있어 탭을 늘리는 대신 여기 둔다 —
                계정·권한을 다루는 화면이라 자리도 맞다. */}
            <DevConsoleEntry />

            {/* 혼잡 알림 — 실제 동작하는 옵트인 토글(권한 상태 반영, useCongestionAlerts 기반).
                로컬 state 만 바꾸던 가짜 스위치 제거. */}
            <div className="mb-4">
              <CongestionAlertToggle />
            </div>

            {/* 나의 실험실 진입 카드 — 거절한 추천의 이유를 되짚어 다음 추천을 조율한다.
                건수가 실제로 조회된 경우(> 0)에만 노출한다: 조회 실패(null)면 카드 자체를 숨겨
                '0건'이나 임의 숫자를 지어내지 않는다. */}
            {labPendingCount !== null && labPendingCount > 0 && (
              <button
                type="button"
                onClick={() => router.push('/mypage/lab')}
                aria-label={t('lab.cardCta', { count: labPendingCount })}
                className="group w-full mb-4 rounded-3xl border border-jade/35 bg-gradient-to-r from-jade/12 via-hanji to-gold/10 p-5 text-left shadow-[0_2px_14px_rgba(43,35,32,0.06)] toss-pressable hover:border-jade/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
              >
                <div className="flex items-center justify-between gap-4">
                  <div className="flex min-w-0 items-center gap-4">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-jade/15 text-jade">
                      <FlaskConical size={22} />
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-muk">{t('lab.cardTitle')}</p>
                      <p className="mt-0.5 text-xs text-muk-soft leading-relaxed">{t('lab.cardDesc')}</p>
                      <p className="mt-1.5 text-xs font-semibold text-jade">
                        {t('lab.cardCta', { count: labPendingCount })}
                      </p>
                    </div>
                  </div>
                  <ChevronRight size={20} className="shrink-0 text-jade transition-transform group-hover:translate-x-0.5" />
                </div>
              </button>
            )}

            {/* Menu List */}
            <div className="bg-white border border-line rounded-3xl overflow-hidden shadow-[0_2px_14px_rgba(43,35,32,0.06)] mb-6">

              {/* 기타 메뉴 */}
              {(() => {
                const menus = [
                  // 분산 코스 추천은 주 내비게이션 바로 승격됨(홈-저장-분산코스-마이).
                  { id: 'impact', icon: Sparkles, labelKey: 'mypage.menuImpact', path: '/mypage/impact' },
                  { id: 'coupons', icon: Ticket, labelKey: 'mypage.menuCoupons', path: '/mypage/coupons' },
                  // 내 문의 — 관리자 답변을 볼 수 있는 유일한 경로다(메일·푸시 채널이 없다).
                  { id: 'inquiries', icon: MessageSquare, labelKey: 'mypage.menuInquiries', path: '/mypage/inquiries' },
                  { id: 'settings', icon: SettingsIcon, labelKey: 'mypage.menuSettings', path: '/mypage/settings' },
                ];
                return menus.map((menu, index) => {
                const Icon = menu.icon;
                // 배지는 '내 문의' 에만, 안 읽은 답변이 실제로 있을 때만 붙는다.
                const badge = menu.id === 'inquiries' ? unseenReplies : null;
                return (
                  <button
                    key={menu.id}
                    type="button"
                    onClick={() => router.push(menu.path)}
                    className={`w-full flex items-center justify-between p-5 toss-pressable hover:bg-hanji focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-gold/60 ${index !== menus.length - 1 ? 'border-b border-line' : ''}`}
                  >
                    <div className="flex items-center gap-4">
                      <div className="w-10 h-10 rounded-full bg-hanji-deep flex items-center justify-center">
                        <Icon size={20} className="text-muk-soft" />
                      </div>
                      <span className="text-muk font-medium">{t(menu.labelKey)}</span>
                      {badge !== null && (
                        <span className="px-2 py-0.5 rounded-full bg-terracotta text-white text-[11px] font-bold">
                          {t('inquiries.newReplyBadge')} {badge}
                        </span>
                      )}
                    </div>
                    <ChevronRight size={20} className="text-muk-soft" />
                  </button>
                );
                });
              })()}
            </div>

            {/* 사장님 콘솔·관제 대시보드 카드는 프로필 바로 아래(ConsoleEntries)로 옮겼다 — 관리자는 로그인 직후
                /admin/dashboard 로 떨어지지만(lib/postLoginDest), 마이페이지로 나오면 그 카드가 되돌아갈 길이다. */}

            {/* 계정 역할 변경 신청 — 사업자·관리자 권한을 요청하는 유일한 자기 신청 경로다.
                예전에는 tourist 에게만 작은 밑줄 링크 하나였다. 사장님이 관리자 권한을
                신청하려 해도 문이 없었고, 링크가 로그아웃 위 잔글씨라 아무도 못 찾았다.
                게스트에게는 보이지 않는다(신청하려면 먼저 계정이 필요하다).

                3상태(숨김/신청/심사중) — 판정은 roleRequestEntryState 하나에 모아 뒀다.
                심사중에도 **카드를 숨기지 않는다**: /account/business 가 대기 상태 카드
                (account.pendingTitle)를 보여 주므로, 여기를 지우면 사용자가 자기 신청이
                어떻게 됐는지 확인할 길이 앱에서 사라진다. 링크 목적지는 두 상태 모두 같고
                아이콘·문구만 바뀐다. */}
            {roleRequestEntry !== 'hidden' && (
              <button
                type="button"
                onClick={() => router.push('/account/business')}
                className={`mb-4 flex w-full items-center justify-between gap-3 rounded-3xl border p-5 text-left toss-pressable focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60 ${
                  roleRequestEntry === 'pending'
                    ? 'border-gold/40 bg-gold/5 hover:bg-gold/10'
                    : 'border-line bg-white hover:bg-hanji-deep'
                }`}
              >
                <span className="min-w-0">
                  <span className="flex items-center gap-2 font-bold text-muk">
                    {roleRequestEntry === 'pending' ? (
                      <Hourglass size={17} className="text-gold-deep" />
                    ) : (
                      <UserCog size={17} className="text-gold-deep" />
                    )}
                    {t(roleRequestEntry === 'pending'
                      ? 'account.roleRequestPendingEntry'
                      : 'account.roleRequestEntry')}
                  </span>
                  <span className="mt-0.5 block text-xs text-muk-soft">
                    {t(roleRequestEntry === 'pending'
                      ? 'account.roleRequestPendingEntryDesc'
                      : 'account.roleRequestEntryDesc')}
                  </span>
                </span>
                <ChevronRight size={18} className="shrink-0 text-muk-soft" />
              </button>
            )}

            {/* 로그아웃 — 로그인한 계정에만. 게스트(익명 세션)에게는 나갈 계정이 없다(눌러도 기기 데이터만 지워진다).
                세션(supabase)과 계정 컨텍스트 중 하나라도 '정회원'이라고 하면 보인다 — 서버가 흔들려도 숨지 않게. */}
            {(profile.isMember || (account !== null && !account.isAnonymous)) && (
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full flex items-center justify-center gap-2 py-4 rounded-2xl border border-line bg-transparent text-muk-soft font-semibold toss-pressable hover:bg-hanji-deep focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60 mb-4"
              >
                <LogOut size={18} className="text-terracotta" />
                <span className="text-terracotta">{t('mypage.signOut')}</span>
              </button>
            )}

            {/* 보조 링크 — 개인정보·고객지원은 메인 메뉴에서 분리해 작게 배치 */}
            <div className="flex items-center justify-center gap-3 text-xs text-muk-soft pb-2">
              <button type="button" onClick={() => router.push('/mypage/privacy')} className="-my-2 inline-flex min-h-11 items-center rounded-lg px-1 toss-pressable hover:text-muk focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60">
                {t('mypage.menuPrivacy')}
              </button>
              <span className="text-line">·</span>
              <button type="button" onClick={() => router.push('/mypage/support')} className="-my-2 inline-flex min-h-11 items-center rounded-lg px-1 toss-pressable hover:text-muk focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60">
                {t('mypage.menuHelp')}
              </button>
            </div>

            </div>

          </div>
        )}
      </main>

      {/* 프로필 수정 인라인 모달 — localStorage 와 public.users.nickname 에 **둘 다** 쓴다
          (handleSaveProfile 참조). 예전엔 이 기기 전용이었는데 지금은 아니다.
          닉네임에 유일성 제약은 없다 — 두 계정이 같은 이름을 써도 무방하다. */}
      {isEditOpen && (
        <div
          className="absolute inset-0 z-50 flex items-center justify-center bg-muk/40 backdrop-blur-sm px-6 animate-fade-in"
          role="dialog"
          aria-modal="true"
          aria-label={t('mypage.editNameTitle')}
          onClick={() => setIsEditOpen(false)}
        >
          <div
            className="w-full max-w-[360px] bg-white border border-line rounded-3xl p-6 shadow-[0_8px_32px_rgba(43,35,32,0.18)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center gap-2">
                <Edit2 size={18} className="text-gold" />
                <h2 className="text-lg font-bold font-serif text-muk">{t('mypage.editNameTitle')}</h2>
              </div>
              <button
                type="button"
                aria-label={t('common.close')}
                onClick={() => setIsEditOpen(false)}
                className="-m-2 rounded-full p-2 text-muk-soft toss-pressable hover:bg-hanji-deep hover:text-muk focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
              >
                <X size={20} />
              </button>
            </div>

            <label htmlFor="displayName" className="block text-sm font-semibold text-muk-soft mb-2">
              {t('mypage.editNameLabel')}
            </label>
            <input
              id="displayName"
              type="text"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') void handleSaveProfile(); }}
              placeholder={t('mypage.editNamePlaceholder')}
              maxLength={20}
              autoFocus
              className="w-full bg-hanji border border-line text-muk placeholder:text-muk-soft/70 rounded-xl p-3.5 outline-none focus:border-gold transition-colors"
            />
            <p className="text-xs text-muk-soft mt-2">{t('mypage.editNameHint')}</p>

            <div className="flex gap-3 mt-6">
              <button
                type="button"
                onClick={() => setIsEditOpen(false)}
                className="flex-1 py-3 rounded-xl border border-line bg-hanji text-muk-soft font-semibold toss-pressable hover:bg-hanji-deep focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                onClick={() => { void handleSaveProfile(); }}
                disabled={!nameInput.trim()}
                className="flex-1 py-3 rounded-xl bg-gold text-white font-bold toss-pressable hover:bg-gold-deep focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60 disabled:opacity-50 disabled:hover:bg-gold"
              >
                {t('common.save')}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
