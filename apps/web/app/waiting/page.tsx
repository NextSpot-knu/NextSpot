"use client";

// 스마트 줄서기 보드(정보형) — "지금 출발하면?" : 식당·카페·관광지·문화시설을 유형별 섹터로 나눠
// 도착 시점 예상 대기가 짧은 순으로 보여주는 정보 전용 보드다. 새 예약/줄서기 백엔드를 만들지 않고,
// 기존 SPOT 추천(recommendByType → breakdown.waitTime/travelTime)을 재사용해 "얼마나 기다릴지"만 보여준다.
//
// 레이아웃(PM 지시): 섹터(유형)별로 도착 대기 짧은 순 상위 3곳을 세로로 긴 대표 카드 3장으로 올리고,
// 나머지는 그 아래 컴팩트 행 리스트로 줄줄이 보여준다. 응답이 빈 유형은 섹터 자체를 숨긴다.
//
// 위치는 main/page.tsx 와 동일한 기본 좌표 폴백(REGION.center)을 쓴다 — 이 보드는 별도로 GPS 를
// 새로 얻지 않는다(관광객이 지도에서 이미 위치를 확인한 뒤 들어오는 보조 정보 화면이라는 전제).
//
// 백엔드 미가용(POST /api/v1/recommendations/by-type 실패) 시 무한 스켈레톤 대신
// "예측 서버 연결 안 됨" 빈 상태 + 재시도 버튼을 보여준다(course/page.tsx 의 ErrorState 와 동일 사상).
// 정적 export(SSR) 안전: 브라우저 전용 API 는 쓰지 않는다(REGION 은 순수 상수).

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ChevronRight } from "lucide-react";
import {
  isServiceUnavailable,
  recommendByType,
  loadSharedCongestionEstimates,
  ASSUMED_TIME_PRESETS,
  ASSUMED_TIME_EVENT,
  assumedAtIsoForPreset,
  getStoredAssumedPreset,
  setStoredAssumedPreset,
  type RecommendationResponse,
} from "@/lib/api-client";
import { displayWalkingMinutes, recToSpot } from "@/lib/recommender";
// 익명 세션 — 거절(IP 한도 429) 뒤에는 창마다 한 번만 다시 묻고, 성공하면 보드를 스스로 다시 채운다(I22).
import { ensureAnonymousSession } from "@/lib/anonymousSession";
import { createPublicClient } from "@/lib/supabase";
import type { CongestionKey } from "@/lib/congestionScale";
// 카드를 누르면 그 장소 둘레의 같은 종류 대안(I25) — 좌표·종류를 넘긴다.
import { buildRecommendHref } from "@/lib/recommendOrigin";
import { congestionDisplay, ESTIMATE_MAX_AGE_MS, estimatesFromFeed, parseCongestionEstimate } from "@/lib/congestionEstimate";
// 보드의 세 숫자(예상 대기 · 혼잡 등급 · 한산해지는 시각)의 단일 소스.
import { estimateWait, displayArrivalTime, showsCalmLine, calmAfterClose, heroWaitCandidate, arrivalHourOf, boardRefetchDue, boardWaitBaseMs, type WaitEstimate } from "@/lib/waitEstimate";
import { curveBaseKey, curveForBase, fetchAreaDemandCurve, mergeAreaCurve, sessionAreaDemandCurve, type AreaDemandCurve } from "@/lib/areaDemandCurve";
import { areaDemandDisclosure } from "@/lib/areaDemandPresentation";
// 분으로 말할 근거가 없는 카드는 등급으로 말한다 — 등급 경계는 지도·카드와 같은 공용 판정을 쓴다.
import { REGION } from "@/lib/region";
import { useRegion, useRegionGeo } from "@/lib/regionContext";
import { regionCacheKey } from "@/lib/regionPacks";
import { getInternalRegionZones } from "@/lib/api-client";
import { nearestCurrentZone, zoneBandAt, type AreaNowZone } from "@/lib/areaNow";
import { zoneBandGrade, zoneBandKey } from "@/lib/zoneEvidence";
import { fitWholeLines } from "@/lib/wholeLines";
import { countKey } from "@/lib/i18n/count";
import { useI18n, useT } from "@/lib/i18n/I18nProvider";
import { GoldenHourBadge } from "@/components/GoldenHourBadge";
import NowChip from "@/components/NowChip";
import LoadingReveal, { WaitingSectorSkeleton } from "@/components/LoadingReveal";
// T2: 휴무 원문(rest_date_raw) 파서 — 오늘 휴무 '확정'만 판정(모르면 null, 과판정 금지). 공용 단일 소스.
import { isClosedToday } from "@/lib/restDate";
// Wikimedia(CC BY/BY-SA)·경주시 사진은 출처와 함께만 — 출처 줄은 지금 보이는 사진이 그 사진일 때만 붙는다.
import {
  advancePhotoCursor,
  creditedPhotoUrls,
  creditForDisplayedPhoto,
  displayedPhotoUrl,
  isCityPhotoUrl,
  isWikimediaUrl,
  mayShowPhotoCredit,
  merchantPhotoUrl,
  photoCandidates,
  photoCreditFeatures,
  type PhotoCursor,
} from "@/lib/photoCredit";
import { PhotoCreditLink } from "@/components/PhotoCreditLink";
import { TrailingNoteText } from "@/components/TrailingNoteText";
// 사진이 없는 장소의 표지(경주 문양 + 유형 그림) — 사진 자리를 같은 크기로 채운다. 사진은 그 위로 서서히 드러난다.
import { PlacePhotoFallback } from "@/components/PlacePhotoFallback";
import { SwipeDots } from "@/components/waiting/SwipeDots";
import { placeVisual, placeVisualsForRow, type PlaceVisual } from "@/lib/placeVisual";
import { categoryPhotoUrlFromTags, cuisineTagsOf } from "@/lib/categoryPhoto";
// 섹터 줄 세우기 — 대기 짧은 순, 대기가 같을 때만 사진 있는 곳이 앞(PM 결정 2026-09-28).
import { boardCrowdView, orderByWaitThenPhoto, waitHeadlineKey, waitHeadlineOf, type WaitHeadline } from "@/lib/boardOrder";
import { splitHeadlineValue } from "@/lib/headlineSplit";
// '혼잡' 경계는 운영자 설정(지도·대안·코스와 같은 눈금) — 이 보드만 0.75 로 등급을 매기면 같은 곳이 화면마다 다른 등급이 된다.
import { useBusyThreshold } from "@/components/shell/PublicSettingsProvider";
import { usePolling } from "@/lib/usePolling";

// 시설 종류 이모지 — course/page.tsx TYPE_OPTIONS 와 동일 매핑(레포 전역 관례 통일).
const TYPE_EMOJI: Record<string, string> = {
  restaurant: "🍴",
  cafe: "☕",
  attraction: "📸",
  culture: "🏛️",
};

// 보드 섹터 — recommendByType 이 지원하는 4유형을 그대로 병렬 섹터로 노출한다.
const BOARD_TYPES = ["restaurant", "cafe", "attraction", "culture"] as const;

// 섹터당 대표 카드 개수(상위 N).
const TOP_CARD_COUNT = 3;
// 유형당 조회 개수(대표 3 + 리스트 여유분) — 과호출 방지를 위한 상한.
const PER_TYPE_LIMIT = 8;
// 영업이 확인된 곳이 모자랄 때 영업 미확인 등급으로 채워 달라고 하지 않는다(P1-4 의 fill_weaker_tiers 를 끈다).
// 이 보드는 대기 짧은 순으로 다시 세우고 카드에 영업 확인 여부를 말하지 않아, 채운 가게가 1위에 서면 문 닫은 곳을
// '덜 기다리는 곳' 으로 내세우게 된다. 지도 카드·대안 화면은 음식점·카페 요청에서만 켠다 — 그 카드는 '출발 전에 카카오맵에서
// 영업시간을 먼저 보여 드려요' 를 달고 길안내 전에 영업시간을 먼저 확인시킨다(api-client fillsWeakerTiersFor).
const BOARD_FILLS_WEAKER_TIERS = false;

// 스테일-우선 캐시 — 마지막 성공 보드를 로컬에 보관해 재방문 시 **즉시** 그리고,
// 백그라운드로 조용히 새로고침한다. 새 조회가 실패해도 캐시가 있으면 에러 화면 대신
// 최근 결과를 유지한다(백엔드 지연·재시작 창에서 심사위원이 빈손을 보지 않게).
// v2: 카드가 대기 추정에 쓰는 필드(capacity·rankingWait·baselineWait)가 늘어 옛 캐시는 버린다.
// 내부 검증 지역은 같은 이름에 지역 접미사를 붙인 키를 쓴다(lib/regionPacks regionCacheKey — 경주는 이 키 그대로).
const BOARD_CACHE_BASE_KEY = "nextspot_waiting_board_v2";
const BOARD_CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/** 작은 사진(48px)에는 출처 줄을 달 자리가 없다 — 출처를 따로 적어야 하는 Wikimedia·경주시 사진은 빼고 TourAPI 사진만
 *  쓴다(이 화면 머리의 'ⓒ한국관광공사 TourAPI' 가 덮는다). 순서는 그대로. */
function uncreditedPhotoUrls(urls: readonly string[]): string[] {
  return urls.filter((u) => !isWikimediaUrl(u) && !isCityPhotoUrl(u));
}

/** 대기 보드 행의 출처 판정용 features — lib/photoCredit 가 camel 두 키(imageSource·cityPhoto)를 읽는다. */
function rowPhotoFeatures(row: Pick<BoardRow, "imageSource" | "cityPhoto">): Record<string, unknown> {
  return { imageSource: row.imageSource, cityPhoto: row.cityPhoto ?? null };
}

/** 보드 행의 업종 사진 주소 — 행은 features 전체가 아니라 cuisineTags 만 들고 다닌다. */
function boardRowCover(row: Pick<BoardRow, "type" | "cuisineTags">): string | null {
  return categoryPhotoUrlFromTags(row.type, Array.isArray(row.cuisineTags) ? row.cuisineTags : []);
}

interface BoardRow {
  facilityId: string;
  name: string;
  type: string;
  // 카드를 누르면 이 좌표 둘레의 대안을 묻는다(I25). 옛 캐시 행에는 없다 — 그때는 지역 중심.
  latitude?: number | null;
  longitude?: number | null;
  imageUrls: string[];
  // features.cuisine_tags — 실사진이 없을 때 깔 업종 사진(lib/categoryPhoto)을 고른다. 옛 캐시 행에는 없다 — 그때는 유형으로.
  cuisineTags?: string[];
  summary: string | null;
  // features.imageSource(API camel) 또는 image_source(snake) 원본 — Wikimedia 대체 사진의 작가·라이선스·원문 링크.
  imageSource: Record<string, unknown> | null;
  // features.cityPhoto(camel) 또는 city_photo(snake) 원본 — 경주시 사진의 짝 URL·원문 링크.
  // 옛 캐시 행에는 없다(undefined) — 그때는 경주시 사진을 띄우지 않는다(출처 없이 보이지 않게).
  cityPhoto?: Record<string, unknown> | null;
  congestionLevel: number | null;
  // 매장 내부 혼잡이 없을 때도 공영주차·관광 근거로 대안성을 보여주는 주변 권역 수요.
  areaDemandLevel: number | null;
  areaDemandMode: "live" | "forecast" | "statistical" | "contextual" | null;
  areaDemandRadiusM: number | null;
  areaDemandParkingEvidence: {
    level: number;
    mode: "live" | "forecast";
    observedAt?: string | null;
    radiusM?: number | null;
  } | null;
  areaDemandTourismEvidence: {
    referenceName?: string | null;
    distanceM?: number | null;
    forecastDate?: string | null;
    relativeIndex?: number | null;
  } | null;
  arrivalAction: "go_now" | "wait_then_go" | "choose_calmer" | "no_clear_advantage" | null;
  recommendedDepartureDelayMinutes: number | null;
  // 검증 모델이 없는 degraded 응답은 waitTime=null이다. 0분으로 바꾸면 안 된다.
  expectedWait: number | null;
  // 엔진이 순위에 실제로 쓴 대기(breakdown.ranking_wait_time) — 화면엔 '추정'으로 표기한다.
  rankingWait: number | null;
  // 근거 없는 후보의 업종 기준선 대기(breakdown.industry_baseline_wait_time). 이 시설의 측정값이 아니다.
  baselineWait: number | null;
  // 좌석/수용 인원 — 같은 수요라도 큰 가게는 줄이 짧다(대기 추정의 시설 규모 항).
  capacity: number | null;
  expectedTravel: number;
  // 오늘 휴무 '확정'(isClosedToday === true) 여부 — 대표 카드 선정에서 제외 + 리스트 맨 뒤 + 배지 표시용.
  closedToday: boolean;
  // TourAPI 대표·취급 메뉴를 합친 실제 메뉴(최대 5개).
  menus: string[];
  // 영업시간 원본({open, closed} 등) — 문 닫은 뒤의 '한산해지는 시각'을 걸러 낸다.
  // 옛 캐시 행에는 없다(undefined) — 그때는 한산 줄을 그대로 둔다(닫았다고 확정할 때만 지운다).
  operatingHours?: Record<string, unknown> | null;
}

// 섹터 = 한 시설 유형의 대기 짧은 순 정렬 목록. rows 가 비면 섹터 자체를 렌더하지 않는다.
interface Sector {
  type: string;
  rows: BoardRow[];
}

// 보드 조회 한 벌 — 4유형 순차 조회와 그 자동 재시도까지가 한 run 이다.
interface BoardRun {
  id: number;
  controller: AbortController;
  /** 끝난 시각. 도는 중(예약된 자동 재시도 포함)이면 null. */
  endedAt: number | null;
}

// 대표 카드의 사진 자리(고정 높이 112px). 아래에는 늘 장소 표지(PlacePhotoFallback)가 깔려 있고, 사진이 있으면
// 그 위에 겹쳐 두었다가 **다 받은 뒤에** 서서히 드러낸다 — 받는 동안 빈 상자·깨진 그림 대신 표지가 보이고,
// 사진이 없거나 후보가 다 깨지면 표지가 그대로 남는다. 카드 높이는 어느 경우에나 같다.
// 몇 번째 후보를 띄울지(photoCursors)와 그 사진을 다 받았는지(loadedPhotos)는 부모가 안다 — 출처 줄이 카드 버튼
// 밖에 있어서(<a> 는 <button> 안에 둘 수 없다) 사진과 출처가 **같은 렌더에서 같은 URL 로** 나타나려면 둘 다
// 부모가 쥐고 있어야 한다. 그래서 출처는 사진이 드러나는 바로 그 커밋에 붙는다(표지 아래 출처 금지).
function WaitingCardImage({
  imageUrl,
  name,
  visual,
  cover,
  priority,
  loaded,
  onLoaded,
  onError,
}: Pick<BoardRow, "name"> & {
  imageUrl: string | null;
  visual: PlaceVisual;
  // 업종 사진(음식점·카페) — 실사진이 없거나 다 깨지면 표지를 덮는다.
  cover: string | null;
  // 첫 섹터의 대표 3장 — 첫 화면에 보이므로 먼저(eager·high) 받는다. 나머지는 화면에 들어올 때(lazy).
  priority: boolean;
  // 부모가 기억하는 '이 URL 을 다 받았다'. 불리언이지만 부모는 URL 로 비교한다 — 후보가 바뀌면(깨진 사진 →
  // 다음 후보) 새 사진은 받기 전까지 다시 투명하다(반쯤 받은 사진이 불투명하게 튀어나오지 않는다).
  loaded: boolean;
  onLoaded: (loadedUrl: string) => void;
  onError: (failedUrl: string) => void;
}) {
  // 캐시에서 곧장 뜬 사진은 하이드레이션 전에 load 가 끝나 onLoad 를 놓칠 수 있다 — 붙는 순간 한 번 확인한다.
  const markIfLoaded = useCallback(
    (img: HTMLImageElement | null) => {
      if (img && imageUrl && img.complete && img.naturalWidth > 0) onLoaded(imageUrl);
    },
    [imageUrl, onLoaded],
  );
  const shown = imageUrl !== null && loaded;

  return (
    <div className="relative h-28 lg:h-32 w-full shrink-0 overflow-hidden border-b border-line">
      <PlacePhotoFallback visual={visual} cover={cover} className="absolute inset-0" />
      {imageUrl && (
        // TourAPI 원본 이미지 도메인이 다양하고 정적 export이므로 img를 직접 사용한다.
        // key: URL 마다 새 엘리먼트 — 지나간 사진의 늦은 onError 가 새 사진을 건너뛰게 하지 않는다.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={imageUrl}
          ref={markIfLoaded}
          src={imageUrl}
          alt={name}
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : "auto"}
          decoding="async"
          onLoad={() => onLoaded(imageUrl)}
          onError={() => onError(imageUrl)}
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-300 motion-reduce:transition-none ${
            shown ? "opacity-100" : "opacity-0"
          }`}
        />
      )}
    </div>
  );
}

/**
 * 대표 카드의 이름 · 공식 대표 메뉴 · 소개. 카드 높이에서 대기 스탯을 뺀 자리에 **온전한 줄만** 싣는다 —
 * 남는 픽셀에서 자르면(overflow-hidden) 이름 둘째 줄이나 메뉴 줄이 가로로 반쯤 잘려 보였다.
 * 줄 수는 렌더 뒤 실제 줄 높이로 정하고(fitWholeLines), 글 블록의 크기가 바뀌면 다시 정한다.
 * 블록은 basis-0 로 자라기만 해서 글 양이 블록(과 카드) 높이를 바꾸지 않는다 — 다시 재도 되돌이 없다.
 */
function CardIntro({ name, menus, summary }: { name: string; menus: string[]; summary: string | null }) {
  const blockRef = useRef<HTMLDivElement>(null);
  const menuText = menus.length > 0 ? `🍽 ${menus.join(" · ")}` : null;
  useLayoutEffect(() => {
    const block = blockRef.current;
    if (!block) return;
    const fit = () => {
      const paragraphs = Array.from(block.children) as HTMLElement[];
      for (const p of paragraphs) {
        p.style.removeProperty("display");
        p.style.removeProperty("-webkit-line-clamp");
      }
      const measured = paragraphs.map((p) => {
        const style = getComputedStyle(p);
        const lineHeight = parseFloat(style.lineHeight);
        return {
          lineHeight,
          lines: lineHeight > 0 ? Math.round(p.getBoundingClientRect().height / lineHeight) : 0,
          gapBefore: parseFloat(style.marginTop) || 0,
        };
      });
      const shown = fitWholeLines(block.clientHeight, measured);
      paragraphs.forEach((p, i) => {
        if (shown[i] === 0) p.style.display = "none";
        else if (shown[i] < measured[i].lines) p.style.setProperty("-webkit-line-clamp", String(shown[i]));
      });
    };
    fit();
    // 블록(카드 폭·스탯 높이)뿐 아니라 각 줄 묶음도 지켜본다 — 웹 글꼴이 늦게 도착해 줄바꿈이 바뀌면 블록 크기는
    // 그대로인데 메뉴가 한 줄에서 두 줄로 늘어 블록 밖으로 반쯤 나갔다. fit 은 같은 입력에 같은 결과라 되돌이가 없다.
    const observer = new ResizeObserver(fit);
    observer.observe(block);
    for (const child of Array.from(block.children)) observer.observe(child);
    let alive = true;
    void document.fonts?.ready.then(() => { if (alive) fit(); });
    return () => {
      alive = false;
      observer.disconnect();
    };
  }, [name, menuText, summary]);

  return (
    // 이름 한 줄(16.5px = text-xs × leading-snug)은 늘 남긴다: 영어·일본어는 스탯이 두 줄씩 접혀 이름이 0 까지
    // 눌렸다. 그만큼 모자라면 카드가 조금 길어진다(min-h-[316px]) — 대기 스탯과 근거 주석은 잘리지 않는다.
    <div ref={blockRef} className="grow basis-0 min-h-[16.5px] overflow-hidden">
      <p className="text-xs font-bold text-muk leading-snug line-clamp-2">{name}</p>
      {/* 공식 대표 메뉴(TourAPI) — 있을 때만. 🍽 이모지는 TYPE_EMOJI 관례와 동일 톤. */}
      {menuText && (
        <p className="mt-0.5 text-[10px] font-bold text-gold-deep leading-snug line-clamp-2">{menuText}</p>
      )}
      {/* TourAPI 소개는 최대 2줄 — 길게 풀어 두면 카드의 주인공(아래 세 숫자)을 밀어내고 눈이 먼저 간다. */}
      {summary && (
        <p className="mt-1 text-[10px] leading-snug text-muk-soft break-words line-clamp-2">{summary}</p>
      )}
    </div>
  );
}

// 혼잡 등급(여유·보통·혼잡) 배지 색 — /course CONGESTION_CLASS 와 같은 팔레트를 3단계로 쓴다.
// 같은 '여유'가 화면마다 다른 초록이면 같은 등급인지 헷갈린다. terracotta 는 '혼잡' 하나에만 아껴 쓴다.
// (기존 4단계 congestionKey/congestionBadgeClass 는 이 보드에서 더 이상 쓰지 않는다 — 카드가 말하는
//  등급이 '대기 기준 3단계' 하나로 통일됐다. 원시 혼잡도 배지와 섞이면 어느 쪽이 기준인지 알 수 없다.)
const gradeBadgeClass = (grade: NonNullable<WaitEstimate["grade"]>) =>
  grade === "busy"
    ? "bg-terracotta/10 border-terracotta/30 text-terracotta"
    : grade === "moderate"
    ? "bg-gold/10 border-gold/30 text-gold-deep"
    : "bg-jade/12 border-jade/30 text-jade";

/** 붐빔 등급(한산·여유·보통·혼잡) → 위와 같은 팔레트. 한산·여유는 jade 하나로 묶는다. */
const crowdKeyTone = (key: CongestionKey) =>
  key === "busy" ? gradeBadgeClass("busy") : key === "moderate" ? gradeBadgeClass("moderate") : gradeBadgeClass("relaxed");

/** 이 일대 등급 한 줄(보드가 한 등급일 때)의 점 색. */
const crowdKeyDot = (key: CongestionKey) =>
  key === "busy" ? "bg-terracotta" : key === "moderate" ? "bg-gold" : "bg-jade";

/**
 * 카드 주인공 한 줄의 색(2026-10-06 감사 I64). 예전에는 '추정 혼잡: 보통' 과 '추정 혼잡: 혼잡' 이 같은 금색이라
 * 한눈에 가를 수 없었다 — 등급마다 jade·gold·terracotta 로 칠하고, 추정(분 없이 등급만 · 추정 분)은 점선 테두리.
 * 걷는 시간(보드 전체가 한 등급일 때 등급 대신 보여 준다)은 이 장소의 장점이라 jade 실선.
 */
function headlineTone(h: WaitHeadline, est: WaitEstimate, walk: boolean): string {
  if (walk) return "bg-jade/10 border-jade/30 text-jade";
  switch (h.kind) {
    case "minutes":
      return `${gradeBadgeClass(est.grade ?? "moderate")}${est.estimated ? " border-dashed" : ""}`;
    case "noWait":
    case "relaxed":
      return gradeBadgeClass("relaxed");
    case "estimate":
    case "area":
      return `${crowdKeyTone(h.level)} border-dashed`;
    default:
      return "bg-gold/10 border-gold/30 border-dashed text-gold-deep";
  }
}

/** 카드 한 장을 보드 전체 맥락에서 어떻게 그릴지 — 다 찬 보드가 한 등급일 때만 바뀐다(I03). */
interface CardDisplay {
  /** 등급 대신 '도보 N분'(보드 전체가 같은 등급이라 등급은 위 한 줄이 말한다). */
  walk: boolean;
  /** 모든 카드가 같은 '{h}시 이후 한산' 이라 위 한 줄로 옮겼다 — 카드에서는 지운다. */
  hideCalm: boolean;
}
const PLAIN_DISPLAY: CardDisplay = { walk: false, hideCalm: false };

// 근거 한 줄 — 이 카드의 숫자가 무엇에서 나왔는지. 새 배지를 만들지 않고 작은 회색 글씨로만 둔다.
function basisKey(basis: WaitEstimate["basis"]): string {
  switch (basis) {
    case "server": return "wait.basisServer";
    case "ranking": return "wait.basisRanking";
    case "baseline": return "wait.basisBaseline";
    case "measured": return "wait.basisMeasured";
    case "estimate": return "wait.basisEstimate";
    case "area": return "wait.basisArea";
    case "tourism": return "wait.basisTourism";
    default: return "wait.basisDefault";
  }
}

/** 카드 한 장이 가진 대기 근거(시설 추정 · 권역 수요 · 관광 상대지수) — 문구와 줄 세우기가 같은 값을 본다. */
function headlineOf(est: WaitEstimate, row: BoardRow, estimateLevel: number | undefined, busyAt: number): WaitHeadline {
  return waitHeadlineOf(est, {
    estimateLevel,
    areaDemandLevel: row.areaDemandLevel,
    tourismRelativeIndex: row.areaDemandTourismEvidence?.relativeIndex ?? null,
  }, busyAt);
}

/**
 * 카드의 주인공 한 줄. 분으로 말할 근거가 있으면 분을, 없으면 그 근거가 **실제로 아는 것**
 * (시설 추정 혼잡 · 주변 권역 수요 등급 · 관광 상대지수)을 그대로 말한다(무엇을 말할지는 lib/boardOrder
 * waitHeadlineOf — 보드의 동점 판정도 같은 결과를 쓴다). 주변 주차·관광 상대지수를 '대기 N분'으로 바꾸지 않는다
 * (docs/CONGESTION_DATA.md §2 원칙 3·4). 아무 근거도 없으면 null — 그 카드는 머리줄을 세우지 않는다.
 * walk: 보드 전체가 같은 추정 등급이면(I03) 등급 대신 걷는 시간 — 등급은 보드 위 한 줄이 한 번만 말한다.
 */
function waitHeadline(
  h: WaitHeadline,
  row: BoardRow,
  walk: boolean,
  t: (key: string, vars?: Record<string, string | number>) => string,
): string | null {
  if (walk) return t("wait.walk", { n: displayWalkingMinutes(row.expectedTravel) });
  switch (h.kind) {
    case "minutes":
      return t("wait.minutes", { n: h.n });
    // '대기 없음'은 검증 예측(server)에만 허용한다 — 추정으로 0분을 단언하지 않는다(원칙 6).
    case "noWait":
      return t("wait.noWait");
    case "relaxed":
      return t("wait.grade.relaxed");
    case "estimate":
      return t("card.estimateLevel", { label: t(`congestion.${h.level}`) });
    case "area":
      return `${t("recommend.areaDemand")}: ${t(`congestion.${h.level}`)}`;
    case "tourism":
      return t("recommend.tourismEvidenceIndex", { n: h.n });
    default:
      // 아무 근거도 없을 때 — 0분을 만들지 않고, '수집 중' 같은 빈 약속도 세우지 않는다(카드는 이름·도착 시각만).
      return null;
  }
}

/**
 * 한국어가 아닌 머리줄은 값(쌍점 뒤 '普通'·'Moderate', 또는 숫자+단위 '約10分'·'约10分钟'·'10 min')을 한 덩어리로 둔다(I52/I53) —
 * 좁은 카드에서 '推定混雑: 普 / 通' 처럼 값 한가운데서 접혔다. 한국어는 break-keep 이 띄어쓰기에서만 접는다.
 * 값 찾기는 lib/headlineSplit — 중국어·일본어는 공백 없이 '约12分钟' 만 묶는다.
 */
function HeadlineText({ text, locale }: { text: string; locale: string }) {
  if (locale === "ko") return <>{text}</>;
  const parts = splitHeadlineValue(text);
  if (!parts || !parts[1]) return <>{text}</>;
  return (
    <>
      {parts[0]}
      <span className="whitespace-nowrap">{parts[1]}</span>
      {parts[2]}
    </>
  );
}

/** 대표 카드의 세 숫자 블록 — ① 예상 대기 ② 혼잡 등급 ③ 한산해지는 시각. */
function WaitStats({
  est,
  row,
  estimateLevel,
  display = PLAIN_DISPLAY,
}: { est: WaitEstimate; row: BoardRow; estimateLevel?: number; display?: CardDisplay }) {
  const { t, locale } = useI18n();
  const busyAt = useBusyThreshold();
  const h = headlineOf(est, row, estimateLevel, busyAt);
  const headline = waitHeadline(h, row, display.walk, t);
  return (
    <div data-wait-stats className="shrink-0 space-y-1 mt-1.5">
      {/* ① 예상 대기 — 카드의 주인공. 등급 색 박스로 가장 크게 세운다.
          분으로 말할 근거가 없는 카드는 여기에 등급·지수가 그대로 들어온다(waitHeadline). */}
      {/* 한국어는 띄어쓰기에서만 접는다(break-keep) — 좁은 카드에서 '예상 대기 약 10 / 분'처럼
          숫자와 단위가 갈라져 잘린 글처럼 보였다. 다른 언어는 값 덩어리만 묶는다(HeadlineText). */}
      {headline !== null && (
        <p className={`rounded-lg border px-2 py-1 text-xs lg:text-[13px] font-extrabold leading-snug tabular-nums break-words ${headlineTone(h, est, display.walk)} ${
          locale === "ko" ? "break-keep" : ""
        }`}>
          <HeadlineText text={headline} locale={locale} />
        </p>
      )}
      <div className="flex flex-wrap items-center gap-1">
        {/* ② 혼잡 등급 — 분이 있을 때만 붙인다. 분이 없으면 대기 등급도 말할 수 없고,
            0분이면 위 박스가 이미 같은 말('대기 없음'·'여유')을 하고 있다. */}
        {est.grade !== null && est.minutes !== null && est.minutes > 0 && (
          <span className={`inline-block text-[10px] font-bold px-1.5 py-0.5 rounded-md border whitespace-nowrap ${gradeBadgeClass(est.grade)}`}>
            {t(`wait.grade.${est.grade}`)}
          </span>
        )}
        {est.estimated && (
          <span className="inline-block text-[10px] font-bold px-1.5 py-0.5 rounded-md border bg-muk/5 border-line text-muk-soft whitespace-nowrap">
            {t("wait.estimatedTag")}
          </span>
        )}
        {row.closedToday && (
          <span className="inline-block text-[10px] font-bold px-1.5 py-0.5 rounded-md border whitespace-nowrap bg-terracotta/10 border-terracotta/30 text-terracotta">
            {t("card.closedToday")}
          </span>
        )}
      </div>
      {/* ③ 한산해지는 시각 — 분이 있는 카드는 8시간 안에 없으면 '지금이 가장 한산'. 분이 없는 카드는
          권역 수요 곡선에서 실제로 찾은 시각이 있을 때만 쓴다(showsCalmLine): 내장 시간대 곡선만으로
          한산하다고 말할 수는 없다. 그 시각에 문을 닫은 것이 확실하면 쓰지 않는다(calmAfterClose).
          모든 카드가 같은 시각이면 보드 위 한 줄로 옮겨 카드에서는 지운다(display.hideCalm). */}
      {!display.hideCalm && !calmAfterClose(est, row.operatingHours) && showsCalmLine(est) && (
        <p className="text-[10px] font-bold leading-snug text-jade">
          {est.calmHour === null
            ? t("wait.calmNow")
            : t("wait.calmAt", { h: est.calmHour })}
        </p>
      )}
      {/* 줄 수를 자르지 않는다 — 영어는 좁은 카드에서 세 줄로 접혀, 두 줄에서 자르면 숫자를 받치는 근거
          ('… measured data')가 통째로 사라졌다. 늘어난 만큼은 위 소개 블록이 온전한 줄로 양보한다(min-h-[316px]). */}
      <p className="text-[11px] leading-snug text-muk-soft break-words">
        {/* 근거가 하나도 없는 카드(basis 'default')는 예측을 보여 주지 않는다 — 도착 시각만 말하고('12:20 도착')
            근거 문구도 붙이지 않는다. 보여 준 숫자가 없는데 '도착 예측'·근거를 말하면 없는 예측을 약속한다
            (zh '按12:20到达预测'). 도착 시각은 분까지(옆의 '현재 HH:MM 기준'과 같은 해상도).
            걷는 시간만 보여 주는 카드(display.walk)도 예측을 말하지 않는다 — 등급은 보드 위 한 줄에 있다. */}
        {est.basis === "default" || display.walk
          ? t("wait.arrivalOnly", { time: displayArrivalTime(est.arrivalHour) })
          : `${t("wait.arrivalBasis", { time: displayArrivalTime(est.arrivalHour) })} · ${t(basisKey(est.basis))}`}
      </p>
    </div>
  );
}

/** 컴팩트 행의 세 숫자 — 같은 값을 칩 한 줄로 압축한다. */
function WaitRowChips({
  est,
  row,
  estimateLevel,
  display = PLAIN_DISPLAY,
}: { est: WaitEstimate; row: BoardRow; estimateLevel?: number; display?: CardDisplay }) {
  const t = useT();
  const busyAt = useBusyThreshold();
  const h = headlineOf(est, row, estimateLevel, busyAt);
  const headline = waitHeadline(h, row, display.walk, t);
  return (
    <div className="flex flex-wrap items-center gap-1.5 mt-1">
      {headline !== null && (
        <span className={`text-[11px] font-bold px-2 py-1 rounded-md border whitespace-nowrap tabular-nums ${headlineTone(h, est, display.walk)}`}>
          {headline}
        </span>
      )}
      {est.grade !== null && est.minutes !== null && est.minutes > 0 && (
        <span className={`text-[11px] font-bold px-2 py-1 rounded-md border whitespace-nowrap ${gradeBadgeClass(est.grade)}`}>
          {t(`wait.grade.${est.grade}`)}
        </span>
      )}
      {!display.hideCalm && !calmAfterClose(est, row.operatingHours) && showsCalmLine(est) && (
        <span className="text-[11px] font-bold text-jade whitespace-nowrap">
          {est.calmHour === null ? t("wait.calmNow") : t("wait.calmAt", { h: est.calmHour })}
        </span>
      )}
      {est.estimated && (
        <span className="text-[11px] font-semibold text-muk-soft whitespace-nowrap">{t("wait.estimatedTag")}</span>
      )}
      {/* 오늘 휴무 확정 — 숨기지 않고 정직하게 배지로 알린다(리스트 맨 뒤 배치와 함께). */}
      {row.closedToday && (
        <span className="text-[11px] font-bold px-2 py-1 rounded-md border whitespace-nowrap bg-terracotta/10 border-terracotta/30 text-terracotta">
          {t("card.closedToday")}
        </span>
      )}
    </div>
  );
}

/**
 * 한 유형의 by-type 응답 → 보드 섹터 한 판. 응답이 빈 유형은 null(섹터 자체를 숨긴다 — PM 지시).
 * 도착하는 대로 그리는 부분 보드와 마지막 커밋이 **같은 함수**로 만든다 — 같은 섹터는 같은 내용·같은 key 라
 * 마지막 커밋에서 카드가 다시 그려지지 않는다(이미 받은 사진도 그대로).
 */
function buildSector(type: string, recs: RecommendationResponse[], currentLocale: string): Sector | null {
  const rows: BoardRow[] = recs.map((rec) => {
    const spot = recToSpot(rec);
    // apiClient 응답 변환(keysToCamel)이 features 내부 키까지 재귀적으로 camelCase 로 바꾸므로
    // (rest_date_raw → restDateRaw) 두 표기를 모두 확인한다(main/page.tsx의 barrierFree 방어 패턴과 동일).
    const restDateRaw = (rec.facility.features?.rest_date_raw ?? rec.facility.features?.restDateRaw) as
      | string
      | null
      | undefined;
    // 공식 대표·취급 메뉴를 합쳐 최대 5개. 없는 메뉴는 지어내지 않는다.
    const firstMenuRaw = (rec.facility.features?.first_menu ?? rec.facility.features?.firstMenu) as
      | string
      | null
      | undefined;
    const treatMenuRaw = (rec.facility.features?.treat_menu ?? rec.facility.features?.treatMenu) as
      | string
      | null
      | undefined;
    const menus = Array.from(new Set(
      [firstMenuRaw, treatMenuRaw]
        .filter((value): value is string => typeof value === "string")
        .flatMap((value) => value.split(/[,/\n·]+/).map((item) => item.trim()).filter(Boolean))
    )).slice(0, 5);
    // 소개(overview) 다국어 — 배치 번역(apps/api/scripts/translate_overviews.py)이
    // features.overview_i18n = {en, ja, zh} 에 저장(스키마 변경 없음). RecommendationCard 와 동일하게
    // camelCase(overviewI18n)·원본 snake_case(overview_i18n) 두 표기를 모두 지원한다.
    // 로케일이 ko 면 항상 원문만 쓴다(번역 유무와 무관 — 기존 동작 불변).
    const overviewI18n = (rec.facility.features?.overviewI18n ?? rec.facility.features?.overview_i18n) as
      | Record<string, string>
      | null
      | undefined;
    const translatedOverview = currentLocale !== "ko" ? overviewI18n?.[currentLocale] : undefined;
    const overviewText = (translatedOverview || rec.facility.overview)?.trim();
    return {
      facilityId: rec.facility.id,
      name: rec.facility.name,
      type: rec.facility.type,
      latitude: typeof rec.facility.latitude === "number" ? rec.facility.latitude : null,
      longitude: typeof rec.facility.longitude === "number" ? rec.facility.longitude : null,
      // 사장님이 올린 가게 사진(있으면 맨 앞, 로드맵 3) → 대표 사진(firstimage) → detailImage2 갤러리 순. 동일 URL은 한 번만.
      imageUrls: Array.from(new Set([
        ...[merchantPhotoUrl(rec.facility.features)].filter((url): url is string => !!url),
        ...photoCandidates(rec.facility.imageUrl, rec.facility.galleryImages),
      ])),
      cuisineTags: cuisineTagsOf(rec.facility.features),
      // TourAPI 소개(비-ko 로케일이면 배치 번역 우선)를 우선하고, 없으면 실제 주소를 짧은 보조
      // 설명으로 사용한다. 둘 다 없을 때는 내용을 지어내지 않고 설명 영역을 숨긴다.
      summary: overviewText || rec.facility.address?.trim() || null,
      ...photoCreditFeatures(rec.facility.features),
      // 카드·추천 목록과 **같은 판정**을 쓴다. 이 보드는 같은 RecommendItem 을 받으면서
      // 원시 congestionLevel 만 읽어, 추천 화면이 '추정 · 여유' 라고 말하는 시설을
      // '혼잡' 으로 그리고 있었다(2026-09-20 적대적 검토). 추정은 여기서 그리지 않고
      // (이 보드는 대기 예측 화면이라 추정 어휘가 없다) '근거 없음' 으로 둔다.
      congestionLevel: (() => {
        const display = congestionDisplay(rec);
        return display.mode === "measured" || display.mode === "predicted" ? display.level : null;
      })(),
      areaDemandLevel: typeof spot.areaDemandLevel === "number" ? spot.areaDemandLevel : null,
      areaDemandMode: spot.areaDemandMode ?? null,
      areaDemandRadiusM: typeof spot.areaDemandRadiusM === "number" ? spot.areaDemandRadiusM : null,
      areaDemandParkingEvidence: spot.areaDemandParkingEvidence ?? null,
      areaDemandTourismEvidence: spot.areaDemandTourismEvidence ?? null,
      arrivalAction: spot.arrivalAction ?? null,
      recommendedDepartureDelayMinutes: spot.recommendedDepartureDelayMinutes ?? null,
      expectedWait:
        typeof rec.breakdown?.waitTime === "number" ? rec.breakdown.waitTime : null,
      rankingWait:
        typeof rec.breakdown?.rankingWaitTime === "number" ? rec.breakdown.rankingWaitTime : null,
      // 구 서버 응답에는 없는 키라 TS 계약에 없다 — 있으면 쓰고, 없으면 조용히 null.
      baselineWait: (() => {
        const b = rec.breakdown as Record<string, unknown> | undefined;
        const raw = b?.industryBaselineWaitTime ?? b?.industry_baseline_wait_time;
        return typeof raw === "number" && Number.isFinite(raw) ? raw : null;
      })(),
      capacity: typeof rec.facility.capacity === "number" ? rec.facility.capacity : null,
      expectedTravel: spot.expectedTravel,
      // 휴무 '확정'(true)만 표시 — 모름(null)/영업 확정(false)은 평소처럼 취급(정직성: 과판정 금지).
      closedToday: isClosedToday(restDateRaw) === true,
      menus,
      operatingHours: rec.facility.operatingHours ?? null,
    };
  });
  // 대기 짧은 순 정렬은 그대로 유지하되, 오늘 휴무 확정 시설은 항상 맨 뒤로 보낸다
  // (대표 카드가 rows 앞쪽 3개를 그대로 슬라이스하지 않도록 아래에서 open/closed 를 명시적으로 분리한다).
  rows.sort((a, b) => {
    if (a.closedToday !== b.closedToday) return a.closedToday ? 1 : -1;
    if (a.expectedWait === null && b.expectedWait === null) return 0;
    if (a.expectedWait === null) return 1;
    if (b.expectedWait === null) return -1;
    return a.expectedWait - b.expectedWait;
  });

  // 응답이 빈 유형은 섹터 자체를 숨긴다(PM 지시).
  return rows.length > 0 ? { type, rows } : null;
}

export default function WaitingBoardPage() {
  const router = useRouter();
  const { t, locale } = useI18n();
  const busyAt = useBusyThreshold();
  // 지금 지역(S3) — 경주는 GYEONGJU_PACK(REGION 값 그대로)이라 이 화면의 요청·캐시 키·문구가 오늘과 같다.
  // 지역이 바뀌면 화면이 통째로 다시 마운트되므로(lib/regionContext) 마운트 1회 캡처가 그대로 맞다.
  const { pack, isPublic } = useRegion();
  const BOARD_CACHE_KEY = regionCacheKey(BOARD_CACHE_BASE_KEY, pack.id);

  const [sectors, setSectors] = useState<Sector[] | null>(null);
  const sectorsRef = useRef(sectors);
  useEffect(() => { sectorsRef.current = sectors; }, [sectors]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  // 보드가 다 차기 전에 먼저 도착한 섹션들(I36) — 로딩 중에만 그린다. 어느 프리셋의 조각인지 함께 둔다:
  // 프리셋을 바꾼 직후 한 렌더 동안 옛 프리셋의 조각이 새 배지 아래 보이지 않게. 캐시·'화면의 프리셋'은
  // 이 조각으로 바뀌지 않는다(다 찬 보드만이 '그 프리셋의 보드'다).
  const [partialBoard, setPartialBoard] = useState<{ preset: string; sectors: Sector[] } | null>(null);

  // 데모 '가정 시각' 프리셋 — /main·/course 와 localStorage 한 키로 공유하고 이벤트로 동기화한다.
  // 초기값은 'now'(SSR/정적 export 안전) → 마운트 후 저장값으로 맞춘다.
  const [assumedPreset, setAssumedPreset] = useState<string>("now");
  // 저장된 프리셋을 읽었는지 — 권역 곡선 조회는 이것이 참이 된 뒤에 시작한다. 그 전에 시작하면 저장값이
  // 먼 프리셋(토 14:00)이어도 초기값 'now' 로 오늘 곡선의 선행 요청이 한 번 나간다(취소가 늦으면 서버까지 간다).
  const [presetHydrated, setPresetHydrated] = useState(false);
  useEffect(() => {
    setAssumedPreset(getStoredAssumedPreset());
    setPresetHydrated(true);
    const sync = () => setAssumedPreset(getStoredAssumedPreset());
    window.addEventListener(ASSUMED_TIME_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(ASSUMED_TIME_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  // fetchBoard 는 useCallback([]) 로 마운트 시 1회만 만들어져 locale 을 클로저로 캡처하면 언어 전환
  // 후 재조회(재시도 버튼 등)해도 옛 로케일로 요약을 구성하게 된다 — ref 로 항상 최신값을 읽는다.
  const localeRef = useRef(locale);
  useEffect(() => { localeRef.current = locale; }, [locale]);

  // main 과 동일한 기본 좌표 폴백(경주 황리단길 중심) — 지역 단일 소스(REGION)에서 가져온다.
  const userLocation = { lat: pack.center.lat, lng: pack.center.lng };

  // ── 보드의 세 숫자(예상 대기 · 혼잡 등급 · 한산해지는 시각)를 위한 보조 피드 ──────────────
  // 추천 응답의 breakdown.waitTime 은 프로덕션에서 거의 항상 null 이라(검증 모델 미가동)
  // 그것만 믿으면 카드마다 같은 문구만 남는다. 아래 두 공개 GET 이 **시설별로 갈리는** 근거를 준다.
  //   · /congestion/estimates : 공영주차 실측 + 관광 통계로 만든 시설별 혼잡 추정(0~1)
  //   · /area-demand/forecast : 앞으로 6시간 정시별 권역 주차 수요 전망(한산해지는 시각의 근거)
  // 둘 다 실패해도 보드는 내장 시간대 곡선으로 계속 세 숫자를 보여준다(빈칸 금지).
  // 추정은 원본(관측 시각 포함)을 두고 아래에서 그릴 때마다 60분을 본다 — 켜 둔 화면이 지난 추정을 '지금'으로 말하지 않게.
  const [estimateById, setEstimateById] = useState<Record<string, unknown>>({});
  // 대표 카드마다 몇 번째 사진 후보를 띄우는지(깨진 사진은 건너뛴다). 보이는 사진 URL 과 그 출처는
  // 렌더 중에 이 커서에서 함께 계산한다 — 출처가 사진보다 한 커밋 늦게 따라오는 틈이 없다.
  const [photoCursors, setPhotoCursors] = useState<Record<string, PhotoCursor>>({});
  // 대표 카드마다 **다 받은** 사진 URL. 사진이 드러나는 것(불투명)과 그 출처 줄이 이 값 하나로 함께 켜진다 —
  // 받는 중이거나 멈춘 Wikimedia 사진의 출처가 장소 표지 아래에 먼저 붙지 않는다.
  const [loadedPhotos, setLoadedPhotos] = useState<Record<string, string>>({});
  const markPhotoLoaded = useCallback((facilityId: string, url: string) => {
    setLoadedPhotos((prev) => (prev[facilityId] === url ? prev : { ...prev, [facilityId]: url }));
  }, []);
  const skipBrokenPhoto = useCallback((facilityId: string, urls: readonly string[], failedUrl: string) => {
    setPhotoCursors((prev) => {
      const current = prev[facilityId];
      const next = advancePhotoCursor(urls, current, failedUrl);
      return next === current || !next ? prev : { ...prev, [facilityId]: next };
    });
  }, []);
  // 권역 수요 곡선은 **기준 시각별로** 따로 둔다(키: curveBaseKey). 하나만 두면 프리셋을
  // 바꿨을 때 새 곡선이 비어 있는 동안 오늘 곡선이 남아 토요일 카드에 오늘의 '한산해지는 시각'이 붙었다.
  // 이미 받은 기준으로 돌아가면 다시 받지 않은 채 바로 그 곡선을 쓴다(깜빡임 없음).
  const [areaCurves, setAreaCurves] = useState<Record<string, AreaDemandCurve>>({});

  // 가정 시각 프리셋이 가리키는 절대 시각 — 대기·한산 시각 계산의 기준점.
  // 'now' 면 현재. 프리셋이 바뀌면 곡선도 그 시각 기준으로 다시 받는다.
  const assumedIso = assumedAtIsoForPreset(assumedPreset);
  const baseAtMs = assumedIso ? new Date(assumedIso).getTime() : null;

  // 'now' 프리셋의 기준 시각은 **상태로 고정**한다. 렌더 중 new Date() 를 부르면 정적 export 의
  // 프리렌더 HTML 과 하이드레이션 결과가 갈리고, 리렌더마다 숫자가 미세하게 흔들린다.
  // 30초마다 갱신 — 카드가 도착 시각을 분까지 말하므로(HH:MM 도착 예측) 옆의 NowChip(30초)과 같은 박자로 간다.
  // 5분 간격이면 '현재 12:14 기준' 옆에 '12:13 도착 예측'처럼 출발보다 이른 도착이 설 수 있었다.
  const [nowMs, setNowMs] = useState<number | null>(null);
  useEffect(() => {
    setNowMs(Date.now());
  }, []);
  // 숨은 탭에서는 멈추고 돌아오면 바로 맞춘다(usePolling) — 아래 곡선 조회가 이 시계를 따른다.
  usePolling(() => setNowMs(Date.now()), 30 * 1000);
  const effectiveBaseMs = baseAtMs ?? nowMs;
  // 대기·순서·한산 시각은 5분 박자로만 다시 센다(boardWaitBaseMs) — 도착 시각 글자만 위 30초 시계를 따른다.
  const waitBaseMs = baseAtMs ?? (nowMs === null ? null : boardWaitBaseMs(nowMs));
  const baseKey = curveBaseKey(baseAtMs, nowMs ?? 0);
  // '지금' 곡선은 켜 둔 채 정시가 바뀌면 다시 받는다(세션 곡선도 정시마다 한 번이다). 가정 시각의 곡선은 한 번이면 된다.
  const curveHour = baseAtMs === null && nowMs !== null ? Math.floor(nowMs / (60 * 60 * 1000)) : null;
  const areaCurve = curveForBase(areaCurves, baseKey);

  // 낡은 추정(60분)·어긋난 모양은 공용 파서가 거른다.
  const estimateLevels = useMemo(() => {
    const levels: Record<string, number> = {};
    if (nowMs === null) return levels;
    for (const [facilityId, raw] of Object.entries(estimateById)) {
      const parsed = parseCongestionEstimate(raw, new Date(nowMs));
      if (parsed) levels[facilityId] = parsed.level;
    }
    return levels;
  }, [estimateById, nowMs]);
  const loadEstimates = useCallback(async () => {
    // 추정 피드는 경주 공영주차·관광 통계로 만든 값이다 — 그 기능이 꺼진 지역(내부 검증 지역)에서는 묻지 않는다.
    if (!pack.features.estimates) return;
    try {
      // 지도 · 대안 화면과 같은 피드 스냅숏(세션 공용, lib/areaNow.ts) — /main 에서 방금 받았으면 GET 을 다시 보내지 않는다.
      const feed = await loadSharedCongestionEstimates();
      if (feed?.available) setEstimateById(estimatesFromFeed(feed));
    } catch { /* 추정 피드 없음 — 직전 원본은 60분 판정에 맡기고, 그 뒤에는 폴백(권역 수요·상대지수)으로 계산한다 */ }
  }, [pack.features.estimates]);
  useEffect(() => { void loadEstimates(); }, [loadEstimates]);
  // 주차 원본 수집이 10분 박자라 그보다 자주 물어도 같은 값이다.
  usePolling(loadEstimates, 10 * 60 * 1000);

  // 내부 검증 지역의 '지금 이 일대' — 지역 중심에서 가장 가까운 지금 구역(lib/areaNow nearestCurrentZone). 경주는 묻지 않는다.
  const [areaZone, setAreaZone] = useState<AreaNowZone | null>(null);
  // 묶음 객체가 아니라 id · 중심 값에 건다 — 재확인에서 장소 수만 바뀌어도 구역을 다시 묻지 않게(useRegionGeo).
  const geo = useRegionGeo();
  const zoneLayer = pack.features.zoneLayer;
  useEffect(() => {
    if (!zoneLayer) return;
    let alive = true;
    void getInternalRegionZones(geo.id, { timeoutMs: 8000 })
      .then((res) => {
        if (alive) setAreaZone(nearestCurrentZone(Array.isArray(res?.zones) ? res.zones : [], geo.center));
      })
      .catch(() => { /* 구역 정보 없음 — 한 줄을 그리지 않는다 */ });
    return () => { alive = false; };
  }, [zoneLayer, geo]);

  useEffect(() => {
    // 저장된 프리셋을 읽기 전의 'now' 로는 묻지 않는다(위 presetHydrated 주석).
    // 권역 수요 전망은 경주 공영주차 데이터라, 그 기능이 꺼진 지역(내부 검증 지역)에서는 묻지 않는다(내장 곡선만 쓴다).
    if (!presetHydrated || !pack.features.areaDemandForecast) return;
    let alive = true;
    const controller = new AbortController();
    void (async () => {
      // '지금' 곡선은 세션 곡선(경주 중심 · 정시마다 한 번)을 쓴다 — /main 의 혼잡 예측 줄이 같은 값을 꺼내 쓰므로
      // /waiting 을 본 뒤 +N 을 눌러도 새 요청이 없다(계획 3.2 의 여정 12회 예산). 가정 시각은 기준이 달라 따로 묻는다.
      const curve = baseAtMs
        ? await fetchAreaDemandCurve(REGION.center.lat, REGION.center.lng, new Date(baseAtMs), controller.signal)
        : await sessionAreaDemandCurve();
      if (!alive) return;
      // 빈 재조회가 같은 기준의 좋은 곡선을 지우지 않는다. 처음부터 빈 결과면 '알고 보니 없음' 으로 기록한다.
      setAreaCurves((prev) => mergeAreaCurve(prev, baseKey, curve));
    })();
    return () => { alive = false; controller.abort(); };
  }, [baseAtMs, baseKey, curveHour, presetHydrated, pack.features.areaDemandForecast]);

  // 카드 한 장의 세 숫자. 렌더 중 여러 번 불리므로 순수 계산만 한다(네트워크 없음).
  const waitOf = useCallback(
    (row: BoardRow): WaitEstimate => ({
      ...estimateWait({
        facilityType: row.type,
        serverWaitMinutes: row.expectedWait,
        rankingWaitMinutes: row.rankingWait,
        baselineWaitMinutes: row.baselineWait,
        capacity: row.capacity,
        measuredLevel: row.congestionLevel,
        estimateLevel: estimateLevels[row.facilityId] ?? null,
        areaDemandLevel: row.areaDemandLevel,
        tourismRelativeIndex: row.areaDemandTourismEvidence?.relativeIndex ?? null,
        tourismDistanceM: row.areaDemandTourismEvidence?.distanceM ?? null,
        travelMinutes: row.expectedTravel,
        baseAt: new Date(waitBaseMs ?? Date.now()),
        areaCurve,
      }),
      arrivalHour: arrivalHourOf(new Date(effectiveBaseMs ?? Date.now()), row.expectedTravel),
    }),
    [estimateLevels, areaCurve, waitBaseMs, effectiveBaseMs],
  );

  // 세션 부트스트랩 유예 자동 재시도 1회 플래그(아래 fetchBoard 참조)
  const retriedRef = useRef(false);
  // 화면이 지금 실패 상태인가 — 익명 세션이 늦게 생겼을 때(SIGNED_IN) 보드를 스스로 다시 채울지 고른다(I22).
  // auth-js 는 탭으로 돌아올 때마다 SIGNED_IN 을 다시 내므로, 실패 화면일 때만 다시 부른다(무거운 4건을 아낀다).
  const failedRef = useRef(false);
  // JWKS 등 서버 일시 장애(503)는 짧은 backoff 뒤 1회만 별도 재시도한다.
  const serviceUnavailableRetriedRef = useRef(false);
  // 스테일-우선: 화면에 결과가 이미 있으면(캐시 또는 직전 성공) 이후 조회는 조용히 돌고,
  // 실패해도 에러 화면으로 갈아치우지 않는다. preset 이 바뀌면 로더를 다시 보여준다.
  // 값은 그 결과를 **받은 시각**(캐시면 저장된 시각), 화면에 결과가 없으면 null.
  const boardReceivedAtRef = useRef<number | null>(null);
  const renderedPresetRef = useRef<string | null>(null);
  // 화면이 지금 가리키는 가정 시각. 조회 도중 프리셋이 바뀌면 옛 조회는 남은 유형을 묻지 않고 결과도 버린다 —
  // 늦게 끝난 옛 조회가 새 배지 아래에 옛 시각의 보드를 그리거나 캐시에 옛 프리셋을 남기지 않게.
  // (아래 fetch 이펙트보다 먼저 선언 — 같은 커밋에서 먼저 갱신된다.)
  const latestPresetRef = useRef(assumedPreset);
  useEffect(() => { latestPresetRef.current = assumedPreset; }, [assumedPreset]);
  // 지금 살아 있는 보드 조회 한 벌(run). 새 조회가 시작되면 옛 run 은 버려진다 — 프리셋 값만 비교하면
  // A→B→A 로 빨리 돌아왔을 때 처음 A 조회(예약된 0.5초·2.5초 자동 재시도 포함)가 다시 '최신'으로 보여
  // 새 A 조회와 두 벌이 나란히 돈다. 버려진 run 의 가는 중 by-type 요청은 AbortController 로 끊는다.
  const boardRunRef = useRef<BoardRun | null>(null);

  // 마운트 시 캐시 하이드레이션 — fetch 이펙트보다 먼저 선언되어 먼저 실행된다.
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(BOARD_CACHE_KEY);
      if (!raw) return;
      const cached = JSON.parse(raw) as { sectors?: Sector[]; savedAt?: number; preset?: string };
      if (!Array.isArray(cached.sectors) || cached.sectors.length === 0) return;
      if (typeof cached.savedAt !== "number" || Date.now() - cached.savedAt > BOARD_CACHE_MAX_AGE_MS) return;
      if ((cached.preset ?? "now") !== getStoredAssumedPreset()) return; // 다른 가정 시각의 결과는 안 보여준다
      boardReceivedAtRef.current = cached.savedAt;
      renderedPresetRef.current = cached.preset ?? "now";
      setSectors(cached.sectors);
      setLoading(false); // 이후 fetchBoard 가 백그라운드로 갱신
    } catch { /* 캐시 손상·저장소 차단 — 평소 로딩 경로 그대로 */ }
  }, [BOARD_CACHE_KEY]);

  // 누른 장소의 좌표·종류로 대안을 묻는다(I25) — 그 장소 둘레의 같은 종류를, 그 장소에서 걷는 시간으로.
  // 예전에는 어느 카드든 지역 중심 좌표만 넘겨 첨성대를 눌러도 피자집을 눌러도 같은 대안이 나왔다.
  const goToDetail = useCallback(
    (row: BoardRow) => {
      router.push(buildRecommendHref(row, { pack }));
    },
    [router, pack]
  );

  // continued: 같은 run 의 자동 재시도만 넘긴다. 없으면 새 run 을 열고 이전 run 을 끊는다.
  // timed: 켜 둔 화면의 한 시간 새로고침 — 전부 실패하면 곧바로 되묻지 않는다(다음 시도가 5분 뒤에 있다).
  const fetchBoard = useCallback(async (continued?: BoardRun, timed = false) => {
    let run = continued;
    if (!run) {
      boardRunRef.current?.controller.abort();
      run = { id: (boardRunRef.current?.id ?? 0) + 1, controller: new AbortController(), endedAt: null };
      boardRunRef.current = run;
    }
    const thisRun = run;
    const signal = thisRun.controller.signal;
    // 끊긴 run(프리셋 변경·화면 떠남), 뒤에 시작된 run, 다른 프리셋 — 어느 것이든 이 run 은 더 묻지도 그리지도 않는다.
    const stale = () =>
      signal.aborted || boardRunRef.current !== thisRun || latestPresetRef.current !== assumedPreset;
    if (stale()) return; // 예약된 재시도가 돌 때 이미 새 조회가 시작됐으면 — 그 조회가 따로 돈다
    // 이전 run 의 부분 섹션은 버린다 — 이 run 이 처음부터 다시 채운다.
    setPartialBoard(null);
    // 화면에 같은 가정 시각의 결과가 이미 있으면 조용한 새로고침(로더 생략) — 스테일-우선.
    // 다른 프리셋을 불러오던 로더가 떠 있을 수 있으니 여기서 내린다: 화면의 보드가 곧 이 프리셋의 보드다.
    const silentRefresh = boardReceivedAtRef.current !== null && renderedPresetRef.current === assumedPreset;
    setLoading(!silentRefresh);
    setFailed(false);
    failedRef.current = false;
    const showFailed = () => {
      thisRun.endedAt = Date.now();
      setFailed(true);
      failedRef.current = true;
      setSectors(null);
      setPartialBoard(null);
      setLoading(false);
      // 화면에 보드가 없다 — 이 프리셋으로 다시 와도 빈 화면에서 조용히 기다리지 않고 로더부터 보여 준다.
      boardReceivedAtRef.current = null;
      renderedPresetRef.current = null;
    };
    // 조용한 새로고침이 실패했다 — 화면의 보드를 그대로 둔다(에러로 갈아치우지 않는다).
    const keepBoard = () => {
      thisRun.endedAt = Date.now();
      setPartialBoard(null);
      setLoading(false);
    };

    // 4유형을 병렬 조회하되 allSettled 로 부분 실패를 흡수한다 — 일부만 살아 있어도 나머지 섹터는 채운다.
    // 전부 실패했을 때만 '백엔드 미가용'으로 판정(정직한 에러 상태 + 재시도).
    // 백엔드가 '동시' 요청에 503 을 낸다(용량 한계 — 라이브에서 첫 요청만 200, 나머지 503 확인).
    // 그래서 4유형을 동시에 쏘지 않고 '순차'로 하나씩 호출해 동시성 1 을 유지한다: 단건 요청은
    // 성공하므로 보드가 안정적으로 채워지고, 재시도 스톰으로 백엔드를 무너뜨리지 않는다. 프리미엄
    // 로딩 화면이 그 사이를 덮는다. 마지막 인자(45s)는 이 호출 전용 타임아웃 — 0.5CPU/512MB 인스턴스가
    // 재시작 직후 콜드 상태면 단건 처리도 20초를 넘겨(라이브 실측), 20s 는 서버 성공을 클라가 끊었다.
    // 익명 세션부터 확인한다(I22). 세션이 없으면 4유형 × 2패스가 전부 인증 실패라, 예전에는 그 8건이 각각 익명
    // 가입을 다시 보내 한 번 방문에 14~17건이 나갔다. 없으면 보드 요청을 보내지 않고 다음 가입 창 뒤에 한 번만
    // 다시 묻는다(로더 유지). 그래도 없으면 실패 화면 — 가입이 나중에 성공하면 아래 SIGNED_IN 구독이 다시 채운다.
    const session = await ensureAnonymousSession();
    if (stale()) return;
    if (!session) {
      if (!retriedRef.current) {
        retriedRef.current = true;
        // 다음 가입 창까지 기다리되 5초를 넘기지 않는다 — 앞서 여러 번 거절된 탭은 창이 2~5분이라, 그동안 다시 시도할
        // 버튼도 없이 로더만 돌았다. 5초 뒤에도 없으면 실패 카드('다시 시도')로 내려가고, 가입이 나중에 성공하면
        // 아래 SIGNED_IN 구독이 보드를 스스로 채운다.
        setTimeout(() => { void fetchBoard(thisRun); }, Math.min(5000, Math.max(2500, ensureAnonymousSession.retryInMs())));
        return;
      }
      if (silentRefresh) return keepBoard();
      showFailed();
      return;
    }

    const results: PromiseSettledResult<Awaited<ReturnType<typeof recommendByType>>>[] = [];
    for (const type of BOARD_TYPES) {
      if (stale()) return;
      try {
        const value = await recommendByType(type, userLocation, [], PER_TYPE_LIMIT, undefined, undefined, signal, 45000, assumedAtIsoForPreset(assumedPreset), BOARD_FILLS_WEAKER_TIERS);
        results.push({ status: "fulfilled", value });
      } catch (reason) {
        results.push({ status: "rejected", reason });
      }
      // 섹션은 도착하는 대로 그린다(첫 섹션 ~2초, 예전엔 4유형이 다 올 때까지 6~8초 로더). 요청은 그대로 하나씩이다.
      // 앞 유형이 하나라도 실패했으면 뒤 섹션은 마지막 커밋까지 기다린다 — 두 번째 패스에서 앞 유형이 채워질 때
      // 이미 보이는 섹션 위로 끼어들지 않게. 조용한 새로고침은 화면의 보드를 그대로 두므로 여기서 그리지 않는다.
      if (!silentRefresh && !stale() && results.every((r) => r.status === "fulfilled")) {
        const shown = results
          .map((r, i) => (r.status === "fulfilled" ? buildSector(BOARD_TYPES[i], r.value, localeRef.current) : null))
          .filter((sector): sector is Sector => sector !== null);
        if (shown.length > 0) setPartialBoard({ preset: assumedPreset, sectors: shown });
      }
    }

    // 두 번째 패스: 실패한 유형만 한 번 더(여전히 순차, 2초 유예 — 스톰 아님). 유휴 직후 첫
    // 호출은 콜드 경로(JWKS 캐시·풀 연결)에서 일시 503 이 나기 쉽고, 몇 초 뒤 단건 재시도는
    // 거의 통과한다(라이브 실측: 첫 호출만 503, 이후 전부 200). 섹터 하나가 비면 심사위원에겐
    // 구멍으로 보이므로 여기서 메운다.
    if (results.some((r) => r.status === "rejected") && (!timed || results.some((r) => r.status === "fulfilled"))) {
      if (stale()) return;
      await new Promise((resolve) => setTimeout(resolve, 2000));
      for (let i = 0; i < BOARD_TYPES.length; i++) {
        if (results[i].status !== "rejected") continue;
        if (stale()) return;
        try {
          const value = await recommendByType(BOARD_TYPES[i], userLocation, [], PER_TYPE_LIMIT, undefined, undefined, signal, 45000, assumedAtIsoForPreset(assumedPreset), BOARD_FILLS_WEAKER_TIERS);
          results[i] = { status: "fulfilled", value };
        } catch { /* 그대로 실패 유지 — 나머지 섹터로 보드는 뜬다 */ }
      }
    }

    if (stale()) return; // 다른 프리셋으로 바뀌었다 — 이 결과는 그리지도 캐시하지도 않는다
    const nextSectors: Sector[] = [];
    let anySucceeded = false;

    results.forEach((r, i) => {
      if (r.status !== "fulfilled") {
        // 조용한 새로고침(같은 가정 시각)에서 실패한 유형은 이전 섹터를 남긴다 — 일부 실패가 멀쩡하던 섹터를 지우지 않게.
        const kept = silentRefresh ? sectorsRef.current?.find((s) => s.type === BOARD_TYPES[i]) : undefined;
        if (kept) nextSectors.push(kept);
        return;
      }
      anySucceeded = true;
      const sector = buildSector(BOARD_TYPES[i], r.value, localeRef.current);
      if (sector) nextSectors.push(sector);
    });

    if (!anySucceeded) {
      if (timed) return keepBoard();
      const allServiceUnavailable = results.every(
        (result) => result.status === "rejected" && isServiceUnavailable(result.reason)
      );

      if (allServiceUnavailable) {
        if (!serviceUnavailableRetriedRef.current) {
          serviceUnavailableRetriedRef.current = true;
          setTimeout(() => { void fetchBoard(thisRun); }, 500);
          return; // loading 유지 — 503 자동 재시도는 1회로 제한
        }
        if (silentRefresh) return keepBoard();
        showFailed();
        return;
      }

      // 첫 진입 직행 시 익명 세션 부트스트랩(SessionBootstrap)이 끝나기 전 401 로 전멸할 수 있다
      // (실측 재현). 유예 2.5초 후 자동 1회만 재시도 — 그래도 실패하면 정직한 에러+수동 재시도.
      if (!retriedRef.current) {
        retriedRef.current = true;
        setTimeout(() => { void fetchBoard(thisRun); }, 2500);
        return; // loading 유지(스켈레톤) — 유예는 유한(1회)이라 무한 스켈레톤 아님
      }
      if (silentRefresh) return keepBoard();
      showFailed();
      return;
    }

    // 마지막 커밋 — 보드가 다 찼다. 부분 섹션은 같은 렌더에서 내려간다(같은 key 라 카드는 그대로 남는다).
    setSectors(nextSectors);
    setPartialBoard(null);
    setLoading(false);
    const endedAt = Date.now();
    thisRun.endedAt = endedAt;
    renderedPresetRef.current = assumedPreset;
    boardReceivedAtRef.current = endedAt; // 일부만 받았어도 한 시간 뒤에 다시 묻는다 — 한 유형이 계속 실패해도 5분마다 네 유형을 묻지 않게
    // 성공 결과를 캐시에 남긴다 — 다음 방문은 즉시 그리고 백그라운드 갱신(스테일-우선).
    // 남긴 이전 섹터가 있으면 저장하지 않는다 — 옛 섹터가 새 저장 시각을 달고 24시간 한도를 넘겨 살지 않게.
    if (silentRefresh && results.some((r) => r.status !== "fulfilled")) return;
    try {
      window.localStorage.setItem(
        BOARD_CACHE_KEY,
        JSON.stringify({ sectors: nextSectors, savedAt: endedAt, preset: assumedPreset }),
      );
    } catch { /* 저장소 차단/용량 — 캐시 없이도 동작 동일 */ }
    // assumedPreset 이 바뀌면 새 가정 시각으로 다시 조회한다(나머지는 ref/마운트 1회 캡처).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assumedPreset]);

  // 저장된 프리셋을 읽은 뒤에 조회한다(위 presetHydrated 주석) — 저장값이 토 14:00 이면 초기값 'now' 로
  // 4유형 순차 조회가 한 벌 더 나가 서버 부하가 두 배가 되고, 늦게 끝나면 토요일 배지 아래 오늘 보드가 그려졌다.
  // 프리셋이 바뀌거나 화면을 떠나면 이 조회(run)를 버리고 가는 중인 요청을 끊는다.
  useEffect(() => {
    if (!presetHydrated) return;
    void fetchBoard();
    return () => boardRunRef.current?.controller.abort();
  }, [fetchBoard, presetHydrated]);

  // 켜 둔 '지금' 보드는 받은 지 한 시간이 지나면 조용히 다시 받는다 — 도착 전망·대기 분·오늘 휴무는 받은 때의 답이다.
  // 박자는 위 30초 시계(숨은 탭에서는 멈추고 돌아오면 바로). 가정 시각은 묻지 않는다 — 정해 둔 시각에 대한 답이라 '지금'이라고 말하지 않는다.
  useEffect(() => {
    if (nowMs === null || assumedPreset !== "now") return;
    if (boardRefetchDue(nowMs, boardReceivedAtRef.current, boardRunRef.current?.endedAt ?? null)) void fetchBoard(undefined, true);
  }, [nowMs, assumedPreset, fetchBoard]);

  // 자가 회복(I22): 익명 세션이 나중에 생기면(SessionBootstrap 이 다음 창에 다시 물어 성공) 실패 화면의 보드를
  // 스스로 다시 채운다 — '다시 시도'를 누르거나 새로고침하지 않아도 된다. 실패 화면일 때만(failedRef).
  const fetchBoardRef = useRef(fetchBoard);
  useEffect(() => { fetchBoardRef.current = fetchBoard; }, [fetchBoard]);
  useEffect(() => {
    const { data } = createPublicClient().auth.onAuthStateChange((event, session) => {
      // 끊겼던 세션을 되찾으면 SIGNED_IN 대신 TOKEN_REFRESHED 가 온다.
      if ((event !== "SIGNED_IN" && event !== "TOKEN_REFRESHED") || !session || !failedRef.current) return;
      retriedRef.current = false;
      setTimeout(() => { void fetchBoardRef.current(); }, 0);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  // 히어로 요약 스탯 — 이미 상태에 있는 결과에서 '도착 시 대기'가 가장 짧은 값 하나만 뽑는다
  // (오늘 휴무가 확정된 시설은 제외). 분이 없는 카드는 후보에서 빠진다 — 0분으로 치면
  // 아무것도 모르는 곳이 '최단 대기'가 된다. 추정 0분도 빠진다(heroWaitCandidate) — 카드는 그것을
  // '여유'라고만 말하는데 히어로가 '0분'이라 단언하면 같은 값이 두 말을 한다. 추정값이 이기면 카드와
  // 똑같이 '추정'을 함께 단다.
  // 화면에 보이는 섹션만 본다: 로딩 중에는 이 프리셋의 부분 섹션(없으면 로더 — 칩도 없다), 다 찬 뒤에는 보드.
  // 로더 뒤에 남은 옛 프리셋 보드의 최단 대기가 새 배지 옆에 서지 않는다. 섹션이 늘수록 칩은 내려가기만 한다.
  const partialSectors = partialBoard?.preset === assumedPreset ? partialBoard.sectors : null;
  const visibleSectors = loading ? partialSectors : sectors;
  // 추정이 끊기면 카드는 추천을 받은 때의 주변 수요로 말한다 — 그 실시간 주차 관측도 같은 60분까지만 '지금'이다.
  const shownSectors = useMemo(() => {
    const expired = (row: BoardRow) =>
      nowMs !== null && row.areaDemandMode === "live" &&
      nowMs - Date.parse(row.areaDemandParkingEvidence?.observedAt ?? "") > ESTIMATE_MAX_AGE_MS;
    return visibleSectors?.map((sector) => ({
      ...sector,
      rows: sector.rows.map((row) => (expired(row) ? { ...row, areaDemandLevel: null, arrivalAction: null } : row)),
    })) ?? null;
  }, [visibleSectors, nowMs]);
  const bestWait = (() => {
    if (!shownSectors) return null;
    let best: { minutes: number; estimated: boolean } | null = null;
    for (const sector of shownSectors) {
      for (const row of sector.rows) {
        if (row.closedToday) continue;
        const est = waitOf(row);
        if (!heroWaitCandidate(est) || est.minutes === null) continue;
        if (best === null || est.minutes < best.minutes) {
          best = { minutes: est.minutes, estimated: est.estimated };
        }
      }
    }
    return best;
  })();
  // 머리글이 '언제 한산해지는지'를 약속하는 것은 보이는 카드 중 하나라도 그 줄을 그릴 때만(카드와 같은 판정) —
  // 밤처럼 어느 카드에도 한산 시각이 없으면 도착 때의 붐빔만 말한다.
  const showsAnyCalmLine = (shownSectors ?? []).some((sector) => sector.rows.some((row) => {
    const est = waitOf(row);
    return !calmAfterClose(est, row.operatingHours) && showsCalmLine(est);
  }));

  // ── 보드 전체가 한 등급인가(2026-10-06 감사 I03) ──────────────────────────────────────────────
  // 추정·주변 수요는 공영주차 몇 곳으로 만든 권역 값이라, 낮에는 거의 모든 카드가 '추정 혼잡: 혼잡' 을 똑같이 말했다.
  // 그때는 등급을 보드 위 한 줄로 한 번만 말하고, 그 카드들은 걷는 시간을 보여 준다. 판정은 **다 찬 보드**에서만 한다 —
  // 도착 중인 섹션으로 판정하면 섹션이 올 때마다 카드 문구가 뒤집힌다. 줄 세우기는 그대로다(같은 waitHeadlineKey).
  // 다수결(리뷰 10-07): 카드의 80% 이상이 같은 등급이면 그 등급을 한 줄로 말하고, 다른 등급의 카드만 자기 등급을 남긴다
  // (23장 '보통' 사이의 '여유' 한 장이 곧 '여기는 덜 붐벼요' 다 — lib/boardOrder.boardCrowdMembers).
  const committedSectors = loading ? null : shownSectors;
  const gradedRows: string[] = [];
  const uniformLevels: number[] = [];
  const gradedCalmHours: (number | null)[] = [];
  for (const sector of committedSectors ?? []) {
    for (const row of sector.rows) {
      if (row.closedToday) continue;
      const est = waitOf(row);
      const h = headlineOf(est, row, estimateLevels[row.facilityId], busyAt);
      const level = h.kind === "estimate" ? estimateLevels[row.facilityId] : h.kind === "area" ? row.areaDemandLevel : null;
      if (typeof level !== "number") continue;
      gradedRows.push(row.facilityId);
      uniformLevels.push(level);
      gradedCalmHours.push(!calmAfterClose(est, row.operatingHours) && showsCalmLine(est) ? est.calmHour : null);
    }
  }
  // 줄의 점 색은 말하는 단계와 같은 등급색이다(카드 · 코스 칩과 같은 표 — lib/zoneEvidence zoneBandGrade). 한 관측을
  // 한 단어 · 한 색으로(DESIGN_PRINCIPLES 7) — '혼잡' 옆에 한산 색 점을 두지 않는다.
  const areaZoneView = (() => {
    if (!areaZone) return null;
    const band = assumedPreset === "now" ? areaZone.levelBand : baseAtMs === null ? null : zoneBandAt(areaZone, baseAtMs);
    const key = zoneBandKey(band);
    const grade = zoneBandGrade(band);
    if (!key || !grade) return null;
    const text = assumedPreset === "now"
      ? t("region.areaNow", { zone: areaZone.zoneName, label: t(key) })
      : t("region.areaAt", {
          zone: areaZone.zoneName,
          time: t(ASSUMED_TIME_PRESETS.find((p) => p.id === assumedPreset)?.labelKey ?? "timeSim.now"),
          label: t(key),
        });
    return { text, grade };
  })();
  const areaZoneLine = areaZoneView?.text ?? null;
  // 내부 검증 지역은 경주 한 줄·경주 범례를 쓰지 않고, 구역 줄이 있을 때만 카드 칩을 접는다(lib/boardOrder boardCrowdView).
  // 경주(isPublic)는 boardCrowdSpread·boardCrowdMembers 그대로다.
  const boardCrowd = boardCrowdView(uniformLevels, busyAt, { isPublic, zoneLineShown: !isPublic && areaZoneLine !== null });
  const crowdSpread = boardCrowd.spread;
  const crowdMembers = boardCrowd.members;
  const uniformRows = new Set(gradedRows.filter((_, i) => crowdMembers[i]));
  const uniformCalmHours = gradedCalmHours.filter((_, i) => crowdMembers[i]);
  // 한 줄을 따르는 카드가 모두 같은 '{h}시 이후 한산' 을 말하면 그 한 줄도 위로 옮긴다.
  const sharedCalmHour =
    boardCrowd.liftCalm && crowdSpread.uniform && uniformCalmHours.length > 0 && uniformCalmHours.every((h) => h !== null && h === uniformCalmHours[0])
      ? uniformCalmHours[0]
      : null;
  const displayOf = (row: BoardRow): CardDisplay => {
    if (!crowdSpread.uniform || !uniformRows.has(row.facilityId)) return PLAIN_DISPLAY;
    return { walk: true, hideCalm: sharedCalmHour !== null };
  };

  return (
    <main className="min-h-screen bg-hanji text-muk p-4 md:p-8 max-md:pb-[calc(var(--tourist-nav-clearance)+env(safe-area-inset-bottom))] relative overflow-hidden">
      {/* 배경 은은한 노을·금빛 광원 — course/explore 페이지와 동일 톤. */}
      <div className="absolute top-[-20%] left-[-10%] w-[520px] h-[520px] rounded-full bg-sunset-1/10 blur-[120px] pointer-events-none" />
      <div className="absolute bottom-[-10%] right-[-10%] w-[520px] h-[520px] rounded-full bg-gold/10 blur-[120px] pointer-events-none" />

      {/* 데스크톱은 넓게(max-w-5xl) — 한 줄에 한 섹터, 대표 카드 3장이 사진과 함께 한눈에 들어온다. */}
      <div className="w-full max-w-md md:max-w-2xl lg:max-w-5xl mx-auto space-y-5 relative z-10">
        {/* 상단 바 — 뒤로가기(44px 터치)만 별도 행으로 분리해 아래 히어로 카드가 시선의 출발점이 되게 한다. */}
        <button
          type="button"
          onClick={() => router.push("/main")}
          aria-label={t("waiting.backAria")}
          className="toss-pressable flex shrink-0 items-center justify-center w-11 h-11 rounded-full bg-white/90 border border-line shadow-[0_2px_10px_rgba(43,35,32,0.1)] text-muk hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
        >
          <ArrowLeft size={18} />
        </button>

        {/* 히어로 요약 카드 — /course 헤더 블록과 같은 문법(브랜드 칩 → 큰 헤드라인 → 한 줄 가치 →
            골드 스탯 + 가정 시간 컨트롤). '도착 시 대기 N분'의 기준 시점(NowChip·가정 시간)을 헤드라인과
            한 덩어리로 묶어, 보드의 숫자가 어느 시점 기준인지 바로 옆에서 읽히게 한다. */}
        <section className="rounded-2xl border border-line/70 bg-hanji-deep/45 p-4 md:p-5 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center w-fit px-2.5 py-1 rounded-full bg-gold/15 border border-gold/30 text-[11px] font-bold text-gold-deep">
              {t("waiting.brand")}
            </span>
            <NowChip />
          </div>
          {/* 데스크톱은 제목 묶음과 스탯 줄을 한 줄에 — 머리글이 낮아져 첫 화면에 카드의 대기 줄까지 들어온다. */}
          <div className="space-y-3 lg:flex lg:items-end lg:justify-between lg:gap-6 lg:space-y-0">
          <div className="space-y-1.5">
            <h1 className="text-[22px] md:text-[28px] font-serif font-black text-muk leading-[1.15] tracking-tight">
              {t("waiting.title")}
            </h1>
            {/* 두 키를 '·'로 이어 붙이면 한 문장이 아니라 두 조각으로 읽힌다 — 보드의 목적을 한 줄로 말한다. */}
            {/* 머리글은 카드가 실제로 보여 주는 것만 약속한다 — 보드가 한 등급이면 카드는 걷는 시간을 보여 준다. */}
            <p className="text-[13px] md:text-sm text-muk-soft leading-relaxed">
              {crowdSpread.uniform
                ? t("waiting.subtitleUniform")
                : showsAnyCalmLine ? t("waiting.subtitle") : t("waiting.subtitleArrival")}
            </p>
            {/* 카드가 무엇을 보여주는지 한 줄로 먼저 말한다 — 판단 근거를 숨기지 않는 것이 이 보드의 계약. */}
            <p className="text-[11px] text-muk-soft/90 leading-relaxed">
              {crowdSpread.uniform
                ? t(boardCrowd.legendUniformKey)
                : showsAnyCalmLine ? t("wait.legend") : t("wait.legendArrival")}
            </p>
          </div>

          {/* 스탯 스트립 — 보드 최단 대기(골드 박스)와 가정 시간 컨트롤을 한 줄에 묶는다.
              데모: 가정 시간 시뮬레이터 — 심야에도 낮 시각을 가정해 실제 결과를 보여준다(/main·/course 공유). */}
          <div className="flex flex-wrap items-center gap-2 pt-0.5 lg:shrink-0 lg:justify-end">
            {bestWait !== null && (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-gold/40 bg-gold/15 px-3 py-2 text-[13px] font-black text-gold-deep tabular-nums shadow-[0_2px_10px_rgba(193,154,62,0.16)]">
                <span aria-hidden>⏱️</span>
                {t("waiting.heroBestWait", { n: bestWait.minutes })}
                {/* 카드마다 붙는 '추정' 라벨이 히어로에서만 빠지면 같은 숫자가 두 성격으로 읽힌다. */}
                {bestWait.estimated && (
                  <span className="rounded-md border border-line bg-white/70 px-1.5 py-0.5 text-[10px] font-bold text-muk-soft">
                    {t("wait.estimatedTag")}
                  </span>
                )}
              </span>
            )}
            <label className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-line bg-white px-3 text-xs font-medium shadow-[0_2px_10px_rgba(43,35,32,0.06)] focus-within:ring-2 focus-within:ring-gold/60">
              <span aria-hidden>🕒</span>
              <span className="text-muk-soft">{t("timeSim.label")}</span>
              <select
                value={assumedPreset}
                onChange={(e) => setStoredAssumedPreset(e.target.value)}
                aria-label={t("timeSim.label")}
                className="self-stretch cursor-pointer bg-transparent font-bold text-muk focus:outline-none"
              >
                {ASSUMED_TIME_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>{t(p.labelKey)}</option>
                ))}
              </select>
            </label>
            {assumedPreset !== "now" && (
              <span className="inline-flex items-center rounded-full bg-gold/15 border border-gold/40 px-2.5 py-1 text-[11px] font-bold text-gold-deep">
                {t("timeSim.badge", { label: t(ASSUMED_TIME_PRESETS.find((p) => p.id === assumedPreset)?.labelKey ?? "timeSim.now") })}
              </span>
            )}
          </div>
          </div>
        </section>

        {/* 데이터 출처 — 머리글 바로 아래(긴 보드의 맨 끝이면 아무도 못 본다). */}
        <p className="-mt-2 px-1 text-[11px] leading-relaxed text-muk-soft">
          <TrailingNoteText text={t("waiting.dataAttribution")} />
        </p>

        {/* 보드 전체가 한 등급이면 그 등급을 여기서 한 번만 말한다(I03) — 카드에는 걷는 시간이 남는다. */}
        {/* 경주 문구다 — 내부 검증 지역에서는 그리지 않고 아래 구역 줄이 대신 말한다(boardCrowd.areaLine). */}
        {boardCrowd.areaLine && crowdSpread.grade && (
          <p data-testid="waiting-area-line" className="flex items-center gap-2 px-1 text-sm font-bold text-muk">
            <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${crowdKeyDot(crowdSpread.grade)}`} aria-hidden />
            <span>
              {/* 가정 시간(예: 토 14:00)으로 본 보드는 '지금' 이라고 말하지 않는다 — 그 시각 기준 한 줄. */}
              {assumedPreset === "now"
                ? t("wait.areaNow", { label: t(`congestion.${crowdSpread.grade}`) })
                : t("wait.areaAt", {
                    time: t(ASSUMED_TIME_PRESETS.find((p) => p.id === assumedPreset)?.labelKey ?? "timeSim.now"),
                    label: t(`congestion.${crowdSpread.grade}`),
                  })}
              {sharedCalmHour !== null && ` · ${t("wait.calmAt", { h: sharedCalmHour })}`}
            </span>
          </p>
        )}

        {/* 내부 검증 지역: 지역 중심에서 가장 가까운 지금 구역의 단계(구역 실측). 가정 시각이면 그 시각 ±30분의 구역 예보만 —
            없으면 지금 단계로 대신 말하지 않고 줄을 그리지 않는다. 경주에는 areaZone 이 없다. */}
        {!isPublic && areaZoneView && (
          <p data-testid="waiting-zone-line" data-grade={areaZoneView.grade} className="flex items-center gap-2 px-1 text-sm font-bold text-muk">
            <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${crowdKeyDot(areaZoneView.grade)}`} aria-hidden />
            <span>{areaZoneLine}</span>
          </p>
        )}

        {/* 본문 — 로더는 첫 섹션이 도착할 때까지만. 그 뒤로는 도착한 섹션 + 아직 오는 자리 한 판(자리표시). */}
        {loading && !partialSectors?.length ? (
          <LoadingReveal variant="waiting" />
        ) : failed ? (
          <ErrorState onRetry={() => { ensureAnonymousSession.resetBackoff(); void fetchBoard(); }} />
        ) : !shownSectors || shownSectors.length === 0 ? (
          <EmptyState />
        ) : (
          <div className="flex flex-col gap-6" aria-busy={loading}>
            {shownSectors.map((sector, sectorIdx) => {
              // 오늘 휴무 확정 시설은 대표 카드(topRows) 선정에서 아예 배제 — open 이 3곳 미만이어도
              // closed 로 자리를 채우지 않는다(rows 는 이미 closedToday 를 맨 뒤로 정렬해 뒀다).
              // 정렬 기준을 **화면이 실제로 보여주는 숫자**로 맞춘다. fetchBoard 의 1차 정렬은
              // 서버 대기(프로덕션에서 거의 항상 null)로만 줄을 세우므로 순위 배지 ①②③ 이 무의미했다.
              // 여기서 추정 대기로 다시 세우면 '1번이 가장 덜 기다린다'가 카드 숫자와 일치한다.
              // 분이 없는 카드는 0분이 아니라 **맨 뒤**다(compareWaitMinutes) — 근거가 없다고
              // 보드 1위에 서면 순위 배지 ①②③ 이 다시 거짓말을 한다.
              // 카드가 **같은 대기를 보여 줄 때만**(같은 분, 또는 분이 없으면 같은 근거·같은 등급) 띄울 사진이 있는
              // 곳을 앞에 둔다(PM 결정 2026-09-28) — 사진이 더 짧은/더 한산한 대기를 앞지르지 않고, 다른 말을 하는
              // 카드를 건너뛰지도 않는다. 보드에 오르는 장소도 그대로다. 그 밖의 동점은 원래 순서(lib/boardOrder).
              const openRows = orderByWaitThenPhoto(
                sector.rows.filter((r) => !r.closedToday),
                (row) => {
                  const wait = waitOf(row);
                  return {
                    wait,
                    headlineKey: waitHeadlineKey(headlineOf(wait, row, estimateLevels[row.facilityId], busyAt)),
                    hasPhoto: creditedPhotoUrls(row.imageUrls, rowPhotoFeatures(row)).length > 0,
                  };
                },
              );
              const closedRows = sector.rows.filter((r) => r.closedToday);
              const topRows = openRows.slice(0, TOP_CARD_COUNT);
              const restRows = [...openRows.slice(TOP_CARD_COUNT), ...closedRows];
              return (
                // 섹터 = 반투명 보드 패널(fractal-glass) — 흰 카드·행이 한지 배경 위에 흩어져 보이지 않고
                // '한 유형의 게시판 한 판'으로 묶여 읽히게 한다(상업 대기 보드의 섹션 문법).
                <section
                  key={sector.type}
                  className="rounded-3xl border border-line/70 bg-white/55 fractal-glass p-3 md:p-4 shadow-[0_2px_14px_rgba(43,35,32,0.06)]"
                >
                  {/* 섹터 헤더 — 유형 이모지 칩 + 이름 + 표시 개수(기존 category.* i18n 키 재사용). */}
                  <div className="flex items-center gap-2 mb-2.5">
                    <span
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gold/10 border border-gold/25 text-base"
                      aria-hidden
                    >
                      {TYPE_EMOJI[sector.type] ?? "📍"}
                    </span>
                    <h2 className="text-[15px] font-bold text-muk leading-tight">
                      {t(`category.${sector.type}`)}
                    </h2>
                    <span className="ml-auto rounded-full bg-hanji-deep px-2.5 py-1 text-[11px] font-bold text-muk-soft tabular-nums">
                      {t(countKey("waiting.sectorCount", sector.rows.length), { n: sector.rows.length })}
                    </span>
                  </div>

                  {/* 대표 카드 3장 — 도착 대기 짧은 순 상위 3곳, 세로로 긴 포트레이트 카드.
                      폰(<640)에서 세 장이면 가로로 넘기는 한 줄(10-24 PM) — 세 칸(약 104px)이면 이름·주소가 글자마다 꺾였고
                      (리뷰 10-07), 두 칸이면 셋째가 다음 줄로 떨어져 2/1 로 보였다. 카드는 화면의 80% 폭이라 다음 카드가 옆에
                      보여 넘길 수 있다는 걸 알리고, 넘김은 브라우저 기본 관성 스크롤 + 스냅, 아래 점(SwipeDots)이 몇 번째인지 보여 준다.
                      sm 이상은 세 칸 격자(카드 폭은 모두 같다 — 출처 줄이 열을 넓히지 않는다는 계약). 1~2곳뿐인 섹션은 그 수만큼의
                      칸으로 폭을 다 쓴다(한 장이 1/3 만 차고 2/3 가 비지 않게). */}
                  <div data-testid="waiting-top-cards" className={topRows.length >= 3
                    ? "flex snap-x snap-mandatory items-stretch gap-2 overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:grid sm:grid-cols-3 sm:overflow-visible"
                    : `grid ${topRows.length === 2 ? "grid-cols-2" : "grid-cols-1"} items-stretch gap-2`}>
                    {(() => {
                    // 이 줄의 카드 중 하나라도 출처가 붙는 사진(Wikimedia·경주시)을 띄울 수 있으면 출처 자리를
                    // 처음부터 잡아 둔다 — 대표 사진이 깨져 출처가 나중에 생겨도 아래 내용이 밀리지 않는다.
                    const rowMayCredit = topRows.some((row) => {
                      const features = rowPhotoFeatures(row);
                      return mayShowPhotoCredit(creditedPhotoUrls(row.imageUrls, features), features);
                    });
                    // 사진 없는 카드의 표지 — 장소마다 정해진 문양이되, 한 줄 안에서는 같은 무늬가 겹치지 않게.
                    const rowVisuals = placeVisualsForRow(topRows.map((row) => ({ id: row.facilityId, type: row.type })));
                    return topRows.map((row, idx) => {
                      const photoFeatures = rowPhotoFeatures(row);
                      // 출처 없는 Wikimedia 사진·짝 없는 경주시 사진은 후보에서 빠진다(출처 없이 띄우지 않는다).
                      const photoUrls = creditedPhotoUrls(row.imageUrls, photoFeatures);
                      const photoUrl = displayedPhotoUrl(photoUrls, photoCursors[row.facilityId]);
                      const photoLoaded = photoUrl !== null && loadedPhotos[row.facilityId] === photoUrl;
                      // 출처는 그 사진이 **보일 때만** — 받는 동안은 표지가 보이므로 출처도 없다(자리는 rowMayCredit 가 잡아 둔다).
                      const photoCredit = photoLoaded ? creditForDisplayedPhoto(photoUrl, photoFeatures) : null;
                      return (
                      <div key={row.facilityId} className={`grid min-w-0 grid-rows-[1fr_auto] ${topRows.length >= 3 ? "w-[80%] shrink-0 snap-start sm:w-auto" : ""}`}>
                      <button
                        type="button"
                        onClick={() => goToDetail(row)}
                        className={`group toss-pressable relative flex min-h-[316px] lg:min-h-[19rem] flex-col overflow-hidden text-left rounded-2xl border shadow-[0_2px_14px_rgba(43,35,32,0.06)] hover:shadow-[0_6px_20px_rgba(43,35,32,0.12)] focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60 ${
                          idx === 0
                            ? "bg-gold/10 border-gold/40 hover:border-gold/60"
                            : "bg-white/90 border-line hover:border-gold/40 hover:bg-white"
                        }`}
                      >
                        {/* 순위 배지 — /course 정류지 번호 배지와 같은 문법(금빛 원 + 흰 숫자 + 2px 흰 테두리).
                            카드가 overflow-hidden 이라 모서리 밖이 아니라 사진 위 좌상단에 얹는다(상업 랭킹
                            카드의 썸네일 순위 관례). 1위만 그라데이션으로 반 단계 더 세운다. */}
                        <span
                          className={`absolute top-1.5 left-1.5 z-10 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white text-[13px] font-extrabold text-white tabular-nums shadow-[0_2px_8px_rgba(193,154,62,0.45)] ${
                            idx === 0 ? "bg-gradient-to-br from-gold to-gold-deep" : "bg-gold"
                          }`}
                          aria-hidden
                        >
                          {idx + 1}
                        </span>
                        <WaitingCardImage
                          imageUrl={photoUrl}
                          name={row.name}
                          visual={rowVisuals[idx]}
                          cover={photoUrl ? null : boardRowCover(row)}
                          priority={sectorIdx === 0}
                          loaded={photoLoaded}
                          onLoaded={(url) => markPhotoLoaded(row.facilityId, url)}
                          onError={(failedUrl) => skipBrokenPhoto(row.facilityId, photoUrls, failedUrl)}
                        />
                        <div data-card-body className="flex flex-1 min-h-0 flex-col justify-between p-2 lg:p-3">
                          {/* 위 소개 블록은 남는 자리에 온전한 줄만 싣고, 아래 대기 스탯 블록은 shrink-0 으로
                              항상 온전히 남는다 — 카드의 주인공은 '도착 시 대기'다. */}
                          <CardIntro name={row.name} menus={row.menus} summary={row.summary} />
                          {/* 세 숫자 — 예상 대기 / 혼잡 등급 / 한산해지는 시각. 보드 제목이 약속한 것. */}
                          <WaitStats est={waitOf(row)} row={row} estimateLevel={estimateLevels[row.facilityId]} display={displayOf(row)} />
                        </div>
                        {/* 카드를 누르면 무엇이 열리는지 글로 말한다 — 이 장소 둘레의 같은 종류 대안(P12). */}
                        <span className="flex shrink-0 items-center justify-center gap-0.5 border-t border-line/70 px-1 py-1.5 text-[11px] lg:text-[13px] font-bold leading-tight text-gold-deep text-center group-hover:text-terracotta">
                          {t("waiting.seeInstead")}
                          <ChevronRight size={13} className="shrink-0" aria-hidden />
                        </span>
                      </button>
                      {/* 높이를 늘 확보해 둔다 — 출처 줄이 생기고 사라져도 카드 줄이 흔들리지 않는다.
                          min-w-0: 출처 줄의 글자 폭이 카드 열을 넓히지 않게(긴 작가 이름은 말줄임).
                          pt-2: 카드 아래 가장자리를 누르려던 엄지가 출처 링크(새 창)로 새지 않게 띄운다.
                          카드 폭이 좁아 작가 이름과 라이선스를 두 줄로 나눈다 — 이름이 한 줄을 다 쓴다.
                          출처가 붙는 후보(Wikimedia·경주시)가 없는 줄은 출처가 생길 수 없다 — 프로덕션 보드와 같은 16px 자리. */}
                      <div className={`min-w-0 ${rowMayCredit ? "min-h-9 pt-2" : "min-h-4"}`}>
                      {photoCredit && <PhotoCreditLink credit={photoCredit} stacked />}
                      </div>
                      </div>
                      );
                    });
                    })()}
                  </div>
                  {topRows.length >= 3 && <SwipeDots count={topRows.length} />}

                  {/* 섹터 1위 골든타임 — 카드 밖 한 줄(컴팩트 카드 폭 안에 배지+알림 버튼이 안 들어감).
                      available:false/실패면 GoldenHourBadge 자체가 조용히 숨는다.
                      다 찬 보드에서만 단다 — 배지는 뜨자마자 GET /predict/golden-hour 를 보낸다. 부분 섹션에 달면
                      아직 하나씩 도는 by-type 조회와 겹친다(0.5CPU 서버라 일부러 순차로 보내는 중). */}
                  {!loading && topRows[0] && (
                    <div className="mt-2">
                      <GoldenHourBadge facilityId={topRows[0].facilityId} />
                    </div>
                  )}

                  {/* 나머지 리스트 — 이름·대기·혼잡 컴팩트 행 줄줄이 */}
                  {restRows.length > 0 && (
                    <div className="flex flex-col gap-2 mt-2.5">
                      {restRows.map((row) => {
                        // 48px 사진 — 출처 표기가 필요 없는 TourAPI 사진만(이 화면 머리의 ⓒ한국관광공사 TourAPI 가 덮는다).
                        // 없거나 깨지면 장소 표지(I38). 대표 카드와 같은 커서·로드 상태를 쓴다.
                        const thumbUrls = uncreditedPhotoUrls(row.imageUrls);
                        const thumbUrl = displayedPhotoUrl(thumbUrls, photoCursors[row.facilityId]);
                        return (
                        <button
                          key={row.facilityId}
                          type="button"
                          onClick={() => goToDetail(row)}
                          className="group toss-pressable text-left w-full min-h-11 bg-white/90 border border-line rounded-2xl px-3.5 py-3 flex items-center gap-3 shadow-[0_2px_14px_rgba(43,35,32,0.06)] hover:border-gold/40 hover:bg-white hover:shadow-[0_4px_16px_rgba(43,35,32,0.1)] focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
                        >
                          <span className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-line" aria-hidden>
                            <PlacePhotoFallback visual={placeVisual(row.facilityId, row.type)} cover={thumbUrl ? null : boardRowCover(row)} className="absolute inset-0" />
                            {thumbUrl && (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                key={thumbUrl}
                                src={thumbUrl}
                                alt=""
                                loading="lazy"
                                decoding="async"
                                onError={() => skipBrokenPhoto(row.facilityId, thumbUrls, thumbUrl)}
                                className="absolute inset-0 h-full w-full object-cover"
                              />
                            )}
                          </span>
                          <div className="flex-1 min-w-0">
                            <p className="text-[15px] font-bold text-muk leading-snug truncate">{row.name}</p>
                            {/* 컴팩트 행도 대표 카드와 **같은 세 숫자**를 같은 순서로 보여준다 —
                                보드를 아래로 훑을 때 읽는 규칙이 중간에 바뀌지 않게. */}
                            <WaitRowChips est={waitOf(row)} row={row} estimateLevel={estimateLevels[row.facilityId]} display={displayOf(row)} />
                            {/* 출발 시점 제안이 있는 경우에만 표시한다. 추천 카드와 같은 규칙 — 주변 수요에 관광 지수가
                                섞였으면(장소마다 자기 최고치 기준이라 서로 비교할 수 없다) '덜 붐빈다'고 말하지 않는다. */}
                            {row.arrivalAction &&
                              row.arrivalAction !== "no_clear_advantage" &&
                              areaDemandDisclosure(row.areaDemandParkingEvidence, row.areaDemandTourismEvidence)
                                .showQualitativeLevel && (
                              <p className="mt-1 text-[11px] font-bold text-sky-800">
                                {t(`recommend.arrivalAction.${row.arrivalAction}`, {
                                  n: row.recommendedDepartureDelayMinutes ?? 30,
                                })}
                              </p>
                            )}
                          </div>
                          {/* 우측 셰브런 — '탭하면 상세로'가 그림으로 읽히는 행동 신호(상업 리스트 행 관례). */}
                          <ChevronRight
                            size={18}
                            className="shrink-0 text-muk-soft/50 group-hover:text-gold-deep transition-colors"
                            aria-hidden
                          />
                        </button>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            })}
            {/* 아직 오는 섹션 자리 — 글자 없는 시머 한 판. 새 섹션은 늘 이 자리(맨 아래)에 붙는다. */}
            {loading && <WaitingSectorSkeleton />}
          </div>
        )}
      </div>
    </main>
  );
}

// 보드에 올릴 곳이 하나도 없을 때(밤·가정 시간) — '없어요' 대신 바로 할 수 있는 다음 행동 하나(지도에서 고르기).
function EmptyState() {
  const t = useT();
  return (
    <div className="bg-white rounded-2xl border border-line shadow-[0_2px_14px_rgba(43,35,32,0.06)] p-8 text-center space-y-3">
      <div className="text-4xl" aria-hidden>🗺️</div>
      <p className="text-[15px] font-bold text-muk">{t("waiting.emptyTitle")}</p>
      <p className="text-[13px] text-muk-soft leading-relaxed">{t("waiting.emptyBody")}</p>
      <Link
        href="/main"
        className="toss-pressable inline-flex min-h-11 items-center gap-1.5 px-5 rounded-full cta-primary text-[13px] font-bold shadow-[0_4px_14px_rgba(168,70,47,0.28)] transition-[filter] focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
      >
        {t("waiting.emptyCta")}
      </Link>
    </div>
  );
}

function ErrorState({ onRetry }: { onRetry: () => void }) {
  const t = useT();
  return (
    <div className="bg-white rounded-2xl border border-terracotta/25 shadow-[0_2px_14px_rgba(43,35,32,0.06)] p-8 text-center space-y-3">
      <div className="text-4xl">⚠️</div>
      <p className="text-[15px] font-bold text-muk">{t("waiting.fetchError")}</p>
      {/* 재시도 = 이 화면의 유일한 주 행동 — /course 와 동일한 금빛 그라데이션 CTA 문법으로 세운다. */}
      <button
        onClick={onRetry}
        className="toss-pressable inline-flex min-h-11 items-center gap-1.5 px-5 rounded-full cta-primary text-[13px] font-bold shadow-[0_4px_14px_rgba(168,70,47,0.28)] transition-[filter] focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
      >
        {t("common.retry")}
      </button>
    </div>
  );
}
