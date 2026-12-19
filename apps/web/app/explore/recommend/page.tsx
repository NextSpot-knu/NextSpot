"use client";

import React, { useState, useEffect, useRef, useMemo, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { ArrowLeft, ChevronDown } from "lucide-react";
import { ErrorState } from "@/components/ErrorState";
import NowChip from "@/components/NowChip";
import { createPublicClient } from "@/lib/supabase";
const supabase = createPublicClient();
import { getInternalRegionInfrastructures } from "@/lib/api-client";
import { useRegion } from "@/lib/regionContext";
import { getActiveRegion, isPublicRegion } from "@/lib/regionRuntime";
import { isWithinPack } from "@/lib/regionPacks";
import { zoneEvidenceFromBreakdown, zoneEvidenceLines } from "@/lib/zoneEvidence";
import { apiClient, httpStatus, loadSharedCongestionEstimates, getRecommendations, isRequestTimeout, recommendByType, reportFacilityAvailability, submitFeedback, parsePreference, RecommendationResponse, type AvailabilityReportResult } from "@/lib/api-client";
import { displayWalkingMinutes } from "@/lib/recommender";
import { classifyIntent } from "@/lib/voice/voiceIntent";
import { pickVoice, speechLangFor } from "@/lib/voice/speechLocale";
import { buildRankedCardSentence } from "@/lib/voice/voiceReason";
import { getArrivalOpenDisplayStatus, isClosedToday } from "@/lib/restDate";
import { toast } from "sonner";
import { countKey } from "@/lib/i18n/count";
import { useI18n, useT } from "@/lib/i18n/I18nProvider";
import { ShareButton } from "@/components/ShareButton";
import { CongestionReportButton } from "@/components/CongestionReportButton";
import RecommendationComparison from "@/components/RecommendationComparison";
import { recordActiveTrip } from "@/lib/visits";
import { queueRecommendationOutcome } from "@/lib/recommendationOutcomes";
import { openDrivingDirections, openWalkingDirections } from "@/lib/navigation";
import { track } from "@/lib/analytics";
import { logAction, logVoice, trackMapActions } from "@/lib/actionLog";
import { loadTravelContext } from "@/lib/travelContext";
import { relativeParts } from "@/lib/freshness";
import { congestionDisplay, formatEstimateTime, formatLastObserved, isBaselinePrediction, parseCongestionEstimate } from "@/lib/congestionEstimate";
import { congestionKey, type CongestionKey } from "@/lib/congestionScale";
// 대기 보드에서 눌러 온 장소 둘레의 같은 종류 대안(I25), 한국어 조사, '원래 장소보다 덜 붐빌 때만' 칩 규칙,
// 지도에서 고른 장소의 '대신 갈 곳 보기'(P1-5)와 종류가 바뀐 폴백 안내.
import { candidateTypesFor, currentOriginLevel, isStrictlyCalmer, readRecommendEntry, showsOtherKinds, withTopicJosa } from "@/lib/recommendOrigin";
import { boardCrowdSpread } from "@/lib/boardOrder";
import { faceTastePercent } from "@/lib/compareHeader";
import { markTasteFeedback } from "@/lib/tasteBadge";
// 사진이 없는 카드도 같은 높이의 장소 표지로 시작한다(I38).
import { PlacePhotoFallback } from "@/components/PlacePhotoFallback";
import { placeVisual } from "@/lib/placeVisual";
import { categoryPhotoUrl } from "@/lib/categoryPhoto";
import { useBusyThreshold } from "@/components/shell/PublicSettingsProvider";
import { buildSpotComparisons, formatSpotComparison } from "@/lib/spotComparison";
import {
  advancePhotoCursor,
  creditedPhotoUrls,
  creditForDisplayedPhoto,
  displayedPhotoUrl,
  merchantPhotoUrl,
  photoCandidates,
  type PhotoCursor,
} from "@/lib/photoCredit";
import { PhotoCreditLink } from "@/components/PhotoCreditLink";
import { TrailingNoteText } from "@/components/TrailingNoteText";

// (window.kakao 타입은 types/kakao-maps.d.ts 가 전역으로 선언한다 — 파일마다 declare global 로
//  중복 선언하던 `kakao: any` 를 걷어냈다.)

// 데모 회복탄력성: 백엔드 사유(reason)가 없을 때도 추천 사유가 비지 않도록
// 보여줄 결정적 한국어 사유를 생성한다. 백엔드 reason_service._build_template 와 어투를 맞춰 일관성 유지.
function buildFallbackReason(
  t: (key: string, vars?: Record<string, string | number>) => string,
  name: string,
  waitMin: number | null,
  distanceM: number,
  congestionLevel: number | null = null,
): string {
  const walk = displayWalkingMinutes(undefined, distanceM);
  // 추천 카드의 사유는 추천한 곳을 스스로 깎지 않는다 — '붐빌 수 있어요 · 혼잡도 N%' 대신, 현장 혼잡 정보가
  // 있다는 사실만 말한다(붐빔 자체는 같은 카드의 혼잡 배지가 말한다).
  // 혼잡 근거가 없으면 '여유'라는 혼잡 주장을 지어내지 않는다(CONGESTION_TRUST_SPEC).
  if (congestionLevel === null) {
    return waitMin === null
      ? t('recommend.fallbackTravelOnly', { name, walk })
      : t('recommend.fallbackWithWait', { name, walk, wait: Math.round(waitMin) });
  }
  return waitMin === null
    ? t('recommend.fallbackMeasured', { name, walk })
    : t('recommend.fallbackWithWait', { name, walk, wait: Math.round(waitMin) });
}

/**
 * 문장(사유·음성)이 '지금 이만큼 붐빈다' 고 **주장해도 되는** 값. 아니면 null.
 *
 * 백엔드 _reason_congestion_ctx(app/routers/recommendations.py)와 같은 판단이다. 서버가 한국어
 * 사유에서 그 주장을 이미 걷어내지만, 이 화면은 ko 가 아니면 **언제나** 위 클라이언트 폴백 문장을
 * 쓰고(`locale === 'ko' && rec.reason` 조건), 그 문장이 다시 원시 congestionLevel 을 읽었다.
 * 그래서 en/ja/zh 에서는 배지가 '추정 · 여유' 인데 문장은 "혼잡도 92%" 가 됐고, 같은 문자열이
 * 음성으로도 읽혔다(2026-09-20 적대적 검토). 판정은 congestionDisplay 한 곳에서만 한다.
 */
function assertableCongestionLevel(rec: RecommendationResponse): number | null {
  const display = congestionDisplay(rec);
  // 업종 시간대 기준선(P0-5 d)은 이 장소의 혼잡을 주장할 근거가 아니다 — '최근 현장 혼잡 정보가 있어요' 로 말하지 않는다.
  if (display.mode === 'predicted' && isBaselinePrediction(rec)) return null;
  return display.mode === 'measured' || display.mode === 'predicted' ? display.level : null;
}

// 합성 추천 id 판별 — mock-(데모 폴백, by-type 저장 실패분 포함)은 recommendations 테이블에
// 행이 없어 /feedback 이 404 다. 서버 전송 전 걸러 404 소음을 만들지 않는다.
// ('bytype-' 가드는 지웠다. 그 접두사를 **만드는 코드가 저장소에 없다** — by-type 은 이제
//  노출을 전부 저장하고 실제 UUID 를 돌려준다. 아무것도 걸러내지 않는 죽은 조건이었다.)
function isSyntheticRecommendationId(id: string): boolean {
  return id.startsWith("mock-");
}

// 선호 파싱 llm_status → LLM 동작 디버그 배지(개발 전용). api-client 가 voice/lab 응답에서
// 발행하는 것과 동일한 'nextspot:llm-debug' CustomEvent 를 그대로 사용한다(LlmDebugToast 구독).
function dispatchPrefLlmDebug(status: string | undefined): void {
  if (!status || typeof window === "undefined") return;
  try {
    window.dispatchEvent(new CustomEvent("nextspot:llm-debug", { detail: { feature: "pref", status } }));
  } catch {
    // 디버그 배지는 주 기능(선호 반영)을 절대 방해하지 않는다 — 어떤 예외도 조용히 무시.
  }
}

// 백엔드 /preferences/parse 의 구조화 코드 → 현재 로케일 요약문 조립.
// 백엔드 summary 는 한국어 단일 폴백이라 표시는 프런트 t() 키로 만든다(4로케일 — 기획 P0-1 ②).
// by-type 대안 폴백의 대기 상한. 이 폴백은 exclude_ids=[이 시설]·limit=5 라 미리 데워진 키와 겹치지 않는
// 차가운 계산이다 — 다른 by-type 호출(waiting/page.tsx, api-client 의 데모 프리페치)과 같은 45초를 준다.
const BY_TYPE_FALLBACK_TIMEOUT_MS = 45_000;

const NL_CATEGORY_CODES = ["restaurant", "cafe", "attraction", "culture"];
const NL_ATTR_KEYS: Record<string, string> = {
  tasty: "recommend.nlAttrTasty",
  instagrammable: "recommend.nlAttrInstagrammable",
  barrier_free: "recommend.nlAttrBarrierFree",
  quiet: "recommend.nlAttrQuiet",
  near: "recommend.nlAttrNear",
  indoor: "recommend.nlAttrIndoor",
};

function buildNlSummary(
  t: (key: string, vars?: Record<string, string | number>) => string,
  cats: string[],
  attrs: string[]
): string {
  // 서버가 화이트리스트를 보장하지만, 알 수 없는 코드가 와도 원시 키가 노출되지 않게 재필터.
  const catLabels = cats.filter((c) => NL_CATEGORY_CODES.includes(c)).map((c) => t(`category.${c}`));
  const attrLabels = attrs.filter((a) => a in NL_ATTR_KEYS).map((a) => t(NL_ATTR_KEYS[a]));
  if (!catLabels.length && !attrLabels.length) return t("recommend.nlSummaryEmpty");
  const catStr = catLabels.length ? catLabels.join(" · ") : t("recommend.nlSummaryAnyPlace");
  return attrLabels.length
    ? t("recommend.nlSummaryUnderstood", { cats: catStr, attrs: attrLabels.join(", ") })
    : t("recommend.nlSummaryCatsOnly", { cats: catStr });
}

// MiniMap Component for Kakao Maps inside alternative cards
interface MiniMapProps {
  latitude: number;
  longitude: number;
  mapLoaded: boolean;
}

const MiniMap = React.memo(({ latitude, longitude, mapLoaded }: MiniMapProps) => {
  const t = useT();
  const { isPublic, regionName } = useRegion();
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<kakao.maps.Map | null>(null);
  const [isSimulation, setIsSimulation] = useState(false);

  useEffect(() => {
    const appKey = process.env.NEXT_PUBLIC_KAKAO_MAPS_APP_KEY || process.env.NEXT_PUBLIC_KAKAO_API_KEY || process.env.NEXT_PUBLIC_KAKAO_MAP_KEY || "";
    const isMock = !appKey || appKey.includes("mock") || appKey.includes("your-");

    if (isMock) {
      setIsSimulation(true);
      return;
    }

    if (!mapLoaded || !containerRef.current || !window.kakao) return;

    const kakao = window.kakao;
    const center = new kakao.maps.LatLng(latitude, longitude);

    const mapOptions = {
      center,
      level: 3,
      draggable: false,
      zoomable: false,
    };

    const map = new kakao.maps.Map(containerRef.current, mapOptions);
    mapRef.current = map;
    // 위치가 바뀌면 지도를 새로 만든다 — 앞 지도의 기록 리스너·마지막 상태 타이머는 여기서 뗀다.
    const stopTracking = trackMapActions(map, 'recommend-mini');

    new kakao.maps.Marker({
      position: center,
      map: map,
    });
    return stopTracking;
  }, [mapLoaded, latitude, longitude]);

  if (isSimulation) {
    // 지도 키 미설정(목업) 시: 관제 디지털트윈(격자 배경·레이더 동심원·회전 스캔라인·좌표 HUD·
    // "Twin Node Active" 영문 라벨)을 걷어내고, 한지 톤의 차분한 위치 미리보기로 대체한다.
    // 위치 핀 + 간단한 지역 표기만 담백하게 — 사이버/회로 모티프 제거.
    return (
      <div className="w-full h-24 md:h-28 rounded-xl overflow-hidden border border-line bg-hanji-deep flex flex-col items-center justify-center gap-1.5 p-3 relative select-none">
        {/* 은은한 노을빛 광원(콜드 blue 글로우 대체) */}
        <div className="absolute -top-6 -right-6 w-20 h-20 rounded-full bg-sunset-1/15 blur-2xl pointer-events-none" />
        {/* 위치 핀 */}
        <span className="relative z-10 text-lg" aria-hidden="true">📍</span>
        <div className="relative z-10 text-center leading-tight">
          <div className="text-[11px] font-semibold text-muk">{isPublic ? t("recommend.mapPreviewRegion") : t("region.mapPreview", { region: regionName })}</div>
          <div className="text-[10px] text-muk-soft mt-0.5">{t("recommend.mapPreviewLabel")}</div>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="nextspot-map w-full h-24 md:h-28 rounded-xl overflow-hidden border border-line"
    />
  );
});
MiniMap.displayName = "MiniMap";

// Original Facility Interface
// congestionLevel=null → 혼잡 로그 0건(합성 금지 — 중립 헤드라인, CONGESTION_TRUST_SPEC)
interface OriginalFacility {
  id: string;
  name: string;
  type: string;
  congestionLevel: number | null;
  features: Record<string, unknown>;
}



// The core content wrapper component that handles Search Params
function RecommendContent() {
  const { t, locale } = useI18n();
  // 지금 지역(S3) — 경주는 GYEONGJU_PACK(REGION 값 그대로)이라 좌표·지오펜스·문구·요청이 오늘과 같다. 내부 검증 지역은
  // 원래 장소를 내부 경로에서 읽고(Supabase 직접 읽기 없음), 경주 전용 기능(추정 피드·제보·공유)을 감춘다.
  const { pack, isPublic, regionName } = useRegion();
  const regionFeatures = pack.features;
  // 구역 근거의 'N분 전 관측' 시계 — 구역 근거가 있는 지역(내부 검증 지역)에서만 1분 박자로 돈다. 경주는 null 그대로.
  const [zoneNowMs, setZoneNowMs] = useState<number | null>(null);
  useEffect(() => {
    if (!regionFeatures.zoneLayer) return;
    const tick = () => setZoneNowMs(Date.now());
    tick();
    const timer = window.setInterval(tick, 60000);
    return () => window.clearInterval(timer);
  }, [regionFeatures.zoneLayer]);
  // 운영자 '혼잡' 경계 — 추정 배지 등급 전용(지도·코스와 같은 선). 기존 실측 배지는 0.75 고정 그대로다.
  const busyAt = useBusyThreshold();
  const searchParams = useSearchParams();
  const router = useRouter();

  // Query Params
  const facilityId = searchParams.get("facilityId") || "";
  const paramLat = searchParams.get("lat");
  const paramLng = searchParams.get("lng");
  // 대기 보드에서 눌러 왔으면(I25) 그 장소의 종류와 출처가 함께 온다 — 같은 종류의 대안을 그 장소 둘레에서 찾는다.
  // 지도에서 고른 장소의 '대신 갈 곳 보기'(P1-5, from=pick)도 같다. 머리글은 걷는 시간을 어디서 쟀는지로 고른다 —
  // 그 장소에서 쟀으면 '{장소}에서 걸어서 갈 수 있는 곳', 내 위치에서 쟀으면 '{장소} 대신 갈 만한 N곳'.
  const originTypeParam = searchParams.get("type");
  const { walkFromPlace } = readRecommendEntry(searchParams);
  const candidateTypes = useMemo(() => candidateTypesFor(originTypeParam), [originTypeParam]);
  // 아직 우리 DB 에 없는 장소(카카오 장소 검색 결과)에서 왔으면 시설 id 대신 이름이 온다 — 원래 장소 기록이 없으니
  // 그 둘레의 같은 종류를 by-type 엔진으로 묻는다(종류를 모르면 물을 수 없어 지도로 돌려보낸다).
  const originNameParam = (searchParams.get("name") ?? "").trim();
  const namedOrigin = !facilityId && originNameParam.length > 0 && candidateTypes.length > 0;
  const hasOrigin = !!facilityId || namedOrigin;

  // State
  const [userId, setUserId] = useState<string | null>(null);
  const [loadedOriginal, setOriginalFacility] = useState<OriginalFacility | null>(null);
  // DB 에 없는 장소(namedOrigin)는 주소의 이름·종류가 원래 장소의 전부다 — 붐빔 기록이 없어 알약도 그리지 않는다.
  const originalFacility: OriginalFacility | null = namedOrigin && originTypeParam
    ? { id: "", name: originNameParam, type: originTypeParam, congestionLevel: null, features: {} }
    : loadedOriginal;
  // 원래 장소의 유형 — by-type 대안이 **호출하는 순간** 읽는다. 추천 effect 는 userId 가 오자마자
  // (로컬 세션) 시작해 원래 장소(네트워크 왕복)보다 먼저 돈다. 클로저의 originalFacility 는 그때 null 이라
  // 카페 화면의 대안이 음식점으로 채워졌다. 대안은 45초 타임아웃·재시도 뒤에 불리므로 그때는 이미 채워져 있다.
  const originalTypeRef = useRef<string | null>(null);
  const [recommendations, setRecommendations] = useState<RecommendationResponse[]>([]);
  // 추천 카드마다 몇 번째 사진 후보를 띄우는지(깨진 사진은 건너뛴다 — 대기 보드와 같은 커서). 카드는 목록 map 안에서
  // 그려져 카드별 useState 를 둘 수 없어 추천 id 로 묶는다. 보이는 사진과 그 출처는 렌더 중 이 커서에서 함께 정한다.
  const [photoCursors, setPhotoCursors] = useState<Record<string, PhotoCursor>>({});
  // 추천 카드마다 **다 받은** 사진 URL — 출처 줄은 그 사진이 보일 때만 드러난다(받는 중에는 자리만 잡고 숨긴다).
  const [loadedPhotos, setLoadedPhotos] = useState<Record<string, string>>({});
  const markPhotoLoaded = (recommendationId: string, url: string) => {
    setLoadedPhotos((prev) => (prev[recommendationId] === url ? prev : { ...prev, [recommendationId]: url }));
  };
  const skipBrokenPhoto = (recommendationId: string, urls: readonly string[], failedUrl: string) => {
    setPhotoCursors((prev) => {
      const current = prev[recommendationId];
      const next = advancePhotoCursor(urls, current, failedUrl);
      return next === current || !next ? prev : { ...prev, [recommendationId]: next };
    });
  };
  const spotComparisonById = useMemo(() => {
    const comparisons = buildSpotComparisons(recommendations.slice(0, 3).map((item, index) => ({
      id: item.recommendationId,
      rank: item.rank ?? index + 1,
      preference: item.breakdown.preference ?? 0,
      travelMinutes: typeof item.breakdown.travelTime === 'number'
        ? item.breakdown.travelTime : displayWalkingMinutes(undefined, item.distanceM),
      scoringMode: item.scoringMode,
      rankingWaitMinutes: item.breakdown.rankingWaitTime ?? item.breakdown.waitTime,
      areaDemandPenaltyMinutes: item.breakdown.areaDemandPenaltyMinutes,
      areaDemandParkingEvidence: item.breakdown.areaDemandParkingEvidence,
      areaDemandTourismEvidence: item.breakdown.areaDemandTourismEvidence,
      couponRate: item.facility.couponRate,
    })));
    return new Map(comparisons.map((comparison) => [
      comparison.id,
      formatSpotComparison(t, comparison),
    ]));
  }, [recommendations, t]);
  
  const [loadingOriginalState, setLoadingOriginal] = useState(true);
  const loadingOriginal = namedOrigin ? false : loadingOriginalState;
  const [loadingRecommendations, setLoadingRecommendations] = useState(true);
  // 조회 실패를 빈 결과와 **구분**한다. 예전에는 네 경로가 전부 setRecommendations([])
  // 로 수렴해서, 백엔드가 죽어도 화면에는 "1.5km 내에 갈 곳이 없어요" 가 떴다 —
  // 사실이 아닌 문장이고, 사용자는 앱이 아니라 자기 위치를 의심하게 된다.
  const [loadFailed, setLoadFailed] = useState(false);
  // 조회는 끝났고 실패도 아닌데 대안이 0곳 — 머리글이 '모았어요' 를 말하지 않고, 빈 상자 대신 지도로 가는 버튼 하나.
  const noAlternatives = !loadingRecommendations && !loadFailed && recommendations.length === 0;
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [mapLoaded, setMapLoaded] = useState(false);
  // 카드마다 '추천 근거 자세히'를 펼쳤는가 — 순위 이유·근거 원자료는 관광객이 원할 때만(card.whyToggle).
  const [whyOpenById, setWhyOpenById] = useState<Record<string, boolean>>({});
  // 목록 아래 '순서 자세히'(Top 3 비교·표).
  const [orderDetailsOpen, setOrderDetailsOpen] = useState(false);
  // 원래 장소의 지금 추정 붐빔(0~1) — 실측 로그가 없을 때만 /congestion/estimates 에서 한 번 읽는다(I25).
  // 어느 장소의 값인지 함께 둔다 — 다른 장소로 넘어가면 옛 값을 쓰지 않는다.
  const [originEstimate, setOriginEstimate] = useState<{ id: string; level: number } | null>(null);

  // facilityId 없이 진입(깨진 공유 링크·URL 직접 입력) 가드 — 정적 export(SSR)에서는 서버 렌더 시점에
  // searchParams 가 비어 보일 수 있으므로, 마운트 확정 전에는 항상 스켈레톤을 유지하고 마운트 후에만
  // facilityId 부재를 판정한다(I18nProvider 마운트-후-스왑 패턴과 동일 — CongestionAlertToggle 참고).
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  // 고를 장소가 없으면 빈 화면 대신 지도로 — 뒤로 가기에 이 빈 주소가 남지 않게 replace 로 보낸다.
  useEffect(() => {
    if (mounted && !hasOrigin) router.replace("/main");
  }, [mounted, hasOrigin, router]);

  // Onboarding Modal State (Cold Start)
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [selectedOnboardingCats, setSelectedOnboardingCats] = useState<string[]>([]);
  const [isOnboardingSubmitting, setIsOnboardingSubmitting] = useState(false);

  // 자연어 선호 입력(텍스트 + 음성) 상태
  const [nlText, setNlText] = useState("");
  const [isParsingNl, setIsParsingNl] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [nlSummary, setNlSummary] = useState<string | null>(null);
  const [nlApplied, setNlApplied] = useState(false);
  const recognitionRef = useRef<SpeechRecognition | null>(null);
  // 빠른 더블클릭으로 인한 중복 피드백 전송 방지 — 리렌더 전에도 동기적으로 차단되는 가드
  const votedRef = useRef<Set<string>>(new Set());
  // 음성 '다음'(skipped) 중복 전송 방지 — 만족도(votedRef)와 별개 어휘라 집합을 분리한다.
  const skippedRef = useRef<Set<string>>(new Set());


  // 추천별 만족도 피드백(👍/👎) 기록 — 중복 전송 방지 + 버튼 선택 상태 표시
  const [feedbackVotes, setFeedbackVotes] = useState<Record<string, "up" | "down">>({});
  const [hoursPrompt, setHoursPrompt] = useState<{
    recommendationId: string;
    navigationMode: 'walk' | 'car';
  } | null>(null);
  const [hoursSubmitting, setHoursSubmitting] = useState(false);
  const [hoursSubmitError, setHoursSubmitError] = useState(false);

  // Coordinates used for recommendations
  // 주소에 좌표가 있으면(대기 보드에서 누른 장소 — I25) 처음부터 그 값으로 시작한다. 경주 중심으로 시작해 아래
  // effect 가 바꾸기를 기다리면, 세션이 먼저 준비된 렌더에서 경주 중심 기준 개인화 추천 POST 가 한 번 더 나갔다
  // (무거운 Render 호출 + 버려지는 추천 기록 — 통합 10-07 e2e 가 잡았다).
  const [lat, setLat] = useState<number>(() => {
    const value = paramLat && paramLng ? parseFloat(paramLat) : NaN;
    return Number.isFinite(value) ? value : pack.center.lat;
  });
  const [lng, setLng] = useState<number>(() => {
    const value = paramLat && paramLng ? parseFloat(paramLng) : NaN;
    return Number.isFinite(value) ? value : pack.center.lng;
  });

  // ── 음성 비서(음성 컨시어지) 상태 ──
  // 백엔드가 만든 추천 사유를 한국어 TTS로 읽어주고(speechSynthesis), 사용자의 음성 응답을
  // STT(SpeechRecognition)로 받아 기존 핸들러(handleAccept/만족도/새로고침)에 위임한다.
  // 정적 export(SSR) 안전: 모든 Web Speech 접근은 핸들러/이펙트 내부 + typeof window 가드.
  const [assistantActive, setAssistantActive] = useState(false);
  const [voiceState, setVoiceState] = useState<"idle" | "speaking" | "listening" | "thinking">("idle");
  const [activeRecIndex, setActiveRecIndex] = useState(0);
  const [liveTranscript, setLiveTranscript] = useState("");
  const [assistantMuted, setAssistantMuted] = useState(false);
  const [ttsSupported, setTtsSupported] = useState(true);
  const [sttSupported, setSttSupported] = useState(true);
  const [spokenCaption, setSpokenCaption] = useState(""); // 현재 발화 텍스트(자막=청각 정보 시각 동시 제공)

  const assistantRecRef = useRef<SpeechRecognition | null>(null);
  const voiceUnlockedRef = useRef(false);
  const listenTimeoutRef = useRef<number | null>(null);
  const speakFollowupRef = useRef<number | null>(null); // 발화 후 STT 시작 예약 타이머(정리 추적)
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const voiceStateRef = useRef<"idle" | "speaking" | "listening" | "thinking">("idle");
  const activeRecIndexRef = useRef(0);
  const mutedRef = useRef(false);
  const recommendationsRef = useRef<RecommendationResponse[]>([]);
  const repromptCountRef = useRef(0);
  const startingRef = useRef(false);

  // 상태와 ref를 동시에 갱신(비동기 콜백에서 stale 값 방지).
  const setVoice = (s: "idle" | "speaking" | "listening" | "thinking") => {
    voiceStateRef.current = s;
    setVoiceState(s);
  };
  const setActiveRec = (i: number) => {
    activeRecIndexRef.current = i;
    setActiveRecIndex(i);
  };
  // 음성 비서 즉시 정리(수동 조작/언마운트/모달 전환/새 추천 도착 시). 후속 헬퍼에 의존하지 않게 위쪽에 정의.
  const quietAssistant = () => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
    try { assistantRecRef.current?.abort?.(); } catch { /* noop */ }
    if (listenTimeoutRef.current) { clearTimeout(listenTimeoutRef.current); listenTimeoutRef.current = null; }
    if (speakFollowupRef.current) { clearTimeout(speakFollowupRef.current); speakFollowupRef.current = null; }
    startingRef.current = false;
    repromptCountRef.current = 0;
    voiceStateRef.current = "idle";
    setVoiceState("idle");
    setAssistantActive(false);
    setLiveTranscript("");
    setSpokenCaption("");
  };

  // 음성 비서: 브라우저 지원 감지 + 한국어 보이스 캐싱(마운트 1회).
  useEffect(() => {
    if (typeof window === "undefined") return;
    const synthOk = "speechSynthesis" in window;
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    setTtsSupported(synthOk);
    setSttSupported(!!SR);
    if (!synthOk) return;
    const loadVoices = () => { voicesRef.current = window.speechSynthesis.getVoices() || []; };
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
    return () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.onvoiceschanged = null;
      }
    };
  }, []);

  // 최신 추천 배열을 비동기 콜백 클로저에서 참조하기 위한 미러.
  useEffect(() => { recommendationsRef.current = recommendations; }, [recommendations]);

  // 새 추천 세트가 도착하면 음성 비서를 idle로 되돌린다(자동재생 정책 회피 — 재탭 요구, 매 시연 동일).
  useEffect(() => {
    setActiveRec(0);
    quietAssistant();
    // 새 추천 세트엔 이전 세트의 만족도 상태가 무의미하다. 같은 recommendationId 가 다시 와도
    // 새 카드의 👍/👎 가 잠기지 않도록 초기화한다.
    votedRef.current = new Set();
    skippedRef.current = new Set();
    setFeedbackVotes({});
  }, [recommendations]);

  // 온보딩 모달이 열리면 음성 비서 정지, 닫히면 온보딩 음성입력(recognitionRef)도 정지(이중 인식 충돌 방지).
  useEffect(() => {
    if (showOnboarding) {
      quietAssistant();
    } else {
      try { recognitionRef.current?.stop?.(); } catch { /* noop */ }
      setIsListening(false);
    }
  }, [showOnboarding]);

  // 탭이 숨겨지면(백그라운드) 발화/인식 정지 — 일부 브라우저의 발화 큐잉/정지 이슈 회피.
  useEffect(() => {
    if (typeof document === "undefined") return;
    const onVisibility = () => { if (document.hidden) quietAssistant(); };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  // 언마운트 시 정리(발화/인식/타이머).
  useEffect(() => {
    return () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
      try { assistantRecRef.current?.abort?.(); } catch { /* noop */ }
      if (listenTimeoutRef.current) clearTimeout(listenTimeoutRef.current);
      if (speakFollowupRef.current) clearTimeout(speakFollowupRef.current);
    };
  }, []);

  // Load User ID and Kakao Maps SDK
  useEffect(() => {
    // 1. Fetch User Session
    //    SessionBootstrap(익명 로그인)이 잡히면 실제 per-device id 를 쓴다. 아직 세션이 없거나
    //    프로젝트에서 익명 로그인이 비활성이면 목업 방문자로 폴백(기존 동작 유지, 무회귀).
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) {
        setUserId(session.user.id);
      } else {
        console.warn("No active session yet, using mock visitor until anonymous session bootstraps.");
        setUserId("a2222222-2222-2222-2222-222222222222"); // Fallback mock visitor ID
      }
    });

    // 1-1. 익명 세션이 (부트스트랩 지연으로) 뒤늦게 잡히면 실제 id 로 승격 → 추천이 실제 세션으로 재조회된다.
    //      body user_id 와 첨부 토큰(api-client)이 같은 세션에서 나오므로 백엔드 IDOR 가드와 정합.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) setUserId(session.user.id);
    });

    // 2. Load Kakao Maps Script
    const appKey = process.env.NEXT_PUBLIC_KAKAO_MAPS_APP_KEY || process.env.NEXT_PUBLIC_KAKAO_API_KEY || process.env.NEXT_PUBLIC_KAKAO_MAP_KEY || "";
    if (appKey) {
      const scriptId = "kakao-maps-sdk-recommend";
      let script = document.getElementById(scriptId) as HTMLScriptElement;

      if (!script) {
        script = document.createElement("script");
        script.id = scriptId;
        script.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${appKey}&autoload=false`;
        script.async = true;
        script.onload = () => {
          if (window.kakao && window.kakao.maps) {
            window.kakao.maps.load(() => setMapLoaded(true));
          }
        };
        document.head.appendChild(script);
      } else if (window.kakao && window.kakao.maps) {
        window.kakao.maps.load(() => setMapLoaded(true));
      }
    }

    return () => { subscription?.unsubscribe?.(); };
  }, []);

  // Fetch coordinates from params or fall back to browser Geolocation
  useEffect(() => {
    if (paramLat && paramLng) {
      setLat(parseFloat(paramLat));
      setLng(parseFloat(paramLng));
    } else if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          let userLat = pos.coords.latitude;
          let userLng = pos.coords.longitude;

          // 서비스 지역(지오펜스) 밖이면 지역 중심점으로 모킹 — 경계/중심은 lib/region.ts 단일 소스
          if (!isWithinPack(pack, userLat, userLng)) {
            userLat = pack.center.lat;
            userLng = pack.center.lng;
            console.log(`User is outside ${pack.name}. Mocking location to region center:`, userLat, userLng);
          }

          setLat(userLat);
          setLng(userLng);
        },
        (err) => {
          console.warn("Geolocation fallback failed, using default Gyeongju center.", err);
          // 위치 실패 시 조용히 안내 — 거리·도보 시간이 경주 중심 기준임을 알린다(무음 폴백 방지).
          toast.info(isPublic ? t("map.locationFallback") : t("region.locationFallback", { region: regionName }));
        }
      );
    }
  }, [paramLat, paramLng]);

  // 공유 유입 계측 — 공유 링크(ref=share)로 들어온 방문을 무인증 이벤트로 1회 기록한다(계약 6).
  // fire-and-forget: 실패해도 페이지 동작에 영향 없음(사용자에게 에러 노출 안 함).
  // 내부 검증 지역을 보는 동안은 보내지 않는다 — lib/analytics.track 과 같은 규칙(/events/track 은 인증이 없어 서버가 걸러 내지 못한다).
  useEffect(() => {
    if (searchParams.get("ref") === "share" && isPublicRegion(getActiveRegion())) {
      apiClient
        .post("/api/v1/events/track", { event: "share_visit", props: { ref: "share" } })
        .catch(() => { /* 계측 실패는 조용히 무시 */ });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load Original Facility Details
  useEffect(() => {
    // 대기 보드에서 왔으면 URL 의 종류로 먼저 채운다(I25) — 원래 장소 응답보다 대안 폴백이 먼저 돌아도 같은 종류를 묻는다.
    originalTypeRef.current = originTypeParam;
    // DB 에 없는 장소(namedOrigin)는 읽을 기록이 없다 — 주소의 이름·종류가 원래 장소의 전부다(아래 originalFacility).
    if (!facilityId) return;

    // 내부 검증 지역 — 원래 장소는 내부 계정 전용 경로의 그 지역 장소 목록에서 찾는다(Supabase 직접 읽기는 공개 지역 행만
    // 읽히므로 쓰지 않는다). 혼잡은 서버가 '지금' 이라고 판정한 구역 실측만.
    async function fetchOriginalFromRegion() {
      setLoadingOriginal(true);
      try {
        const res = await getInternalRegionInfrastructures(pack.id, {}, { timeoutMs: 10000 });
        const item = (Array.isArray(res?.items) ? res.items : []).find((f) => String(f.id) === facilityId);
        if (!item) {
          console.warn("Failed to load original facility details.");
          return;
        }
        const c = item.congestion;
        const level = c && c.isCurrent !== false && typeof c.level === "number" ? c.level : null;
        originalTypeRef.current = item.type;
        setOriginalFacility({
          id: item.id,
          name: item.name,
          type: item.type,
          congestionLevel: level,
          features: (item.features as Record<string, unknown> | null) || {},
        });
      } catch (err) {
        console.warn("Failed to fetch original facility:", err);
      } finally {
        setLoadingOriginal(false);
      }
    }

    async function fetchOriginalFacility() {
      setLoadingOriginal(true);
      try {
        const { data, error } = await supabase
          .from("facilities")
          .select(`
            id,
            name,
            type,
            features,
            congestion_logs (
              congestion_level,
              timestamp,
              source,
              evidence_tier
            )
          `)
          .eq("id", facilityId)
          .order("timestamp", { foreignTable: "congestion_logs", ascending: false })
          .limit(10, { foreignTable: "congestion_logs" })
          .single();

        let originalData = data;
        if (error || !data) {
          // 실데이터 전용: 목업 폴백 없음 — 조회 실패 시 원시설 카드는 빈 상태로 둔다.
          console.warn("Failed to load original facility details.");
          originalData = null;
        }

        if (originalData) {
          // '지금' 자격이 있는 관측(신뢰 등급 · 30분 이내)만 — 낡은 관측은 null 로 두고 아래 추정 피드가 '추정' 표시와 함께 말한다.
          // 로그 0건이면 null 유지 — 0.0(실측 여유)으로 합성하지 않는다(CONGESTION_TRUST_SPEC).
          const level = currentOriginLevel(originalData.congestion_logs);

          originalTypeRef.current = originalData.type;
          setOriginalFacility({
            id: originalData.id,
            name: originalData.name,
            type: originalData.type,
            congestionLevel: level,
            features: originalData.features || {},
          });
          // 정성 혼잡 관측만으로 대기시간을 역산하지 않는다. 검증 모델/실제 줄 데이터가 없으므로 "--" 유지.
        }
      } catch (err) {
        // 실데이터 전용: 목업 폴백 없음 — 원시설 카드는 빈 상태로 둔다.
        console.warn("Failed to fetch original facility:", err);
      } finally {
        setLoadingOriginal(false);
      }
    }

    if (pack.features.supabaseFallback) fetchOriginalFacility();
    else void fetchOriginalFromRegion();
  }, [facilityId, originTypeParam, pack.features.supabaseFallback, pack.id]);

  // 원래 장소에 실측 로그가 없으면 대기 보드와 같은 추정 피드에서 그 장소의 지금 등급을 읽는다(I25) —
  // 보드가 방금 '혼잡' 이라고 보여 준 곳을 이 화면이 '모름' 으로 말하지 않게. 실패하면 알약을 그리지 않는다.
  // 추정 피드는 경주 공영주차·관광 통계로 만든 값 — 그 기능이 꺼진 지역(내부 검증 지역)에서는 묻지 않는다.
  const needsOriginEstimate = regionFeatures.estimates && !loadingOriginal && originalFacility !== null && originalFacility.congestionLevel === null;
  useEffect(() => {
    if (!facilityId || !needsOriginEstimate) return;
    let alive = true;
    void (async () => {
      try {
        // 대기 보드 · 지도와 같은 피드 스냅숏(세션 공용) — 화면마다 다른 시각의 값을 말하지 않게, GET 도 한 번만.
        const feed = await loadSharedCongestionEstimates();
        if (!alive || !feed?.available) return;
        const parsed = parseCongestionEstimate(feed.estimates?.[facilityId]);
        if (parsed) setOriginEstimate({ id: facilityId, level: parsed.level });
      } catch { /* 추정 피드 없음 — 알약 없이 제목만 */ }
    })();
    return () => { alive = false; };
  }, [facilityId, needsOriginEstimate]);
  const originEstimateLevel = needsOriginEstimate && originEstimate?.id === facilityId ? originEstimate.level : null;
  const originGrade: { key: CongestionKey; estimated: boolean } | null =
    originalFacility?.congestionLevel != null
      ? { key: congestionKey(originalFacility.congestionLevel, busyAt), estimated: false }
      : originEstimateLevel !== null
        ? { key: congestionKey(originEstimateLevel, busyAt), estimated: true }
        : null;

  // 같은 SPOT 엔진의 by-type 경로 — 원래 장소의 유형으로 이 둘레를 묻는다. 대안 API 가 실패·타임아웃이면 최후 폴백이고,
  // DB 에 없는 장소(카카오 검색 결과)면 처음부터 이것이다(원래 장소 기록이 없어 대안 API 를 쓸 수 없다).
  // 유형은 클로저가 아니라 ref 에서 호출 시점에 읽는다(원래 장소가 effect 시작 뒤에 도착한다).
  const byTypeFallback = () =>
    recommendByType(
      originalTypeRef.current ?? "restaurant",
      { lat, lng },
      facilityId ? [facilityId] : [],
      5,
      loadTravelContext(),
      undefined,
      undefined,
      BY_TYPE_FALLBACK_TIMEOUT_MS,
    );

  // 대안 조회 한 곳(I25) — 대기 보드·고른 장소에서 왔으면 같은 종류부터 묻고, 비면 종류 없이 한 번 더 묻는다.
  // 모든 호출 경로(첫 조회·선호 반영·온보딩·다른 대안 보기)가 이 함수를 쓴다.
  const fetchAlternatives = async (): Promise<RecommendationResponse[]> => {
    // DB 에 없는 장소 — 원래 장소 효과가 주소의 종류를 ref 에 먼저 넣어 둔다(아래 effect 보다 먼저 돈다).
    if (namedOrigin) return byTypeFallback();
    if (candidateTypes.length > 0) {
      const typed = await getRecommendations(facilityId, { lat, lng }, loadTravelContext(), { candidateTypes });
      if (typed.length > 0) return typed;
    }
    return getRecommendations(facilityId, { lat, lng }, loadTravelContext());
  };

  // Check Cold Start & Fetch Recommendations
  useEffect(() => {
    if (!userId || !hasOrigin) return;
    let cancelled = false;  // in-flight 가드: lat/lng 늦은 갱신 등으로 인한 잔여 응답 경합 방지

    async function checkHistoryAndFetch() {
      setLoadingRecommendations(true);
      try {
        // 온보딩 완료 로컬 플래그: RLS 강화로 세션 없는(데모) 사용자는 recommendations count 가
        // 항상 0 으로 보이므로, DB count 만으로 판정하면 매 방문마다 온보딩이 뜬다(WS-A 후속).
        let onboardingDone = false;
        try {
          onboardingDone = localStorage.getItem("nextspot_onboarding_done") === "1";
        } catch { /* localStorage 차단 환경 — DB count 판정만 사용 */ }

        const { count, error } = await supabase
          .from("recommendations")
          .select("id", { count: "exact", head: true })
          .eq("user_id", userId);

        if (cancelled) return;
        if (!error && count === 0 && !onboardingDone) {
          setShowOnboarding(true);
          setLoadingRecommendations(false);
          return;
        }

        // 서버가 큐잉으로 느려진 창(무료 플랜 과부하·콜드 스타트)에서는 첫 시도가 타임아웃으로
        // 떨어질 수 있다 — 에러 화면 대신 짧은 백오프 뒤 1회 조용히 재시도한다(로더 유지).
        // 사용자에게는 '조금 더 긴 로딩'으로만 보인다.
        //
        // 최후 폴백 — 같은 SPOT 엔진의 by-type 경로(위 byTypeFallback)로 대안을 채운다(과부하 창에서도 응답 실측).
        // 반환 타입이 동일(RecommendationResponse[])해 화면 로직 변경 없음. 원 시설은 제외한다.
        let recommendationsList;
        // DB 에 없는 장소는 첫 조회가 이미 by-type 이다 — 비어도 같은 질문을 한 번 더 보내지 않는다.
        let triedByType = namedOrigin;
        try {
          recommendationsList = await fetchAlternatives();
        } catch (firstErr) {
          if (cancelled) return;
          if (isRequestTimeout(firstErr)) {
            // 45초 타임아웃이면 서버는 아직 그 계산을 하고 있을 수 있다. 같은 개인화 POST 를 다시 보내면
            // (캐시·단일 비행 없음, 기록 행도 한 번 더) 같은 계산이 두 번 돈다 — 바로 대안으로 간다.
            console.warn("추천 시간 초과 — 같은 요청을 다시 보내지 않고 by-type 엔진 폴백:", firstErr);
            triedByType = true;
            recommendationsList = await byTypeFallback();
          } else {
            console.warn("추천 1차 실패 — 2.5초 후 1회 재시도:", firstErr);
            await new Promise((resolve) => setTimeout(resolve, 2500));
            if (cancelled) return;
            try {
              recommendationsList = await fetchAlternatives();
            } catch (secondErr) {
              if (cancelled) return;
              console.warn("추천 2차 실패 — by-type 엔진 폴백:", secondErr);
              triedByType = true;
              recommendationsList = await byTypeFallback();
            }
          }
        }
        if (cancelled) return;
        // 개인화 추천이 비어 오면(밤에 이 장소 주변이 다 닫혔을 때 등) 같은 유형 대안을 by-type 엔진으로 한 번만
        // 더 찾는다 — 대기 보드에서 눌러 들어온 화면이 빈 목록으로 끝나지 않게. 이 조회가 실패하면 빈 결과 그대로.
        if (recommendationsList.length === 0 && !triedByType) {
          try {
            recommendationsList = await byTypeFallback();
          } catch (fallbackErr) {
            console.warn("빈 추천 뒤 by-type 대안 조회 실패 — 빈 결과로 둔다:", fallbackErr);
          }
          if (cancelled) return;
        }
        setRecommendations(recommendationsList);
        setLoadFailed(false);
      } catch (err) {
        if (cancelled) return;
        // 실데이터 전용: FastAPI 미가용 시 목업 폴백 없이 빈 추천(빈 상태 UI)으로 처리한다.
        console.warn("Error calling FastAPI, showing empty recommendations:", err);
        setRecommendations([]);
        setLoadFailed(true);
      } finally {
        if (!cancelled) setLoadingRecommendations(false);
      }
    }

    checkHistoryAndFetch();
    return () => { cancelled = true; };
    // originalFacility 를 deps 에 넣지 않음: 매번 새 객체로 세팅돼 추천을 이중 fetch 시키던 경합의 원인이었다.
    // fetchAlternatives 는 렌더마다 새 함수지만 읽는 값(facilityId·이름·lat·lng·종류)은 deps 와 같다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, facilityId, hasOrigin, lat, lng]);

  // 음성 입력 시작 (Web Speech API). 미지원 브라우저는 텍스트 입력으로 폴백.
  const startVoice = () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      toast.error(t("recommend.voiceUnsupported"));
      return;
    }
    try {
      const rec = new SR();
      rec.lang = speechLang;
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (e: SpeechRecognitionEvent) => {
        const transcript = e.results?.[0]?.[0]?.transcript ?? "";
        if (!transcript) return;
        // 취향 받아쓰기는 검색칸도 음성 비서도 아니라 문장은 남기지 않는다 — 말했다는 사실과 길이만(lib/actionLog).
        logAction("voice", { source: "preference", phase: "final", length: transcript.length });
        setNlText((prev) => (prev ? prev + " " : "") + transcript);
      };
      rec.onend = () => setIsListening(false);
      rec.onerror = () => {
        setIsListening(false);
        toast.error(t("recommend.voiceFailed"));
      };
      recognitionRef.current = rec;
      setIsListening(true);
      rec.start();
    } catch {
      setIsListening(false);
      toast.error(t("recommend.voiceStartFailed"));
    }
  };

  const stopVoice = () => {
    try {
      recognitionRef.current?.stop();
    } catch {
      /* noop */
    }
    setIsListening(false);
  };

  // 자연어 → 백엔드 키워드 파싱 → 선호 벡터/카테고리 반영 (서버가 저장까지 수행)
  const handleNlAnalyze = async () => {
    if (!nlText.trim()) {
      toast.info(t("recommend.nlEmpty"));
      return;
    }
    setIsParsingNl(true);
    try {
      const result = await parsePreference(nlText.trim());
      // llmStatus 는 신버전 백엔드만 준다 — 없으면 배지 미발행(구버전 응답 무해).
      dispatchPrefLlmDebug(result.llmStatus);
      // 백엔드 summary(한국어 단일) 대신 구조화 코드로 로케일별 요약을 조립한다.
      setNlSummary(buildNlSummary(t, result.preferredCategories ?? [], result.attributes ?? []));
      // 서버가 **실제로 반영했는가**를 본다. 2xx 만 보고 '반영했어요' 라고 말하면,
      // 아무 선호도 못 알아들어 서버가 아무것도 쓰지 않은 경우에도 성공이라고 말하게 된다.
      // (구버전 백엔드는 applied 를 안 준다 — undefined 는 '모른다' 라 종전대로 성공 처리한다.)
      if (result.applied === false) {
        setNlApplied(false);
        toast.info(
          result.reason === "storage_unavailable"
            ? t("recommend.nlSaveFailed")
            : t("recommend.nlNotApplied"),
        );
        return;
      }
      if (result.preferredCategories?.length) {
        setSelectedOnboardingCats(result.preferredCategories);
      }
      setNlApplied(true);
      toast.success(result.isFallback ? t("recommend.nlAppliedKeyword") : t("recommend.nlAppliedAi"));
    } catch (err) {
      // 서버 연결 실패 시 클라이언트 키워드 폴백 — 데모가 끊기지 않게.
      console.warn("NL preference parse failed, client-side keyword fallback:", err);
      const low = nlText.toLowerCase();
      const kw: Record<string, string[]> = {
        restaurant: ["식당", "밥", "점심", "먹", "맛집", "한식", "국밥", "고기", "분식"],
        cafe: ["카페", "커피", "디저트", "빵", "베이커리", "감성"],
        attraction: ["관광", "명소", "구경", "유적", "첨성대", "대릉원", "야경"],
        culture: ["문화", "박물관", "전시", "한옥", "공예", "체험", "고택"],
      };
      const cats = Object.entries(kw)
        .filter(([, ws]) => ws.some((w) => low.includes(w)))
        .map(([c]) => c);
      if (cats.length) {
        setSelectedOnboardingCats(cats);
        setNlSummary(t("recommend.nlSummaryFallback"));
        setNlApplied(true);
        toast.success(t("recommend.nlAppliedKeyword2"));
      } else {
        toast.error(t("recommend.nlAnalyzeFailed"));
      }
    } finally {
      setIsParsingNl(false);
    }
  };

  // 자연어 선호 반영 후 바로 추천 받기 (parse 단계에서 서버가 이미 벡터/카테고리 저장)
  const handleApplyNlAndFetch = async () => {
    if (!userId || !hasOrigin) return;
    stopVoice();
    setShowOnboarding(false);
    setLoadingRecommendations(true);
    try {
      const list = await fetchAlternatives();
      setRecommendations(list);
      setLoadFailed(false);
    } catch (err) {
      // 실데이터 전용: 목업 폴백 없음 — 빈 추천(빈 상태 UI)으로 처리한다.
      console.warn("Fetch after NL preference failed, showing empty recommendations:", err);
      setRecommendations([]);
      setLoadFailed(true);
    } finally {
      setLoadingRecommendations(false);
    }
  };

  // Handle Onboarding Preferences Submission
  const handleOnboardingSubmit = async () => {
    if (selectedOnboardingCats.length < 3) {
      toast.info(t("recommend.selectAtLeast3"));
      return;
    }
    if (!userId || !hasOrigin) return;

    setIsOnboardingSubmitting(true);
    try {
      // 1. Update preferred categories in Postgres users table
      const { error } = await supabase
        .from("users")
        .update({ preferred_categories: selectedOnboardingCats })
        .eq("id", userId);

      if (error) {
        console.warn("Supabase user update skipped/failed (common in mock session):", error);
      }

      setShowOnboarding(false);
      try {
        localStorage.setItem("nextspot_onboarding_done", "1");
      } catch { /* localStorage 차단 환경 — 무시 */ }
      toast.success(t("recommend.prefSaved"));

      // 2. Fetch recommendations — 선호 벡터가 없으면 FastAPI가 방금 갱신한 users.preferred_categories 로
      // 카테고리 평균 벡터를 생성해 Supabase에 저장한 뒤 추천을 계산한다(로컬 연산, 외부 벡터 DB 없음).
      setLoadingRecommendations(true);
      const recommendationsList = await fetchAlternatives();
      setRecommendations(recommendationsList);
      setLoadFailed(false);
    } catch (err) {
      // 실데이터 전용: FastAPI 추천 실패 시 목업 폴백 없이 빈 추천(빈 상태 UI)으로 처리한다.
      console.warn("Error during onboarding recommend fetch:", err);
      setRecommendations([]);
      setLoadFailed(true);
      setShowOnboarding(false);
    } finally {
      setIsOnboardingSubmitting(false);
      setLoadingRecommendations(false);
    }
  };

  // CTA Click: Accept Alternative
  const handleAccept = async (rec: RecommendationResponse, navigationMode: 'walk' | 'car' = 'walk') => {
    quietAssistant(); // 음성 비서 진행 중이면 정리(수동/음성 수락 공통)
    toast.success(t("recommend.acceptStart"));
    recordActiveTrip({
      id: rec.facility.id, name: rec.facility.name, type: rec.facility.type,
      latitude: rec.facility.latitude, longitude: rec.facility.longitude,
    }, { recommendationId: rec.recommendationId, walkMinutes: rec.breakdown.travelTime, context: loadTravelContext() as unknown as Record<string, unknown>, navigationMode });
    track('navigation_started', {
      facility_type: rec.facility.type,
      navigation_mode: navigationMode,
      walk_minutes: Math.round(rec.breakdown.travelTime),
    });
    // 방문 결과의 첫 단계 — 지도(/main)와 같은 기록을 남긴다. 이게 없으면 이 화면에서 수락한 추천의 '도착 확인'이
    // 서버에서 409(앞 단계 없음)로 거절돼 도착·평가가 집계에서 빠진다(P0-5b 도착 확인 수).
    queueRecommendationOutcome(rec.recommendationId, 'navigation_started');
    if (navigationMode === 'walk') {
      toast.info(t('trip.selectWalking'));
      openWalkingDirections(rec.facility);
    } else {
      toast.info(t('trip.driveBasisHint'));
      openDrivingDirections(rec.facility);
    }
    try {
      markTasteFeedback(); // 마이페이지 레이더의 '실시간 학습 반영' 조건(lib/tasteBadge)
      await submitFeedback(rec.recommendationId, "accepted_visit_intent");
    } catch (err) {
      console.warn("Error submitting accepted feedback:", err);
    }
  };

  const needsHoursCheck = (rec: RecommendationResponse) =>
    rec.openStatusAtArrival === 'needs_confirmation'
    && (rec.facility.type === 'cafe' || rec.facility.type === 'restaurant');

  const kakaoDetailsUrl = (rec: RecommendationResponse) => {
    const features = rec.facility.features as Record<string, unknown> | null | undefined;
    const placeId = String(features?.kakaoPlaceId ?? features?.kakao_place_id ?? '').trim();
    const storedUrl = String(features?.kakaoPlaceUrl ?? features?.kakao_place_url ?? '').trim();
    if (storedUrl) return storedUrl.replace(/^http:\/\/place\.map\.kakao\.com/i, 'https://place.map.kakao.com');
    if (placeId) return `https://place.map.kakao.com/${placeId}`;
    return `https://map.kakao.com/?q=${encodeURIComponent(`${rec.facility.name} ${rec.facility.address ?? (pack.addressToken || '경주')}`)}`;
  };

  const requestAccept = (rec: RecommendationResponse, navigationMode: 'walk' | 'car' = 'walk') => {
    if (!needsHoursCheck(rec)) {
      void handleAccept(rec, navigationMode);
      return;
    }
    quietAssistant();
    setHoursPrompt({ recommendationId: rec.recommendationId, navigationMode });
    setHoursSubmitError(false);
    window.open(kakaoDetailsUrl(rec), '_blank', 'noopener,noreferrer');
  };

  const submitHoursStatus = async (rec: RecommendationResponse, status: 'open' | 'closed') => {
    if (hoursSubmitting) return;
    setHoursSubmitting(true);
    setHoursSubmitError(false);
    try {
      let result: AvailabilityReportResult | null;
      try {
        // 내부 검증 지역은 자리·영업 제보를 받지 않는다(서버도 404) — 기록하지 않은 답(게스트 403 과 같은 길)으로 잇는다.
        result = regionFeatures.availabilityReports ? await reportFacilityAvailability(rec.facility.id, status) : null;
      } catch (err) {
        // 서버가 이 답을 받지 않는 경우 — 게스트(403)와 같은 네트워크의 다른 계정이 이미 알린 장소(429).
        // 이유는 apps/api/app/routers/reports.py 상단. 그 사람의 판단으로 수락·제외는 그대로 잇되, 기록된 근거가
        // 아니므로 availabilityEvidence 는 바꾸지 않는다.
        const notRecorded = httpStatus(err);
        if (notRecorded !== 403 && notRecorded !== 429) throw err;
        result = null;
      }
      setHoursPrompt(null);
      if (status === 'closed') {
        setRecommendations((current) => current.filter(
          (item) => item.recommendationId !== rec.recommendationId,
        ));
        toast.info(t('card.hoursClosedRemoved'));
        return;
      }
      const confirmed: RecommendationResponse = {
        ...rec,
        openStatusAtArrival: 'open_expected',
        facility: result ? { ...rec.facility, availabilityEvidence: result } : rec.facility,
      };
      setRecommendations((current) => current.map((item) => (
        item.recommendationId === rec.recommendationId ? confirmed : item
      )));
      await handleAccept(confirmed, hoursPrompt?.navigationMode ?? 'walk');
    } catch {
      setHoursSubmitError(true);
    } finally {
      setHoursSubmitting(false);
    }
  };

  // 추천 카드별 만족도 피드백(👍/👎) → helpful / not_helpful. 추천 품질 신호일 뿐이므로 선호 벡터는
  // 건드리지 않는다 — 예전엔 accepted/rejected 로 보내 '보기엔 좋았다'는 신호가 방문 수락과 같은 +10%,
  // '별로'가 명시 거절과 같은 -5% 로 학습돼 벡터를 오염시켰다(감사 P1-1).
  // 목업/합성 추천은 DB 행이 없어 서버 호출을 건너뛰고 UI 상태/토스트만 갱신한다(데모 무중단).
  const handleSatisfactionFeedback = async (rec: RecommendationResponse, vote: "up" | "down") => {
    // 동기 가드(ref): 상태 반영(리렌더) 전 빠른 연타도 차단. feedbackVotes 가드/버튼 숨김은 보조.
    if (votedRef.current.has(rec.recommendationId) || feedbackVotes[rec.recommendationId]) return;
    votedRef.current.add(rec.recommendationId);
    setFeedbackVotes((prev) => ({ ...prev, [rec.recommendationId]: vote }));
    toast.success(
      vote === "up"
        ? t("recommend.feedbackUp")
        : t("recommend.feedbackDown")
    );
    if (isSyntheticRecommendationId(rec.recommendationId)) return; // 데모/합성 추천은 서버에 기록 없음
    try {
      markTasteFeedback();
      await submitFeedback(rec.recommendationId, vote === "up" ? "helpful" : "not_helpful");
    } catch (err) {
      console.warn("만족도 피드백 전송 실패(데모 동작에는 영향 없음):", err);
    }
  };

  // 음성 '다음' → skipped. '지금은 넘김'일 뿐 취향 거절이 아니라 학습이 없다(백엔드가 벡터를 건드리지 않음).
  // 음성 흐름을 막지 않도록 fire-and-forget — 전송 결과와 무관하게 다음 카드로 진행한다.
  const sendSkipped = (rec: RecommendationResponse) => {
    if (isSyntheticRecommendationId(rec.recommendationId)) return;
    if (skippedRef.current.has(rec.recommendationId)) return;
    skippedRef.current.add(rec.recommendationId);
    submitFeedback(rec.recommendationId, "skipped").catch((err) => {
      console.warn("건너뛰기 피드백 전송 실패(데모 동작에는 영향 없음):", err);
    });
  };

  // "다른 대안 보기" Click: Reject current top 3, fetch next 3
  const handleRejectAllAndRefresh = async () => {
    if (recommendations.length === 0 || !hasOrigin) return;
    quietAssistant(); // 음성 비서 진행 중이면 정리(수동/음성 새로고침 공통)
    setIsRefreshing(true);
    try {
      // 1. 보이던 묶음 전체를 dismissed_batch 로 전송 — '이 목록 말고 다른 걸 보여줘'는 개별 장소에 대한
      //    명시 거절이 아니다. 예전엔 rejected 로 보내 화면에 뜬 것만으로 3곳 전부 -5% 감점되던 문제(감사 P1-1).
      //    목업/합성 id 는 DB 기록이 없어 404 이므로 스킵하고, 개별 실패도 allSettled 로 삼켜
      //    한 건 실패가 전체를 깨뜨리지 않게 한다(handleSatisfactionFeedback 과 대칭).
      await Promise.allSettled(
        recommendations
          .filter((rec) => !isSyntheticRecommendationId(rec.recommendationId))
          .map((rec) => submitFeedback(rec.recommendationId, "dismissed_batch"))
      );

      // 2. 새 추천 시도. 실패해도 전체 흐름을 깨지 않고 빈 추천(빈 상태 UI)으로 처리한다(실데이터 전용).
      try {
        const fresh = await fetchAlternatives();
        setRecommendations(fresh);
        setLoadFailed(false);
      } catch (e) {
        console.warn("refresh fetch failed, showing empty recommendations:", e);
        setRecommendations([]);
        setLoadFailed(true);
      }
      toast.success(t("recommend.refreshed"));
    } catch (err) {
      console.warn("Error during rejecting and refreshing:", err);
      toast.error(t("recommend.refreshError"));
    } finally {
      setIsRefreshing(false);
    }
  };

  // ───────────────────────── 음성 비서 헬퍼 ─────────────────────────
  // (forward 참조는 모두 이벤트/타이머에서 실행되므로 런타임에 안전 — 컴포넌트 본문이 끝난 뒤 호출됨)
  // 고른 언어로 말하고 듣는다(계획 B5 I21) — 영어 화면에서 한국어 목소리가 영어 문장을 읽던 문제.
  const speechLang = speechLangFor(locale);

  // 한 문장 발화. 상태 전이는 호출자가 관리. onEnd는 정상/오류/미지원/음소거 모두에서 호출(흐름 보장).
  const speak = (text: string, onEnd?: () => void) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window) || mutedRef.current) {
      onEnd?.();
      return;
    }
    try {
      window.speechSynthesis.cancel(); // 이전 큐 비움(중복/겹침 발화 방지)
      const u = new SpeechSynthesisUtterance(text.slice(0, 300));
      u.lang = speechLang;
      u.rate = 1.05;
      u.pitch = 1.0;
      const v = pickVoice(voicesRef.current || [], speechLang);
      if (v) u.voice = v;
      u.onend = () => onEnd?.();
      u.onerror = () => onEnd?.();
      window.speechSynthesis.speak(u);
    } catch {
      onEnd?.();
    }
  };

  const clearListenTimeout = () => {
    if (listenTimeoutRef.current) {
      clearTimeout(listenTimeoutRef.current);
      listenTimeoutRef.current = null;
    }
  };

  // 발화 종료 후 STT 시작 예약(추적되는 타이머 — quietAssistant가 정리). 0.5s 지연으로 스피커 잔향 self-trigger 방지.
  const scheduleListen = () => {
    if (speakFollowupRef.current) clearTimeout(speakFollowupRef.current);
    if (voiceStateRef.current === "idle") return;
    speakFollowupRef.current = window.setTimeout(() => {
      speakFollowupRef.current = null;
      if (voiceStateRef.current !== "idle") startAssistantListening();
    }, 500);
  };

  const finishAssistant = (text?: string) => {
    clearListenTimeout();
    if (speakFollowupRef.current) { clearTimeout(speakFollowupRef.current); speakFollowupRef.current = null; }
    try { assistantRecRef.current?.abort?.(); } catch { /* noop */ }
    startingRef.current = false;
    repromptCountRef.current = 0;
    voiceStateRef.current = "idle";
    setVoiceState("idle");
    setAssistantActive(false);
    setLiveTranscript("");
    setSpokenCaption("");
    if (text) speak(text);
    else if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
  };

  const advanceOrFinish = (fromIndex?: number) => {
    const recs = recommendationsRef.current;
    const base = fromIndex ?? activeRecIndexRef.current;
    const next = base + 1;
    if (next < recs.length) {
      repromptCountRef.current = 0;
      speakCard(next);
    } else {
      finishAssistant(t("recommend.voiceAllDone"));
    }
  };

  const handleNoResponse = () => {
    if (voiceStateRef.current === "idle") return;
    if (repromptCountRef.current < 1) {
      repromptCountRef.current += 1;
      const msg = t("recommend.voiceReprompt");
      setVoice("speaking");
      setSpokenCaption(msg);
      speak(msg, () => scheduleListen());
    } else {
      repromptCountRef.current = 0;
      advanceOrFinish();
    }
  };

  // cardIndex = 이 응답이 가리키는 카드(듣기 세션 시작 시 고정). activeRecIndexRef를 다시 읽지 않아 stale 방지.
  const handleVoiceIntent = (alts: string[], cardIndex: number) => {
    if (voiceStateRef.current === "idle") return;
    setVoice("thinking");
    repromptCountRef.current = 0;
    const recs = recommendationsRef.current;
    const rec = recs[cardIndex];
    if (!rec) {
      finishAssistant();
      return;
    }
    const sayThen = (msg: string, then: () => void) => {
      setVoice("speaking");
      setSpokenCaption(msg);
      speak(msg, then);
    };
    const intent = classifyIntent(alts, locale);
    switch (intent) {
      case "cancel":
        finishAssistant(t("recommend.voiceEnd"));
        break;
      case "rejectAll":
        // 확인 멘트를 끝까지 들려준 뒤 새로고침(직후 호출하면 그 핸들러의 quietAssistant가 발화를 끊음).
        sayThen(t("recommend.voiceFindNew"), () => handleRejectAllAndRefresh());
        break;
      case "accept":
        // 확인 멘트를 끝까지 들려준 뒤 길안내(onEnd 시점엔 발화가 끝나 handleAccept의 cancel이 무해).
        sayThen(t("recommend.voiceGuiding"), () => requestAccept(rec));
        break;
      case "detail": {
        const waitTime = rec.breakdown?.waitTime;
        const travelTime = String(displayWalkingMinutes(rec.breakdown?.travelTime, rec.distanceM));
        const preferencePct = Math.round((rec.breakdown?.preference || 0) * 100);
        sayThen(
          t(waitTime == null ? "recommend.voiceDetailNoWait" : "recommend.voiceDetail", {
            wait: waitTime == null ? '' : String(Math.max(1, Math.round(waitTime))), // 음성도 정수 분으로 읽는다
            travel: travelTime,
            pref: preferencePct,
          }),
          () => scheduleListen()
        );
        break;
      }
      case "negative":
        handleSatisfactionFeedback(rec, "down");
        sayThen(t("recommend.voiceThanksNext"), () => advanceOrFinish(cardIndex));
        break;
      case "next":
        // 음성 '다음' = skipped(학습 없음). 'negative'(별로)와 달리 품질 신호조차 아니다.
        sendSkipped(rec);
        sayThen(t("recommend.voiceNext"), () => advanceOrFinish(cardIndex));
        break;
      default: // unknown
        handleNoResponse();
    }
  };

  const startAssistantListening = () => {
    if (typeof window === "undefined") return;
    if (voiceStateRef.current === "idle") return;
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      // STT 미지원: 발화는 끝났고 카드 버튼으로 응답 유도(자막 안내). 권한 루프 없음.
      setSttSupported(false);
      setVoice("listening");
      setLiveTranscript("");
      return;
    }
    if (startingRef.current) return;
    startingRef.current = true;
    const idxForThisListen = activeRecIndexRef.current; // 이 듣기 세션이 묻는 카드 인덱스를 고정(stale 방지)
    try { assistantRecRef.current?.abort?.(); } catch { /* noop */ }
    try {
      const rec = new SR();
      rec.lang = speechLang;
      rec.interimResults = true; // 부분 인식 자막
      rec.continuous = false;
      rec.maxAlternatives = 3; // 키워드 매칭 폭 확대(하나라도 매칭되면 채택)
      rec.onresult = (e: SpeechRecognitionEvent) => {
        let interim = "";
        let finalAlts: string[] | null = null;
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i];
          if (r.isFinal) {
            finalAlts = [];
            for (let j = 0; j < r.length; j++) finalAlts.push(r[j].transcript);
          } else {
            interim += r[0]?.transcript || "";
          }
        }
        if (interim) setLiveTranscript(interim);
        if (finalAlts) {
          if (voiceStateRef.current !== "listening") return; // thinking/acting 중 추가 final 무시
          clearListenTimeout();
          setLiveTranscript(finalAlts[0] || "");
          logVoice(finalAlts[0] || "", "assistant"); // 알아들은 문장만(가려서) — 녹음은 남기지 않는다(lib/actionLog)
          handleVoiceIntent(finalAlts, idxForThisListen);
        }
      };
      rec.onerror = (e: SpeechRecognitionErrorEvent) => {
        startingRef.current = false;
        clearListenTimeout();
        const err = e?.error;
        if (err === "not-allowed" || err === "service-not-allowed") {
          setSttSupported(false);
          toast.info(t("recommend.micDenied"));
          voiceStateRef.current = "idle";
          setVoiceState("idle");
          setAssistantActive(false); // 권한 거부 시 비서 종료(assistantActive=true로 남는 UI 불일치 방지)
          setSpokenCaption("");
          return;
        }
        if (voiceStateRef.current === "listening") handleNoResponse(); // no-speech/aborted
      };
      rec.onend = () => {
        startingRef.current = false;
      };
      assistantRecRef.current = rec;
      setVoice("listening");
      setLiveTranscript("");
      rec.start();
      clearListenTimeout();
      listenTimeoutRef.current = window.setTimeout(() => {
        try { assistantRecRef.current?.stop?.(); } catch { /* noop */ }
        if (voiceStateRef.current === "listening") handleNoResponse();
      }, 7000); // 무응답 7초 → 재안내(1회) → 소극 진행
    } catch {
      startingRef.current = false;
      handleNoResponse();
    }
  };

  const speakCard = (index: number) => {
    const recs = recommendationsRef.current;
    if (!recs || index < 0 || index >= recs.length) {
      finishAssistant();
      return;
    }
    setActiveRec(index);
    const rec = recs[index];
    const localizedFallback = buildFallbackReason(
        t,
        rec.facility.name,
        typeof rec.breakdown?.waitTime === 'number' ? rec.breakdown.waitTime : null,
        rec.distanceM,
        // 원시 congestionLevel 이 아니라 '지금 주장해도 되는' 값 — 배지와 문장(그리고 음성)이
        // 다른 말을 하지 않게 한다. 서버는 한국어 사유에서 이미 같은 판단을 한다.
        assertableCongestionLevel(rec),
      );
    const reasonText = locale === 'ko' && rec.reason ? rec.reason : localizedFallback;
    const reasonTrimmed = (reasonText || "").slice(0, 200).trim();
    // 이유가 이미 이름을 말하면(서버 '… 추천: …' · 현지어 '{name} is a 3-min walk away') 이름을 다시 읽지 않는다.
    const sentence = buildRankedCardSentence(t, index + 1, rec.facility.name, reasonTrimmed);
    setVoice("speaking");
    setSpokenCaption(sentence); // 발화 텍스트를 자막으로(청각 정보 시각 동시 제공 + 추천 사유 가시화)
    speak(sentence, () => scheduleListen());
  };

  // 제스처 게이트: 오브/칩 onClick 콜백 동기 스택 안에서 첫 발화 → 자동재생 정책 통과.
  const startAssistant = () => {
    if (typeof window === "undefined") return;
    if (!("speechSynthesis" in window)) {
      toast.info(t("recommend.ttsUnsupported"));
      return;
    }
    if (!recommendationsRef.current.length) return;
    voiceUnlockedRef.current = true;
    mutedRef.current = false;
    setAssistantMuted(false);
    setAssistantActive(true);
    repromptCountRef.current = 0;
    try {
      const warm = new SpeechSynthesisUtterance(" "); // audio context 워밍업(첫 발화 누락 방지)
      warm.volume = 0;
      window.speechSynthesis.speak(warm);
    } catch { /* noop */ }
    speakCard(0);
  };

  const onOrbClick = () => {
    if (!assistantActive) {
      startAssistant();
      return;
    }
    // 발화 중 탭 = 바지인(말 끊고 바로 듣기)
    if (voiceStateRef.current === "speaking") {
      if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
      startAssistantListening();
      return;
    }
    quietAssistant();
  };

  const toggleAssistantMute = () => {
    const next = !mutedRef.current;
    mutedRef.current = next;
    setAssistantMuted(next);
    if (next && typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      // 발화 중 음소거 시 utterance.onend가 안 와 흐름이 멈출 수 있으니 곧바로 듣기로 전환(STT는 유지).
      if (voiceStateRef.current === "speaking") {
        if (speakFollowupRef.current) { clearTimeout(speakFollowupRef.current); speakFollowupRef.current = null; }
        startAssistantListening();
      }
    }
  };

  const getTypeName = (type: string) => {
    switch (type) {
      case "restaurant":
        return t("category.restaurant");
      case "cafe":
        return t("category.cafe");
      case "attraction":
        return t("category.attraction");
      case "culture":
        return t("category.culture");
      default:
        return t("course.typeFallback");
    }
  };

  // 카테고리 칩: id 는 로직 키(선택·저장·백엔드), 표시명은 category.* 사전에서, 이모지는 디자인 유지.
  const categoriesList = [
    { id: "restaurant", labelKey: "category.restaurant", emoji: "🍴" },
    { id: "cafe", labelKey: "category.cafe", emoji: "☕" },
    { id: "attraction", labelKey: "category.attraction", emoji: "📸" },
    { id: "culture", labelKey: "category.culture", emoji: "🏛️" },
  ];

  // 원래 장소 없이 마운트가 끝났다면(깨진 공유 링크·URL 직접 입력 — 시설 id 도, 종류가 붙은 이름도 없다) 데이터 로드
  // 이펙트가 전부 빠진다 — 위 effect 가 /main 으로 보내는 동안 빈 한지 바탕만 둔다.
  if (mounted && !hasOrigin) {
    return <main className="min-h-screen bg-hanji" />;
  }

  // ── 머리글 한 덩어리(P11) ──────────────────────────────────────────────────────────────────
  // 예전에는 히어로 카드 · 원래 장소 카드 · '실시간 추천 대안 (최대 5개)' 세 머리가 쌓여 첫 화면에 대안 사진이 없었다.
  // 이제 제목 한 줄이 무엇을 보여 주는지 말한다 — 걷는 시간을 그 장소에서 쟀으면(대기 보드 · 내 위치를 모르는 '대신 갈 곳
  // 보기') '{장소}에서 걸어서 갈 수 있는 곳', 아니면 '{장소} 대신 갈 만한 N곳'. 대안이 없으면 결과를 약속하지 않고 이름만.
  const originName = originalFacility?.name ?? null;
  const headerTitle = !originName
    ? t("recommend.heroTitle")
    : noAlternatives
      ? originName
      : walkFromPlace
        ? t("recommend.headerFrom", { name: originName })
        : !loadingRecommendations && recommendations.length > 0
          ? t(countKey("recommend.headerInstead", recommendations.length), { name: originName, n: recommendations.length })
          : t("recommend.headerInsteadPending", { name: originName });
  // 원래 장소의 붐빔 알약 — 붐비면 terracotta, 한산·여유면 jade. 보통·모름이면 그리지 않는다(제목이 이미 이름을 말한다).
  // 한국어 조사는 받침으로 고른다('경주 첨성대는' · '국립경주박물관은') — '은(는)' 을 화면에 쓰지 않는다.
  const originSubject = originName ? (locale === "ko" ? withTopicJosa(originName) : originName) : "";
  const originPillTone =
    originGrade?.key === "busy" ? "busy" : originGrade?.key === "quiet" || originGrade?.key === "relaxed" ? "calm" : null;
  // 같은 종류로 물었는데 다른 종류가 섞여 왔는가(종류 없이 다시 물은 폴백) — 머리글 아래 안내 한 줄.
  const otherKindsShown = !loadingRecommendations && showsOtherKinds(candidateTypes, recommendations);
  // 대안들의 추정 붐빔이 한 등급이면(I03) 머리 아래 한 줄로 한 번만 — 원래 장소 알약이 이미 같은 말을 하면 생략.
  // 대안들의 취향 일치율 — 모두 같은 숫자면 앞면 칩에서 말하지 않는다(faceTastePercent).
  const tastePeers = recommendations.map((rec) => Math.round((rec.breakdown?.preference || 0) * 100));
  const altSpread = boardCrowdSpread(
    recommendations
      .map((rec) => congestionDisplay(rec).estimate?.level)
      .filter((level): level is number => typeof level === "number"),
    busyAt,
  );

  return (
    <main className="min-h-screen bg-hanji text-muk p-4 md:p-8 max-md:pb-[calc(var(--tourist-nav-clearance)+env(safe-area-inset-bottom))] flex flex-col justify-between items-center relative overflow-hidden">
      {/* 배경 은은한 노을·금빛 광원 (콜드 blue/purple 글로우 대체) */}
      <div className="absolute top-[-20%] left-[-10%] w-[600px] h-[600px] rounded-full bg-sunset-1/10 blur-[120px] pointer-events-none" />
      <div className="absolute bottom-[-10%] right-[-10%] w-[600px] h-[600px] rounded-full bg-gold/10 blur-[120px] pointer-events-none" />

      {/* 데스크톱(≥1024)은 넓게 — 대안 카드를 두 줄로 나란히 놓는다. */}
      <div className="w-full max-w-md md:max-w-2xl lg:max-w-5xl space-y-5 relative z-10 flex-1 py-4">
        {/* 상단 바 — 뒤로가기(44px 터치)만 별도 행으로 분리해 아래 머리글이 시선의 출발점이 되게 한다
            (/waiting 상단 바와 동일 문법). */}
        <button
          type="button"
          onClick={() => { quietAssistant(); router.push("/main"); }}
          aria-label={t("recommend.backToMap")}
          className="toss-pressable flex shrink-0 items-center justify-center w-11 h-11 rounded-full bg-white/90 border border-line shadow-[0_2px_10px_rgba(43,35,32,0.1)] text-muk hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
        >
          <ArrowLeft size={18} />
        </button>

        {/* 머리글 한 덩어리 — 브랜드 칩 → 제목 한 줄 → 원래 장소의 붐빔 알약 → 한 줄 가치. */}
        <section className="rounded-2xl border border-line/70 bg-hanji-deep/45 p-4 md:p-5 space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center w-fit px-2.5 py-1 rounded-full bg-gold/15 border border-gold/30 text-[11px] font-bold text-gold-deep">
              {t("recommend.headerBrand")}
            </span>
            <NowChip />
          </div>
          {loadingOriginal ? (
            <div className="space-y-2 animate-pulse" aria-hidden>
              <div className="h-7 w-3/4 rounded-md bg-hanji-deep" />
              <div className="h-4 w-1/2 rounded-md bg-hanji-deep" />
            </div>
          ) : (
            <h1 className="text-[22px] md:text-[28px] font-serif font-black text-muk leading-[1.2] tracking-tight break-words">
              {headerTitle}
            </h1>
          )}
          {originName && originPillTone && (
            <p
              data-testid="recommend-origin-pill"
              className={`inline-flex flex-wrap items-center gap-1.5 rounded-full border px-3 py-1 text-[13px] font-bold ${
                originPillTone === "busy"
                  ? "border-terracotta/30 bg-terracotta/10 text-terracotta"
                  : "border-jade/30 bg-jade/10 text-jade"
              }`}
            >
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${originPillTone === "busy" ? "bg-terracotta animate-pulse" : "bg-jade"}`}
                aria-hidden
              />
              {t(originPillTone === "busy" ? "recommend.originBusy" : "recommend.originCalm", { subject: originSubject })}
              {originGrade?.estimated && <span className="font-semibold opacity-80">· {t("wait.estimatedTag")}</span>}
            </p>
          )}
          {!noAlternatives && (
            <p className="text-[13px] md:text-sm text-muk-soft leading-relaxed">{t("recommend.heroDesc")}</p>
          )}
        </section>

        {/* 데이터 출처 — 머리글 바로 아래(긴 목록의 맨 끝이면 아무도 못 본다). */}
        <p className="-mt-2 px-1 text-[11px] leading-relaxed text-muk-soft">
          <TrailingNoteText text={t("recommend.dataAttribution")} />
        </p>

        {/* 같은 종류가 비어 종류 없이 다시 물었더니 다른 종류가 왔다(P1-5) — 그 사실을 먼저 말한다. 카페를 눌렀는데
            말없이 식당이 오면 고장으로 읽힌다. */}
        {otherKindsShown && (
          <p
            data-testid="recommend-kind-fallback"
            className="rounded-xl border border-gold/30 bg-gold/10 px-3 py-2 text-[13px] font-semibold leading-snug text-muk"
          >
            {t("recommend.otherKindsNotice")}
          </p>
        )}

        {/* 대안들이 모두 같은 추정 등급이면 그 등급을 한 번만(I03) — 카드에는 걷는 시간·영업·취향이 남는다. */}
        {!originPillTone && altSpread.uniform && altSpread.grade && !loadingRecommendations && recommendations.length > 0 && (
          <p data-testid="recommend-area-line" className="flex items-center gap-2 px-1 text-sm font-bold text-muk">
            <span
              className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                altSpread.grade === "busy" ? "bg-terracotta" : altSpread.grade === "moderate" ? "bg-gold" : "bg-jade"
              }`}
              aria-hidden
            />
            {t("wait.areaNow", { label: t(`congestion.${altSpread.grade}`) })}
          </p>
        )}

        {/* 대안 카드 목록 — 사진(없으면 장소 표지) → 이름 → 혜택 칩 → [도보 길안내][자동차 길안내] → [👍][👎][혼잡 제보][공유].
            순위 근거·주변 수요·추정 근거는 카드마다 '추천 근거 자세히' 뒤에(card.whyToggle). */}
        {/* 폰: 목록 오른쪽에 화면 고정 🎙 버튼(48px) 자리를 비워 둔다(max-md:pr-14) — 스크롤하며 지나가는 카드의 SPOT 배지·사진을
            버튼이 덮지 않게(리뷰 10-07: 옛 오브가 4번째 카드의 'SPOT 점수' 를 덮었다). 카드 안 행동 줄의 따로 비운 자리는 이제 필요 없다. */}
        <section className="space-y-4 max-md:pr-14 lg:grid lg:grid-cols-2 lg:items-start lg:gap-4 lg:space-y-0">
          {loadingRecommendations ? (
            // Skeleton Loader
            [1, 2, 3].map((idx) => (
              <div key={idx} className="bg-white p-5 rounded-2xl border border-line toss-surface animate-pulse flex flex-col gap-3">
                <div className="h-36 bg-hanji-deep/60 rounded-xl w-full" />
                <div className="h-5 bg-hanji-deep w-2/3 rounded-md" />
                <div className="flex gap-2">
                  <div className="h-7 bg-hanji-deep w-20 rounded-full" />
                  <div className="h-7 bg-hanji-deep w-24 rounded-full" />
                </div>
                <div className="h-11 bg-hanji-deep w-full rounded-xl mt-1" />
              </div>
            ))
          ) : recommendations.length > 0 ? (
            recommendations.map((rec, idx) => {
              // 대기 분은 정수 표시(12.3분 → 12분), 값이 없으면 칸 자체를 그리지 않는다("--분" 금지).
              const rawWait = rec.breakdown?.waitTime;
              const hasWait = typeof rawWait === "number";
              const waitTime = hasWait ? String(Math.max(1, Math.round(rawWait))) : "--";
              const travelTime = displayWalkingMinutes(rec.breakdown?.travelTime, rec.distanceM);
              const arrivalDisplayStatus = rec.openStatusAtArrival
                ? getArrivalOpenDisplayStatus(
                    rec.openStatusAtArrival,
                    rec.facility.type,
                    new Date(Date.now() + travelTime * 60_000),
                  )
                : null;
              const preferencePct = Math.round((rec.breakdown?.preference || 0) * 100);
              // 앞면 칩은 그 숫자가 대안들을 가를 때만(60% 이상 · 모두 같은 숫자가 아닐 때 — 지도 카드와 같은 규칙, 리뷰 10-07).
              // 숫자는 아래 '추천 근거 자세히' 의 취향 일치율 칸에 그대로 남는다.
              const faceTaste = faceTastePercent(preferencePct, tastePeers);
              const couponPct = Math.round(Math.max(0, Math.min(1, rec.facility.couponRate ?? 0)) * 100);
              const isVoiceActive = assistantActive && idx === activeRecIndex; // 음성 비서가 지금 안내 중인 카드
              // TourAPI 상세 소비(RecommendationCard 와 동일 관례) — features 내부 키는 keysToCamel 재귀
              // 변환(firstMenu)과 supabase 폴백 원본(first_menu) 두 표기를 모두 방어한다.
              const recFeatures = rec.facility.features as Record<string, unknown> | null | undefined;
              // 사진 — 대표 사진부터 갤러리 순으로, 깨지면 다음 후보. 출처 없는 Wikimedia 사진·짝 없는 경주시 사진은
              // 후보에서 빠지고, 출처는 지금 보이는 사진이 그 사진일 때만(그리고 다 받은 뒤에만) 드러난다.
              // 후보가 없거나 다 깨지면 장소 표지가 그 자리를 그대로 채운다(I38) — 카드 높이가 들쭉날쭉하지 않다.
              // 사장님이 올린 가게 사진이 있으면 맨 앞(추천 카드·대기 보드와 같은 순서).
              const photoUrls = creditedPhotoUrls(
                photoCandidates(merchantPhotoUrl(recFeatures), [rec.facility.imageUrl, ...(rec.facility.galleryImages ?? [])]),
                recFeatures,
              );
              const photoUrl = displayedPhotoUrl(photoUrls, photoCursors[rec.recommendationId]);
              const photoCredit = creditForDisplayedPhoto(photoUrl, recFeatures);
              const photoLoaded = photoUrl !== null && loadedPhotos[rec.recommendationId] === photoUrl;
              const firstMenuRaw = (recFeatures?.firstMenu ?? recFeatures?.first_menu) as string | undefined;
              const firstMenuTokens = firstMenuRaw
                ? firstMenuRaw.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 2)
                : [];
              // 오늘 휴무 — 보수 파서 확정(true)일 때만 배지(과판정 금지 원칙).
              const closedToday =
                isClosedToday((recFeatures?.restDateRaw ?? recFeatures?.rest_date_raw) as string | undefined) === true;
              // 혼잡을 본 시각만 — dataUpdatedAt(시설 기록 갱신 시각)은 "N일 전 기준" 이 될 수 없다.
              const freshness = relativeParts(rec.congestionTimestamp);
              // 무엇을 '지금' 으로 칠할지 — 추천 카드·코스와 **같은 함수**로 정한다
              // (lib/congestionEstimate.ts congestionDisplay). 이 화면이 따로 판정하지 않는다.
              // 추정은 '지금' 자격이 있는 실측·예측이 없을 때만 — 대기 분·인원은 만들지 않는다.
              const display = congestionDisplay(rec);
              const estimate = display.estimate;
              // 추정에 자리를 내줬거나 대신할 추정이 없어 그대로 칠한 '낡은 관측'. 지우지 않는다.
              const lastObserved = display.lastObserved;
              const shownLevel =
                display.mode === 'measured' || display.mode === 'predicted' ? display.level : null;
              // 등급은 운영자 '혼잡' 경계(busyAt)로 — 지도 점선 핀·코스 칩과 같은 말을 해야 한다.
              const estimateKey = estimate ? congestionKey(estimate.level, busyAt) : null;
              // 카드 앞면의 추정 붐빔 칩은 원래 장소보다 **확실히 덜 붐빌 때만**(I25) — 같은 등급을 칩으로 되풀이하지 않는다.
              const estimateOnFace = estimateKey !== null && isStrictlyCalmer(estimateKey, originGrade?.key ?? null);
              const freshnessText = freshness
                ? freshness.unit === 'now' ? t('freshness.justNow')
                  : freshness.unit === 'min' ? t('freshness.minAgo', { n: freshness.value })
                  : freshness.unit === 'hour' ? t('freshness.hourAgo', { n: freshness.value })
                  : t('freshness.dayAgo', { n: freshness.value })
                : null;
              const localizedReason = buildFallbackReason(
                t,
                rec.facility.name,
                typeof rec.breakdown?.waitTime === 'number' ? rec.breakdown.waitTime : null,
                rec.distanceM,
                assertableCongestionLevel(rec),   // 배지와 같은 판정(위 helper 주석 참조)
              );
              // 서버 사유는 한국어 한 벌뿐이다 — 다른 언어에서는 그 언어로 만든 문장만 쓴다.
              const displayReason = locale === 'ko' && rec.reason ? rec.reason : localizedReason;
              const spotComparison = spotComparisonById.get(rec.recommendationId);
              const whyOpen = Boolean(whyOpenById[rec.recommendationId]);
              const whyId = `recommend-why-${rec.recommendationId}`;
              const measuredKey = display.mode === "measured" && shownLevel !== null ? congestionKey(shownLevel, busyAt) : null;
              const predictedKey = display.mode === "predicted" && shownLevel !== null ? congestionKey(shownLevel, busyAt) : null;
              // 'predicted' 중 업종 시간대 기준선(P0-5 d) — 'AI 예측' 이 아니라 '평소 이 시간' 으로, 퍼센트 없이 등급만.
              // 이 장소의 값이 아니라서 원래 장소와 견주는 앞면 혜택 칩으로 쓰지 않는다('추천 근거 자세히' 안에만).
              const predictedBaseline = predictedKey !== null && isBaselinePrediction(rec);
              const predictedLabel = predictedKey === null
                ? null
                : predictedBaseline
                  ? t("card.baselineLevel", { label: t(`congestion.${predictedKey}`) })
                  : `${t("map.forecast")} · ${t(`congestion.${predictedKey}`)}`;
              // 실측·예측 칩도 추정 칩과 같은 규칙 — 앞면에는 원래 장소보다 확실히 덜 붐빌 때만, 나머지는 '추천 근거 자세히' 뒤에.
              const measuredOnFace = measuredKey !== null && isStrictlyCalmer(measuredKey, originGrade?.key ?? null);
              const predictedOnFace = predictedKey !== null && !predictedBaseline && isStrictlyCalmer(predictedKey, originGrade?.key ?? null);
              // 실제 대기 분(검증 근거)이 있으면 앞면 혜택 칩 — 추정이 '지금' 자리를 가져갔으면 그 분은 낡은 관측에서 나온 값이라 쓰지 않는다.
              const waitOnFace = display.mode !== "none" && !estimate && hasWait;

              return (
                <div
                  key={rec.recommendationId}
                  data-testid="alt-card"
                  className={`relative flex flex-col gap-3 bg-white p-4 md:p-5 rounded-2xl border transition-all duration-300 toss-surface ${
                    isVoiceActive
                      ? "border-gold ring-2 ring-gold/40 scale-[1.02]"
                      : "border-line hover:border-gold/40"
                  }`}
                >
                  {/* 순위 배지 — /course 정류지 번호·/waiting 순위 배지와 같은 문법
                      (금빛 원 + 흰 숫자 + 2px 흰 테두리). 1위만 그라데이션으로 반 단계 더 세운다. */}
                  <span
                    className={`absolute -top-2 -left-2 z-10 flex h-8 w-8 items-center justify-center rounded-full border-2 border-white text-[13px] font-extrabold text-white tabular-nums shadow-[0_2px_8px_rgba(193,154,62,0.45)] ${
                      idx === 0 ? "bg-gradient-to-br from-gold to-gold-deep" : "bg-gold"
                    }`}
                    aria-hidden
                  >
                    {idx + 1}
                  </span>
                  {/* 사진 — TourAPI firstimage·갤러리. 아래에 늘 장소 표지(PlacePhotoFallback)가 깔려 있고 사진은 다 받은 뒤
                      그 위로 드러난다. 정적 export 라 raw img(대기 보드 WaitingCardImage 와 동일 관례). */}
                  <div>
                    <div className="relative h-36 md:h-40 overflow-hidden rounded-xl border border-line">
                      <PlacePhotoFallback
                        visual={placeVisual(rec.facility.id, rec.facility.type)}
                        cover={photoUrl ? null : categoryPhotoUrl(rec.facility.type, recFeatures)}
                        className="absolute inset-0"
                      />
                      {photoUrl && (
                        // key: URL 마다 새 엘리먼트 — 지나간 사진의 늦은 onError 가 새 사진을 건너뛰게 하지 않는다.
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          key={photoUrl}
                          // 캐시에서 곧장 뜬 사진은 onLoad 를 놓칠 수 있다 — 붙는 순간 한 번 확인한다.
                          ref={(img) => { if (img?.complete && img.naturalWidth > 0) markPhotoLoaded(rec.recommendationId, photoUrl); }}
                          src={photoUrl}
                          alt={rec.facility.name}
                          loading="lazy"
                          onLoad={() => markPhotoLoaded(rec.recommendationId, photoUrl)}
                          onError={() => skipBrokenPhoto(rec.recommendationId, photoUrls, photoUrl)}
                          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-300 motion-reduce:transition-none ${
                            photoLoaded ? "opacity-100" : "opacity-0"
                          }`}
                        />
                      )}
                    </div>
                    {photoCredit && (
                      <PhotoCreditLink credit={photoCredit} className={`-mt-px -mb-[5px] ${photoLoaded ? "" : "invisible"}`} />
                    )}
                  </div>
                  {/* 내부 검증 지역의 구역 근거(lib/zoneEvidence) — 단계 · '{zone} 일대 실시간 인구 기준' · 관측/예측 시각 · 평소 대비. 경주에는 없다. */}
                  {(() => {
                    const zoneLines = zoneNowMs === null ? null : zoneEvidenceLines(zoneEvidenceFromBreakdown(rec.breakdown as unknown as Record<string, unknown>), zoneNowMs);
                    if (!zoneLines) return null;
                    return (
                      <p data-testid="alt-zone-line" className="text-[12px] leading-snug text-muk-soft">
                        <span className="font-bold text-muk">{t(zoneLines.band.key)}</span>
                        {' · '}
                        {[t(zoneLines.source.key, zoneLines.source.params), ...(zoneLines.basis ? [t(zoneLines.basis.key, zoneLines.basis.params)] : [])].join(' · ')}
                        {zoneLines.usual && <> · {t(zoneLines.usual.key)}</>}
                      </p>
                    );
                  })()}

                  {/* 이름 줄 — 종류·순위 칩, 이름(22px), 대표 메뉴. 오른쪽에 SPOT 점수. */}
                  <div className="flex justify-between items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] font-bold text-jade bg-jade/10 border border-jade/30 px-2 py-0.5 rounded-md">
                          {getTypeName(rec.facility.type)}
                        </span>
                        {rec.rank && (
                          <span className="text-[10px] font-bold text-gold-deep bg-gold/10 border border-gold/30 px-2 py-0.5 rounded-md whitespace-nowrap">
                            {t(rec.rank === 1 ? "card.rankBadgeTop" : "card.rankBadge", { rank: rec.rank })}
                          </span>
                        )}
                        {/* 오늘 휴무 배지 — RecommendationCard(/main)와 동일 톤(terracotta), 확정 시에만. */}
                        {closedToday && (
                          <span className="text-[10px] font-bold text-terracotta bg-terracotta/10 border border-terracotta/30 px-2 py-0.5 rounded-md">
                            {t("card.closedToday")}
                          </span>
                        )}
                        {isVoiceActive && voiceState !== "idle" && (
                          <span className="text-[10px] font-bold text-jade bg-jade/10 border border-jade/30 px-2 py-0.5 rounded-md inline-flex items-center gap-1 align-middle">
                            {voiceState === "speaking" ? t("recommend.stateSpeaking") : voiceState === "listening" ? t("recommend.stateListening") : t("recommend.stateThinking")}
                          </span>
                        )}
                      </div>
                      <h4 className="text-[22px] font-extrabold text-muk tracking-tight mt-1.5 leading-snug break-words">
                        {rec.facility.name}
                      </h4>
                      {/* 공식 대표 메뉴(TourAPI first_menu) — 있을 때만, 앞 2개('지어내지 않기'). */}
                      {firstMenuTokens.length > 0 && (
                        <p className="mt-1 text-[12px] text-muk-soft">
                          <span className="font-bold text-gold-deep">{t("card.signatureMenu")}</span>
                          {" · "}
                          {firstMenuTokens.join(" · ")}
                        </p>
                      )}
                    </div>
                    {/* SPOT 점수 — 골드 스탯 박스 문법(/course 도착 ETA 스탯과 동일 톤). */}
                    <div className="flex shrink-0 flex-col items-center justify-center rounded-xl border border-gold/40 bg-gold/15 px-3 py-2 text-center shadow-[0_2px_10px_rgba(193,154,62,0.16)]">
                      <span className="text-[10px] font-bold uppercase tracking-wide text-muk-soft whitespace-nowrap">{t("recommend.spotIndex")}</span>
                      <span className="text-base font-extrabold text-gold-deep leading-none mt-1 tabular-nums">
                        {Math.round(rec.spotScore <= 1.0 ? rec.spotScore * 100 : rec.spotScore)}{t("card.pointSuffix")}
                      </span>
                    </div>
                  </div>

                  {/* 혜택 칩 — 관광객이 얻는 것만: 걷는 시간 · 도착 시 영업 · 덜 붐빔(원래 장소보다 확실히 덜할 때만) ·
                      취향 일치율 · 할인. 순위 산식·근거 원자료는 아래 '추천 근거 자세히' 뒤에 있다. */}
                  <div className="flex flex-wrap items-center gap-1.5" data-testid="alt-benefits">
                    <span className="inline-flex h-8 items-center gap-1 rounded-full border border-jade/30 bg-jade/10 px-3 text-[14px] font-bold text-jade whitespace-nowrap">
                      <span aria-hidden>🚶</span>
                      {t("compare.benefitWalk", { walk: travelTime })}
                    </span>
                    {/* '영업시간 미확인' 은 그리지 않는다 — 음식점·카페면 '도보 길안내' 가 카카오맵 영업시간을 먼저 보여 준다. */}
                    {arrivalDisplayStatus && arrivalDisplayStatus !== "needs_confirmation" && (
                      <span className={`inline-flex h-8 items-center rounded-full border px-3 text-[14px] font-bold whitespace-nowrap ${
                        arrivalDisplayStatus === "open_expected"
                          ? "text-jade bg-jade/10 border-jade/30"
                          : arrivalDisplayStatus === "closing_soon" || arrivalDisplayStatus === "likely_closed_unknown"
                            ? "text-terracotta bg-terracotta/10 border-terracotta/30"
                            : "text-muk-soft bg-hanji-deep border-line"
                      }`}>
                        {t(`card.arrivalStatus.${arrivalDisplayStatus}`)}
                      </span>
                    )}
                    {/* 예상 대기(검증 근거가 있을 때만) — 기능설명서 F2③ 의 '예상 대기'. */}
                    {waitOnFace && (
                      <span data-testid="alt-wait-chip" className="inline-flex h-8 items-center gap-1 rounded-full border border-gold/30 bg-gold/10 px-3 text-[14px] font-bold text-gold-deep whitespace-nowrap tabular-nums">
                        <span aria-hidden>⏱</span>
                        {t("recommend.expectedWait")} {t("recommend.minutesValue", { n: waitTime })}
                      </span>
                    )}
                    {/* 이 장소를 지금 실제로 본 붐빔(실측) — '지금' 자격이 있고 원래 장소보다 확실히 덜할 때만(그래서 등급은 덜 붐비는 쪽뿐이다). */}
                    {measuredKey && measuredOnFace && (
                      <span className="inline-flex h-8 items-center rounded-full border px-3 text-[14px] font-bold whitespace-nowrap bg-jade/10 border-jade/30 text-jade">
                        {t("card.congestion")}: {t(`congestion.${measuredKey}`)}
                      </span>
                    )}
                    {predictedKey && predictedOnFace && (
                      <span className="inline-flex h-8 items-center rounded-full border px-3 text-[14px] font-bold whitespace-nowrap bg-jade/10 border-jade/30 text-jade">
                        {predictedLabel}
                      </span>
                    )}
                    {estimate && estimateKey && estimateOnFace && (
                      <span className={`inline-flex h-8 items-center rounded-full border border-dashed px-3 text-[14px] font-bold whitespace-nowrap ${
                        estimateKey === "moderate" ? "border-gold/60 text-gold-deep" : "border-jade/60 text-jade"
                      }`}>
                        {t("card.estimateLevel", { label: t(`congestion.${estimateKey}`) })}
                      </span>
                    )}
                    {faceTaste !== null && (
                      <span className="inline-flex h-8 items-center rounded-full border border-gold/30 bg-gold/10 px-3 text-[14px] font-bold text-gold-deep whitespace-nowrap tabular-nums">
                        {t("recommend.prefMatch")} {faceTaste}%
                      </span>
                    )}
                    {couponPct >= 1 && (
                      <span className="inline-flex h-8 items-center rounded-full border border-terracotta/30 bg-terracotta/10 px-3 text-[14px] font-bold text-terracotta whitespace-nowrap">
                        ⚡ {t("recommend.spotComparison.coupon", { n: couponPct })}
                      </span>
                    )}
                  </div>

                  {/* 영업시간을 모르는 음식점·카페(도착 영업 needs_confirmation — 서버가 약한 등급에서 채운 카드 포함) — 지도 카드와
                      같은 안내를 단다. '도보 길안내' 를 누르면 카카오맵 영업시간과 '영업 중인가요?' 질문이 먼저 뜬다(requestAccept).
                      '영업시간 미확인' 칩은 그리지 않는다(계획 A4). 질문이 열려 있으면 같은 말을 되풀이하지 않는다. */}
                  {needsHoursCheck(rec) && hoursPrompt?.recommendationId !== rec.recommendationId && (
                    <p
                      data-testid="alt-hours-hint"
                      className={`text-[12px] font-medium leading-snug ${
                        arrivalDisplayStatus === "likely_closed_unknown" ? "text-terracotta" : "text-muk-soft"
                      }`}
                    >
                      {t("card.checkHoursKakaoHint")}
                    </p>
                  )}

                  {/* CTA button */}
                  {hoursPrompt?.recommendationId === rec.recommendationId && (
                    <div className="rounded-2xl border border-gold/30 bg-gold/10 p-3" role="group" aria-label={t('card.hoursCheckQuestion')}>
                      <p className="text-xs font-extrabold text-muk">{t('card.hoursCheckQuestion')}</p>
                      <p className="mt-1 text-[11px] leading-relaxed text-muk-soft">{t('card.hoursCheckPrivacy')}</p>
                      <div className="mt-3 grid grid-cols-3 gap-2">
                        <button type="button" disabled={hoursSubmitting} onClick={() => void submitHoursStatus(rec, 'open')} className="toss-pressable min-h-11 rounded-xl bg-jade px-2 py-2 text-[11px] font-bold text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60 disabled:opacity-50">
                          {t('card.hoursOpen')}
                        </button>
                        <button type="button" disabled={hoursSubmitting} onClick={() => void submitHoursStatus(rec, 'closed')} className="toss-pressable min-h-11 rounded-xl bg-terracotta px-2 py-2 text-[11px] font-bold text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60 disabled:opacity-50">
                          {t('card.hoursClosed')}
                        </button>
                        <button type="button" disabled={hoursSubmitting} onClick={() => { setHoursPrompt(null); setHoursSubmitError(false); }} className="toss-pressable min-h-11 rounded-xl border border-line bg-white px-2 py-2 text-[11px] font-bold text-muk-soft focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60 disabled:opacity-50">
                          {t('card.hoursUnsure')}
                        </button>
                      </div>
                      {hoursSubmitError && <p className="mt-2 text-[10px] font-semibold text-terracotta">{t('card.hoursReportFailed')}</p>}
                    </div>
                  )}

                  {/* 주 행동 두 개를 한 줄에 — 도보 길안내(주) · 자동차 길안내(보조). 폰의 음성 버튼 자리는 목록이 비워 둔다. */}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => requestAccept(rec)}
                      className="toss-pressable min-h-11 flex items-center justify-center px-2 py-2.5 cta-primary rounded-xl font-bold text-[13px] leading-tight transition-[filter] shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
                    >
                      {t("card.accept")}
                    </button>
                    <button
                      type="button"
                      onClick={() => requestAccept(rec, 'car')}
                      className="toss-pressable min-h-11 flex items-center justify-center rounded-xl border border-line bg-white px-2 py-2 text-[12px] font-bold leading-tight text-muk-soft hover:border-gold/40 hover:text-gold-deep focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
                    >
                      {t('card.drive')}
                    </button>
                  </div>

                  {/* 보조 행동 한 줄 — 👍/👎(추천 품질 신호) · 혼잡 제보 · 공유. */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {feedbackVotes[rec.recommendationId] ? (
                      <span className="inline-flex min-h-11 items-center px-1 text-[11px] font-semibold text-jade">
                        {feedbackVotes[rec.recommendationId] === "up" ? "👍" : "👎"} {t("recommend.feedbackApplied")}
                      </span>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => handleSatisfactionFeedback(rec, "up")}
                          aria-label={t("recommend.feedbackUpAria")}
                          className="toss-pressable min-h-11 px-2.5 rounded-lg text-[11px] font-semibold border bg-hanji-deep border-line text-muk-soft hover:border-jade/50 hover:text-jade focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
                        >
                          👍 {t("recommend.like")}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSatisfactionFeedback(rec, "down")}
                          aria-label={t("recommend.feedbackDownAria")}
                          className="toss-pressable min-h-11 px-2.5 rounded-lg text-[11px] font-semibold border bg-hanji-deep border-line text-muk-soft hover:border-terracotta/50 hover:text-terracotta focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
                        >
                          👎 {t("recommend.dislike")}
                        </button>
                      </>
                    )}
                    {/* 현장 혼잡 수집 — 제보 직후에는 서버 재조회 없이 이 카드만 실측 상태로 갱신해 사용자의 행동 결과를 보여준다.
                        내부 검증 지역은 혼잡 제보를 받지 않는다(공개 혼잡 기록이 경주 전용) — 버튼 대신 한 줄. */}
                    {!regionFeatures.crowdReports && (
                      <span className="text-[11px] text-muk-soft">{t("card.reportDisabledRegion")}</span>
                    )}
                    {regionFeatures.crowdReports && (
                    <CongestionReportButton
                      facility={{ id: rec.facility.id, name: rec.facility.name }}
                      isFirst={rec.congestionSource === 'none'}
                      className="min-h-11"
                      onReported={(level) => {
                        const congestionLevel = level === '한산' ? 0.2 : level === '보통' ? 0.5 : 0.8;
                        const congestionTimestamp = new Date().toISOString();
                        setRecommendations((current) => current.map((item) => (
                          item.recommendationId === rec.recommendationId
                            ? {
                                ...item,
                                congestionLevel,
                                congestionSource: 'measured',
                                congestionTimestamp,
                                congestionLogSource: 'user_report',
                                congestionIsStale: false,
                                // **반드시 함께 덮어써야 한다.** 서버가 내려준 congestionIsCurrent 가
                                // false(낡은 관측)인 채로 남으면, 방금 사용자가 눈으로 보고 남긴 제보가
                                // '마지막 관측 14:37' 로 밀려나고 추정이 '지금' 자리를 차지한다.
                                // 사용자가 지금 본 것보다 새로운 근거는 없다.
                                congestionIsCurrent: true,
                              }
                            : item
                        )));
                      }}
                    />
                    )}
                    {/* 공유 — 지금 한산한 이 장소를 퍼뜨려 자연 유입을 만든다. 링크는 같은 페이지(원 시설/좌표)로
                        돌아오되 ref=share 를 붙여 위 계측 useEffect 가 방문을 집계한다. */}
                    {regionFeatures.share && (
                    <ShareButton
                      title={t("common.appName")}
                      text={rec.facility.name}
                      shareText={t("recommend.shareText", { name: rec.facility.name })}
                      url={
                        typeof window !== "undefined"
                          ? `${window.location.origin}/explore/recommend?${facilityId
                            ? `facilityId=${encodeURIComponent(facilityId)}`
                            // DB 에 없는 장소(카카오 검색 결과)는 이름·종류로 돌아온다 — 빈 facilityId 는 지도로 튕긴다.
                            : `name=${encodeURIComponent(originNameParam)}&type=${encodeURIComponent(originTypeParam ?? "")}`}&lat=${lat}&lng=${lng}&ref=share`
                          : undefined
                      }
                      className="min-h-11"
                    />
                    )}
                  </div>

                  {/* 추천 근거 — 순위 이유 · 서버 사유 · 축제 · 추정·관측 근거 · 주변 수요 · 위치 · 수치. 관광객이 원할 때만. */}
                  <button
                    type="button"
                    onClick={() => setWhyOpenById((prev) => ({ ...prev, [rec.recommendationId]: !prev[rec.recommendationId] }))}
                    aria-expanded={whyOpen}
                    aria-controls={whyId}
                    className="toss-pressable inline-flex min-h-11 w-fit items-center gap-1 rounded-full px-2 text-[12px] font-bold text-gold-deep hover:bg-gold/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
                  >
                    {t("card.whyToggle")}
                    <ChevronDown size={13} className={`transition-transform ${whyOpen ? "rotate-180" : ""}`} aria-hidden />
                  </button>
                  {whyOpen && (
                  <div id={whyId} className="flex flex-col gap-3 rounded-xl border border-line bg-hanji-deep/40 p-3">

                  {spotComparison && (
                    <div className="rounded-xl border border-jade/20 bg-jade/5 px-3 py-2.5">
                      <p className="text-[10px] font-extrabold uppercase tracking-wide text-jade">
                        {t('recommend.spotComparison.current')}
                      </p>
                      <p className="mt-0.5 text-[11px] font-semibold leading-snug text-muk">
                        {spotComparison}
                      </p>
                    </div>
                  )}

                  {/* 백엔드 템플릿 추천 사유 (있을 때만 노출) */}
                  {displayReason && (
                    <p className="text-[11px] leading-snug text-muk bg-gold/10 border border-gold/20 rounded-xl px-3 py-2">
                      💡 {displayReason}
                    </p>
                  )}

                  {/* A4: 행사 혼잡 보정 배지 — 도착시점 인근 진행 중 축제로 예측이 가중됐을 때만 노출(투명성) */}
                  {(rec.breakdown?.eventBoost ?? 0) > 0 && (
                    <p className="text-[11px] leading-snug text-terracotta bg-terracotta/10 border border-terracotta/20 rounded-xl px-3 py-2">
                      🎪 {t("recommend.festivalAdjusted", {
                        title: rec.breakdown?.eventTitle ?? "",
                        pct: Math.round((rec.breakdown?.eventBoost ?? 0) * 100),
                      })}
                    </p>
                  )}

                  {/* 혼잡 근거 칩 — 추정(점선) · 관측 시각 · 낡은 관측. 앞면에는 등급만(원래 장소보다 덜할 때) 남는다. */}
                  {(estimate || lastObserved || display.mode === "none" || (display.mode === "measured" && rec.congestionIsStale)
                    || (measuredKey && !measuredOnFace) || (predictedKey && !predictedOnFace)) && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {/* 앞면에 올리지 않은 실측·예측 등급(원래 장소보다 덜하지 않을 때) — 원할 때만 여기서. */}
                      {measuredKey && !measuredOnFace && (
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                          measuredKey === "busy"
                            ? "bg-terracotta/10 border-terracotta/30 text-terracotta"
                            : measuredKey === "moderate"
                              ? "bg-gold/10 border-gold/30 text-gold-deep"
                              : "bg-jade/10 border-jade/30 text-jade"
                        }`}>
                          {t("card.congestion")}: {t(`congestion.${measuredKey}`)}
                        </span>
                      )}
                      {predictedKey && !predictedOnFace && (
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                          predictedBaseline
                            ? "border-dashed border-line bg-white/70 text-muk-soft"
                            : "bg-gold/10 border-gold/30 text-gold-deep"
                        }`}>
                          {predictedLabel}
                        </span>
                      )}
                      {estimate && estimateKey ? (
                        <>
                          {/* 점선·옅은 바탕 — 실측 칩의 꽉 찬 등급색과 한눈에 달라야 한다. */}
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md border border-dashed bg-white/70 ${
                            estimateKey === "busy"
                              ? "border-terracotta/60 text-terracotta"
                              : estimateKey === "moderate"
                              ? "border-gold/60 text-gold-deep"
                              : "border-jade/60 text-jade"
                          }`}>
                            {t("card.estimateLevel", { label: t(`congestion.${estimateKey}`) })}
                          </span>
                          <span className="text-[10px] font-medium px-2 py-0.5 rounded-md border border-dashed border-line text-muk-soft">
                            {t("card.evidenceEstimated", { time: formatEstimateTime(estimate.observedAt) ?? "—" })}
                          </span>
                        </>
                      ) : display.mode === "none" && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-md border bg-muk/5 border-line text-muk-soft">
                          {t("card.congestionPreparing")}
                        </span>
                      )}
                      {/* '지금' 자격을 잃은 관측은 지우지 않고 맥락으로 남긴다(마지막 관측 시각).
                          등급색을 쓰지 않는 이유: 이 칩은 '지금' 을 주장하지 않는다. */}
                      {lastObserved && (
                        <span className="text-[10px] font-medium px-2 py-0.5 rounded-md border border-dashed border-line text-muk-soft">
                          {typeof lastObserved.level === "number"
                            ? t("card.lastObservedLevel", {
                                time: formatLastObserved(lastObserved.observedAt) ?? "—",
                                label: t(`congestion.${congestionKey(lastObserved.level, busyAt)}`),
                              })
                            : t("card.lastObserved", {
                                time: formatLastObserved(lastObserved.observedAt) ?? "—",
                              })}
                        </span>
                      )}
                      {/* 24시간 배지는 '마지막 관측' 칩이 없을 때만 — 같은 말을 두 번 하지 않는다. */}
                      {display.mode === "measured" && rec.congestionIsStale && !lastObserved && (
                        <span className="text-[10px] font-medium px-2 py-0.5 rounded-md border bg-hanji-deep border-line text-muk-soft/70">
                          {t("card.freshStale")}
                        </span>
                      )}
                    </div>
                  )}
                  {/* lastObserved 가 있으면 위 칩이 이미 '언제' 를 말했다 — 'n일 전 기준' 을 또 쓰지 않는다. */}
                  {shownLevel !== null && freshnessText && !lastObserved && (
                    <p className="text-[10px] text-muk-soft">
                      {rec.congestionLogSource === 'user_report'
                        ? t('card.freshReport', { rel: freshnessText })
                        : t('card.freshLive', { rel: freshnessText })}
                    </p>
                  )}
                  {rec.placeDataSource === 'localdata' && (
                    <p className="text-[10px] text-muk-soft">
                      {t('card.publicLicenseSource', {
                        date: rec.dataUpdatedAt
                          ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(rec.dataUpdatedAt))
                          : t('card.sourceDateUnknown'),
                      })}
                    </p>
                  )}

                  {typeof rec.breakdown?.areaDemandLevel === "number" && (
                    <div className="text-[11px] leading-snug text-sky-800 bg-sky-500/10 border border-sky-500/20 rounded-xl px-3 py-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold">
                          {rec.breakdown.areaDemandTourismEvidence
                            ? t("recommend.areaEvidenceCount", {
                                n: Number(!!rec.breakdown.areaDemandParkingEvidence) + 1,
                              })
                            : rec.breakdown.areaDemandParkingEvidence
                              ? `${t(rec.breakdown.areaDemandParkingEvidence.mode === "forecast"
                                ? "recommend.parkingEvidenceForecast"
                                : "recommend.parkingEvidenceLive")}: ${t(`congestion.${
                                  rec.breakdown.areaDemandParkingEvidence.level >= 0.75 ? "busy"
                                    : rec.breakdown.areaDemandParkingEvidence.level >= 0.5 ? "moderate"
                                    : rec.breakdown.areaDemandParkingEvidence.level >= 0.25 ? "relaxed" : "quiet"
                                }`)}`
                              : `${t("recommend.areaDemand")}: ${t(`congestion.${
                                  rec.breakdown.areaDemandLevel >= 0.75 ? "busy"
                                    : rec.breakdown.areaDemandLevel >= 0.5 ? "moderate"
                                    : rec.breakdown.areaDemandLevel >= 0.25 ? "relaxed" : "quiet"
                                }`)}`}
                        </span>
                        {!rec.breakdown.areaDemandTourismEvidence && <span className="text-[10px] text-sky-700">
                          {t(rec.breakdown.areaDemandMode === "live"
                            ? "recommend.areaDemandLive"
                            : rec.breakdown.areaDemandMode === "forecast"
                              ? "recommend.areaDemandForecast"
                              : "recommend.areaDemandStats")}
                        </span>}
                      </div>
                      {rec.breakdown.areaDemandTourismEvidence && (
                        <p className="mt-1 text-sky-800/80">{t("recommend.areaDemandCompositeHint")}</p>
                      )}
                      {rec.breakdown.areaDemandParkingEvidence && (
                        <div className="mt-2 rounded-lg border border-sky-500/20 bg-white/55 px-2.5 py-2">
                          <p className="font-bold text-sky-900">
                            {t(rec.breakdown.areaDemandParkingEvidence.mode === "live"
                              ? "recommend.parkingEvidenceLive"
                              : "recommend.parkingEvidenceForecast")}: {t(`congestion.${
                                rec.breakdown.areaDemandParkingEvidence.level >= 0.75 ? "busy"
                                  : rec.breakdown.areaDemandParkingEvidence.level >= 0.5 ? "moderate"
                                  : rec.breakdown.areaDemandParkingEvidence.level >= 0.25 ? "relaxed" : "quiet"
                              }`)}
                          </p>
                          <p className="text-[10px] text-sky-700">
                            {typeof rec.breakdown.areaDemandParkingEvidence.radiusM === "number"
                              ? t("recommend.parkingEvidenceRadius", { n: rec.breakdown.areaDemandParkingEvidence.radiusM.toLocaleString() })
                              : t("recommend.parkingEvidenceArea")}
                          </p>
                        </div>
                      )}
                      {rec.breakdown.areaDemandTourismEvidence && (
                        <div className="mt-2 rounded-lg border border-indigo-500/20 bg-white/55 px-2.5 py-2 text-indigo-900">
                          <p className="font-bold">
                            {typeof rec.breakdown.areaDemandTourismEvidence.relativeIndex === "number"
                              ? t("recommend.tourismEvidenceIndex", { n: Math.round(rec.breakdown.areaDemandTourismEvidence.relativeIndex) })
                              : t("recommend.tourismEvidenceTitle")}
                          </p>
                          <p className="text-[10px] text-indigo-700">
                            {t("recommend.tourismEvidenceBasis", {
                              name: rec.breakdown.areaDemandTourismEvidence.referenceName ?? t("recommend.tourismReferenceUnknown"),
                              distance: typeof rec.breakdown.areaDemandTourismEvidence.distanceM === "number"
                                ? Math.round(rec.breakdown.areaDemandTourismEvidence.distanceM).toLocaleString() : "-",
                              date: rec.breakdown.areaDemandTourismEvidence.forecastDate ?? "-",
                            })}
                          </p>
                          <p className="mt-1 text-[10px] text-indigo-700/90">{t("recommend.tourismEvidenceDisclaimer")}</p>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Minimap container */}
                  <div>
                    <MiniMap
                      latitude={rec.facility.latitude}
                      longitude={rec.facility.longitude}
                      mapLoaded={mapLoaded}
                    />
                  </div>

                  {/* SPOT Breakdown Indicators */}
                  <div className={`grid ${(display.mode !== 'none' && !estimate && hasWait) || (estimate && estimateKey) ? 'grid-cols-3' : 'grid-cols-2'} gap-2 py-2 border-t border-b border-line text-[11px] text-muk-soft`}>
                    <div className="text-center">
                      <span className="text-muk-soft block text-[10px]">{t("recommend.prefMatch")}</span>
                      <span className="font-bold text-jade tabular-nums">{preferencePct}%</span>
                    </div>
                    {/* 추정이 '지금' 자리를 가져갔으면 대기 칸은 그리지 않는다 — 그 대기 분은
                        낡은 관측에서 나온 값이라, 추정 배지 옆에 두면 두 시점이 한 줄에 섞인다. */}
                    {display.mode !== 'none' && !estimate && hasWait && <div className="text-center border-l border-r border-line">
                      <span className="text-muk-soft block text-[10px]">{t("recommend.expectedWait")}</span>
                      <span className="font-bold text-gold-deep tabular-nums">{t("recommend.minutesValue", { n: waitTime })}</span>
                    </div>}
                    {/* 추정은 대기 칸을 채우지 않는다(점유율→대기 계수가 없다). 등급만 '추정' 머리표와 함께. */}
                    {estimate && estimateKey && <div className="text-center border-l border-r border-dashed border-line">
                      <span className="text-muk-soft block text-[10px]">{t("course.estimateShort")}</span>
                      <span className="font-bold text-muk-soft">{t(`congestion.${estimateKey}`)}</span>
                    </div>}
                    <div className="text-center">
                      <span className="text-muk-soft block text-[10px]">{t("recommend.expectedWalk")}</span>
                      <span className="font-bold text-jade tabular-nums">{t("recommend.walkValue", { n: travelTime, dist: Math.round(rec.distanceM) })}</span>
                    </div>
                  </div>
                  </div>
                  )}
                </div>
              );
            })
          ) : loadFailed ? (
            // 실패는 '없음' 이 아니다 — 다시 시도할 길을 준다. 데스크톱 두 칸 격자에서는 두 칸을 다 쓴다.
            <div className="lg:col-span-2">
              <ErrorState message={t("recommend.loadFailed")} onRetry={() => window.location.reload()} />
            </div>
          ) : (
            // 대안 0곳 — '없어요' 상자 대신 바로 할 수 있는 다음 행동(지도에서 다른 곳 고르기). 머리글도 결과를 약속하지 않는다.
            <div data-testid="recommend-empty-next" className="lg:col-span-2 flex flex-col items-center gap-3 rounded-2xl border border-line bg-white px-5 py-6 text-center toss-surface">
              <p className="text-[15px] font-bold text-muk">{t("recommend.emptyNext")}</p>
              <button
                type="button"
                onClick={() => { quietAssistant(); router.push("/main"); }}
                className="toss-pressable inline-flex min-h-11 items-center gap-1.5 px-5 rounded-full cta-primary text-[13px] font-bold shadow-[0_4px_14px_rgba(168,70,47,0.28)] transition-[filter] focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
              >
                <span aria-hidden>🧭</span>
                {t("recommend.exploreMap")}
              </button>
            </div>
          )}
        </section>

        {/* 3. Refresh Action Button */}
        {recommendations.length > 0 && (
          <div className="pt-1">
            <button
              type="button"
              onClick={handleRejectAllAndRefresh}
              disabled={isRefreshing}
              className="toss-pressable min-h-11 w-full py-3 bg-white border border-line rounded-xl text-muk-soft hover:border-gold/40 hover:text-gold-deep font-semibold text-xs transition-colors flex items-center justify-center gap-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60 disabled:opacity-50 toss-surface"
            >
              {isRefreshing ? (
                <>
                  <span className="w-3.5 h-3.5 border-2 border-muk-soft border-t-transparent rounded-full animate-spin" />
                  {t("recommend.loadingMore")}
                </>
              ) : (
                <>
                  🔄 {t("recommend.seeOther")}
                </>
              )}
            </button>
          </div>
        )}

        {/* 순서 근거(Top 3 비교·표) — 목록 아래, 원할 때만(P11). 예전에는 목록 위에서 산식 표가 첫 화면을 차지했다. */}
        {!loadingRecommendations && recommendations.length >= 2 && (
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => setOrderDetailsOpen((open) => !open)}
              aria-expanded={orderDetailsOpen}
              aria-controls="recommend-order-details"
              className="toss-pressable inline-flex min-h-11 items-center gap-1 rounded-full px-2 text-[12px] font-bold text-muk-soft hover:bg-hanji-deep hover:text-muk focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
            >
              {t("recommend.orderDetails")}
              <ChevronDown size={13} className={`transition-transform ${orderDetailsOpen ? "rotate-180" : ""}`} aria-hidden />
            </button>
            {orderDetailsOpen && (
              <div id="recommend-order-details">
                <RecommendationComparison recommendations={recommendations} />
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── 음성 비서 오버레이 (음성 컨시어지) ──
          폰에서는 하단 탭 바(같은 z-40) 위에 띄운다 — 화면 고정이라 탭 바 자리에 두면 '마이' 탭과 콘솔 입구를 덮는다. */}
      {!loadingRecommendations && recommendations.length > 0 && ttsSupported && !showOnboarding && (
        <div
          data-testid="recommend-voice-control"
          className="fixed right-4 z-40 flex flex-col items-end gap-2 select-none bottom-[calc(var(--tourist-nav-clearance)+env(safe-area-inset-bottom)+0.75rem)] md:bottom-[calc(env(safe-area-inset-bottom)+1.25rem)]"
        >
          {/* 자막 / 안내 pill (스크린리더 라이브 영역) */}
          {assistantActive && (
            <div
              role="status"
              aria-live="polite"
              aria-atomic="true"
              className="max-w-[15rem] md:max-w-[17rem] border border-line rounded-2xl px-3.5 py-2.5 toss-surface bg-white/90 backdrop-blur"
            >
              <div className="flex items-center gap-1.5 mb-1">
                {/* 단청 오방색 점 */}
                <span className="flex gap-0.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-gold" />
                  <span className="w-1.5 h-1.5 rounded-full bg-terracotta" />
                  <span className="w-1.5 h-1.5 rounded-full bg-jade" />
                  <span className="w-1.5 h-1.5 rounded-full bg-dan-red" />
                </span>
                <span className="text-[10px] font-bold tracking-wide gradient-text">{t("recommend.assistantName")}</span>
              </div>
              <p className="text-[11px] leading-snug text-muk min-h-[1.1rem]">
                {voiceState === "listening"
                  ? liveTranscript
                    ? `“${liveTranscript}”`
                    : t("recommend.listening")
                  : voiceState === "thinking"
                  ? t("recommend.interpreting")
                  : voiceState === "speaking"
                  ? spokenCaption || t("recommend.speakingDefault")
                  : t("recommend.canRespondByVoice")}
              </p>
              <p className="text-[10px] text-muk-soft mt-1">{t("recommend.voiceHint")}</p>
              {!sttSupported && (
                <p className="text-[10px] text-gold-deep mt-1">{t("recommend.sttUnsupportedHint")}</p>
              )}
            </div>
          )}

          <div className="flex items-center gap-2">
            {assistantActive && (
              <button
                type="button"
                onClick={toggleAssistantMute}
                aria-label={assistantMuted ? t("recommend.unmuteAria") : t("recommend.muteAria")}
                className="toss-pressable w-11 h-11 rounded-full flex items-center justify-center border border-line bg-white text-muk-soft hover:text-muk text-sm shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
              >
                {assistantMuted ? "🔇" : "🔈"}
              </button>
            )}
            {/* 지도 카드와 같은 '🎙 AI 음성 비서' 알약(리뷰 10-07 — 여기만 옛 옅은 스피커 원 + 'AI 음성 추천 듣기' 꼬리표였다).
                데스크톱은 글자가 있는 먹빛 알약(목록 오른쪽 여백 안), 폰은 같은 먹빛의 둥근 🎙 하나 — 목록이 비워 둔 오른쪽
                자리(max-md:pr-14) 안에 머물러 지나가는 카드의 SPOT 배지·사진을 덮지 않는다. 접근 이름은 그대로. */}
            <button
              type="button"
              onClick={onOrbClick}
              aria-label={assistantActive ? t("recommend.stopAria") : t("recommend.listenCta")}
              aria-pressed={assistantActive}
              data-voice-state={voiceState}
              className={`toss-pressable inline-flex h-12 w-12 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-muk text-hanji shadow-[0_4px_14px_rgba(43,35,32,0.22)] focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/70 md:h-9 md:w-auto md:px-3.5 ${assistantActive ? "max-md:ring-2 max-md:ring-gold" : ""}`}
            >
              <span aria-hidden className="text-lg md:text-[13px]">🎙</span>
              <span className="hidden text-[13px] font-extrabold md:inline">{t("voice.pill")}</span>
              {assistantActive && (
                <span aria-hidden className="flex h-3 items-end gap-0.5 max-md:hidden">
                  {[0, 1, 2].map((i) => (
                    <span
                      key={i}
                      className={`w-0.5 rounded-full ${voiceState === "listening" ? "bg-jade" : "bg-gold"} ${voiceState === "speaking" || voiceState === "listening" ? "animate-pulse" : ""}`}
                      style={{ height: `${6 + (i % 2) * 5}px`, animationDelay: `${i * 120}ms` }}
                    />
                  ))}
                </span>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Onboarding Overlay Modal (Cold Start) */}
      {showOnboarding && (
        <div className="fixed inset-0 z-50 bg-muk/40 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-white max-w-sm w-full p-6 md:p-8 rounded-3xl border border-line space-y-6 shadow-2xl relative">
            <div className="absolute top-0 right-0 w-32 h-32 bg-gold/10 rounded-full blur-3xl pointer-events-none" />
            <div className="space-y-2 text-center">
              <span className="text-xl">🎯</span>
              <h3 className="text-lg font-serif font-extrabold text-muk">{t("recommend.onboardingTitle")}</h3>
              <p className="text-xs text-muk-soft leading-relaxed">
                {t("recommend.onboardingBody")}
              </p>
            </div>

            {/* 자연어 선호 입력 (텍스트 + 음성) */}
            <div className="space-y-2">
              <label className="text-[11px] font-bold text-gold-deep flex items-center gap-1.5">
                🎙️ {t("recommend.nlLabel")}
              </label>
              <div className="relative">
                <textarea
                  value={nlText}
                  onChange={(e) => setNlText(e.target.value)}
                  rows={2}
                  placeholder={t("recommend.nlPlaceholder")}
                  className="w-full bg-hanji-deep border border-line rounded-2xl p-3 pr-14 text-xs text-muk placeholder:text-muk-soft outline-none focus:border-gold/60 resize-none"
                />
                <button
                  type="button"
                  onClick={isListening ? stopVoice : startVoice}
                  title={t("recommend.speakByVoice")}
                  className={`toss-pressable absolute right-2 top-2 w-10 h-10 rounded-full flex items-center justify-center border focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60 ${
                    isListening
                      ? "bg-terracotta/20 border-terracotta text-terracotta animate-pulse"
                      : "bg-white border-line text-muk-soft hover:text-muk hover:border-gold/40"
                  }`}
                >
                  {isListening ? "■" : "🎤"}
                </button>
              </div>
              <button
                type="button"
                onClick={handleNlAnalyze}
                disabled={isParsingNl || !nlText.trim()}
                className="toss-pressable min-h-11 w-full flex items-center justify-center py-2.5 bg-gold/15 border border-gold/30 text-gold-deep rounded-xl font-bold text-xs hover:bg-gold/25 focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60 disabled:opacity-40"
              >
                {isParsingNl ? t("recommend.nlAnalyzing") : t("recommend.nlAnalyzeCta")}
              </button>
              {nlSummary && (
                <p className="text-[11px] leading-snug text-muk bg-jade/10 border border-jade/20 rounded-xl px-3 py-2">
                  💡 {nlSummary}
                </p>
              )}
              {nlApplied && (
                <button
                  type="button"
                  onClick={handleApplyNlAndFetch}
                  className="toss-pressable min-h-11 w-full flex items-center justify-center py-2.5 bg-gradient-to-r from-jade to-gold text-white rounded-xl font-bold text-xs transition-opacity hover:opacity-90 shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
                >
                  {t("recommend.nlGetRecs")} →
                </button>
              )}
            </div>

            {/* 구분선 */}
            <div className="flex items-center gap-3 text-[10px] text-muk-soft">
              <div className="flex-1 h-px bg-line" />
              {t("recommend.orSelectManually")}
              <div className="flex-1 h-px bg-line" />
            </div>

            {/* Checkbox Grid */}
            <div className="grid grid-cols-2 gap-2">
              {categoriesList.map((cat) => {
                const isSelected = selectedOnboardingCats.includes(cat.id);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => {
                      if (isSelected) {
                        setSelectedOnboardingCats(selectedOnboardingCats.filter((id) => id !== cat.id));
                      } else {
                        setSelectedOnboardingCats([...selectedOnboardingCats, cat.id]);
                      }
                    }}
                    className={`toss-pressable min-h-11 p-3 rounded-2xl border text-xs font-semibold text-center focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60 ${
                      isSelected
                        ? "bg-gold/15 border-gold text-muk shadow-sm"
                        : "bg-hanji-deep border-line text-muk-soft hover:border-gold/40 hover:text-muk"
                    }`}
                  >
                    {t(cat.labelKey)} {cat.emoji}
                  </button>
                );
              })}
            </div>

            {/* Submit onboarding Button */}
            <button
              type="button"
              onClick={handleOnboardingSubmit}
              disabled={selectedOnboardingCats.length < 3 || isOnboardingSubmitting}
              className="toss-pressable min-h-11 w-full flex items-center justify-center py-3 cta-primary rounded-xl font-bold text-xs transition-[filter] shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60 disabled:opacity-50"
            >
              {isOnboardingSubmitting ? t("recommend.savingSettings") : t("recommend.selectDone", { n: selectedOnboardingCats.length })}
            </button>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      
    </main>
  );
}

// Suspense fallback — useT 로 로케일 반영(정적 export: 최초 렌더는 ko 기본 후 스왑).
function RecommendFallback() {
  const t = useT();
  return (
    <div className="min-h-screen bg-hanji text-muk flex items-center justify-center">
      <div className="text-muk-soft text-sm animate-pulse">{t("recommend.preparing")}</div>
    </div>
  );
}

// Suspense wrapped Page Export
export default function RecommendPage() {
  return (
    <Suspense fallback={<RecommendFallback />}>
      <RecommendContent />
    </Suspense>
  );
}
