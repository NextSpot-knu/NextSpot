"use client";

// 분산 코스(멀티스톱 동선) 추천 페이지 — '배달 추적 화면' 스타일 지도+바텀시트 UI.
// 백엔드 POST /api/v1/courses/recommend 가 '도착 시각의 예측 혼잡'을 피해 2~3개 정류지로
// 이어지는 동선을 짜준다. sequence(종류 순서)를 보내면 그 순서대로, 안 보내면 자동으로 짠다.
// 이 페이지는 세션/위치를 얻어 호출하고, 결과를 지도 위 번호 마커 + 시트 목록으로 그린다.
// 정적 export(SSR) 안전: 모든 브라우저 API 접근은 useEffect/핸들러 내부에 둔다.

import { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Reorder } from "framer-motion";
import { ArrowLeft, ChevronDown, X, Navigation } from "lucide-react";
import { createPublicClient } from "@/lib/supabase";
import { slotKeysStale } from "@/lib/courseSlotKeys";
import { congestionKey, type CongestionKey } from "@/lib/congestionScale";
import { useBusyThreshold } from "@/components/shell/PublicSettingsProvider";
import {
  apiClient,
  isAuthError,
  httpStatus,
  type CongestionEstimate,
  ASSUMED_TIME_PRESETS,
  ASSUMED_TIME_EVENT,
  assumedAtIsoForPreset,
  getStoredAssumedPreset,
  setStoredAssumedPreset,
  postWithTravelContext,
} from "@/lib/api-client";
// 유모차 조건을 모르는 옛 API 와의 배포 시차에서 정류지를 같은 판정으로 거른다(P1-6).
import { keepStrollerFriendlyCourse } from "@/lib/strollerSupport";
import { displayableEstimate, formatEstimateTime } from "@/lib/congestionEstimate";
import { displayWalkingMinutes } from "@/lib/recommender";
// 정류지 56px 사진(TourAPI) — 없거나 깨지면 장소 표지(I38).
import { isCityPhotoUrl, isWikimediaUrl, merchantPhotoUrl, photoCandidates } from "@/lib/photoCredit";
import { PlacePhotoFallback } from "@/components/PlacePhotoFallback";
import { placeVisual } from "@/lib/placeVisual";
import { categoryPhotoUrl } from "@/lib/categoryPhoto";
import { useRegion, useRegionGeo } from "@/lib/regionContext";
import { getActiveRegion, isPublicRegion } from "@/lib/regionRuntime";
import { isWithinBounds, regionCacheKey } from "@/lib/regionPacks";
import { zoneBandGrade, zoneEvidenceFromCourseStop, zoneEvidenceLines, zoneKeyGrade, zoneLevelGrade, type ZoneEvidence } from "@/lib/zoneEvidence";
import { toast } from "sonner";
import { useT } from "@/lib/i18n/I18nProvider";
import { ErrorState } from "@/components/ErrorState";
import { ShareButton } from "@/components/ShareButton";
import CourseMap from "@/components/CourseMap";
import NowChip from "@/components/NowChip";
import LoadingReveal from "@/components/LoadingReveal";
import { encodeStops, parseShareParam } from "@/lib/courseShare";
import { describeReplan } from "@/lib/coursePlanDiff";
import { stopCalmerOnArrival } from "@/lib/courseStopReason";
import { loadTravelContext, saveTravelContext, widenTimeBudget } from "@/lib/travelContext";
import { recordActiveTrip } from "@/lib/visits";
import { track } from "@/lib/analytics";
import { openDrivingDirections, openWalkingDirections } from "@/lib/navigation";

type TFunc = (key: string, vars?: Record<string, string | number>) => string;

const supabase = createPublicClient();

// 데모 폴백 방문자 ID — explore/recommend 및 api-client 와 동일(세션 없을 때).
const MOCK_VISITOR_ID = "a2222222-2222-2222-2222-222222222222";

interface CourseStop {
  order: number;
  facility: {
    id: string;
    name: string;
    type: string;
    latitude: number;
    longitude: number;
    capacity?: number;
    currentCount?: number;
    // 서버는 시설 행 전체(select *)를 싣는다 — 사진 필드가 함께 온다(courses.py scored_facility). 공유 링크 복원 행에는 없다.
    imageUrl?: string | null;
    galleryImages?: string[] | null;
    features?: Record<string, unknown> | null;
    // 내부 검증 지역의 구역 혼잡(서버 courses.py 가 구역 근거일 때만 싣는다 — 경주에는 없다).
    zoneCrowd?: Record<string, unknown> | null;
  };
  arrivalOffsetMin: number;
  predictedCongestion: number | null;
  spotScore: number;
  // 서버가 만든 한국어 문장 — 화면에는 쓰지 않는다(StopRow 가 이 화면의 언어로 이유를 만든다, I58).
  reason: string;
  openStatusAtArrival?: 'open_expected' | 'closing_soon' | 'closed_confirmed' | 'needs_confirmation';
  travelMinutes?: number | null;
  alternatives?: CourseAlternative[];
  // 추정 모드(주차 실측 + 관광 통계). 서버는 예측 혼잡이 없고, 도착이 관측 시각 30분 안일 때만
  // 싣는다 — '지금' 관측이지 도착 시각 예측이 아니라서, 보통 1번 정류지에만 붙는다. 구 서버는 필드 없음.
  congestionEstimate?: CongestionEstimate | null;
}

/** 같은 자리의 차점 후보.
 *
 * 서버가 1등을 뽑느라 어차피 전부 채점해 둔 것을 버리지 않고 실어 준 값이다. 도착 시각·예상
 * 혼잡은 **그 자리의 실제 출발점과 누적 도착 시각** 기준이라 그대로 보여 줘도 거짓이 아니다. */
interface CourseAlternative {
  facility: { id: string; name: string; type: string; latitude: number; longitude: number };
  arrivalOffsetMin: number;
  predictedCongestion: number | null;
  spotScore: number;
  travelMinutes?: number | null;
  congestionEstimate?: CongestionEstimate | null;
}

/** 사용자가 짠 자리 하나의 결과.
 *
 * 왜 필요한가: 응답의 order 는 **채운 것만으로** 1..n 다시 매겨진다. 그래서 3곳을 짰는데 2곳만
 * 왔을 때 어느 자리가 왜 빠졌는지 화면이 알 방법이 없었고, 개수 차이로 이유를 추측할 수밖에
 * 없었다. 추측한 이유를 사용자에게 말하는 것은 값을 지어내는 것과 같다. */
interface SlotOutcome {
  order: number;
  requestedType: string | null;
  status:
    | 'filled'
    | 'no_candidate_of_type'
    | 'closed_at_arrival'
    | 'late_night_unconfirmed'
    | 'over_time_budget'
    | 'pin_unavailable';
  facilityId: string | null;
  pinned: boolean;
}

interface CoursePlan {
  stops: CourseStop[];
  slotOutcomes: SlotOutcome[];
  /** 선택된 시설 id 열의 해시. '정말 바뀌었는지' 를 추측이 아니라 사실로 판정하는 근거다. */
  planId: string;
}

// 순서 지정 피커에 담긴 한 칸. type 은 백엔드 sequence 슬롯 값, uid 는 프런트 전용 드래그 식별자
// (같은 종류를 두 번 담아도 framer-motion Reorder 가 값 충돌 없이 각 칸을 구분하도록 부여).
interface SequenceItem {
  uid: string;
  type: string;
}

const TYPE_OPTIONS = [
  { id: "restaurant", emoji: "🍴" },
  { id: "cafe", emoji: "☕" },
  { id: "attraction", emoji: "📸" },
  { id: "culture", emoji: "🏛️" },
];

// 순서 지정 피커 최대 슬롯 — 백엔드 sequence 상한(최대 3)과 동일.
const MAX_SEQUENCE = 3;

// 스테일-우선 캐시 — 마지막 성공 계획을 로컬에 보관해 재방문 시 **즉시** 그리고, 백그라운드로
// 조용히 새로고침한다. 새 조회가 실패해도 캐시가 있으면 에러 화면 대신 최근 계획을 유지한다
// (/waiting BOARD_CACHE_KEY 와 같은 패턴 — 백엔드 지연·재시작 창에서 심사위원이 빈손을 보지 않게).
// 내부 검증 지역은 같은 이름에 지역 접미사를 붙인 키를 쓴다(lib/regionPacks regionCacheKey — 경주는 이 키 그대로).
const COURSE_CACHE_BASE_KEY = "nextspot_course_plan_v1";
const COURSE_CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

// 계획을 바꾸는 입력의 서명 — 여행 컨텍스트(취향·조건·방문 이력) + 순서/종류 필터 + 자리 고정을
// 한 문자열로 요약해, 캐시된 계획이 '지금의 입력'에서 만든 것인지 대조한다. 좌표·세션 id 는 넣지
// 않는다: 마운트 직후엔 기본 좌표(REGION.center)·무세션이라 서명이 항상 어긋나 캐시가 한 번도
// 안 쓰이고, 위치·세션 차이는 어차피 백그라운드 갱신이 곧바로 바로잡는다.
// 가정 시각(preset)은 /waiting 과 동일하게 서명 밖의 별도 필드로 대조한다.
function coursePlanSignature(
  sequenceTypes: string[],
  types: string[],
  pins: { order: number; facilityId: string }[],
): string {
  return JSON.stringify({ context: loadTravelContext(), sequence: sequenceTypes, types, pins });
}

function typeEmoji(type: string): string {
  return TYPE_OPTIONS.find((o) => o.id === type)?.emoji ?? "📍";
}

/** 작은 사진에는 출처 줄을 달 자리가 없다 — 출처를 따로 적어야 하는 Wikimedia·경주시 사진은 빼고 TourAPI 사진만. */
function uncreditedPhotoUrls(urls: readonly string[]): string[] {
  return urls.filter((u) => !isWikimediaUrl(u) && !isCityPhotoUrl(u));
}

// 혼잡 키/색 — 백엔드 _congestion_label 임계값과 통일(라벨은 congestion 네임스페이스로 번역).
// '혼잡' 경계는 운영자 설정(GET /system/public-settings 의 congestionThreshold)에서 온다.
// 예전에는 0.75 가 여기 박혀 있어 설정을 바꿔도 이 화면은 따라오지 않았다(lib/congestionScale.ts).
const CONGESTION_CLASS: Record<CongestionKey, string> = {
  busy: "text-terracotta bg-terracotta/10 border-terracotta/25",
  moderate: "text-gold-deep bg-gold/10 border-gold/25",
  relaxed: "text-jade bg-jade/10 border-jade/25",
  quiet: "text-jade bg-jade/15 border-jade/30",
};
function congestion(level: number, busyAt: number): { key: CongestionKey; cls: string } {
  const key = congestionKey(level, busyAt);
  return { key, cls: CONGESTION_CLASS[key] };
}

/**
 * 정류지 · 대안의 도착 혼잡 등급. 경주는 congestion(level, busyAt) 그대로다(운영자 '혼잡' 경계).
 * 내부 검증 지역의 수준은 구역 단계 중앙값이라 **구역 단계 경계**로 옮긴다(lib/zoneEvidence zoneLevelGrade) — 정류지에
 * 구역 도착 단계(zoneCrowd.arrivalBand)가 있으면 그것이 먼저다(정류장 칩과 같은 값). 막대 · 대안 줄 · 칩이 같은 단어를 쓴다.
 */
function stopCongestion(
  level: number,
  busyAt: number,
  isPublic: boolean,
  zoneCrowd?: Record<string, unknown> | null,
): { key: CongestionKey; cls: string } {
  if (isPublic) return congestion(level, busyAt);
  const key = zoneBandGrade(zoneCrowd?.arrivalBand) ?? zoneLevelGrade(level) ?? congestionKey(level, busyAt);
  return { key, cls: CONGESTION_CLASS[key] };
}

// 정류지·대안의 **보여도 되는** 추정(예측 수치가 있으면 null, 60분 넘게 낡았으면 null).
// 공유 링크로 복원한 정류지에는 추정이 없다 — 링크는 몇 시간 뒤에 열리고, 그때의 '지금' 이 아니다.
function stopEstimate(s: { predictedCongestion: number | null; congestionEstimate?: unknown }) {
  // 코스 정류지에 보이는 숫자는 '도착 시점' 모델 예측이지 실측이 아니다 — 그래서 여기에는
  // '지금 자격'(congestionIsCurrent) 판정이 필요 없다. 낡은 실측이 있는 시설이든 아니든 서버가
  // 이미 우선순위를 적용해 congestion_estimate 를 실어 줄지 말지 정한다(app/routers/courses.py).
  return displayableEstimate({ congestionLevel: s.predictedCongestion, congestionEstimate: s.congestionEstimate });
}

// 코스의 기준 시각(ms) — 가정 시간(예: 토 14:00)으로 짠 코스의 도착 오프셋은 그 시각에서 센 분이다
// (서버 courses.py: now = assumedAt). null 이면 지금. 헤더·스텝퍼·정류지·시간표가 같은 기준으로 'HH:MM 도착' 을 쓴다 —
// 예전에는 지금(12:30)에 더해 '토 14:00' 코스가 '12:36 도착' 이라고 말했다.
const CourseBaseContext = createContext<number | null>(null);
function useCourseBaseMs(): number | null {
  return useContext(CourseBaseContext);
}

// 도착 오프셋(분) → 예상 시각(HH:MM, 24h) — 헤드라인 보조텍스트/시간행에서 공용으로 재사용.
function hhmm(offsetMin: number, baseMs: number | null): string {
  const clock = new Date((baseMs ?? Date.now()) + offsetMin * 60_000);
  const hh = clock.getHours().toString().padStart(2, "0");
  const mm = clock.getMinutes().toString().padStart(2, "0");
  return `${hh}:${mm}`;
}

// 도착 오프셋(분) → 사람 친화 표기 + 예상 시각(HH:MM).
function arrivalText(offsetMin: number, t: TFunc, baseMs: number | null): string {
  if (offsetMin < 8) return `${t("course.arrivalNow")} · ${hhmm(offsetMin, baseMs)}`;
  return `${t("course.arrivalAfter", { min: Math.round(offsetMin) })} · ${hhmm(offsetMin, baseMs)}`;
}

function CourseContent() {
  const t = useT();
  const searchParams = useSearchParams();
  // 지금 지역(S3) — 경주는 GYEONGJU_PACK(REGION 값 그대로)이라 좌표·지오펜스·캐시 키·공유가 오늘과 같다.
  // 지역이 바뀌면 화면이 통째로 다시 마운트된다(lib/regionContext).
  const { pack, isPublic, regionName } = useRegion();
  // 위치 효과는 묶음 객체가 아니라 id · 중심 · 경계 값에 건다 — 재확인에서 장소 수만 바뀌어도 위치를 다시 묻고 안내 토스트를
  // 다시 띄우지 않게(lib/regionContext useRegionGeo).
  const geo = useRegionGeo();
  const COURSE_CACHE_KEY = regionCacheKey(COURSE_CACHE_BASE_KEY, pack.id);

  // 공유 딥링크(?s=) 감지 — 있으면 '공유 모드'(읽기 전용, 순서 피커/종류 필터 숨김, 새 추천 호출 없음).
  // parseShareParam 은 깨진 조각을 걸러내므로, s 가 있어도 유효한 정류지가 하나도 없으면 일반 모드로 처리.
  const shareParam = searchParams.get("s");
  const parsed = useMemo(() => parseShareParam(shareParam), [shareParam]);
  const parsedShare = parsed.stops;
  // 공유 후 경과 분 — 링크에 실린 공유 시각으로 계산(옛 포맷/미상은 0 취급). 도착 오프셋 보정과
  // 배너의 '{n}분 전 공유됨' 표기에 쓴다(오래된 링크가 방금 계산된 것처럼 보이는 왜곡 방지).
  const sharedElapsedMin = useMemo(() => {
    if (parsed.sharedAtMin == null) return 0;
    return Math.max(0, Math.floor(Date.now() / 60_000) - parsed.sharedAtMin);
  }, [parsed.sharedAtMin]);
  const isShareMode = parsedShare.length > 0;

  const [userId, setUserId] = useState<string | null>(null);
  const [coords, setCoords] = useState<{ lat: number; lng: number }>({
    lat: pack.center.lat,
    lng: pack.center.lng,
  });
  const [selectedTypes, setSelectedTypes] = useState<string[]>([]);
  // 순서 지정 피커 상태 — 1개 이상이면 '순서 모드'(fetchCourse 가 body.sequence 를 보낸다).
  const [sequence, setSequence] = useState<SequenceItem[]>([]);
  const [stops, setStops] = useState<CourseStop[]>([]);
  const [slotOutcomes, setSlotOutcomes] = useState<SlotOutcome[]>([]);
  // 자리 고정. 키는 '자리'가 아니라 **피커 칸의 uid** 다 — 칩을 끌어 순서를 바꾸면 고정도 함께
  // 따라와야 하기 때문이다(자리 번호로 잡아 두면 카페를 3번으로 옮겨도 고정은 2번에 남는다).
  // 자동 모드에는 uid 가 없으므로 자리 번호로 만든 키를 쓴다(slotKey 참조).
  const [pins, setPins] = useState<Record<string, string>>({});
  // **이 응답을 만든 요청의** 자리 키. 화면의 행은 이 배열로 자리를 찾는다.
  //
  // slotKeys 는 sequence 에서 즉시 파생되는데 stops/slotOutcomes 는 500ms 디바운스 + 왕복
  // 뒤에야 갱신된다. 그 사이 결과 영역은 아직 클릭 가능해서(loading 이 false 다), 낡은 행이
  // **새 키 배열**을 들고 있었다 — 칩을 끌어 순서를 바꾼 직후 📌 를 누르면 핀이 엉뚱한
  // 자리에 꽂히고(서버는 핀 분기가 종류 분기보다 앞이라 카페 자리에 식당을 넣는다),
  // 칩을 지운 직후에는 키가 없어 버튼이 활성인 채 아무 일도 일어나지 않았다.
  const [renderedSlotKeys, setRenderedSlotKeys] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [needsAuth, setNeedsAuth] = useState(false);
  // '코스 직접 짜기'(P13) — 정류지가 먼저, 순서·종류를 고르는 판은 이 버튼 뒤(처음에는 닫혀 있다).
  const [builderOpen, setBuilderOpen] = useState(false);
  // 결과 뷰: 'cards'(정보 행 목록, 기본) | 'gantt'(시간축 간트차트)
  const [viewMode, setViewMode] = useState<"cards" | "gantt">("cards");
  // 최초 로드 완료 여부 — 전면 스켈레톤은 '첫 로드'에만 쓴다. 이후 재조회(칩 탭·드래그·위치 갱신)는
  // 페이지를 유지한 채 결과 영역만 흐리게(인라인 갱신) 표시한다. 전면 교체하면 순서 피커가
  // 언마운트되어 드래그가 끊기고(폼-리셋 감각), 지도도 매번 재초기화되어 깜빡인다.
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);

  // 데모 '가정 시각' 프리셋 — /main·/waiting 과 localStorage 한 키로 공유하고 이벤트로 동기화한다.
  // 초기값은 'now'(SSR/정적 export 안전) → 마운트 후 저장값으로 맞춘다.
  const [assumedPreset, setAssumedPreset] = useState<string>("now");
  useEffect(() => {
    setAssumedPreset(getStoredAssumedPreset());
    const sync = () => setAssumedPreset(getStoredAssumedPreset());
    window.addEventListener(ASSUMED_TIME_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(ASSUMED_TIME_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  // 공유 모드 전용 상태 — facilities 조회로 복원한 정류지(이름/좌표는 조회 시점 최신, 오프셋/혼잡은
  // 공유 시점 스냅샷). sharedLoading 초기값은 공유 모드일 때만 true 로 시작해 첫 프레임 빈 상태 깜빡임을 막는다.
  const [sharedStops, setSharedStops] = useState<CourseStop[]>([]);
  const [sharedLoading, setSharedLoading] = useState<boolean>(() => isShareMode);
  const [sharedError, setSharedError] = useState<string | null>(null);

  // 1) 세션(사용자 ID) — SessionBootstrap 익명 세션이 잡히면 실제 per-device id.
  //    주의: 첫 진입 시 로컬 세션이 아직 없어도 익명 로그인(레이아웃 SessionBootstrap)이 '진행 중'일 수
  //    있다. 이때 곧바로 MOCK_VISITOR_ID 로 fetch 를 쏘면 토큰 없는 요청이 401 → '로그인 필요' 화면이
  //    잠깐 떴다가 사라지는 플래시가 생긴다. 그래서 데모 폴백은 유예(2.5초) 후 '그때도 세션이 없을 때만'
  //    적용한다(setUserId 함수형 갱신으로 실제 id 가 이미 잡혔으면 덮어쓰지 않음).
  useEffect(() => {
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
    const armFallback = () => {
      fallbackTimer = setTimeout(() => {
        setUserId((prev) => prev ?? MOCK_VISITOR_ID);
      }, 2500);
    };

    supabase.auth
      .getSession()
      .then(({ data: { session } }) => {
        if (session?.user) setUserId(session.user.id);
        else armFallback();
      })
      .catch(() => {
        // 인증 서버 미도달 등 — 동일하게 유예 후 데모 방문자 폴백.
        armFallback();
      });

    // 익명 세션이 뒤늦게 부트스트랩되면 실제 id 로 승격 → fetchCourse 재실행. body user_id 와 첨부 토큰이
    // 같은 세션에서 나오므로 백엔드 IDOR 가드(req.user_id == JWT sub)와 정합하게 유지된다.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) setUserId(session.user.id);
    });
    return () => {
      if (fallbackTimer) clearTimeout(fallbackTimer);
      subscription?.unsubscribe?.();
    };
  }, []);

  // 2) 위치 — 브라우저 Geolocation, 서비스 지역 밖이면 지역 중심으로 모킹(explore/recommend 와 동일).
  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        let { latitude: lat, longitude: lng } = pos.coords;
        if (!isWithinBounds(geo.bounds, lat, lng)) {
          lat = geo.center.lat;
          lng = geo.center.lng;
        }
        setCoords({ lat, lng });
      },
      () => {
        // 권한 거부/실패 → 지역 중심 기본값 유지 + 조용히 안내(무음 폴백 방지).
        toast.info(isPublic ? t("map.locationFallback") : t("region.locationFallback", { region: regionName }));
      }
    );
  }, [t, geo, isPublic, regionName]);

  // 3) 코스 조회 — sequence(순서 모드)가 있으면 body.sequence, 없으면 selectedTypes(자동 모드,
  //    종류 필터만 지정)를 보낸다. 두 모드는 서로 배타적(간섭 방지, OrderPicker 주석 참조).
  //    공유 모드에서는 새 추천을 호출하지 않는다(읽기 전용) — isShareMode 가드.
  // 요청 세대 카운터 — 겹쳐 나간 요청의 '구세대 응답'이 늦게 도착해 최신 화면을 덮어쓰지 않게 한다
  // (디바운스가 대부분 막지만, 초기 로드 직후나 500ms 를 넘는 네트워크 지연에서는 여전히 겹칠 수 있다).
  const fetchGenRef = useRef(0);
  // 한 번이라도 요청을 **실제로 내보냈는가**(응답 도착 여부도, 타이머가 돌았는지도 아니다).
  // fetchCourse 의 가드를 통과한 뒤에 켠다 — 아래 디바운스 주석 참조.
  const dispatchedRef = useRef(false);

  // 고정을 붙들어 두는 키. 순서 모드에서는 피커 칸의 uid 다 — 칩을 끌어 순서를 바꾸면 고정도
  // 함께 따라와야 하기 때문이다(자리 번호로 잡으면 카페를 3번으로 옮겨도 고정은 2번에 남는다).
  // 자동 모드에는 uid 가 없으므로 자리 번호로 만든 키를 쓴다.
  const slotKeys = useMemo(
    () => (sequence.length > 0 ? sequence.map((item) => item.uid) : ["auto-0", "auto-1", "auto-2"]),
    [sequence],
  );

  // 화면에 붙어 있는 자리 키가 **지금의 입력과 아직 같은가.**
  // 다르면 지금 보이는 행들은 이미 지나간 계획의 것이다 — 사용자가 순서를 바꿨는데 새 계획이
  // 아직 안 온 창(디바운스 500ms + 왕복)이 실제로 존재한다. 그 창에서 옛 행의 '여기로 바꾸기' 를
  // 누르면 pins 에 옛 키로 꽂히고, 요청을 만들 때 `slotKeys.indexOf(옛 키)` 가 -1 이라
  // **조용히 걸러져 아무 일도 일어나지 않는다.** 아래에서 그 창 동안 조작 자체를 내린다.
  const slotsStale = useMemo(
    () => slotKeysStale(renderedSlotKeys, slotKeys),
    [renderedSlotKeys, slotKeys],
  );

  const prevPlanRef = useRef<{ planId: string; ids: string[] } | null>(null);
  // 사용자가 조건을 바꿔서 나간 재조회인가. 위치 갱신·세션 승격 같은 배경 재조회에는 토스트를
  // 띄우지 않는다 — 사용자가 아무것도 안 했는데 "다시 짰어요" 라고 말하면 그것도 거짓말이다.
  const userReplanRef = useRef(false);

  // 스테일-우선: 화면에 같은 조건의 계획이 이미 있으면(캐시 또는 직전 성공) 이후 조회는 조용히
  // 돌고, 실패해도 에러 화면으로 갈아치우지 않는다(/waiting hasRenderedResultsRef 패턴 미러).
  // preset(가정 시각)이나 서명(컨텍스트·순서·필터·고정)이 바뀐 조회는 종전 로더/인라인 dimmed 그대로다.
  const hasRenderedResultsRef = useRef(false);
  const renderedPresetRef = useRef<string | null>(null);
  const renderedSignatureRef = useRef<string | null>(null);

  // 마운트 시 캐시 하이드레이션 — 아래 디바운스 fetch 이펙트보다 먼저 선언되어 먼저 실행된다.
  // 공유 링크(?s=) 복원 경로는 캐시를 쓰지 않는다 — 공유받은 코스는 내 마지막 계획이 아니고,
  // 캐시를 얹으면 읽기 전용 화면에 다른 계획이 섞인다.
  useEffect(() => {
    if (isShareMode) return;
    try {
      const raw = window.localStorage.getItem(COURSE_CACHE_KEY);
      if (!raw) return;
      const cached = JSON.parse(raw) as {
        stops?: CourseStop[];
        slotOutcomes?: SlotOutcome[];
        renderedSlotKeys?: string[];
        planId?: string;
        savedAt?: number;
        preset?: string;
        contextSignature?: string;
      };
      if (!Array.isArray(cached.stops) || cached.stops.length === 0) return;
      if (typeof cached.savedAt !== "number" || Date.now() - cached.savedAt > COURSE_CACHE_MAX_AGE_MS) return;
      if ((cached.preset ?? "now") !== getStoredAssumedPreset()) return; // 다른 가정 시각의 계획은 안 보여준다
      // 마운트 시점 입력(순서·필터·고정 전부 초기값 = 비어 있음)과 같은 조건에서 만든 계획만
      // 되살린다 — 핀·순서 재계획으로 덮인 캐시는 서명이 달라 여기서 걸러진다(평소 로딩 경로).
      if (cached.contextSignature !== coursePlanSignature([], [], [])) return;
      hasRenderedResultsRef.current = true;
      renderedPresetRef.current = cached.preset ?? "now";
      renderedSignatureRef.current = cached.contextSignature;
      // 재계획 토스트의 비교 기준도 캐시 계획으로 맞춘다 — 백그라운드 갱신 전에 사용자가 핀을
      // 꽂으면, 방금 보고 있던 계획 대비 무엇이 달라졌는지 정직하게 말할 수 있다.
      prevPlanRef.current = { planId: cached.planId ?? "", ids: cached.stops.map((s) => s.facility.id) };
      setStops(cached.stops);
      setSlotOutcomes(Array.isArray(cached.slotOutcomes) ? cached.slotOutcomes : []);
      setRenderedSlotKeys(Array.isArray(cached.renderedSlotKeys) ? cached.renderedSlotKeys : []);
      setLoading(false); // 이후 fetchCourse 가 백그라운드로 갱신
      setHasLoadedOnce(true); // 전면 스켈레톤 게이트 해제 — 캐시 계획을 즉시 그린다
    } catch { /* 캐시 손상·저장소 차단 — 평소 로딩 경로 그대로 */ }
    // 마운트 1회 — isShareMode 는 첫 렌더에 확정된다(?s= 는 마운트 후 바뀌지 않는다).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** 재조회 결과가 실제로 무엇이 달라졌는지 말한다.
   *
   * 지금까지 재조회의 유일한 신호는 결과 영역의 opacity-50 하나였다. 순서를 바꿨는데 같은 답이
   * 돌아오면 픽셀이 한 개도 안 바뀌어 '호출조차 안 나갔다' 로 읽혔다 — 사용자가 말한
   * "아무것도 안 바뀐다" 의 절반은 결과가 아니라 이 침묵에서 왔다.
   *
   * 다만 '바뀌었다' 고 말하고 싶은 유혹은 서버가 준 planId 로 막는다. 같으면 같다고 말한다. */
  const announceReplan = useCallback((planId: string, nextStops: CourseStop[]) => {
    const next = { planId, ids: nextStops.map((stop) => stop.facility.id) };
    const prev = prevPlanRef.current;
    prevPlanRef.current = next;
    if (!userReplanRef.current) return;
    userReplanRef.current = false;
    // 무엇이 달라졌는지 고르는 일은 lib/coursePlanDiff 가 한다(순수 판정이라 테스트로 잠긴다).
    // 여기서 직접 세던 시절, '추가' 만 세고 '제거' 를 빠뜨려 정류지가 사라진 재계획을
    // "같은 곳들을 순서만 바꿔 다시 계산했어요" 라고 말했다.
    const message = describeReplan(prev, next);
    if (!message) return;
    // 같은 id 를 재사용해 드래그 연타로 토스트가 쌓이지 않게 한다.
    toast(t(message.key, message.vars), { id: "course-replan" });
  }, [t]);

  const fetchCourse = useCallback(async () => {
    if (!userId || isShareMode) return;
    // **여기서** 켠다. 타이머 콜백에서 켜면 userId 가 아직 없어 곧바로 return 하는 호출에도
    // 켜져, 정작 첫 요청이 500ms 늦게 나갔다(세션 없는 첫 방문자는 2500+500ms). 콜드
    // 스타트가 얹히는 그 첫 왕복 앞에 붙는 순수 지연이었다.
    dispatchedRef.current = true;
    const gen = ++fetchGenRef.current;
    // 고정은 서버에 '자리 번호 → 시설' 로 보낸다. 화면이 uid 로 들고 있는 이유는 위 pins 주석 참조.
    // (캐시 서명에도 그대로 들어가므로 로더 판정보다 먼저 만든다 — 요청 내용은 종전과 동일.)
    const pinList = Object.entries(pins)
      .map(([key, facilityId]) => ({ order: slotKeys.indexOf(key) + 1, facilityId }))
      .filter((p) => p.order > 0);
    // 이 요청을 만든 입력의 서명 — 성공 시 계획과 함께 캐시에 저장해 다음 마운트의 하이드레이션 대조에 쓴다.
    const signature = coursePlanSignature(
      sequence.map((s) => s.type),
      sequence.length > 0 ? [] : selectedTypes,
      pinList,
    );
    // 화면에 같은 조건(가정 시각 + 서명)의 계획이 이미 있으면 조용한 새로고침 — 로더(dimmed 포함)를
    // 생략하고, 실패해도 보이는 계획을 유지한다(스테일-우선). 위치 갱신·세션 승격 같은 배경 재조회가
    // 여기에 해당하고, 사용자가 조건을 바꾼 재조회(핀·순서·필터)는 서명이 달라져 종전 dimmed 갱신 그대로다.
    const silentRefresh =
      hasRenderedResultsRef.current &&
      renderedPresetRef.current === assumedPreset &&
      renderedSignatureRef.current === signature;
    if (!silentRefresh) setLoading(true);
    setError(null);
    setNeedsAuth(false);
    try {
      const body: Record<string, unknown> = {
        userId,
        userLat: coords.lat,
        userLng: coords.lng,
        context: loadTravelContext(),
      };
      if (sequence.length > 0) {
        body.sequence = sequence.map((s) => s.type);
      } else if (selectedTypes.length > 0) {
        body.types = selectedTypes;
      }
      if (pinList.length > 0) body.pins = pinList;
      // 데모 '가정 시각' — 있으면 백엔드가 이 시각을 코스의 기준 '지금'으로 삼아 정류지별 도착
      // 시각·도착시점 혼잡·영업여부를 계산한다. 'now'(null)면 보내지 않아 기존 동작 그대로다.
      const assumedAt = assumedAtIsoForPreset(assumedPreset);
      if (assumedAt) body.assumedAt = assumedAt;
      // 타임아웃을 명시한다(기본 10초 대신 60초). 라이브 실측(2026-09-21 Render 로그): 콜드 캐시
      // (주차·축제·availability) 첫 코스 생성이 43초 걸려 서버는 성공했는데 클라 20초 타임아웃이
      // 먼저 끊었다 — 프리미엄 로딩 화면이 대기를 덮으므로 60초로 여유를 준다. 웜 캐시면 수 초.
      // 코스 추천은 정류지마다 후보를 재평가하는
      // 멀티스톱 계산이라 단일 추천보다 본질적으로 무겁고, 백엔드 시설 캐시가 식은 첫 요청은
      // 여기에 더해 전체 시설을 다시 읽는다. 기본값 10초는 그 정상 범위와 너무 가까워,
      // 조금만 느려도 '분산 코스 전체 실패'로 보였다(2026-08-27 실측: 서버 ~10초 → 100% 실패).
      // 서버 쪽 병목은 availability_service 조회 분할로 별도 수정했고(~1초), 이 값은 그 위의 여유분이다.
      // /plan 은 정류지 + 자리별 결과 + planId 를 함께 준다. 구 API 는 이 경로를 모르므로
      // 404 면 기존 /recommend 로 내려간다 — Vercel(정적 export)과 Render 는 배포 시점이 다르고
      // 스테이징이 없어서, **새 화면이 먼저 뜨는 구간이 실제로 존재한다.** 그 구간에서 코스가
      // 통째로 실패하면 장애가 '갈 곳 없음' 으로 보인다(이 라우터가 가장 피하려는 종류의 거짓말).
      let plan: CoursePlan;
      // 유모차 조건을 모르는 옛 API(배포 시차)면 빼고 다시 묻는다 — 그때는 아래에서 같은 판정으로 정류지를 거른다
      // (lib/strollerSupport). 코스가 통째로 422 로 실패하지 않게.
      let strollerDropped = false;
      const postPlan = async <T,>(path: string): Promise<T> => {
        const result = await postWithTravelContext<T>(path, body, { timeoutMs: 60000 });
        strollerDropped = strollerDropped || result.strollerDropped;
        return result.data;
      };
      try {
        plan = await postPlan<CoursePlan>("/api/v1/courses/plan");
      } catch (planErr) {
        const planErrStatus = httpStatus(planErr);
        if (planErrStatus === 503 || planErrStatus === 429) {
          // 유휴 직후 첫 호출의 콜드 경로(JWKS 캐시·풀 연결) 일시 503 — 2초 뒤 딱 한 번 조용히
          // 재시도(스톰 아님). 여기서도 실패하면 기존 에러 상태(재시도 버튼)로 떨어진다.
          await new Promise((resolve) => setTimeout(resolve, 2000));
          plan = await postPlan<CoursePlan>("/api/v1/courses/plan");
        } else if (planErrStatus !== 404) {
          throw planErr;
        } else {
          const legacy = await postPlan<CourseStop[]>("/api/v1/courses/recommend");
          // planId 가 빈 문자열이면 '판정할 근거가 없다' 는 뜻이다 — 아래에서 토스트를 띄우지 않는다.
          plan = { stops: Array.isArray(legacy) ? legacy : [], slotOutcomes: [], planId: "" };
        }
      }
      if (gen !== fetchGenRef.current) return; // 이후 요청이 이미 나감 — 구세대 응답 폐기
      const servedStops = Array.isArray(plan?.stops) ? plan.stops : [];
      const servedOutcomes = Array.isArray(plan?.slotOutcomes) ? plan.slotOutcomes : [];
      const { stops: nextStops, outcomes: nextOutcomes } = strollerDropped
        ? keepStrollerFriendlyCourse(servedStops, servedOutcomes)
        : { stops: servedStops, outcomes: servedOutcomes };
      announceReplan(plan?.planId ?? "", nextStops);
      setStops(nextStops);
      setSlotOutcomes(nextOutcomes);
      // 결과와 **같은 배치로** 자리 키를 굳힌다(위 renderedSlotKeys 주석 참조).
      setRenderedSlotKeys(slotKeys);
      hasRenderedResultsRef.current = nextStops.length > 0;
      renderedPresetRef.current = assumedPreset;
      renderedSignatureRef.current = signature;
      // 성공 계획을 캐시에 남긴다 — 다음 방문은 즉시 그리고 백그라운드 갱신(스테일-우선).
      // 첫 로드·핀·순서 재계획 모두 이 경로라, 화면의 계획이 바뀔 때마다 캐시도 같은 계획으로 덮인다.
      // 빈 계획도 그대로 저장한다 — 낡은 코스가 다음 방문에 '아직 있는 것처럼' 되살아나지 않게
      // (하이드레이션이 stops 0개를 걸러 평소 로딩 경로로 간다).
      try {
        window.localStorage.setItem(
          COURSE_CACHE_KEY,
          JSON.stringify({
            stops: nextStops,
            slotOutcomes: nextOutcomes,
            renderedSlotKeys: slotKeys,
            planId: plan?.planId ?? "",
            savedAt: Date.now(),
            preset: assumedPreset,
            contextSignature: signature,
          }),
        );
      } catch { /* 저장소 차단/용량 — 캐시 없이도 동작 동일 */ }
    } catch (err) {
      if (gen !== fetchGenRef.current) return;
      console.warn("코스 추천 호출 실패:", err);
      // 조용한 새로고침 실패 — 화면의 계획(캐시 또는 직전 성공)을 에러로 갈아치우지 않는다.
      // 다음 재조회가 언제든 다시 시도한다(스테일-우선의 핵심 계약, /waiting 과 동일).
      if (silentRefresh) return;
      hasRenderedResultsRef.current = false; // 아래에서 결과를 비운다 — 다음 조회는 조용하면 안 된다
      setStops([]);
      // 실패는 '자리를 못 채웠다' 와 다르다. 낡은 사유를 남겨 두면 장애를 조건 문제로 읽게 된다.
      setSlotOutcomes([]);
      // 401(인증 필요)은 서버 장애가 아니다 → 성공할 수 없는 '다시 시도' 대신 정직한 안내.
      if (isAuthError(err)) {
        setNeedsAuth(true);
      } else {
        setError(t("course.fetchError"));
      }
    } finally {
      if (gen === fetchGenRef.current) {
        setLoading(false);
        setHasLoadedOnce(true);
      }
    }
  }, [userId, coords.lat, coords.lng, selectedTypes, sequence, pins, slotKeys, isShareMode, announceReplan, t, assumedPreset, COURSE_CACHE_KEY]);

  // 재조회 디바운스 — framer-motion onReorder 는 '드래그 도중' 순서가 바뀔 때마다 연속 발화하고,
  // 종류 칩도 연타로 담는다. 변경마다 즉시 fetch 하면 그때마다 리렌더/로딩이 끼어들어 드래그가 끊기므로
  // 마지막 변경 후 500ms 에 한 번만 호출한다(실제 첫 요청은 지연 없이 즉시).
  useEffect(() => {
    // 지연 판정을 '완료' 가 아니라 **'이미 한 번 발사했는가'** 로 한다(발사 = fetchCourse 의
    // 가드를 통과해 실제 요청이 나갔다는 뜻. 타이머가 돌기만 한 것은 발사가 아니다).
    // hasLoadedOnce 는 응답이 와야 true 가 되는데, 그 전에 geolocation 이 풀리면 coords 가
    // 바뀌어 이펙트가 다시 돌고 그때도 delay 0 이라 **두 번째 요청이 곧바로 나갔다.**
    // 첫 응답은 fetchGenRef 로 버려지지만 서버는 이미 다 계산한 뒤다(취소 수단이 없다) —
    // 위치를 허용한 사용자의 모든 첫 진입에서 단일 워커가 코스를 두 벌 돌렸다.
    const delay = dispatchedRef.current ? 500 : 0;
    const timer = setTimeout(() => { fetchCourse(); }, delay);
    return () => clearTimeout(timer);
    // deps 는 fetchCourse 하나다. 지연 시간은 이제 ref 로 판단하므로(렌더 값이 아니다)
    // 억제할 exhaustive-deps 경고가 없다 — 예전에는 hasLoadedOnce 를 읽느라 필요했다.
  }, [fetchCourse]);

  // 빈 코스가 '설정한 여행 시간 안에 들르기 어려워요' 일 때의 한 번 누르기 — 여행 시간을 한 단계 넓혀 저장하고
  // 곧바로 다시 짠다(조언 문장만 남기고 /setup 으로 돌려보내던 막다른 길, 10-09 감사). 서명에 조건이 들어가므로
  // 조용한 새로고침이 아니라 보통 로딩으로 다시 짠다.
  const widenTimeAndReplan = useCallback(() => {
    const next = widenTimeBudget(loadTravelContext());
    if (!next) return;
    saveTravelContext(next);
    void fetchCourse();
  }, [fetchCourse]);

  // 3b) 공유 모드 정류지 복원 — anon RLS(createPublicClient)로 facilities 를 id in (...) 조회해
  //     이름/좌표는 조회 시점 최신값으로, 도착 오프셋/혼잡은 공유 시점 스냅샷(parsedShare) 그대로 채운다.
  //     spotScore/reason 은 URL 에 싣지 않는 값이라 정직하게 비워두고, StopRow 가 readOnly 일 때 숨긴다.
  const fetchSharedStops = useCallback(async () => {
    if (parsedShare.length === 0) {
      setSharedStops([]);
      setSharedLoading(false);
      return;
    }
    // 공유 링크는 경주 코스만 만든다 — Supabase 직접 읽기가 꺼진 지역(내부 검증 지역)에서는 읽지 않고, 링크의 장소를
    // 찾지 못했을 때와 같은 빈 코스 경로로 간다.
    if (!pack.features.supabaseFallback) {
      setSharedStops([]);
      setSharedLoading(false);
      return;
    }
    setSharedLoading(true);
    setSharedError(null);
    try {
      const ids = parsedShare.map((p) => p.id);
      const { data, error: qError } = await supabase
        .from("facilities")
        .select("id, name, type, latitude, longitude")
        .eq("is_active", true) // 폐업·숨긴 장소는 뺀다
        .in("id", ids);
      if (qError) throw qError;
      const byId = new Map<string, any>((data || []).map((f: any): [string, any] => [f.id, f]));
      const rebuilt: CourseStop[] = parsedShare
        .map((p): CourseStop | null => {
          const f = byId.get(p.id);
          if (!f) return null;
          return {
            order: 0, // 필터링 뒤 일괄 재부여(중간 시설이 삭제돼도 1,2,3… 연속 순번 유지)
            facility: {
              id: f.id,
              name: f.name,
              type: f.type,
              latitude: f.latitude,
              longitude: f.longitude,
            },
            // 도착 오프셋은 공유 후 경과 시간만큼 보정한다 — 2시간 지난 링크의 '12분 뒤'가
            // 현재 시각 기준 절대시각으로 재계산되어 방금 계산된 것처럼 보이는 왜곡 방지.
            // 이미 지난 정류지는 0 으로 클램프(배너의 '{n}분 전 공유됨' 표기가 맥락을 준다).
            arrivalOffsetMin: Math.max(0, p.offsetMin - sharedElapsedMin),
            predictedCongestion: p.congestion,
            spotScore: 0,
            reason: "",
          };
        })
        .filter((x): x is CourseStop => x !== null)
        .map((s, i) => ({ ...s, order: i + 1 }));
      setSharedStops(rebuilt);
    } catch (err) {
      console.warn("공유 코스 복원 실패:", err);
      setSharedStops([]);
      setSharedError(t("course.sharedError"));
    } finally {
      setSharedLoading(false);
      // 주의: 여기서 hasLoadedOnce 를 올리면 안 된다. 공유 모드에서는 일반 모드 loading 이
      // 초기값 true 로 잔존하므로(fetchCourse 가 isShareMode 가드로 early-return), 배너 CTA 로
      // /course 전환 시 스켈레톤 게이트(activeLoading && !hasLoadedOnce)가 뚫려 흐린
      // EmptyState('결과 없음')가 첫 조회 동안 오표시된다. hasLoadedOnce 는 일반 모드
      // fetchCourse 완료에서만 올린다(공유 모드 재조회는 어차피 전면 스켈레톤이 종전 동작).
    }
  }, [parsedShare, sharedElapsedMin, t, pack.features.supabaseFallback]);

  useEffect(() => {
    if (!isShareMode) return;
    fetchSharedStops();
  }, [isShareMode, fetchSharedStops]);

  // 3c) 공유 유입 계측 — 공유 링크(?s=)로 들어온 방문을 무인증 이벤트로 1회 기록한다.
  //     fire-and-forget: 실패해도 페이지 동작에 영향 없음(사용자에게 에러 노출 안 함).
  //     내부 검증 지역을 보는 동안은 보내지 않는다 — lib/analytics.track 과 같은 규칙(무인증 엔드포인트라 서버가 못 거른다).
  useEffect(() => {
    if (searchParams.get("s") && isPublicRegion(getActiveRegion())) {
      apiClient
        .post("/api/v1/events/track", { event: "course_share_visit", props: { ref: "share" } })
        .catch(() => { /* 계측 실패는 조용히 무시 */ });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleType = (id: string) => {
    markUserReplan();
    setSelectedTypes((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const markUserReplan = () => {
    userReplanRef.current = true;
  };

  /** 같은 가게가 다른 자리에 고정돼 있으면 그 자리를 비운다.
   *
   * 서버는 한 가게가 두 자리에 고정되면 **두 자리를 모두** 죽인다(그 자리의 후보에서 서로를
   * 빼내기 때문이다). 화면이 그 입력을 만들 수 있으면 안 된다 — 고정은 '옮기는' 것이지
   * '겹치는' 것이 아니다. */
  const withoutDuplicate = (pins: Record<string, string>, key: string, facilityId: string) => {
    const next: Record<string, string> = {};
    for (const [k, v] of Object.entries(pins)) {
      if (k !== key && v === facilityId) continue; // 다른 자리의 같은 가게는 놓아 준다
      next[k] = v;
    }
    next[key] = facilityId;
    return next;
  };

  /** 자리 번호로 고정을 푼다(고정이 실패해 StopRow 가 사라진 자리에서 쓴다). */
  const unpinSlot = (slotIdx: number) => {
    const key = renderedSlotKeys[slotIdx];
    if (!key) return;
    markUserReplan();
    setPins((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  /** 이 자리를 고정하거나 푼다. */
  const togglePin = (slotIdx: number, facilityId: string) => {
    const key = renderedSlotKeys[slotIdx];
    if (!key) return;
    markUserReplan();
    setPins((prev) => {
      if (prev[key] === facilityId) {
        const next = { ...prev };
        delete next[key];
        return next;
      }
      return withoutDuplicate(prev, key, facilityId);
    });
  };

  /** 대안으로 갈아끼우기 = **그 자리에 고정을 꽂고 다시 짜는 것**이다.
   *
   * 화면에서 카드만 바꿔치기하면 뒤 정류지의 도착 시각·예상 혼잡이 낡은 값이 된다. 출발점과
   * 출발 시각이 달라졌는데 숫자를 그대로 두면 그 순간 화면이 거짓말을 시작한다. */
  const swapTo = (slotIdx: number, facilityId: string) => {
    const key = renderedSlotKeys[slotIdx];
    if (!key) return;
    markUserReplan();
    setPins((prev) => withoutDuplicate(prev, key, facilityId));
  };

  const addToSequence = (type: string) => {
    markUserReplan();
    setSequence((prev) => {
      if (prev.length >= MAX_SEQUENCE) return prev;
      const uid = `${type}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      return [...prev, { uid, type }];
    });
  };
  const removeFromSequence = (uid: string) => {
    markUserReplan();
    setSequence((prev) => prev.filter((s) => s.uid !== uid));
    // 칸이 사라지면 그 칸의 고정도 같이 사라진다. (요청을 만들 때 모르는 키는 어차피 걸러지지만,
    // 상태에 남겨 두면 같은 uid 가 다시 생겼을 때 되살아난 것처럼 보인다.)
    setPins((prev) => {
      if (!(uid in prev)) return prev;
      const next = { ...prev };
      delete next[uid];
      return next;
    });
  };

  // 공유 모드 여부에 따라 렌더에 쓸 정류지/로딩/에러를 단일화 — 이하 JSX 는 이 값만 참조한다.
  const activeStops = isShareMode ? sharedStops : stops;
  const activeLoading = isShareMode ? sharedLoading : loading;
  const activeError = isShareMode ? sharedError : error;
  const lastStop = activeStops.length > 0 ? activeStops[activeStops.length - 1] : null;

  // 공유 링크 URL — 현재 코스(activeStops)가 있으면 정류지를 압축 인코딩해 ?s= 로 싣는다.
  // 없으면 undefined 를 넘겨 ShareButton 이 기존 동작(현재 페이지 URL)으로 폴백하게 둔다.
  // window 접근은 정적 export 프리렌더(SSR, window 없음) 안전을 위해 typeof 가드 필수.
  const shareUrl = useMemo(() => {
    // 혼잡 예측이 없는 정류지가 있어도 공유한다. 예전에는 하나라도 null 이면 undefined 를 돌려
    // ShareButton 이 맨 페이지 URL 로 폴백했는데, 버튼은 그대로 보이는 채 **코스가 빠진 링크**가
    // 조용히 공유됐다. 받는 사람은 자기 코스를 새로 받을 뿐이라 아무도 어긋난 줄 모른다.
    // 게다가 모델이 미학습이면(프로덕션 현재 상태 — /predict/model-info trained=false)
    // 모든 정류지가 null 이라 '가끔' 이 아니라 '항상' 그렇다.
    // 미상은 '-' 로 실어 보내고 받는 쪽이 혼잡 배지를 생략한다(courseShare.ts 포맷 주석 참조).
    if (typeof window === "undefined") return undefined;
    // 공유가 꺼진 지역(내부 검증 지역)은 링크를 만들지 않는다 — 받는 사람은 그 지역을 볼 수 없다(버튼도 감춘다).
    if (!pack.features.share) return undefined;
    // **공유받은 코스를 다시 공유할 때는 원본 링크를 그대로 넘긴다.**
    //
    // sharedStops 의 도착 오프셋은 경과 시간만큼 이미 깎여 있고(fetchSharedStops), 혼잡 수치는
    // 원래 도착 시각의 예측값 그대로다. 그걸 다시 인코딩하면 encodeStops 가 **새 공유 시각**을
    // 찍어서, 3시간 전 링크를 받은 사람이 재공유하면 다음 사람에게는 정류지가 전부 '지금 바로
    // 도착' 인 존재할 수 없는 일정이 간다. 게다가 새 시각 탓에 '{n}분 전 공유됨' 배너까지
    // 사라져 맥락을 주던 유일한 장치가 없어진다 — courseShare.ts 가 공유 시각을 싣는 이유가
    // 정확히 그 왜곡을 막으려는 것인데, 전달 경로가 그 왜곡을 만들고 있었다.
    if (isShareMode) return shareParam ? window.location.href : undefined;
    if (activeStops.length === 0) return undefined;
    const encoded = encodeStops(
      activeStops.map((s) => ({
        id: s.facility.id,
        offsetMin: s.arrivalOffsetMin,
        congestion: s.predictedCongestion,
      }))
    );
    return `${window.location.origin}/course?s=${encodeURIComponent(encoded)}&ref=share`;
  }, [activeStops, isShareMode, shareParam, pack.features.share]);

  // 도착 시각의 기준 — 가정 시간 코스는 그 시각부터, 공유 코스는 지금부터(오프셋을 공유 뒤 경과 분으로 이미 보정했다).
  const planAssumedIso = isShareMode ? null : assumedAtIsoForPreset(assumedPreset);
  const courseBaseMs = planAssumedIso ? Date.parse(planAssumedIso) : null;

  return (
    <CourseBaseContext.Provider value={courseBaseMs}>
    <main className="min-h-screen bg-hanji text-muk relative overflow-hidden">
      {/* 배경 노을·금빛 광원 — 지도가 자리를 채우므로 평소엔 가려지고, 지도 폴백(unavailable) 시에만 은은히 비친다. */}
      <div className="absolute top-[-20%] left-[-10%] w-[520px] h-[520px] rounded-full bg-sunset-1/10 blur-[120px] pointer-events-none" />
      <div className="absolute bottom-[-10%] right-[-10%] w-[520px] h-[520px] rounded-full bg-gold/10 blur-[120px] pointer-events-none" />

      {activeLoading && !hasLoadedOnce ? (
        <CourseSkeleton mode={isShareMode ? "shared" : "course"} />
      ) : (
        <div className="relative z-10 flex min-h-screen flex-col">
          {/* 지도 + 플로팅 버튼(뒤로/공유) — CourseMap 이 null 을 반환하면(키 부재 등) 이 블록은
              0 높이로 접혀 시트가 자연히 위로 붙는다(무해 폴백). */}
          <div className="relative shrink-0">
            <CourseMap stops={activeStops} userLocation={coords} />
            <Link
              href="/main"
              aria-label={t('course.backToMap')}
              className="toss-pressable absolute top-4 left-4 md:left-[var(--rail-gutter)] z-20 flex items-center justify-center w-11 h-11 rounded-full bg-white/90 backdrop-blur border border-line shadow-[0_2px_10px_rgba(43,35,32,0.15)] text-muk hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
            >
              <ArrowLeft size={18} />
            </Link>
            {pack.features.share && (
              <div className="absolute top-4 right-4 z-20">
                <ShareButton
                  title={t('course.title')}
                  text={t('common.shareCourse')}
                  url={shareUrl}
                  className="shadow-[0_2px_10px_rgba(43,35,32,0.15)]"
                />
              </div>
            )}
          </div>

          {/* 바텀시트 — 배민 배달 추적 화면 문법(그랩바 + rounded-t-3xl + -mt-6 겹침). */}
          <div className="relative -mt-6 flex-1 rounded-t-3xl bg-white shadow-[0_-8px_30px_rgba(43,35,32,0.12)] md:pl-[var(--rail-gutter)]">
            <div className="w-12 h-1.5 rounded-full bg-line mx-auto mt-3" aria-hidden />

            <div className="mx-auto w-full max-w-md md:max-w-2xl px-4 md:px-6 pt-4 pb-[calc(var(--tourist-nav-clearance)+env(safe-area-inset-bottom))] md:pb-10 space-y-5">
              {/* 공유 모드 배너 — '공유받은 코스' 명시 + 내 위치로 새 코스 받기(param 제거 라우팅). */}
              {isShareMode && <SharedBanner elapsedMin={sharedElapsedMin} />}

              {/* 헤더 블록(요약 스트립) — 브랜드 칩 → 큰 헤드라인 → 한 줄 설명 → 도착 ETA 골드 스탯 + 가정 시간.
                  상업 서비스의 여정 화면 문법대로 '몇 곳 · 언제 도착'을 한 덩어리로 묶어 시선의 출발점을 하나로 만든다.
                  정류지가 아직 없으면(로딩 직후 빈 결과/에러/인증 등) 기존 제목/설명으로 폴백. */}
              <section className="rounded-2xl border border-line/70 bg-hanji-deep/45 p-4 md:p-5 space-y-3">
                {/* 브랜드 칩 + 현재 시각 — 도착 예정시각(headlineEta)이 어느 시점 기준인지 명시(혼동 방지). */}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center w-fit px-2.5 py-1 rounded-full bg-gold/15 border border-gold/30 text-[11px] font-bold text-gold-deep">
                    {t('course.brand')}
                  </span>
                  <NowChip />
                </div>
                {/* 데스크톱은 제목 묶음과 스탯 줄을 한 줄에 — 머리가 낮아져 첫 화면에 스텝퍼·첫 정류지가 들어온다(P13). */}
                <div className="space-y-3 lg:flex lg:items-end lg:justify-between lg:gap-6 lg:space-y-0">
                {activeStops.length > 0 && lastStop ? (
                  <div className="space-y-1.5">
                    <h1 className="text-[22px] md:text-[28px] font-serif font-black text-muk leading-[1.15] tracking-tight">
                      {t('course.headline', { n: activeStops.length })}
                    </h1>
                    <p className="text-xs md:text-sm text-muk-soft leading-relaxed">
                      {t('course.subline')}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <h1 className="text-lg md:text-2xl font-serif font-black text-muk leading-tight tracking-tight">
                      {t('course.title')}
                    </h1>
                    <p className="text-xs md:text-sm text-muk-soft leading-relaxed">
                      {t('course.desc')}
                    </p>
                  </div>
                )}

                {/* 스탯 스트립 — 도착 ETA(골드 박스)와 가정 시간 컨트롤을 한 줄에 묶는다.
                    데모: 가정 시간 시뮬레이터 — 심야에도 낮 시각을 가정해 실제 코스를 보여준다(/main·/waiting 공유).
                    공유 모드는 읽기 전용이라 컨트롤을 노출하지 않는다(재조회 없음). */}
                {(!isShareMode || (activeStops.length > 0 && lastStop)) && (
                  <div className="flex flex-wrap items-center gap-2 pt-0.5 lg:shrink-0 lg:justify-end">
                    {activeStops.length > 0 && lastStop && (
                      <span className="inline-flex items-center gap-1.5 rounded-xl border border-gold/40 bg-gold/15 px-3 py-2 text-[13px] font-black text-gold-deep tabular-nums shadow-[0_2px_10px_rgba(193,154,62,0.16)]">
                        <span aria-hidden>🕒</span>
                        {t('course.headlineEta', { time: hhmm(lastStop.arrivalOffsetMin, courseBaseMs) })}
                      </span>
                    )}
                    {!isShareMode && (
                      <>
                        <label className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-line bg-white px-3 text-xs font-medium shadow-[0_2px_10px_rgba(43,35,32,0.06)] focus-within:ring-2 focus-within:ring-gold/60">
                          <span aria-hidden>🕒</span>
                          <span className="text-muk-soft">{t('timeSim.label')}</span>
                          <select
                            value={assumedPreset}
                            onChange={(e) => setStoredAssumedPreset(e.target.value)}
                            aria-label={t('timeSim.label')}
                            className="self-stretch cursor-pointer bg-transparent font-bold text-muk focus:outline-none"
                          >
                            {ASSUMED_TIME_PRESETS.map((p) => (
                              <option key={p.id} value={p.id}>{t(p.labelKey)}</option>
                            ))}
                          </select>
                        </label>
                        {assumedPreset !== "now" && (
                          <span className="inline-flex items-center rounded-full bg-gold/15 border border-gold/40 px-2.5 py-1 text-[11px] font-bold text-gold-deep">
                            {t('timeSim.badge', { label: t(ASSUMED_TIME_PRESETS.find((p) => p.id === assumedPreset)?.labelKey ?? 'timeSim.now') })}
                          </span>
                        )}
                      </>
                    )}
                  </div>
                )}
                </div>
              </section>

              {/* 가로 스텝퍼 — 정류지가 있을 때만 */}
              {activeStops.length > 0 && <CourseStepper stops={activeStops} />}

              {/* 고정을 비우는 마지막 탈출구.
                  '순서 초기화'(setPins({}))는 sequence 가 있을 때만 그려지므로, 자동 모드에서
                  고정을 걸어 두면 그것을 지울 경로가 화면에 하나도 없었다. 고정이 실패한
                  자리에는 해제 버튼이 붙지만(DroppedSlotRow), 그 자리조차 안 나오는 경우
                  (후보 0곳 등)를 위해 항상 닿을 수 있는 자리를 둔다. */}
              {!isShareMode && sequence.length === 0 && Object.keys(pins).length > 0 && (
                <button
                  type="button"
                  onClick={() => { markUserReplan(); setPins({}); }}
                  className="toss-pressable inline-flex min-h-11 items-center gap-1.5 self-start rounded-full border border-line bg-white px-4 text-xs font-bold text-muk-soft hover:border-gold/40 hover:text-gold-deep focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
                >
                  📌 {t('course.unpinAll')}
                </button>
              )}

              {/* 결과 — 공유 모드는 needsAuth 대상이 아니므로(새 추천 호출 자체가 없음) 그 앞단에서 갈린다.
                  인라인 갱신: 재조회 중에는 이전 결과를 유지한 채 흐리게만 표시(전면 스켈레톤 금지 —
                  순서 피커/지도가 언마운트되지 않아 드래그·조작이 끊기지 않는다). */}
              <div
                className={`transition-opacity duration-200 ${activeLoading ? "opacity-50 pointer-events-none" : ""}`}
                aria-busy={activeLoading}
              >
                {!isShareMode && needsAuth ? (
                  <AuthState />
                ) : activeError ? (
                  <ErrorState message={activeError} onRetry={isShareMode ? fetchSharedStops : fetchCourse} />
                ) : activeStops.length === 0 ? (
                  <EmptyState outcomes={isShareMode ? [] : slotOutcomes} onWidenTime={isShareMode ? undefined : widenTimeAndReplan} />
                ) : (
                  <div className="space-y-3">
                    <ViewToggle mode={viewMode} onChange={setViewMode} />
                    {viewMode === "gantt" ? (
                      <CourseGantt stops={activeStops} />
                    ) : (
                      <StopRows
                        stops={activeStops}
                        readOnly={isShareMode}
                        outcomes={isShareMode ? [] : slotOutcomes}
                        pins={pins}
                        slotKeys={renderedSlotKeys}
                        slotsStale={slotsStale}
                        onTogglePin={togglePin}
                        onSwap={swapTo}
                        onUnpin={unpinSlot}
                      />
                    )}
                  </div>
                )}
              </div>

              {/* 코스 직접 짜기(P13) — 정류지가 먼저 보이고, 순서·종류 고르기는 이 버튼 뒤에 있다.
                  공유 모드(읽기 전용)에서는 숨김(간섭 방지). 순서·종류는 이 화면 안에서만 살아 있어(새로 열면 비어 있다)
                  버튼 하나로 열고 닫는다 — 닫아도 고른 순서·종류는 그대로 요청에 실린다. */}
              {!isShareMode && (
                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={() => setBuilderOpen((v) => !v)}
                    aria-expanded={builderOpen}
                    aria-controls="course-builder"
                    className="toss-pressable inline-flex min-h-11 items-center gap-1.5 rounded-full border border-line bg-white px-4 text-[13px] font-bold text-muk hover:border-gold/45 hover:text-gold-deep focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
                  >
                    <span aria-hidden>🧭</span>
                    {t('course.builderToggle')}
                    <ChevronDown
                      size={14}
                      className={`transition-transform ${builderOpen ? "rotate-180" : ""}`}
                      aria-hidden
                    />
                  </button>
                  {builderOpen && (
                    <div id="course-builder">
                      <OrderPicker
                        sequence={sequence}
                        onAdd={addToSequence}
                        onRemove={removeFromSequence}
                        onReorder={(next) => { markUserReplan(); setSequence(next); }}
                        onReset={() => { markUserReplan(); setSequence([]); setPins({}); }}
                        selectedTypes={selectedTypes}
                        onToggleType={toggleType}
                      />
                    </div>
                  )}
                </div>
              )}

              <p className="border-t border-line pt-4 text-center text-[11px] leading-relaxed text-muk-soft">
                {t('course.dataAttribution')}
              </p>
            </div>
          </div>
        </div>
      )}
    </main>
    </CourseBaseContext.Provider>
  );
}

// Suspense 래핑 — useSearchParams(?s= 감지)는 클라이언트 전용 훅이라 정적 export(output:'export')
// 빌드에서 CSR bailout 을 피하려면 반드시 Suspense 경계 안에서 써야 한다(explore/recommend 페이지와 동일 관례).
// 폴백은 실제 레이아웃과 동일한 CourseSkeleton 을 재사용해 레이아웃 시프트를 없앤다.
export default function CoursePage() {
  return (
    <Suspense fallback={<CourseSkeleton mode="course" />}>
      <CourseContent />
    </Suspense>
  );
}

// 공유 모드 상단 배너 — '공유받은 코스'임과 표기 시각 기준을 명시하고, 자기 위치 기준 새 코스로
// 전환하는 CTA 를 준다. href="/course" 는 쿼리(?s=...) 없는 일반 모드 경로로 이동(Link, 클라이언트 라우팅).
function SharedBanner({ elapsedMin = 0 }: { elapsedMin?: number }) {
  const t = useT();
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border border-gold/30 bg-gold/10 px-3.5 py-3">
      <p className="text-[11px] font-semibold text-gold-deep leading-snug">
        {t('course.sharedBanner')}
        {/* 5분 이상 지난 링크는 경과 시간을 명시해 '방금 계산된 코스'로 오인하지 않게 한다. */}
        {elapsedMin >= 5 && <> · {t('course.sharedAgo', { min: elapsedMin })}</>}
      </p>
      <Link
        href="/course"
        className="toss-pressable shrink-0 inline-flex min-h-11 items-center px-3.5 rounded-full bg-white border border-gold/35 text-[11px] font-bold text-gold-deep hover:bg-gold/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
      >
        {t('course.sharedCta')}
      </Link>
    </div>
  );
}

// 가로 스텝퍼 — 정류지 순서를 한눈에 미리보기. '지금부터 갈 순서'이므로 완료 표시는 없고,
// 첫 정류지만 강조(gold 채움 + 굵은 라벨)하고 이후는 회색으로 낮춘다.
function CourseStepper({ stops }: { stops: CourseStop[] }) {
  const t = useT();
  const baseMs = useCourseBaseMs();
  return (
    <ol
      className="flex items-start w-full rounded-2xl border border-line/60 bg-white px-2 py-3.5 shadow-[0_1px_2px_rgba(43,35,32,0.04)]"
      aria-label={t('course.stepperAria')}
    >
      {stops.map((stop, idx) => {
        const isFirst = idx === 0;
        return (
          // 연결선을 가진 칸(둘째부터)만 늘어난다 — 첫 칸까지 flex-1 이면 첫 정류지 오른쪽에 연결선 없는 빈자리가 생겨
          // 간격이 한쪽으로 쏠렸다. 정류지 1개면 그 칸이 전체 폭을 차지하고 가운데 정렬.
          <li
            key={stop.facility.id}
            className={`flex items-start min-w-0 ${
              idx > 0 ? "flex-1" : stops.length === 1 ? "flex-1 justify-center" : "flex-none"
            }`}
          >
            {/* 연결선은 금빛으로 — 지도 위 점선 경로·번호 마커와 같은 강조색 하나로 통일한다. */}
            {idx > 0 && (
              <span
                className="h-[3px] rounded-full bg-gradient-to-r from-gold/20 via-gold/40 to-gold/20 flex-1 mt-[18px] mx-1"
                aria-hidden
              />
            )}
            <div className="flex flex-col items-center gap-1.5 w-[5.5rem] md:w-[7rem] shrink-0 min-w-0">
              <span
                className={`flex items-center justify-center w-10 h-10 rounded-full text-base shrink-0 transition-colors ${
                  isFirst
                    ? "bg-gradient-to-br from-gold to-gold-deep border-2 border-white text-white shadow-[0_2px_10px_rgba(193,154,62,0.45)]"
                    : "bg-hanji-deep border-2 border-gold/25 text-muk"
                }`}
                aria-hidden
              >
                {typeEmoji(stop.facility.type)}
              </span>
              {/* 이름은 두 줄까지 온전히(I58) — 예전에는 6글자에서 잘라 '경주대게닭강…' 처럼 어느 곳인지 알 수 없었다. */}
              <span
                className={`max-w-full text-center text-[12px] leading-tight break-words line-clamp-2 ${
                  isFirst ? "font-extrabold text-muk" : "font-semibold text-muk-soft"
                }`}
                title={stop.facility.name}
              >
                {stop.facility.name}
              </span>
              {/* 도착 시각(시계) — '+42분' 처럼 앞 정류지로부터의 분이 아니라 '12:59 도착'. */}
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums leading-none whitespace-nowrap ${
                  isFirst ? "bg-gold/15 text-gold-deep" : "bg-hanji-deep text-muk-soft"
                }`}
              >
                {t('course.stepperOffset', { time: hhmm(stop.arrivalOffsetMin, baseMs) })}
              </span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

// 순서 지정 피커 — 종류를 순서대로 눌러 담으면(sequence) 그 순서대로 코스를 배정한다(백엔드 body.sequence,
// 1번째 정류지=sequence[0] 종류 …). framer-motion Reorder 로 담긴 순서를 드래그 재정렬할 수 있다.
// sequence 가 1개 이상이면 '순서 모드'가 되어, 아래 기존 selectedTypes 멀티 필터(자동 모드용)는
// 렌더하지 않는다 — 두 입력이 동시에 보이면 어느 쪽이 적용되는지 헷갈리므로 간섭을 원천 차단.
function OrderPicker({
  sequence,
  onAdd,
  onRemove,
  onReorder,
  onReset,
  selectedTypes,
  onToggleType,
}: {
  sequence: SequenceItem[];
  onAdd: (type: string) => void;
  onRemove: (uid: string) => void;
  onReorder: (next: SequenceItem[]) => void;
  onReset: () => void;
  selectedTypes: string[];
  onToggleType: (id: string) => void;
}) {
  const t = useT();
  return (
    <section className="rounded-2xl border border-line/70 bg-hanji-deep/35 p-4 space-y-3">
      <div>
        <h2 className="text-[15px] font-bold text-muk leading-tight">{t('course.orderTitle')}</h2>
        <p className="text-[11px] text-muk-soft mt-1 leading-relaxed">{t('course.orderHint')}</p>
      </div>

      <div className="flex flex-wrap gap-2">
        {TYPE_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => onAdd(opt.id)}
            disabled={sequence.length >= MAX_SEQUENCE}
            aria-label={t('course.orderAddAria', { type: t(`category.${opt.id}`) })}
            className="toss-pressable inline-flex min-h-11 items-center gap-1.5 px-4 rounded-full text-[13px] font-bold border bg-white border-line text-muk-soft hover:border-gold/45 hover:bg-gold/5 hover:text-gold-deep disabled:opacity-40 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
          >
            <span aria-hidden>{opt.emoji}</span> {t(`category.${opt.id}`)}
          </button>
        ))}
      </div>

      {sequence.length > 0 && (
        <div className="space-y-2">
          {/* axis="x" 드래그는 줄바꿈(wrap)되면 순서 계산이 깨진다 → 한 줄 고정(nowrap).
              넘칠 때는 칩이 min-w-0 로 줄어들고 라벨만 truncate — 조상 main 이 overflow-hidden 이라
              가로 스크롤 복구 경로가 없으므로, 좁은 폰·긴 로케일(en 'Restaurant' 등)에서도
              ✕(제거) 버튼이 항상 화면 안에 남아야 한다.
              touch-none: 모바일에서 핀 터치가 페이지 세로 스크롤로 새지 않아야 드래그가 시작된다. */}
          <Reorder.Group
            axis="x"
            values={sequence}
            onReorder={onReorder}
            className="flex flex-nowrap gap-2"
          >
            {sequence.map((item, idx) => (
              <Reorder.Item
                key={item.uid}
                value={item}
                className="flex min-h-11 items-center gap-1.5 pl-3 pr-1.5 py-1.5 min-w-0 rounded-full bg-gold/15 border border-gold/40 text-gold-deep text-[13px] font-bold cursor-grab active:cursor-grabbing select-none touch-none shadow-[0_1px_4px_rgba(193,154,62,0.18)]"
              >
                <span className="tabular-nums shrink-0 text-gold-deep/70">{idx + 1}</span>
                <span className="truncate min-w-0">{typeEmoji(item.type)} {t(`category.${item.type}`)}</span>
                <button
                  type="button"
                  onClick={() => onRemove(item.uid)}
                  aria-label={t('course.orderRemoveAria', { type: t(`category.${item.type}`) })}
                  className="toss-pressable ml-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full hover:bg-gold/25 focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
                >
                  <X size={13} />
                </button>
              </Reorder.Item>
            ))}
          </Reorder.Group>
          <button
            type="button"
            onClick={onReset}
            className="toss-pressable inline-flex min-h-11 items-center rounded-full border border-line bg-white px-4 text-[11px] font-bold text-muk-soft hover:border-terracotta/40 hover:text-terracotta focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
          >
            {t('course.orderReset')}
          </button>
        </div>
      )}

      {/* 기존 종류 멀티 필터(자동 모드용) — 순서 모드(sequence 1개 이상)와 간섭하지 않도록
          sequence 가 비어있을 때만 렌더한다. 위 '순서대로 담기' 칩과 모양이 같아 중복으로 보이던
          문제(UX): 라벨로 두 그룹의 의도를 구분한다(위=순서 담기, 아래=종류만 선택·순서 자동). */}
      {sequence.length === 0 && (
        <div className="pt-3 mt-1 border-t border-line/70 space-y-2">
          {/* 종류만 고르면 순서는 서버가 짠다 — 위 '순서대로 담기' 와 모양이 같은 칩이라 제목으로 구분한다(I58). */}
          <div>
            <h2 className="text-[14px] font-bold text-muk leading-tight">{t('course.pickTitle')}</h2>
            <p className="text-[11px] font-semibold text-muk-soft leading-relaxed mt-0.5">{t('course.typeFilterLabel')}</p>
          </div>
          <div className="flex flex-wrap gap-2">
          {TYPE_OPTIONS.map((opt) => {
            const on = selectedTypes.includes(opt.id);
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onToggleType(opt.id)}
                aria-pressed={on}
                className={`toss-pressable inline-flex min-h-11 items-center gap-1.5 px-4 rounded-full text-[13px] font-bold border focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60 ${
                  on
                    ? "bg-gold/15 border-gold text-gold-deep shadow-[0_2px_10px_rgba(193,154,62,0.18)]"
                    : "bg-white border-line text-muk-soft hover:border-gold/45 hover:bg-gold/5 hover:text-gold-deep"
                }`}
              >
                <span aria-hidden>{opt.emoji}</span> {t(`category.${opt.id}`)}
              </button>
            );
          })}
          </div>
        </div>
      )}
    </section>
  );
}

// 카드(목록) ↔ 간트 뷰 전환 세그먼트 컨트롤.
function ViewToggle({ mode, onChange }: { mode: "cards" | "gantt"; onChange: (m: "cards" | "gantt") => void }) {
  const t = useT();
  const opts: { id: "cards" | "gantt"; label: string }[] = [
    { id: "cards", label: t("course.viewList") },
    { id: "gantt", label: t("course.viewGantt") },
  ];
  return (
    <div className="inline-flex items-center gap-1 p-1 rounded-full border border-line bg-white shadow-[0_1px_2px_rgba(43,35,32,0.04)]" role="tablist" aria-label={t("course.title")}>
      {opts.map((o) => {
        const on = mode === o.id;
        return (
          <button
            key={o.id}
            role="tab"
            aria-selected={on}
            onClick={() => onChange(o.id)}
            className={`toss-pressable inline-flex min-h-9 items-center px-4 rounded-full text-xs font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60 ${
              on ? "bg-gold text-white shadow-[0_2px_8px_rgba(193,154,62,0.3)]" : "text-muk-soft hover:bg-hanji-deep hover:text-muk"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

// 간트차트 — 시간축(지금~마지막 체류)에 각 정류지를 도착~다음 도착 구간의 가로 막대로 배치.
// 막대 색은 도착 시점 예측 혼잡도. 마지막 정류지는 기본 체류시간(DWELL_LAST)을 폭으로 준다.
// 데이터 한계: 정류지별 정확한 체류/출발 시각은 백엔드가 주지 않으므로 '도착 간격'을 구간으로 근사한다(정직 표기).
const DWELL_LAST_MIN = 45;
function CourseGantt({ stops }: { stops: CourseStop[] }) {
  const t = useT();
  const busyAt = useBusyThreshold();
  const { isPublic } = useRegion();
  const baseMs = useCourseBaseMs();
  const segments = stops.map((s, i) => {
    const start = Math.max(0, s.arrivalOffsetMin);
    const rawEnd = i < stops.length - 1 ? stops[i + 1].arrivalOffsetMin : s.arrivalOffsetMin + DWELL_LAST_MIN;
    return { s, start, end: Math.max(rawEnd, start + 10) }; // 최소 10분 폭 보장
  });
  const total = Math.max(...segments.map((x) => x.end), 30);

  // 시간 눈금 5개(균등) — 지금 기준 실제 시각(HH:MM)으로 표기.
  const ticks = Array.from({ length: 5 }, (_, i) => {
    const min = (total * i) / 4;
    // 가정 시간 코스는 첫 눈금도 그 시각('지금' 이 아니다).
    return { pct: (min / total) * 100, label: i === 0 && baseMs === null ? t("course.ganttNow") : hhmm(min, baseMs) };
  });

  return (
    <div className="bg-white rounded-2xl border border-line shadow-[0_2px_14px_rgba(43,35,32,0.06)] p-4 md:p-5 space-y-3">
      <p className="text-[11px] text-muk-soft font-medium">{t("course.ganttHint")}</p>

      {/* 시간 눈금(트랙 전체폭 기준) — 양끝 라벨은 넘치지 않게 정렬 보정. */}
      <div className="relative h-4">
        {ticks.map((tk, i) => (
          <span
            key={i}
            className={`absolute top-0 text-[10px] text-muk-soft/80 font-medium tabular-nums whitespace-nowrap ${
              i === 0 ? "" : i === ticks.length - 1 ? "-translate-x-full" : "-translate-x-1/2"
            }`}
            style={{ left: `${tk.pct}%` }}
          >
            {tk.label}
          </span>
        ))}
      </div>

      {/* 정류지 행 — 이름을 막대 위 '전체폭' 라벨로 올려 긴 이름 잘림을 해소(고정폭 칸 제거).
          그래도 넘치는 초장문은 truncate + title 툴팁으로 폴백. 막대는 아래 시간축에 정렬. */}
      <div className="space-y-3">
        {segments.map(({ s, start, end }) => {
          const est = stopEstimate(s);
          // 추정 막대는 같은 등급색이되 **점선 테두리** — 예측 막대(실선)와 섞여 보이지 않게.
          const cong = s.predictedCongestion != null
            ? stopCongestion(s.predictedCongestion, busyAt, isPublic, s.facility.zoneCrowd)
            : est
              ? { key: congestionKey(est.level, busyAt), cls: `${congestion(est.level, busyAt).cls} border-dashed` }
              : { key: 'moderate', cls: 'bg-hanji-deep border-line text-muk-soft' };
          const leftPct = (start / total) * 100;
          const widthPct = ((end - start) / total) * 100;
          return (
            <div key={s.facility.id} className="space-y-1">
              {/* 이름 라벨(전체폭) + 도착 시각 */}
              <div className="flex items-baseline justify-between gap-2">
                <span className="min-w-0 truncate text-[11px] font-bold text-muk" title={s.facility.name}>
                  {s.order}. {typeEmoji(s.facility.type)} {s.facility.name}
                </span>
                <span className="shrink-0 text-[10px] text-muk-soft tabular-nums">
                  🕒 {arrivalText(s.arrivalOffsetMin, t, baseMs)}
                </span>
              </div>
              {/* 시간축 트랙 + 막대 */}
              <div className="relative h-7 rounded-lg bg-hanji-deep/50 overflow-hidden">
                {/* 눈금 세로선(연하게) */}
                {ticks.map((tk, i) => (
                  <span key={i} className="absolute top-0 bottom-0 w-px bg-line/60" style={{ left: `${tk.pct}%` }} aria-hidden />
                ))}
                <div
                  className={`absolute top-1 bottom-1 rounded-md border flex items-center px-2 min-w-[2.5rem] ${cong.cls}`}
                  style={{ left: `${leftPct}%`, width: `calc(${widthPct}% - 2px)` }}
                  title={`${s.facility.name} · ${arrivalText(s.arrivalOffsetMin, t, baseMs)}`}
                >
                  <span className="text-[10px] font-bold tabular-nums truncate">
                    {/* 등급만(I58) — 지도·카드 어디에도 붐빔을 %로 말하지 않는다. */}
                    {s.predictedCongestion != null
                      ? t(`congestion.${cong.key}`)
                      : est
                        ? `${t('course.estimateShort')} ${t(`congestion.${cong.key}`)}`
                        : '—'}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* 범례 */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-[10px] text-muk-soft">
        {(["quiet", "relaxed", "moderate", "busy"] as const).map((k) => {
          const cls = { quiet: "bg-jade/15 border-jade/30", relaxed: "bg-jade/10 border-jade/25", moderate: "bg-gold/10 border-gold/25", busy: "bg-terracotta/10 border-terracotta/25" }[k];
          return (
            <span key={k} className="inline-flex items-center gap-1">
              <span className={`w-2.5 h-2.5 rounded-sm border ${cls}`} aria-hidden />
              {t(`congestion.${k}`)}
            </span>
          );
        })}
        {segments.some(({ s }) => s.predictedCongestion == null && stopEstimate(s)) && (
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-sm border border-dashed border-muk/40" aria-hidden />
            {t('map.estimateLegend')}
          </span>
        )}
      </div>
    </div>
  );
}

// 정보 행 목록 — 배민 배달 추적 화면의 '배달주소/요청사항' 행 문법(카드 박스가 아니라 플랫한
// 시트 위 행 + divide-y 구분선). 시트 좌우 패딩을 상쇄(-mx)해 구분선이 시트 폭 끝까지 이어지게 한다.
// readOnly(공유 모드): spotScore/reason 은 공유 URL 에 싣지 않아 정직하게 알 수 없는 값이므로 숨긴다.
/** 사용자가 짠 자리 번호(1부터)를 찾는다.
 *
 * stop.order 는 **채운 것만으로** 다시 매겨진 번호라 요청한 자리와 다를 수 있다(2번이 비면
 * 3번이 stop.order 2 가 된다). 고정·갈아끼우기는 요청한 자리에 걸어야 하므로 여기서 되돌린다.
 * 자리 결과가 없으면(구 API 폴백) 둘이 같다고 볼 수밖에 없다 — 그때는 고정도 쓰지 않는다. */
function requestedSlotIndex(stop: CourseStop, outcomes: SlotOutcome[]): number {
  const hit = outcomes.find((o) => o.status === 'filled' && o.facilityId === stop.facility.id);
  return (hit ? hit.order : stop.order) - 1;
}

function StopRows({
  stops,
  readOnly = false,
  outcomes = [],
  pins = {},
  slotKeys = [],
  slotsStale = false,
  onTogglePin,
  onSwap,
  onUnpin,
}: {
  stops: CourseStop[];
  readOnly?: boolean;
  outcomes?: SlotOutcome[];
  pins?: Record<string, string>;
  slotKeys?: string[];
  /** 보이는 행이 이미 지나간 계획의 것인가(순서를 바꿨는데 새 계획이 아직 안 온 창). */
  slotsStale?: boolean;
  onTogglePin?: (slotIdx: number, facilityId: string) => void;
  onSwap?: (slotIdx: number, facilityId: string) => void;
  onUnpin?: (slotIdx: number) => void;
}) {
  // 못 채운 자리를 **요청한 순서 그대로** 사이사이에 끼워 그린다. 목록에서 사라지게 두면
  // 사용자는 자리가 빠졌다는 것만 알고 이유를 영영 모른다(응답 order 는 다시 매겨진다).
  // 자리 결과가 없으면 구 API 응답이다(/plan 이 아직 배포되지 않은 창). 그때는 고정·갈아끼우기를
  // **그리지 않는다** — 버튼은 보이는데 서버가 pins 를 모르고 조용히 무시하면, 눌러도 아무 일도
  // 일어나지 않는 조작을 준 셈이 된다.
  // slotsStale 을 함께 본다: 자리 키가 어긋난 창에서는 눌러도 pins 가 걸러져 아무 일도
  // 일어나지 않으므로, 위 문단이 세운 원칙(그런 조작은 주지 않는다)이 여기에도 그대로 적용된다.
  const replanSupported = outcomes.length > 0 && !slotsStale;
  const dropped = outcomes.filter((o) => o.status !== 'filled');
  // slotOrder 는 **요청한 자리 번호**다. 이 값의 쓰임은 두 가지뿐이다 — 행을 끼워 넣을 위치를
  // 정하는 것과 자리 키(slotKeys)를 찾는 것. **화면에 숫자로 찍지 않는다.**
  //
  // 왜 이름까지 바꿨나: 예전에는 이 필드도 `order` 였는데, 정류지 행이 찍는 번호는
  // stop.order(= 채운 것만으로 다시 매긴 방문 순서)라 같은 이름의 두 값이 화면에 동시에
  // 나왔다. 2번 자리가 빠진 코스에서는 '2' 가 목록에 둘 생겨(빠진 자리 2 + 3번째를 방문
  // 순서로 다시 매긴 2) 어느 자리가 빠졌는지 특정할 수 없었다 — 자리별 사유를 붙인 목적이
  // 번호 충돌로 무효화된 것이다. 지금은 숫자로 보이는 것이 방문 순서 하나뿐이고
  // (목록 = stop.order, 지도 마커 = stop.order · CourseMap), 빠진 자리는 숫자 없이
  // 위아래 정류지 사이의 **위치**로만 읽는다(DroppedSlotRow).
  const rows = [
    ...stops.map((stop) => ({ slotOrder: requestedSlotIndex(stop, outcomes) + 1, stop, outcome: null as SlotOutcome | null })),
    ...dropped.map((outcome) => ({ slotOrder: outcome.order, stop: null as CourseStop | null, outcome })),
  ].sort((a, b) => a.slotOrder - b.slotOrder);

  return (
    // 타임라인 조판: 행마다 금빛 세로 연결선을 깔고 마지막 행만 선을 숨긴다(무거운 구분선 대신 '이어짐'으로 읽히게).
    // 마지막 행 판정을 프롭으로 내리지 않고 CSS 형제 선택자로 해, 행 컴포넌트의 계약을 건드리지 않는다.
    <div className="relative [&>div:last-child_[data-timeline]]:hidden">
      {rows.map((row) =>
        row.stop ? (
          <StopRow
            key={row.stop.facility.id}
            stop={row.stop}
            readOnly={readOnly}
            slotIdx={
              // 매핑할 자리 키가 없으면 아예 넘기지 않는다 — 넘기면 버튼은 활성인데
              // togglePin 의 `if (!key) return` 에 걸려 아무 일도 안 일어난다.
              replanSupported && row.slotOrder - 1 < slotKeys.length ? row.slotOrder - 1 : undefined
            }
            pinned={pins[slotKeys[row.slotOrder - 1]] === row.stop.facility.id}
            onTogglePin={onTogglePin}
            onSwap={onSwap}
          />
        ) : (
          <DroppedSlotRow
            key={`slot-${row.slotOrder}`}
            outcome={row.outcome as SlotOutcome}
            // 고정이 실패한 자리에서 **고정 해제 수단이 사라지면 안 된다.** 📌 버튼은
            // StopRow 안에만 있어서, 고정한 가게가 자격에 걸리는 순간 그 자리는
            // DroppedSlotRow 가 되고 해제할 방법이 화면에서 없어졌다. pins 는 상태로 남아
            // 매 요청에 다시 실려 나가므로 같은 이유로 계속 비었다 — 새로고침 말고는 탈출구가
            // 없었고, 밤에 '도착 시각 영업' 으로 떨어진 경우는 되돌릴 조건조차 없다.
            onUnpin={
              replanSupported && row.outcome?.pinned && row.slotOrder - 1 < slotKeys.length && !readOnly
                ? () => onUnpin?.(row.slotOrder - 1)
                : undefined
            }
          />
        ),
      )}
    </div>
  );
}

// 채우지 못한 자리 — 사라지게 두지 않고 **이유를 달아** 자리를 지킨다.
// 이유는 서버가 준 코드를 그대로 옮긴다. 개수 차이로 추측한 문장을 쓰면 그건 지어낸 값이다.
const SLOT_REASON_KEY: Record<string, string> = {
  no_candidate_of_type: 'course.slotNoCandidate',
  closed_at_arrival: 'course.slotClosedAtArrival',
  late_night_unconfirmed: 'course.slotLateNight',
  over_time_budget: 'course.slotOverTimeBudget',
  pin_unavailable: 'course.slotPinUnavailable',
};

/** 그 자리의 사유 문구 키.
 *
 * `slotNoCandidate` 는 "이 근처에 조건에 맞는 {type}이(가) 없어요" 라 **종류 이름이 있어야**
 * 말이 된다. 자동 모드에는 요청한 종류가 없어서(requestedType=null) 예전에는 빈 문자열이
 * 들어가 "조건에 맞는 이(가) 없어요" 라는 깨진 문장이 나갔다 — 자동 모드에서는 **항상** 그랬다.
 * 종류가 없을 때는 종류를 말하지 않는 문장을 쓴다. */
function slotReasonKey(outcome: SlotOutcome): string | undefined {
  if (outcome.status === 'no_candidate_of_type' && !outcome.requestedType) {
    return 'course.slotNoCandidateAny';
  }
  return SLOT_REASON_KEY[outcome.status];
}

function DroppedSlotRow({
  outcome,
  onUnpin,
}: {
  outcome: SlotOutcome;
  onUnpin?: () => void;
}) {
  const t = useT();
  const reasonKey = slotReasonKey(outcome);
  return (
    <div className="relative py-2.5">
      {/* 빈 자리에서도 동선은 끊기지 않는다 — 같은 위치에 같은 금빛 선을 잇되 점선으로 낮춘다. */}
      <span
        data-timeline
        className="pointer-events-none absolute left-[17px] top-[3rem] -bottom-2.5 w-[2px] rounded-full bg-gradient-to-b from-gold/25 to-gold/10"
        aria-hidden
      />
      <div className="relative flex items-start gap-3">
        <span
          className="shrink-0 flex items-center justify-center w-9 h-9 rounded-full border-2 border-dashed border-line bg-hanji text-base text-muk-soft"
          aria-hidden
        >
          {outcome.requestedType ? typeEmoji(outcome.requestedType) : '·'}
        </span>
        <div className="min-w-0 flex-1 rounded-2xl border border-dashed border-line bg-hanji-deep/40 px-3.5 py-3">
          {/* 번호를 쓰지 않는다 — 이 행의 자리 번호(요청 순서)와 바로 아래 정류지가 찍는
              번호(방문 순서)가 서로 다른 체계라 같은 숫자가 둘 나오곤 했다. 빠진 자리는
              위아래 정류지 사이의 **위치**로 읽는다(rows 정렬이 그 위치를 지킨다). */}
          <p className="text-[13px] font-bold text-muk-soft">
            {t('course.slotDroppedHere')}
          </p>
          {reasonKey && (
            <p className="mt-1 text-[11px] leading-relaxed text-muk-soft">
              {t(reasonKey, {
                type: outcome.requestedType ? t(`category.${outcome.requestedType}`) : '',
              })}
            </p>
          )}
          <p className="mt-1 text-[10px] leading-relaxed text-muk-soft/80">{t('course.slotHint')}</p>
          {onUnpin && (
            <button
              type="button"
              onClick={onUnpin}
              className="toss-pressable mt-2.5 inline-flex min-h-11 items-center gap-1 rounded-full border border-line bg-white px-3.5 text-[11px] font-bold text-muk-soft hover:border-gold/40 hover:text-gold-deep focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
            >
              📌 {t('course.unpin')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** 구역 근거의 화면 줄 — 'N분 전 관측' 을 실제 시계로 세려고 1분 박자의 시계를 둔다(근거가 없으면 시계도 없다). */
function useZoneLines(ev: ZoneEvidence | null) {
  const [nowMs, setNowMs] = useState<number | null>(null);
  const active = ev !== null;
  useEffect(() => {
    if (!active) return;
    const tick = () => setNowMs(Date.now());
    tick();
    const timer = setInterval(tick, 60000);
    return () => clearInterval(timer);
  }, [active]);
  return ev && nowMs !== null ? zoneEvidenceLines(ev, nowMs) : null;
}

function StopRow({
  stop,
  readOnly = false,
  slotIdx,
  pinned = false,
  onTogglePin,
  onSwap,
}: {
  stop: CourseStop;
  readOnly?: boolean;
  slotIdx?: number;
  pinned?: boolean;
  onTogglePin?: (slotIdx: number, facilityId: string) => void;
  onSwap?: (slotIdx: number, facilityId: string) => void;
}) {
  const t = useT();
  const busyAt = useBusyThreshold();
  const { isPublic } = useRegion();
  const baseMs = useCourseBaseMs();
  const [open, setOpen] = useState(false);
  const [altsOpen, setAltsOpen] = useState(false);
  // '더보기' — 자동차 길안내 · 다른 곳 N · 이 자리 고정은 한 번 더 눌러야 보인다(I58). 앞면에는 '추천 이유' 와 '길안내' 둘만.
  const [moreOpen, setMoreOpen] = useState(false);
  // 56px 사진 — 몇 번째 후보를 띄우는지(깨지면 다음, 다 깨지면 장소 표지만 남는다).
  const [photoIdx, setPhotoIdx] = useState(0);
  const alternatives = stop.alternatives ?? [];
  // 재계획 조작은 공유 모드(읽기 전용)에도, 자리 번호를 모를 때도 그리지 않는다.
  const canReplan = !readOnly && slotIdx !== undefined && slotIdx >= 0;
  const altsId = `course-alts-${stop.facility.id}`;
  const moreId = `course-more-${stop.facility.id}`;
  const cong = stop.predictedCongestion == null ? null : stopCongestion(stop.predictedCongestion, busyAt, isPublic, stop.facility.zoneCrowd);
  const est = cong ? null : stopEstimate(stop);
  const estCong = est ? congestion(est.level, busyAt) : null;
  // 내부 검증 지역의 구역 근거 — 있으면 붐빔 칩·이유가 구역 단계(앱 공통 등급 congestion.*)를 말한다. 경주에는 없다.
  const zoneEv = zoneEvidenceFromCourseStop(stop.facility.zoneCrowd);
  const zoneLines = useZoneLines(zoneEv);
  const crowdLabel = zoneLines ? t(zoneLines.band.key) : cong ? t(`congestion.${cong.key}`) : null;
  const crowdCls = zoneLines ? CONGESTION_CLASS[zoneKeyGrade(zoneLines.band.key)] : cong?.cls ?? '';
  const reasonId = `course-reason-${stop.facility.id}`;
  // 출처 줄을 달 자리가 없는 작은 사진이라 TourAPI 사진만(이 화면 아래 'ⓒ한국관광공사 TourAPI' 가 덮는다).
  // 사장님이 올린 가게 사진이 있으면 맨 앞(출처 줄이 필요 없는 사진이다).
  const photoUrls = uncreditedPhotoUrls(
    photoCandidates(merchantPhotoUrl(stop.facility.features), [stop.facility.imageUrl, ...(stop.facility.galleryImages ?? [])]),
  );
  const photoUrl = photoUrls[photoIdx] ?? null;
  const walkMinutes = typeof stop.travelMinutes === "number" && Number.isFinite(stop.travelMinutes)
    ? displayWalkingMinutes(stop.travelMinutes)
    : null;
  // 추천 이유 — 이 화면의 언어로 만든다(I58). 서버 문장(stop.reason)은 한국어 한 벌이라 다른 언어에서 한국어가 나왔다.
  // 순서·이름·도착 시각은 칩이 이미 말한다 — 여기서는 왜 골랐는지(취향·걷는 시간·혜택), 도착 때 붐빔(모델 예측이 있을 때만;
  // 추정은 '도착 때' 가 아니라 '지금' 이다 — 아래 근거 줄이 따로 말한다), 그리고 서버가 시간 분산 효과를 말했으면 그 이유.
  const reasonText = [
    t('course.stopWhy'),
    crowdLabel ? t('course.stopReasonCrowd', { label: crowdLabel }) : null,
    stopCalmerOnArrival(stop.reason) ? t('course.stopCalmer') : null,
  ].filter(Boolean).join(' ');
  const startNavigation = (mode: 'walk' | 'car') => {
    const walkMinutes = stop.travelMinutes ?? stop.arrivalOffsetMin;
    recordActiveTrip(stop.facility, {
      walkMinutes,
      context: loadTravelContext() as unknown as Record<string, unknown>,
      navigationMode: mode,
    });
    track('navigation_started', {
      facility_type: stop.facility.type,
      navigation_mode: mode,
      walk_minutes: Math.round(walkMinutes),
    });
    if (mode === 'car') {
      toast.info(t('trip.driveBasisHint'));
      openDrivingDirections(stop.facility);
    } else {
      toast.info(t('trip.selectWalking'));
      openWalkingDirections(stop.facility);
    }
  };
  return (
    <div className="relative py-3">
      {/* 정류지를 잇는 금빛 세로선 — 목록이 '따로 놓인 카드들'이 아니라 하나의 동선으로 읽히게 한다.
          마지막 행에서는 부모(StopRows)가 CSS 로 숨긴다. */}
      <span
        data-timeline
        className="pointer-events-none absolute left-[17px] top-[3.35rem] -bottom-3 w-[2px] rounded-full bg-gradient-to-b from-gold/45 via-gold/25 to-gold/15"
        aria-hidden
      />
      <div className="relative flex items-start gap-3">
        {/* 번호 뱃지 — 지도 위 번호 마커(금빛 원 + 흰 숫자 + 흰 테두리)와 같은 문법으로 맞춘다. */}
        <span className="shrink-0 flex items-center justify-center w-9 h-9 rounded-full bg-gold border-2 border-white text-sm font-extrabold text-white tabular-nums shadow-[0_2px_8px_rgba(193,154,62,0.45)]">
          {stop.order}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h3 className="min-w-0 flex items-start gap-1.5 text-[15px] md:text-base font-bold text-muk leading-snug">
                <span
                  className="mt-0.5 shrink-0 inline-flex items-center justify-center w-5 h-5 rounded-md bg-hanji-deep text-[11px]"
                  aria-hidden
                >
                  {typeEmoji(stop.facility.type)}
                </span>
                <span className="min-w-0 break-words line-clamp-2">{stop.facility.name}</span>
                {pinned && (
                  <span className="mt-0.5 shrink-0 px-1.5 py-0.5 rounded-full bg-gold/15 border border-gold/30 text-[10px] font-bold text-gold-deep">
                    📌 {t('course.pinnedBadge')}
                  </span>
                )}
              </h3>

              {/* 혜택 칩 — 도착 시각 · 걷는 시간 · 붐빔 등급(색으로, % 없이) · 도착 시 영업. 아는 것만. */}
              <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                <span className="inline-flex items-center gap-1 rounded-full bg-hanji-deep px-2 py-1 text-[12px] font-bold text-muk tabular-nums">
                  <span aria-hidden>🕒</span>
                  {t('course.stepperOffset', { time: hhmm(stop.arrivalOffsetMin, baseMs) })}
                </span>
                {walkMinutes !== null && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-jade/30 bg-jade/10 px-2 py-1 text-[12px] font-bold text-jade tabular-nums">
                    <span aria-hidden>🚶</span>
                    {t('compare.benefitWalk', { walk: walkMinutes })}
                  </span>
                )}
                {crowdLabel && (
                  <span className={`inline-flex items-center rounded-full border px-2 py-1 text-[12px] font-bold ${crowdCls}`}>
                    {crowdLabel}
                  </span>
                )}
                {/* 추정: 점선 테두리·옅은 바탕. 도착 시각 예측이 아니라 '관측 시각의 지금' 값이다. */}
                {est && estCong && (
                  <span className={`inline-flex items-center rounded-full border border-dashed bg-white/70 px-2 py-1 text-[12px] font-bold ${estCong.cls.split(' ').filter((c) => c.startsWith('text-') || c.startsWith('border-')).join(' ')}`}>
                    {t('course.estimateChip', { label: t(`congestion.${estCong.key}`) })}
                  </span>
                )}
                {/* '영업시간 미확인' 은 그리지 않는다 — 모른다는 사실은 고르는 데 쓸 정보가 아니다. */}
                {stop.openStatusAtArrival && stop.openStatusAtArrival !== 'needs_confirmation' && (
                  <span className={`inline-flex items-center rounded-full border px-2 py-1 text-[12px] font-bold ${
                    stop.openStatusAtArrival === 'open_expected'
                      ? 'border-jade/30 bg-jade/10 text-jade'
                      : 'border-terracotta/30 bg-terracotta/10 text-terracotta'
                  }`}>
                    {t(`card.arrivalStatus.${stop.openStatusAtArrival}`)}
                  </span>
                )}
              </div>
              {/* 구역 근거 한 줄(내부 검증 지역) — '{zone} 일대 실시간 인구 기준 · N분 전 관측' + 평소 대비 보조 문장. */}
              {zoneLines && (
                <p data-testid="course-zone-line" className="mt-1 text-[11px] leading-snug text-muk-soft">
                  {[t(zoneLines.source.key, zoneLines.source.params), ...(zoneLines.basis ? [t(zoneLines.basis.key, zoneLines.basis.params)] : [])].join(' · ')}
                  {zoneLines.usual && <> · {t(zoneLines.usual.key)}</>}
                </p>
              )}
            </div>
            {/* 56px 사진 — 없거나 깨지면 장소 표지(I38). */}
            <span className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-line" aria-hidden>
              <PlacePhotoFallback
                visual={placeVisual(stop.facility.id, stop.facility.type)}
                cover={photoUrl ? null : categoryPhotoUrl(stop.facility.type, stop.facility.features)}
                className="absolute inset-0"
              />
              {photoUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={photoUrl}
                  src={photoUrl}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  onError={() => setPhotoIdx((i) => i + 1)}
                  className="absolute inset-0 h-full w-full object-cover"
                />
              )}
            </span>
          </div>

          {/* 이유 토글(왼쪽) + 길안내 버튼(오른쪽, ml-auto 로 항상 우측 정렬). 길안내는 이 행의 주 행동이라 금빛 그라데이션
              하나만 눈에 띄게 하고, 나머지 조작(자동차 · 다른 곳 · 이 자리 고정)은 '더보기' 뒤에 둔다. */}
          <div className="flex flex-wrap items-center gap-2 mt-2">
            {!readOnly && (
              <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                aria-expanded={open}
                aria-controls={reasonId}
                className="toss-pressable inline-flex min-h-11 items-center gap-1 rounded-full px-2 text-[12px] font-bold text-gold-deep hover:bg-gold/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
              >
                {t('course.reasonToggle')}
                <ChevronDown size={13} className={`transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
              </button>
            )}
            <button
              type="button"
              onClick={() => setMoreOpen((v) => !v)}
              aria-expanded={moreOpen}
              aria-controls={moreId}
              className="toss-pressable inline-flex min-h-11 items-center gap-1 rounded-full px-2 text-[12px] font-bold text-muk-soft hover:bg-hanji-deep hover:text-muk focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
            >
              {t('course.moreActions')}
              <ChevronDown size={13} className={`transition-transform ${moreOpen ? "rotate-180" : ""}`} aria-hidden />
            </button>
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); startNavigation('walk'); }}
              aria-label={t('course.directionsAria', { name: stop.facility.name })}
              className="toss-pressable ml-auto shrink-0 inline-flex min-h-11 items-center gap-1.5 px-4 rounded-full cta-primary text-[12px] font-bold shadow-[0_4px_14px_rgba(168,70,47,0.28)] transition-[filter] focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
            >
              <Navigation size={13} aria-hidden />
              {t('course.directions')}
            </button>
          </div>

          {/* 추천 이유 — 이 화면의 언어로 만든 한 줄 + (있으면) 추정 근거 · SPOT 점수. 원할 때만. */}
          {!readOnly && open && (
            <div id={reasonId} className="mt-2 space-y-1.5 text-xs text-muk leading-relaxed bg-hanji-deep/60 border-l-2 border-gold/45 rounded-r-xl rounded-l-sm px-3 py-2.5">
              <p>{reasonText}</p>
              {est && (
                <p className="text-[10px] leading-relaxed text-muk-soft">
                  {t('card.evidenceEstimated', { time: formatEstimateTime(est.observedAt) ?? '—' })}
                </p>
              )}
              <span className="inline-flex items-center rounded-full border border-line bg-white px-2 py-0.5 text-[11px] font-semibold text-muk-soft tabular-nums">
                {t('course.spotScore', { score: Math.round(stop.spotScore * 100) })}
              </span>
            </div>
          )}

          {moreOpen && (
            <div id={moreId} className="flex flex-wrap items-center gap-2 mt-2">
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); startNavigation('car'); }}
                aria-label={t('course.drivingAria', { name: stop.facility.name })}
                className="toss-pressable shrink-0 inline-flex min-h-11 items-center px-3 rounded-full border border-line bg-white text-[11px] font-bold text-muk-soft hover:border-gold/40 hover:text-gold-deep focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
              >
                {t('course.driving')}
              </button>
              {canReplan && alternatives.length > 0 && (
                <button
                  type="button"
                  onClick={() => setAltsOpen((v) => !v)}
                  aria-expanded={altsOpen}
                  aria-controls={altsId}
                  className="toss-pressable inline-flex min-h-11 items-center gap-1 px-3.5 rounded-full border border-line bg-white text-[11px] font-bold text-muk-soft hover:border-gold/40 hover:text-gold-deep focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
                >
                  {altsOpen ? t('course.altsHide') : t('course.altsToggle', { n: alternatives.length })}
                  <ChevronDown size={12} className={`transition-transform ${altsOpen ? 'rotate-180' : ''}`} aria-hidden />
                </button>
              )}
              {canReplan && (
                <button
                  type="button"
                  onClick={() => onTogglePin?.(slotIdx as number, stop.facility.id)}
                  aria-pressed={pinned}
                  className={`toss-pressable inline-flex min-h-11 items-center gap-1 px-3.5 rounded-full border text-[11px] font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60 ${
                    pinned
                      ? 'border-gold bg-gold/15 text-gold-deep shadow-[0_2px_10px_rgba(193,154,62,0.18)]'
                      : 'border-line bg-white text-muk-soft hover:border-gold/40 hover:text-gold-deep'
                  }`}
                >
                  📌 {pinned ? t('course.pinOff') : t('course.pinOn')}
                </button>
              )}
            </div>
          )}

          {/* 대안 목록. 서버가 그 자리의 실제 출발점·누적 도착 시각에서 이미 채점해 둔 값이라
              도착 시각·예상 혼잡을 그대로 보여 준다(따로 계산하거나 지어내지 않는다). */}
          {canReplan && moreOpen && altsOpen && alternatives.length > 0 && (
            <div id={altsId} className="mt-2.5 rounded-2xl border border-line bg-hanji-deep/40 divide-y divide-line/70 overflow-hidden">
              {alternatives.map((alt) => {
                const altCong = alt.predictedCongestion == null ? null : stopCongestion(alt.predictedCongestion, busyAt, isPublic);
                const altEst = altCong ? null : stopEstimate(alt);
                return (
                  <div key={alt.facility.id} className="flex items-center gap-2 px-3 py-2.5">
                    <span aria-hidden className="shrink-0 inline-flex items-center justify-center w-6 h-6 rounded-md bg-white text-xs">{typeEmoji(alt.facility.type)}</span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[12px] font-bold text-muk truncate">{alt.facility.name}</p>
                      <p className="text-[10px] text-muk-soft tabular-nums">
                        🕒 {arrivalText(alt.arrivalOffsetMin, t, baseMs)}
                        {altCong && (
                          <> · {t(`congestion.${altCong.key}`)}</>
                        )}
                        {altEst && (
                          <> · {t('course.estimateChip', { label: t(`congestion.${congestionKey(altEst.level, busyAt)}`) })}</>
                        )}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSwap?.(slotIdx as number, alt.facility.id)}
                      // 보이는 글자는 '여기로 바꾸기' 하나뿐이라, 대안이 여러 줄이면 이름이 전부 같아진다.
                      // 화면 없이 듣는 사람에게는 "여기로 바꾸기, 여기로 바꾸기, 여기로 바꾸기" 가 되어
                      // 어느 가게로 바꾸는 버튼인지 구분할 방법이 사라진다. 이 파일의 다른 버튼들
                      // (길안내·자동차·순서 담기)은 모두 시설명을 aria-label 에 넣는다 — 같은 규칙을 따른다.
                      aria-label={t('course.altsPickAria', { name: alt.facility.name })}
                      className="toss-pressable shrink-0 inline-flex min-h-10 items-center px-3 rounded-full border border-gold/35 bg-gold/10 text-[10px] font-bold text-gold-deep hover:bg-gold/25 focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
                    >
                      {t('course.altsPick')}
                    </button>
                  </div>
                );
              })}
              <p className="px-3 py-2.5 text-[10px] leading-relaxed text-muk-soft bg-white/50">{t('course.altsNote')}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// 로딩 스켈레톤 — 실제 레이아웃(지도 자리 + 시트 헤더/스텝퍼/행)을 그대로 흉내내 레이아웃 시프트를 줄인다.
function CourseSkeleton({ mode }: { mode: "course" | "shared" }) {
  return (
    <div className="relative z-10 flex min-h-screen flex-col" aria-hidden>
      {/* 지도 자리 */}
      <div className="h-[38dvh] shrink-0 md:h-[42dvh] lg:h-[30dvh] w-full bg-hanji-deep animate-pulse" />

      {/* 시트 자리 */}
      <div className="relative -mt-6 flex-1 rounded-t-3xl bg-white shadow-[0_-8px_30px_rgba(43,35,32,0.12)] md:pl-[var(--rail-gutter)]">
        <div className="w-12 h-1.5 rounded-full bg-line mx-auto mt-3" />

        <div className="mx-auto w-full max-w-md md:max-w-2xl px-4 md:px-6 pt-4 pb-[calc(var(--tourist-nav-clearance)+env(safe-area-inset-bottom))] md:pb-10 space-y-6">
          <LoadingReveal variant={mode} />
        </div>
      </div>
    </div>
  );
}

/** 코스가 하나도 안 나왔을 때.
 *
 * 서버는 자리마다 **왜** 비었는지 코드로 알려 준다(slot_outcomes). 예전에는 이 화면이
 * 그걸 받고도 쓰지 않아, 밤에 심야 규칙으로 후보가 전부 빠져도 사용자는 "추천할 코스를
 * 찾지 못했어요" 한 줄만 봤다 — 조건을 바꿔야 하는지, 기다려야 하는지, 앱이 고장인지
 * 구분할 방법이 없었다. 사유가 있으면 그것부터 말한다. */
function EmptyState({ outcomes = [], onWidenTime }: { outcomes?: SlotOutcome[]; onWidenTime?: () => void }) {
  const t = useT();
  // 여행 시간 때문에 빈 자리가 있고 넓힐 여지가 있을 때만 — 30 → 60 → 120 → 제한 없음.
  // 이 상자는 계획 응답 뒤에만 그려지므로(첫 렌더·프리렌더에는 없다) 저장소를 읽어도 하이드레이션과 무관하다.
  const widened = onWidenTime && outcomes.some((o) => o.status === 'over_time_budget')
    ? widenTimeBudget(loadTravelContext())
    : null;
  // 같은 사유가 자리마다 반복되므로(대개 전 자리가 같은 이유로 빈다) 한 번씩만 보여 준다.
  // 사유 문구는 종류 이름을 품을 수 있으므로(자리마다 다르다) 키가 아니라 **완성된 문장**으로
  // 모아 중복을 없앤다. 키로만 묶으면 '식당이 없어요' 와 '카페가 없어요' 가 하나로 뭉개진다.
  const reasons = [...new Set(
    outcomes
      .filter((o) => o.status !== 'filled')
      .map((o) => {
        const key = slotReasonKey(o);
        if (!key) return null;
        return t(key, { type: o.requestedType ? t(`category.${o.requestedType}`) : '' });
      })
      .filter((line): line is string => Boolean(line)),
  )];
  return (
    <div className="bg-white rounded-2xl border border-line shadow-[0_2px_14px_rgba(43,35,32,0.06)] p-8 text-center space-y-2">
      <div className="text-3xl">🗺️</div>
      <p className="text-sm font-semibold text-muk">{t('course.emptyTitle')}</p>
      {reasons.length > 0 ? (
        <div className="space-y-1">
          <p className="text-[11px] font-semibold text-muk-soft">{t('course.emptyReasonsTitle')}</p>
          <ul className="space-y-0.5">
            {reasons.map((line) => (
              <li key={line} className="text-xs text-muk leading-relaxed">
                {line}
              </li>
            ))}
          </ul>
          <p className="pt-1 text-[11px] text-muk-soft leading-relaxed">{t('course.slotHint')}</p>
          {widened && (
            <button
              type="button"
              onClick={onWidenTime}
              data-testid="course-widen-time"
              className="toss-pressable mt-2 inline-flex min-h-11 items-center gap-1.5 px-5 rounded-full cta-primary text-[13px] font-bold shadow-[0_4px_14px_rgba(168,70,47,0.28)] transition-[filter] focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
            >
              {widened.availableMinutes
                ? t('course.widenTime', { n: widened.availableMinutes })
                : t('course.widenTimeNoLimit')}
            </button>
          )}
        </div>
      ) : (
        <p className="text-xs text-muk-soft leading-relaxed">{t('course.emptyBody')}</p>
      )}
    </div>
  );
}


// 세션이 아직 없을 때(401) — 로그인 벽이 아니라 지도로 가는 안내다. 익명 세션이 생기면(I22 자가 회복)
// SIGNED_IN 으로 실제 id 가 잡혀 코스가 이 카드를 스스로 바꾼다.
function AuthState() {
  const t = useT();
  return (
    <div className="bg-white rounded-2xl border border-gold/30 shadow-[0_2px_14px_rgba(43,35,32,0.06)] p-8 text-center space-y-3">
      <div className="text-3xl">🗺️</div>
      <p className="text-sm font-semibold text-muk">{t('course.authTitle')}</p>
      <p className="text-xs text-muk-soft leading-relaxed">{t('course.authBody')}</p>
      <Link
        href="/main"
        className="toss-pressable inline-flex min-h-11 items-center gap-1.5 px-5 rounded-full cta-primary text-[13px] font-bold shadow-[0_4px_14px_rgba(168,70,47,0.28)] transition-[filter] focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
      >
        {t('course.authCta')}
      </Link>
    </div>
  );
}
