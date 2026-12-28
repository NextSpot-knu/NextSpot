'use client';

import { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import { Compass, Star, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { GoldenHourBadge } from '@/components/GoldenHourBadge';
import { CongestionAlertToggle } from '@/components/CongestionAlertToggle';
import NowChip from '@/components/NowChip';
import { submitFeedback } from '@/lib/api-client';
import { displayWalkingMinutes, type Spot } from '@/lib/recommender';
import { loadSavedLocal, syncSaved, removeBookmark, clearSavedAll } from '@/lib/savedFacilities';
import { useT } from '@/lib/i18n/I18nProvider';
import { useRegion } from '@/lib/regionContext';
import { filterSavedForPack } from '@/lib/savedRegion';

// 목록에서 하나를 눌러야 뜨는 카드 — 첫 로드에 싣지 않는다(/main 과 같은 방식).
const RecommendationCard = dynamic(
  () => import('@/components/RecommendationCard').then((module) => module.RecommendationCard),
  { ssr: false },
);

// 저장된 카테고리(한국어 라벨) → i18n category 키 매핑(표시용 번역).
const CATEGORY_LABEL_TO_KEY: Record<string, string> = {
  '음식점': 'restaurant',
  '카페': 'cafe',
  '관광지': 'attraction',
  '문화시설': 'culture',
};

interface BookmarkData {
  id: string;
  name: string;
  category: string;
  // unknown = 저장 시점에 혼잡 근거 없음(로그 0건) — '한산(blue)'으로 합성하지 않는다(CONGESTION_TRUST_SPEC).
  trafficStatus: 'orange' | 'yellow' | 'green' | 'blue' | 'unknown';
  waitTime: string | null;
  waitEvidence?: 'verified_model';
  congestionLevel?: number | null;
  latitude?: number;
  longitude?: number;
  address?: string | null;
  phone?: string | null;
  features?: Record<string, unknown> | null;
  spot?: Spot; // main(handlePutOff)이 저장하는 SavedBookmark.spot — lib/recommender 의 Spot 그대로
  reason?: string; // 저장 시점의 추천 사유(백엔드 템플릿 또는 미러)
  // 저장 당시의 실제 recommendations 행 id(있을 때만).
  //
  // /recommendations/by-type 은 이제 노출을 전부 DB 에 저장하고 **실제 UUID** 를 돌려준다
  // (저장에 실패한 항목만 "mock-rec-id"). 예전에는 합성 id(bytype-*)를 준다는 전제로 이
  // 필드를 아예 비워 뒀고, 그래서 저장 해제 피드백이 영영 전송되지 않았다.
  recommendationId?: string;
}

// 서버에 기록된 실제 추천만 피드백 대상 — mock-(데모 폴백, 저장 실패분 포함)은 DB 행이 없어 404 다.
// ('bytype-' 가드는 지웠다. 그 접두사를 **만드는 코드가 저장소에 없다** — by-type 이 실제
//  UUID 를 돌려주게 바뀐 뒤로 아무것도 걸러내지 않는 죽은 조건이었다.)
function isRealRecommendationId(id: string | undefined): id is string {
  return !!id && !id.startsWith('mock-');
}

export default function SavedPage() {
  const router = useRouter();
  const t = useT();
  // 지금 지역의 저장만 보인다(lib/savedRegion) — 경주는 경주 저장 전부(오늘과 같다), 내부 검증 지역은 그 지역 저장만.
  const { pack, isPublic, availableRegions } = useRegion();
  const internalPacks = useMemo(() => availableRegions.map((region) => region.pack), [availableRegions]);
  const [bookmarks, setBookmarks] = useState<BookmarkData[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedBookmark, setSelectedBookmark] = useState<BookmarkData | null>(null);
  const [currentTime, setCurrentTime] = useState<Date | null>(null);
  // 저장 목록 카테고리 필터('all' | 음식점 | 카페 | 관광지 | 문화시설)
  const [activeCategory, setActiveCategory] = useState<string>('all');

  useEffect(() => {
    setCurrentTime(new Date());
    const interval = setInterval(() => {
      setCurrentTime(new Date());
    }, 60000);
    return () => clearInterval(interval);
  }, []);

  // 상세 오버레이가 열려 있을 때 Esc 로 닫는다(딤 배경 탭·Enter 와 동일한 닫기 경로 — 키보드 접근).
  useEffect(() => {
    if (!selectedBookmark) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedBookmark(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedBookmark]);

  const formatTime = (date: Date | null) => {
    if (!date) return '';
    return date.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false });
  };

  useEffect(() => {
    // API Fetch Mockup
    // ⚠️ 백엔드 데이터 하드코딩 금지 원칙 준수
    // 실제로는 fetch('/api/bookmarks') 등을 통해 데이터를 가져옴
    const compareBookmarks = (a: BookmarkData, b: BookmarkData) => {
      if (!a.spot || !b.spot) return (a.name || '').localeCompare(b.name || '', 'ko-KR');
      if (b.spot.score !== a.spot.score) return b.spot.score - a.spot.score;
      if (a.spot.timeToService !== b.spot.timeToService) return a.spot.timeToService - b.spot.timeToService;
      if (b.spot.preferencePercent !== a.spot.preferencePercent) return b.spot.preferencePercent - a.spot.preferencePercent;
      if (a.spot.expectedTravel !== b.spot.expectedTravel) return a.spot.expectedTravel - b.spot.expectedTravel;
      return (a.name || '').localeCompare(b.name || '', 'ko-KR');
    };

    const fetchBookmarks = async () => {
      setIsLoading(true);
      try {
        // 즉시: 로컬 캐시로 먼저 렌더(오프라인/빠른 표시).
        const localList = filterSavedForPack(loadSavedLocal() as unknown as BookmarkData[], pack, internalPacks);
        localList.sort(compareBookmarks);
        setBookmarks(localList);
        // 이후: Supabase 와 동기화해 최신 목록으로 갱신(기기 변경 시 복원 포함).
        const merged = filterSavedForPack((await syncSaved()) as unknown as BookmarkData[], pack, internalPacks);
        merged.sort(compareBookmarks);
        setBookmarks(merged);
      } catch (error) {
        console.warn('Failed to fetch bookmarks', error);
      } finally {
        setIsLoading(false);
      }
    };

    fetchBookmarks();
    // 지역이 바뀌면 화면이 통째로 다시 마운트된다(lib/regionContext) — 내부 지역 목록이 도착하면 다시 거른다.
  }, [pack, internalPacks]);

  // 저장 해제 → unsaved. '취향에 안 맞는다'는 거절이 아니라 '목록에서 뺀다'는 정리 동작이므로 학습이 없다
  // (백엔드가 벡터를 건드리지 않는다). fire-and-forget — 삭제는 로컬이 정본이라 전송 실패와 무관하게 끝난다.
  const notifyUnsaved = (bookmark: BookmarkData | undefined) => {
    if (!bookmark || !isRealRecommendationId(bookmark.recommendationId)) return;
    submitFeedback(bookmark.recommendationId, 'unsaved').catch((err) => {
      console.warn('저장 해제 피드백 전송 실패(로컬 삭제에는 영향 없음):', err);
    });
  };

  const handleDelete = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    notifyUnsaved(bookmarks.find(b => b.id === id));
    const updated = bookmarks.filter(b => b.id !== id);
    setBookmarks(updated);
    void removeBookmark(id); // 로컬 + Supabase 삭제
    if (selectedBookmark?.id === id) {
      setSelectedBookmark(null);
    }
    toast.success(t('saved.deleteSuccess'));
  };

  // 전체 초기화: 되돌릴 수 없는 파괴적 동작이므로 네이티브 confirm() 대신
  // 전역 sonner 토스트의 action/cancel 버튼으로 인페이지 확인을 받는다(다크 글래스 UI 유지).
  const handleClearAll = () => {
    toast(t('saved.clearConfirm'), {
      description: t('saved.clearConfirmDesc'),
      duration: 8000,
      action: {
        label: t('saved.clearAction'),
        onClick: () => {
          const shown = bookmarks;
          setBookmarks([]);
          // 내부 검증 지역에서는 보이는 그 지역 저장만 지운다 — 다른 지역(경주) 저장까지 지우지 않는다.
          if (isPublic) void clearSavedAll(); // 로컬 + Supabase 전체 삭제
          else for (const b of shown) void removeBookmark(b.id);
          setSelectedBookmark(null);
          toast.success(t('saved.clearedSuccess'));
        },
      },
      cancel: {
        label: t('common.cancel'),
        onClick: () => {},
      },
    });
  };

  const renderTrafficIndicator = (status: BookmarkData['trafficStatus']) => {
    // 혼잡 신호등: 색만 웜 팔레트로 교체(임계·매핑 로직 불변). 네온 글로우 제거.
    const colors = {
      orange: 'bg-terracotta',   // 혼잡
      yellow: 'bg-gold',         // 보통
      green: 'bg-emerald-500',   // 여유
      blue: 'bg-jade',           // 한산
    };
    // 색만으로는 다섯 상태를 구분할 수 없다 — 색각 이상 사용자에게도, 스크린 리더에게도,
    // 햇빛 아래 화면에서도. 12px 점 하나에 의미를 전부 싣지 말고 글자를 함께 둔다.
    const labels = {
      orange: 'congestion.busy',
      yellow: 'congestion.moderate',
      green: 'congestion.relaxed',
      blue: 'congestion.quiet',
    } as const;
    // 혼잡 근거가 있는 카드에만 상태 배지를 표시한다.
    if (!(status in colors)) return null;
    const key = status as keyof typeof colors;
    return (
      <span className="inline-flex items-center gap-1">
        <span className={`w-3 h-3 rounded-full ${colors[key]}`} aria-hidden="true" />
        <span className="text-[10px] text-muk-soft">{t(labels[key])}</span>
      </span>
    );
  };

  // 카테고리별 개수 + 필터 적용 목록. 저장이 없는 카테고리는 칩을 감춘다.
  const categoryCounts = bookmarks.reduce<Record<string, number>>((acc, b) => {
    acc[b.category] = (acc[b.category] || 0) + 1;
    return acc;
  }, {});
  const availableCategories = Object.keys(CATEGORY_LABEL_TO_KEY).filter((c) => categoryCounts[c]);
  // 선택했던 카테고리가 삭제로 0이 되면 '전체'로 자동 복귀(빈 목록 혼란 방지).
  const effectiveCategory = activeCategory !== 'all' && !categoryCounts[activeCategory] ? 'all' : activeCategory;
  const visibleBookmarks = effectiveCategory === 'all' ? bookmarks : bookmarks.filter((b) => b.category === effectiveCategory);

  return (
    <div className="relative w-full h-[100dvh] bg-hanji flex flex-col overflow-hidden">

      {/* 헤더 — 제목만. 양옆에 있던 Menu·Bell 버튼은 onClick 도 aria-label 도 없는 껍데기였다:
          키보드로 포커스는 잡히는데 아무 일도 일어나지 않고, 스크린 리더는 이름 없는 버튼 둘을
          읽었다. 기능이 정해지면 mypage 헤더처럼(설정 이동 + mypage.bellAria) 다시 붙이면 된다.
          제목은 justify-center 로 가운데 정렬을 유지한다(버튼이 빠지면 justify-between 이 왼쪽으로 민다). */}
      <header className="flex justify-center items-center p-5 border-b border-line z-10 relative">
        <h1 className="flex items-center">
          <Image src="/nextspot-logo.png" alt="NextSpot" width={505} height={109} priority className="nextspot-logo-light h-7 w-auto" />
          <Image src="/nextspot-logo-dark.png" alt="NextSpot" width={505} height={109} priority className="nextspot-logo-dark h-7 w-auto" />
        </h1>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col relative z-10 p-6 overflow-y-auto pb-[calc(var(--tourist-nav-clearance)+env(safe-area-inset-bottom))] md:pb-6">
        {isLoading ? (
          // 저장 카드 형태의 스켈레톤(스피너 대체) — 실제 목록 레이아웃을 미리 암시한다.
          <div className="flex flex-col gap-4" aria-hidden>
            {[0, 1, 2].map((i) => (
              <div key={i} className="bg-white rounded-2xl border border-line p-4 space-y-3 shadow-[0_2px_14px_rgba(43,35,32,0.06)] animate-pulse">
                <div className="flex items-center gap-2">
                  <div className="h-5 w-16 bg-hanji-deep rounded-md" />
                  <div className="w-3 h-3 rounded-full bg-hanji-deep" />
                </div>
                <div className="h-5 bg-hanji-deep w-2/3 rounded-md" />
                <div className="h-16 bg-hanji-deep/60 rounded-2xl w-full" />
              </div>
            ))}
          </div>
        ) : bookmarks.length === 0 ? (
          // Empty State
          <div className="flex-1 flex items-center justify-center">
            <div className="bg-white border border-line rounded-3xl p-8 flex flex-col items-center text-center w-full max-w-[320px] shadow-[0_2px_14px_rgba(43,35,32,0.06)]">
              <div className="w-16 h-16 rounded-full bg-gradient-to-b from-gold/20 to-gold/10 border border-line flex items-center justify-center mb-6">
                <Star className="text-gold fill-gold/40" size={32} />
              </div>
              <h2 className="text-xl font-bold font-serif text-muk mb-3">{t('saved.emptyTitle')}</h2>
              <p className="text-muk-soft text-sm leading-relaxed mb-8 px-2">
                {t('saved.emptyBody')}
              </p>
              {/* 지도 둘러보기 = 이 화면의 유일한 주 행동 — /course 와 동일한 금빛 그라데이션 CTA 문법. */}
              <button
                onClick={() => router.push('/main')}
                className="toss-pressable flex min-h-11 items-center gap-2 px-5 rounded-full bg-gradient-to-r from-gold to-terracotta hover:from-gold-deep hover:to-terracotta text-white text-sm font-bold shadow-[0_4px_14px_rgba(193,85,59,0.25)] transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
              >
                <Compass size={18} className="text-white" />
                <span>{t('saved.browseMap')}</span>
              </button>
            </div>
          </div>
        ) : (
          // List State
          <div className="flex flex-col gap-4">
            {/* 히어로 요약 카드 — /course·/waiting 헤더 블록과 같은 문법(칩 → 큰 헤드라인 → 한 줄 가치 →
                골드 스탯). 타임라인 수치의 기준 시점(NowChip)을 헤드라인 옆에 명시하고, 스탯은 이미
                현재 저장 개수를 보여준다. */}
            <section className="rounded-2xl border border-line/70 bg-hanji-deep/45 p-4 md:p-5 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 w-fit px-2.5 py-1 rounded-full bg-gold/15 border border-gold/30 text-[11px] font-bold text-gold-deep">
                  <Star size={11} className="fill-gold/60" aria-hidden /> {t('saved.title')}
                </span>
                <NowChip />
              </div>
              <h2 className="text-[22px] md:text-[28px] font-serif font-black text-muk leading-[1.15] tracking-tight">
                {t('saved.heroTitle')}
              </h2>
              <p className="text-[13px] md:text-sm text-muk-soft leading-relaxed">
                {t('saved.heroDesc')}
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-gold/40 bg-gold/15 px-3 py-2 text-[13px] font-black text-gold-deep tabular-nums shadow-[0_2px_10px_rgba(193,154,62,0.16)]">
                  <span aria-hidden>⭐</span>
                  {t('saved.heroCount', { n: bookmarks.length })}
                </span>
                <button
                  onClick={handleClearAll}
                  className="toss-pressable ml-auto inline-flex min-h-11 items-center rounded-full border border-terracotta/30 bg-terracotta/10 px-4 text-xs font-bold text-terracotta hover:bg-terracotta/20 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta/60"
                >
                  {t('saved.clearAll')}
                </button>
              </div>
            </section>

            {/* 카테고리 필터 칩 — 저장이 있는 분류만 노출(2개 이상일 때). 각 칩에 개수 표시. */}
            {availableCategories.length > 1 && (
              <div className="flex gap-2 overflow-x-auto no-scrollbar px-1 pb-1">
                {(['all', ...availableCategories]).map((cat) => {
                  const isActive = effectiveCategory === cat;
                  const label = cat === 'all' ? t('saved.filterAll') : t(`category.${CATEGORY_LABEL_TO_KEY[cat]}`);
                  const count = cat === 'all' ? bookmarks.length : categoryCounts[cat];
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setActiveCategory(cat)}
                      aria-pressed={isActive}
                      className={`toss-pressable flex shrink-0 min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60 ${
                        isActive
                          ? 'bg-gold/15 border-gold text-muk'
                          : 'bg-white border-line text-muk-soft hover:bg-hanji-deep hover:text-muk'
                      }`}
                    >
                      {label}
                      <span className={`text-[11px] font-bold rounded-full px-1.5 ${isActive ? 'bg-gold/25 text-gold-deep' : 'bg-hanji-deep text-muk-soft'}`}>
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* 저장한 곳이 한산해지면 인앱 알림(옵트인) */}
            <div className="px-1 -mt-1 mb-1">
              <CongestionAlertToggle />
            </div>

            {/* 저장 카드 그리드 — 모바일 1열, PC(md) 2열, 초광폭(xl) 3열.
                전폭 1열 카드가 데스크톱에서 가로로 과하게 늘어나던 문제 해결. 2열을 기본으로 둔 건
                카드 내부 타임라인(출발·도착·이용 3노드+라벨)이 좁아지면 뭉개지기 때문 — 열당 폭 확보. */}
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-start">
            {visibleBookmarks.map((bookmark, index) => (
              // 카드 안에 실제 삭제 <button> 을 두어야 하므로 카드 자체는 button 대신
              // role="button" 컨테이너로 둔다(button-in-button 무효 HTML 방지 + 키보드 접근).
              <div
                key={bookmark.id}
                role="button"
                tabIndex={0}
                aria-pressed={selectedBookmark?.id === bookmark.id}
                onClick={() => setSelectedBookmark(bookmark)}
                onKeyDown={(e) => {
                  // 내부 요소(삭제 버튼)에서 버블링된 키 이벤트는 무시해 중복 실행을 막는다.
                  if (e.target !== e.currentTarget) return;
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedBookmark(bookmark);
                  }
                }}
                className={`group toss-pressable flex flex-col p-4 rounded-2xl border transition-all text-left relative overflow-hidden cursor-pointer shadow-[0_2px_14px_rgba(43,35,32,0.06)] focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60 ${
                  selectedBookmark?.id === bookmark.id
                    ? 'bg-gold/15 border-gold'
                    : 'bg-white border-line hover:border-gold/40 hover:shadow-[0_6px_20px_rgba(43,35,32,0.12)]'
                }`}
              >
                {/* 순위 배지 — /course 정류지 번호·/waiting 순위 배지와 같은 문법
                    (금빛 원 + 흰 숫자 + 2px 흰 테두리). 1위만 그라데이션으로 반 단계 더 세운다. */}
                <div
                  className={`absolute top-3 left-3 z-10 flex h-8 w-8 items-center justify-center rounded-full border-2 border-white text-[13px] font-extrabold text-white tabular-nums shadow-[0_2px_8px_rgba(193,154,62,0.45)] ${
                    index === 0 ? 'bg-gradient-to-br from-gold to-gold-deep' : 'bg-gold'
                  }`}
                  aria-label={t('saved.rankSuffix', { rank: index + 1 })}
                >
                  {index + 1}
                </div>

                {/* 상단: 기본 정보 */}
                <div className="flex justify-between items-start w-full">
                  <div className="pl-9">
                    <div className="flex items-center gap-2 mb-1 mt-1">
                      <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-hanji-deep text-muk-soft">
                        {CATEGORY_LABEL_TO_KEY[bookmark.category] ? t(`category.${CATEGORY_LABEL_TO_KEY[bookmark.category]}`) : bookmark.category}
                      </span>
                      {renderTrafficIndicator(bookmark.trafficStatus)}
                    </div>
                    <h3 className="text-lg font-bold text-muk">{bookmark.name}</h3>
                  </div>
                  
                  {/* Delete Button — 실제 <button> 으로 시맨틱 교정(키보드 포커스/스크린리더 지원) */}
                  <div className="flex flex-col items-end pr-1 z-20">
                    <button
                      type="button"
                      aria-label={t('saved.deleteAria', { name: bookmark.name })}
                      onClick={(e) => handleDelete(bookmark.id, e)}
                      className="w-11 h-11 items-center justify-center rounded-xl bg-terracotta/10 text-terracotta hover:bg-terracotta/20 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta/60 transition-opacity md:flex hidden"
                    >
                      <Trash2 size={18} />
                    </button>
                    <button
                      type="button"
                      aria-label={t('saved.deleteAria', { name: bookmark.name })}
                      onClick={(e) => handleDelete(bookmark.id, e)}
                      className="w-11 h-11 items-center justify-center rounded-xl bg-terracotta/10 text-terracotta hover:bg-terracotta/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta/60 md:hidden flex"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>

                {/* 하단: 타임라인 */}
                {(() => {
                  const travelMins = bookmark.spot?.expectedTravel ?? 0;
                  const hasVerifiedWait = bookmark.waitEvidence === 'verified_model';
                  const parsedWait = bookmark.waitTime ? Number.parseFloat(bookmark.waitTime) : Number.NaN;
                  const waitMins = hasVerifiedWait && Number.isFinite(parsedWait) ? parsedWait : null;
                  const timeToService = travelMins + (waitMins ?? 0);
                  
                  const arrivalTime = currentTime ? new Date(currentTime.getTime() + travelMins * 60000) : null;
                  const serviceTime = arrivalTime && waitMins !== null
                    ? new Date(arrivalTime.getTime() + waitMins * 60000)
                    : null;
                  
                  if (!currentTime || !arrivalTime) return null;
                  
                  return (
                    <div className="w-full mt-4 bg-hanji border border-line rounded-2xl px-4 py-3 flex flex-col gap-3">
                      <div className="flex justify-between items-center px-1 mb-1">
                        <span className="text-muk-soft text-[10px] font-semibold">{t('saved.totalTime')}</span>
                        {/* 총 소요 시간 — 카드의 핵심 숫자(골드 스탯 톤 + tabular-nums, /course ETA 문법). */}
                        {/* 분 표시는 정수로 — 0.6분 같은 소수는 신뢰를 깎는다(RecommendationCard 와 같은 규칙). */}
                        <span className="text-gold-deep font-extrabold text-sm tabular-nums">{t('saved.minutes', { n: Math.max(1, Math.round(timeToService)) })}</span>
                      </div>
                      <div className="flex items-start justify-between relative">
                        {/* 연결선 — /course 스텝퍼와 같은 금빛 그라데이션(여정을 잇는 강조색 하나로 통일). */}
                        <div className="absolute top-[3px] left-4 right-4 h-[2px] rounded-full bg-gradient-to-r from-gold/20 via-gold/45 to-gold/20 z-0" />

                        {/* 이동 시간 라벨 */}
                        <div className={`absolute top-[-10px] ${serviceTime ? 'left-[25%]' : 'left-1/2'} -translate-x-1/2 z-10`}>
                          <span className="text-[10px] font-medium text-jade bg-hanji px-1.5 py-0.5 rounded border border-jade/25">{t('saved.travelLabel', { n: Math.max(1, Math.ceil(travelMins)) })}</span>
                        </div>
                        {/* 대기 시간 라벨 */}
                        {serviceTime && waitMins !== null && <div className="absolute top-[-10px] left-[75%] -translate-x-1/2 z-10">
                          <span className="text-[11px] font-medium text-gold-deep bg-hanji px-1.5 py-0.5 rounded border border-gold/25">{t('saved.waitLabel', { n: waitMins })}</span>
                        </div>}

                        {/* 출발 시점 */}
                        <div className="flex flex-col items-center z-10 w-12">
                          <div className="w-2 h-2 rounded-full bg-muk ring-4 ring-hanji mb-1.5" />
                          <span className="text-[10px] text-muk font-bold tabular-nums">{formatTime(currentTime)}</span>
                          <span className="text-[10px] text-muk-soft mt-0.5">{t('saved.depart')}</span>
                        </div>

                        {/* 도착 시점 */}
                        <div className="flex flex-col items-center z-10 w-12">
                          <div className="w-2 h-2 rounded-full bg-jade ring-4 ring-hanji mb-1.5" />
                          <span className="text-[10px] text-muk font-bold tabular-nums">{formatTime(arrivalTime)}</span>
                          <span className="text-[10px] text-muk-soft mt-0.5">{t('saved.arrive')}</span>
                        </div>

                        {/* 이용 시작 시점 */}
                        {serviceTime && <div className="flex flex-col items-center z-10 w-12">
                          <div className="w-2 h-2 rounded-full bg-gold ring-4 ring-hanji mb-1.5" />
                          <span className="text-[10px] text-muk font-bold tabular-nums">{formatTime(serviceTime)}</span>
                          <span className="text-[10px] text-muk-soft mt-0.5">{bookmark.category === '음식점' || bookmark.category === '카페' ? t('saved.dine') : t('saved.view')}</span>
                        </div>}
                      </div>
                    </div>
                  );
                })()}
                {/* 가기 좋은 시간 — 오늘 남은 시간 중 가장 한산한 60분(로드맵 3 '여행 전 계획', 10-24). 근거가 없으면 배지가 스스로 숨는다. */}
                <GoldenHourBadge facilityId={bookmark.id} className="mt-2" />
              </div>
            ))}
            </div>
          </div>
        )}
      </main>

      {/* Selected Item Detail — 포커스 오버레이(딤 배경 + 하단 중앙 세로 카드).
          배경을 탭/Enter 하거나 Esc 로 닫는다. 카드는 max-w 로 데스크톱 과폭을 막고,
          펼쳐 길어지면 내부에서 스크롤한다(뷰포트 밖으로 넘쳐 잘리지 않게). */}
      {selectedBookmark && (
        <>
          {/* 딤 스크림 — 실제 <button> 이라 키보드 포커스·Enter 로도 닫힌다(기존 common.close 재사용).
              색은 테마 불변인 한옥 먹빛(bg-hanok)이라 라이트/다크 모두에서 확실히 어두워진다
              (bg-muk 는 다크에서 밝은색으로 뒤집혀 스크림으로 부적합). */}
          <button
            type="button"
            aria-label={t('common.close')}
            onClick={() => setSelectedBookmark(null)}
            className="absolute inset-0 z-20 bg-hanok/40 backdrop-blur-[2px] animate-page-enter focus:outline-none"
          />
          {/* 하단 중앙 도킹 세로 카드. 컨테이너는 pointer-events-none(양옆 빈 공간 탭이 스크림으로
              떨어져 닫히도록) — 카드만 auto 로 복원. 내부 px-4 는 모바일 여백 겸 카드 그림자 여유. */}
          <div className="absolute inset-x-0 bottom-[calc(var(--tourist-nav-clearance)+env(safe-area-inset-bottom))] z-30 flex justify-center pointer-events-none">
            <div className="w-full max-w-[400px] max-h-[calc(100dvh-var(--tourist-nav-clearance)-5rem)] overflow-y-auto overscroll-contain no-scrollbar px-4 animate-slide-up pointer-events-auto">
          <RecommendationCard
            title={selectedBookmark.name}
            matchPercentage={100}
            reason={t('recommend.fallbackTravelOnly', {
              name: selectedBookmark.name,
              walk: displayWalkingMinutes(selectedBookmark.spot?.expectedTravel),
            })}
            spotScore={selectedBookmark.spot?.score}
            preferencePercent={selectedBookmark.spot?.preferencePercent}
            expectedWait={selectedBookmark.waitEvidence === 'verified_model' && selectedBookmark.waitTime
              ? Number.parseFloat(selectedBookmark.waitTime)
              : undefined}
            expectedTravel={selectedBookmark.spot?.expectedTravel ?? 0}
            timeToService={(selectedBookmark.spot?.expectedTravel ?? 0) + (
              selectedBookmark.waitEvidence === 'verified_model' && selectedBookmark.waitTime
                ? Number.parseFloat(selectedBookmark.waitTime)
                : 0
            )}
            facilityType={selectedBookmark.category === '음식점' ? 'restaurant' : selectedBookmark.category === '카페' ? 'cafe' : selectedBookmark.category === '관광지' ? 'attraction' : selectedBookmark.category === '문화시설' ? 'culture' : 'restaurant'}
            facility={{
              id: selectedBookmark.id,
              name: selectedBookmark.name,
              latitude: selectedBookmark.latitude ?? null,
              longitude: selectedBookmark.longitude ?? null,
              address: selectedBookmark.address ?? null,
              phone: selectedBookmark.phone ?? null,
              features: selectedBookmark.features ?? null,
              congestionLevel: typeof selectedBookmark.congestionLevel === 'number'
                ? selectedBookmark.congestionLevel
                : null,
            }}
            onAccept={() => {
              const destUrl = selectedBookmark.latitude && selectedBookmark.longitude
                ? `https://map.kakao.com/link/to/${encodeURIComponent(selectedBookmark.name)},${selectedBookmark.latitude},${selectedBookmark.longitude}`
                : `https://map.kakao.com/?q=${encodeURIComponent(selectedBookmark.name)}`;
              window.open(destUrl, '_blank');
            }}
            onReject={() => {
              // 상세 시트의 '관심 없음'도 저장 목록에서 빼는 동작 — rejected(취향 거절)가 아니라 unsaved 다.
              notifyUnsaved(selectedBookmark);
              const updated = bookmarks.filter(b => b.id !== selectedBookmark.id);
              setBookmarks(updated);
              void removeBookmark(selectedBookmark.id); // 로컬 + Supabase 삭제
              setSelectedBookmark(null);
              toast.success(t('saved.removedFromSaved', { name: selectedBookmark.name }));
            }}
          />
            </div>
          </div>
        </>
      )}

      {/* 은은한 노을·금빛 광원 — course/waiting 페이지와 동일 톤(두 광원 문법). */}
      <div className="absolute top-1/4 left-1/4 w-[300px] h-[300px] bg-sunset-1/10 rounded-full blur-[100px] pointer-events-none z-0"></div>
      <div className="absolute bottom-[-10%] right-[-10%] w-[300px] h-[300px] bg-gold/10 rounded-full blur-[100px] pointer-events-none z-0"></div>
    </div>
  );
}
