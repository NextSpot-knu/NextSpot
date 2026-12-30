// 권역 주차 수요 전망 곡선 — GET /api/v1/area-demand/forecast 를 앞으로 몇 시간의 정시마다
// 훑어 "KST 정시 → 수요(0~1)" 맵으로 만든다. /waiting 보드의 '한산해지는 시각'이 이 곡선을 읽는다.
//
// 이 엔드포인트는 공개 GET 이고(인증 불필요), 과거 동일 시간대 표본이 모자라면 숫자를 만들지 않고
// `available=false` 로 정직하게 빈손을 돌려준다. 그래서 여기서도 없는 시각은 맵에 넣지 않는다 —
// 모르는 시간대를 0 으로 채우면 '한산해지는 시각'이 거짓으로 당겨진다.
//
// 서버 창: 도착이 지금+30분 ~ 지금+6시간 안이어야 한다(밖이면 422). 여기서는 양끝에 2분씩 여유
// (응답 지연·폰 시계 오차)를 두고 [지금+32분, 지금+6시간−2분] 안으로 정시를 **당겨** 묻는다.
// 전망은 분 해상도라 13:17 에 물어도 13시 전망이다 — 다만 당긴 시각이 30분 이상 움직이면 다른
// 정시로 반올림되므로 그 정시는 건너뛴다(forecastArrivalTimes). 그래서 'now' 모드는 몇 분이든
// 6점이 정상이고(분 58·59 에는 다음 정시가 서버 창 밖이라 한 칸 밀린다), 먼 프리셋은 0점이다.
// 적게 나와도 괜찮다 — 호출부는 내장 시간대 곡선으로 계속 동작한다.
//
// 호출 순서: 첫 시각 1개를 먼저 기다린 뒤(서버의 격자 캐시·백테스트 캐시를 데운다) 나머지를
// 최대 3개 동시로 묻는다. 예전에는 동시 요청이 503 을 내서 순차로 불렀는데, 그 원인(공유 HTTP/2
// 전송)은 bd44110 에서 고쳐졌다. 선행 1회가 없으면 차가운 동시 요청마다 서버 스레드가 백테스트를
// 기다리며 묶인다. 같은 이유로 선행이 전망을 돌려주지 못했으면(시간 초과·오류·미가용 — 캐시가 데워졌다는
// 증거가 없다) 나머지는 하나씩 묻는다.
//
// noRetry: 곡선은 부가 정보다. 전송 계층의 700ms 네트워크 재시도를 끄는 이유는 Cloudflare 가
// 막은 묶음 요청이 3개의 동시 재시도로 되돌아오지 않게 하려는 것이다(B4).

import { apiClient } from "@/lib/api-client";
import { REGION } from "@/lib/region";
import { getActiveRegion, isPublicRegion } from "@/lib/regionRuntime";

/** KST 정시(0~23) → 권역 수요(0~1). 표본이 없는 시각은 아예 키가 없다. */
export type AreaDemandCurve = Record<number, number>;

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

/** 서버 창(30분~6시간)에 양끝 2분 여유를 둔 값. */
const WINDOW_MIN_MS = 32 * MINUTE_MS;
const WINDOW_MAX_MS = 6 * HOUR_MS - 2 * MINUTE_MS;
/** 당긴 시각이 이만큼 움직이면 다른 정시로 반올림된다 — 그 정시는 묻지 않는다. */
const MAX_SHIFT_MS = 30 * MINUTE_MS;
const MAX_POINTS = 6;
const CANDIDATES = 7;
/** 선행 1회 뒤 동시에 묻는 최대 수. */
const FAN_OUT = 3;

interface ForecastResponse {
  available?: boolean;
  forecast?: { level?: number | null } | null;
}

export interface ForecastArrival {
  /** 곡선 키 — 당기기 전 정시의 KST 시(0~23). */
  hourKst: number;
  /** 실제로 묻는 도착 시각(서버 창 안으로 당긴 값). */
  at: Date;
}

/**
 * baseAt 이후(정시면 그 정시부터) 정시들을 서버 창 안으로 당겨 최대 6개 고른다. 순수 함수.
 * - 'now' 12:45 → 13(13:17 에 묻는다), 14…18.   - 12:58/12:59 → 14…19(13 은 반올림이 14 가 된다).
 * - 프리셋 15:00 을 12:10 에 열면 → 15, 16, 17, 18.   - 6시간보다 먼 프리셋 → [].
 */
export function forecastArrivalTimes(baseAt: Date, nowMs: number): ForecastArrival[] {
  const lo = nowMs + WINDOW_MIN_MS;
  const hi = nowMs + WINDOW_MAX_MS;
  // KST 는 UTC 와 정시 단위로 어긋나므로 UTC 에서 올림한 정시가 곧 KST 정시다.
  const first = Math.ceil(baseAt.getTime() / HOUR_MS) * HOUR_MS;
  const out: ForecastArrival[] = [];
  for (let i = 0; i < CANDIDATES && out.length < MAX_POINTS; i++) {
    const t = first + i * HOUR_MS;
    const at = Math.min(hi, Math.max(lo, t));
    if (Math.abs(at - t) >= MAX_SHIFT_MS) continue;
    out.push({ hourKst: new Date(t + KST_OFFSET_MS).getUTCHours(), at: new Date(at) });
  }
  return out;
}

/** 곡선의 기준 시각 키 — 가정 시각이면 그 시각, 지금이면 KST 날짜까지. 곡선은 시(0~23)만 들고 있어 날짜가 없으면 내일 어제 곡선이 쓰인다. */
export function curveBaseKey(baseAtMs: number | null, nowMs: number): string {
  return baseAtMs === null ? `now:${new Date(nowMs + KST_OFFSET_MS).toISOString().slice(0, 10)}` : String(baseAtMs);
}

/** 기준 시각별로 모아 둔 곡선에서 지금 기준의 것만 꺼낸다. 다른 기준의 곡선은 절대 쓰지 않는다. */
export function curveForBase(curves: Record<string, AreaDemandCurve>, baseKey: string): AreaDemandCurve | null {
  const curve = Object.prototype.hasOwnProperty.call(curves, baseKey) ? curves[baseKey] : undefined;
  return curve && Object.keys(curve).length > 0 ? curve : null;
}

/**
 * 새로 받은 곡선을 기준 시각별 맵에 넣는다. 순수 함수 — 바뀔 것이 없으면 prev 를 그대로 돌려준다.
 * - 일부 시각만 받거나 빈 재조회(예: 프리셋을 바꿨다 돌아왔는데 전망 서버가 5xx)는 같은 기준에서 받아 둔 시각을 지우지 않는다.
 * - 그 기준에 아직 아무것도 없으면 빈 곡선도 넣는다('알고 보니 없음' — 다시 묻지 않고 내장 곡선을 쓴다).
 * - 다른 기준의 곡선은 건드리지 않는다.
 */
export function mergeAreaCurve(
  prev: Record<string, AreaDemandCurve>,
  baseKey: string,
  curve: AreaDemandCurve,
): Record<string, AreaDemandCurve> {
  const known = Object.prototype.hasOwnProperty.call(prev, baseKey);
  if (Object.keys(curve).length === 0 && known) return prev;
  return { ...prev, [baseKey]: known ? { ...prev[baseKey], ...curve } : curve };
}

/**
 * 기준 시각(baseAt)부터 앞으로 6시간의 정시 권역 수요를 모은다.
 * 실패·미가용은 조용히 건너뛴다 — 부분만 채워진 곡선도 그대로 쓸모가 있다.
 */
export async function fetchAreaDemandCurve(
  lat: number,
  lng: number,
  baseAt: Date = new Date(),
  signal?: AbortSignal,
  nowMs: number = Date.now(),
  options: {
    /**
     * 한 정시의 값을 얻는 다른 길(세션 공용 점 캐시) — 주면 GET 대신 이것을 부른다. 값(0~1) · null(표본 부족) ·
     * throw(전송 실패) 는 GET 과 같은 뜻이다. 세션 곡선이 시간 줄이 이미 받은 정시를 다시 묻지 않게 쓴다.
     */
    pointLevel?: (arrival: ForecastArrival) => Promise<number | null>;
  } = {},
): Promise<AreaDemandCurve> {
  const curve: AreaDemandCurve = {};
  const points = forecastArrivalTimes(baseAt, nowMs);
  if (points.length === 0 || signal?.aborted) return curve;

  /** 전망 값을 받았으면(available=true) 참. 실패·미가용은 거짓 — 그 시각만 비워 두고 계속한다. */
  const fetchOne = async ({ hourKst, at }: ForecastArrival): Promise<boolean> => {
    if (options.pointLevel) {
      try {
        const level = await options.pointLevel({ hourKst, at });
        if (typeof level === "number" && Number.isFinite(level)) curve[hourKst] = Math.min(1, Math.max(0, level));
        return level !== null;
      } catch {
        return false;
      }
    }
    try {
      const data: ForecastResponse = await apiClient.get("/api/v1/area-demand/forecast", {
        params: { lat: String(lat), lng: String(lng), arrivalAt: at.toISOString() },
        timeoutMs: 8000,
        signal,
        noRetry: true,
      });
      const level = data?.forecast?.level;
      if (data?.available && typeof level === "number" && Number.isFinite(level)) {
        curve[hourKst] = Math.min(1, Math.max(0, level));
      }
      return data?.available === true;
    } catch {
      /* 표본 부족·일시 장애 — 이 시각만 비워 두고 계속 진행한다 */
      return false;
    }
  };

  // 선행 1회: 서버 캐시를 데운다. 선행이 전망을 돌려줬을 때만(캐시가 데워졌다는 증거) 나머지를 최대
  // 3개씩 동시에 묻는다. 선행이 시간 초과·오류·미가용이면 서버가 아직 그 계산을 붙들고 있거나 캐시가
  // 차갑다 — 동시 요청마다 스레드가 묶이므로 하나씩 묻는다(예전 순차 루프와 같은 부하).
  const leadWarm = await fetchOne(points[0]);
  const rest = points.slice(1);
  let next = 0;
  const worker = async () => {
    while (next < rest.length) {
      if (signal?.aborted) return;
      const point = rest[next++];
      await fetchOne(point);
    }
  };
  const width = leadWarm ? Math.min(FAN_OUT, rest.length) : Math.min(1, rest.length);
  await Promise.all(Array.from({ length: width }, worker));
  return curve;
}

// ── 세션 공용 권역 곡선(교차 레인 계약 3 · 계획 3.2 예산) ─────────────────────────────────────────
//
// /main 의 혼잡 예측 시간 줄(B3)과 /waiting 이 **같은 곡선**을 쓴다: 경주 중심(REGION.center) 기준 '지금' 곡선을
// 한 세션(탭)에 한 번만 묻고 모듈 안에 들고 있는다. 심사 한 번의 차가운 여정에서 Render 호출을 12회 안에 두려는
// 예산이다. 기준 정시(KST)가 바뀌면 새로 묻는다(다른 시각의 곡선을 쓰지 않는다 — curveForBase 와 같은 원칙).
// 실패하거나 빈 곡선이면 담아 두지 않는다 — 다음에 다시 묻는다(서버가 깨어난 뒤 곡선이 생길 수 있다).
// 이 함수의 모양(인자·반환)은 다른 레인이 가져다 쓴다 — 바꾸지 말고 옵션을 더한다.

type CurveFetcher = (lat: number, lng: number, baseAt?: Date, signal?: AbortSignal, nowMs?: number) => Promise<AreaDemandCurve>;
const sessionCurves = new Map<string, Promise<AreaDemandCurve>>();
/** 다 받은 세션 곡선 — 시간 줄이 기다리지 않고 꺼내 쓴다(받는 중인 곡선은 기다리지 않는다). */
const sessionCurveValues = new Map<string, AreaDemandCurve>();

/**
 * 세션 곡선의 기본 수집기 — 정시마다 세션 공용 점 캐시(sessionPoints, 아래 시간 줄과 같은 캐시)를 거친다(리뷰 10-07).
 * 계획의 심사 여정은 /main 에서 +2시간 후를 **먼저** 누르고 /waiting 을 연다. 예전에는 시간 줄이 이미 받은 정시를
 * /waiting 의 6점 곡선이 다시 물어 GET 이 겹쳤다(시간 줄 → /waiting 방향으로는 나눠 쓰지 못했다). 이제 양쪽 다 정시
 * 하나하나를 같은 캐시에서 꺼낸다 — 어느 쪽을 먼저 열어도 같은 정시는 세션에서 한 번만 묻는다.
 */
export function sessionCurveFetcher(fetchPoint?: PointFetcher): CurveFetcher {
  return (lat, lng, baseAt, signal, nowMs = Date.now()) => {
    const sessionKey = String(Math.floor(nowMs / HOUR_MS));
    return fetchAreaDemandCurve(lat, lng, baseAt, signal, nowMs, {
      pointLevel: (arrival) => sessionPoint(sessionKey, arrival, fetchPoint ?? fetchAreaDemandPoint),
    });
  };
}

/** 지금 정시 기준 경주 중심 권역 곡선 — 같은 정시 안에서는 요청 한 번을 공유한다. */
export function sessionAreaDemandCurve(nowMs: number = Date.now(), fetcher: CurveFetcher = sessionCurveFetcher()): Promise<AreaDemandCurve> {
  const key = String(Math.floor(nowMs / HOUR_MS));
  const cached = sessionCurves.get(key);
  if (cached) return cached;
  const pending = fetcher(REGION.center.lat, REGION.center.lng, new Date(nowMs), undefined, nowMs).then(
    (curve) => {
      if (Object.keys(curve).length === 0) sessionCurves.delete(key);
      else sessionCurveValues.set(key, curve);
      return curve;
    },
    (error: unknown) => {
      sessionCurves.delete(key);
      throw error;
    },
  );
  sessionCurves.set(key, pending);
  return pending;
}

// ── 한 시각만(혼잡 예측 시간 줄 +N) ───────────────────────────────────────────────────────────────
//
// 시간 줄은 '+N시간 후' 한 시각의 이 일대 값만 쓴다. 그 한 시각을 보려고 6점 곡선 전체(선행 1회 + 5회)를 기다리면
// 첫 +N 이 차가운 서버에서 몇 초씩 걸리고 Render 호출 6회를 쓴다(계획 3.2 의 여정 12회 예산). 그래서 그 정시 하나만
// 묻고(GET 1회), 세션 정시 · KST 정시마다 한 번만 묻는다 — +1 · +2 · +3 을 다 눌러도 3회. 그 정시가 '표본 부족' 이면
// 가까운 쪽 이웃 정시를 한 번 더 본다(areaLevelAt 과 같은 순서). 같은 세션의 6점 곡선을 이미 다 받아 두었으면
// (예: /waiting 을 먼저 열었다) 새로 묻지 않는다. 묻는 도착 시각은 forecastArrivalTimes 와 같은 규칙(정시를 서버 창
// 안으로 당긴다)이라 같은 정시는 언제나 같은 시각으로 묻는다.

type PointFetcher = (lat: number, lng: number, at: Date) => Promise<number | null>;
const sessionPoints = new Map<string, Promise<number | null>>();

/** 세션 정시 · KST 정시마다 한 번만 묻는 경주 중심 한 시각 값. 전송 실패는 담아 두지 않는다(다음에 다시 묻는다). */
function sessionPoint(sessionKey: string, point: ForecastArrival, fetchPoint: PointFetcher): Promise<number | null> {
  const key = `${sessionKey}:${point.hourKst}`;
  let pending = sessionPoints.get(key);
  if (!pending) {
    pending = fetchPoint(REGION.center.lat, REGION.center.lng, point.at).catch((error: unknown) => {
      sessionPoints.delete(key);
      throw error;
    });
    sessionPoints.set(key, pending);
  }
  return pending;
}

/**
 * 지금 + hoursAhead 에 가장 가까운 정시(shift 만큼 옮긴 정시)와 서버 창 안으로 당긴 도착 시각. 순수 함수.
 * 당긴 시각이 30분 이상 움직이면 다른 정시로 반올림되므로 null(forecastArrivalTimes 와 같은 규칙).
 */
export function forecastPointAt(nowMs: number, hoursAhead: number, shift = 0): ForecastArrival | null {
  const t = Math.round((nowMs + hoursAhead * HOUR_MS) / HOUR_MS) * HOUR_MS + shift * HOUR_MS;
  const at = Math.min(nowMs + WINDOW_MAX_MS, Math.max(nowMs + WINDOW_MIN_MS, t));
  if (Math.abs(at - t) >= MAX_SHIFT_MS) return null;
  return { hourKst: new Date(t + KST_OFFSET_MS).getUTCHours(), at: new Date(at) };
}

/** 한 시각의 권역 전망(0~1) — GET 1회. 표본 부족(available=false)이면 null, 전송 실패는 throw. */
/** 내부 검증 지역에서 권역 수요(경주 전용)를 물으려 할 때 — 보내지 않고 이 오류로 끝낸다(세션 캐시에 남지 않는다). */
export const AREA_DEMAND_GYEONGJU_ONLY = "area_demand_gyeongju_only";

export async function fetchAreaDemandPoint(lat: number, lng: number, at: Date): Promise<number | null> {
  // 권역 수요는 경주 전용 위젯이다(내부 검증 지역에서는 숨긴다). 경주 화면에서 시작된 곡선 수집이 지역이 바뀐 뒤에도
  // 이어지면 경주 좌표 요청이 내부 지역 헤더를 달고 나간다 — 지금 지역이 공개 지역이 아니면 보내지 않는다.
  if (!isPublicRegion(getActiveRegion())) throw new Error(AREA_DEMAND_GYEONGJU_ONLY);
  const data: ForecastResponse = await apiClient.get("/api/v1/area-demand/forecast", {
    params: { lat: String(lat), lng: String(lng), arrivalAt: at.toISOString() },
    timeoutMs: 8000,
    noRetry: true,
  });
  const level = data?.forecast?.level;
  return data?.available && typeof level === "number" && Number.isFinite(level) ? Math.min(1, Math.max(0, level)) : null;
}

/**
 * 지금 + hoursAhead 시각의 경주 중심 권역 수요를 그 정시 하나만 담은 곡선으로 준다(areaLevelAt 이 그대로 읽는다).
 * 세션 정시 · KST 정시마다 요청 한 번을 공유한다. 전송 실패는 담아 두지 않고 throw(이웃 정시를 묻지 않는다 —
 * 서버가 쓰러졌으면 이웃도 같은 시간 초과를 기다린다). 둘 다 표본이 없으면 빈 곡선.
 */
export async function sessionAreaDemandAt(
  hoursAhead: number,
  nowMs: number = Date.now(),
  fetchPoint: PointFetcher = fetchAreaDemandPoint,
): Promise<AreaDemandCurve> {
  const sessionKey = String(Math.floor(nowMs / HOUR_MS));
  const target = nowMs + hoursAhead * HOUR_MS;
  const towardLater = target - Math.floor(target / HOUR_MS) * HOUR_MS >= HOUR_MS / 2;
  const full = sessionCurveValues.get(sessionKey);
  for (const shift of [0, towardLater ? -1 : 1]) {
    const point = forecastPointAt(nowMs, hoursAhead, shift);
    if (!point) continue;
    const known = full?.[point.hourKst];
    if (typeof known === "number") return { [point.hourKst]: known };
    const level = await sessionPoint(sessionKey, point, fetchPoint);
    if (level !== null) return { [point.hourKst]: level };
  }
  return {};
}

/** 테스트 전용 — 모듈 캐시를 비운다. */
export function resetSessionAreaDemandCurve(): void {
  sessionCurves.clear();
  sessionCurveValues.clear();
  sessionPoints.clear();
}
