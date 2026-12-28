'use client';

// 분산정책 성과 리포트(B2G) — 관제 데이터를 의회/평가 제출용 인쇄물로 원클릭 조립하는 화면.
// 기존 관리자 엔드포인트를 조합한다:
//   - GET /api/v1/admin/metrics/trend?days=30     (일평균 혼잡·추천 수락 KST 일별 실측)
//   - GET /api/v1/admin/dashboard/today           (오늘 스냅샷 — 참고용, 30일 KPI와는 별개 기간)
//   - GET /api/v1/admin/reports/estimated?days=30 (일별 **추정** 집계 — 실측이 없는 날을 위한 것)
//   - GET /api/v1/freshness                       (TourAPI 마지막 동기화 신선도)
// 정직성 원칙: 위 응답에서 파생 불가능한 지표(쿠폰 발급·사용 등)는 지어내지 않고 표에서 제외하며
// 그 사유를 각주로 명시한다. 표본이 부족한 30일 추이는(대시보드와 달리) 데모 데이터로 대체하지 않고
// '데이터 없음/표본 부족' 상태를 그대로 노출한다 — 의회·평가 제출용 공식 리포트이기 때문이다.
//
// 추정은 **실측 칸에 섞지 않는다.** KPI 표·수치 요약·실측 표본일수는 지금까지와 한 글자도 달라지지
// 않는다(전부 /metrics/trend 의 실측만 본다). 추정은 (1) 실측 표본이 0일일 때 혼잡 추이 차트를
// 별도 계열·별도 색·파선으로 채우고, (2) 그 아래 '참고' 상자에 기간 요약을 싣는다. 둘 다 '추정'
// 배지와 근거 문장(출처·관측 기간·표본 간격·반경)을 반드시 달고 나간다.
// 추천 수락률 추이에는 추정을 넣지 않는다 — 주차·관광 통계는 추천 수락에 대해 아무 말도 하지 않는다.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  ReferenceArea, ReferenceLine, ReferenceDot, Label,
} from 'recharts';
import {
  Printer, BarChart3, Calendar, Satellite, Clock, Info,
} from 'lucide-react';
import { AdminSidebar } from '@/components/AdminSidebar';
import { useDemoToast } from '@/components/DemoBadge';
import { AdminDemoChip } from '@/components/admin/AdminDemoChip';
import { useAdminDemo } from '@/lib/adminDemo';
import {
  buildDemoReportFreshness, buildDemoReportTrend, DEMO_REPORT_TODAY,
} from '@/lib/demo/adminReport';
import {
  formatGapLabel, formatGapNote, longestGap, summarizeSeries,
} from '@/lib/adminSeriesGaps';
import { adminApi, adminApiRetryable } from '@/lib/admin-api';
import { usePolling } from '@/lib/usePolling';
import { estimateBasisLine, readEstimatedDay } from '@/lib/adminEstimateView';
import {
  ESTIMATE_BADGE, ESTIMATE_NO_HEADCOUNT_NOTE, estimatedSeriesBasisLine, estimatedSeriesMethodNote,
  estimatedSeriesSummary, estimatedSeriesUnavailableNote, estimatedTrendRows, readEstimatedSeries,
  type EstimatedSeries,
} from '@/lib/adminEstimatedSeries';
import { apiClient } from '@/lib/api-client';
import { formatRelativeKo } from '@/lib/freshness';
import { MIN_MEASURED_TREND_DAYS, hasMeasuredTrend } from '@/lib/adminTrendThreshold';
import {
  MIN_RATE_SAMPLES,
  dailyAcceptShare,
  hasEnoughSamples,
  insufficientSampleLabel,
  periodAcceptance,
} from '@/lib/adminLoopMetrics';

const REPORT_DAYS = 30;

// ── 차트 색 ──────────────────────────────────────────────────────────────
// recharts 는 stroke/fill 을 SVG presentation attribute 로 내보내므로 var(--color-*) 가 해석되지
// 않는다(속성은 CSS 가 아니다). 그래서 globals.css @theme 토큰 값을 여기서 그대로 미러링한다
// — 색의 단일 정의점은 여전히 globals.css 이고, 여기는 recharts 전용 사본이다.
//
// 대비 기준은 화면·인쇄 **둘 다 흰 종이(#ffffff)** 다. 화면도 같은 흰 A4 미리보기이기 때문이며,
// 이건 이제 가정이 아니라 렌더로 확인한 사실이다(2026-09-08, DOM 실측).
//
// 왜 이 문장을 여기 못 박는가: 색을 한 번 올린 뒤에도 "화면에서 안 보인다" 는 보고가 있었고,
// 원인은 색이 아니라 **흰 종이가 화면 아래쪽을 칠하지 않던 레이아웃 버그**였다(아래 report-paper
// 의 self-start 주석). 스크롤 첫 화면 밖으로 넘어간 차트는 종이가 아니라 관제 셸의 다크 배경
// (bg-hanok-line/20 위에 bg-hanok — 합성 ≈ #211c16) 위에 그려졌고, 거기서 다시 재면
// terracotta 3.73:1 · jade 3.46:1 · 축 눈금 ink 1.10:1 이다 — 눈금 글자는 사실상 보이지 않았다.
// 즉 대비 기준이 틀린 게 아니라 배경이 약속을 안 지켰다.
// 이 파일의 대비 수치를 다시 재려는 사람은 먼저 **차트가 실제로 무엇 위에 그려지는지**부터 볼 것.
const CHART_COLOR = {
  ink: '#2b2320',        // --color-muk        축 눈금/값 라벨. 흰 종이 대비 15.4:1
  inkSoft: '#6b5d4f',    // --color-muk-soft   축선·평균선·보조 텍스트. 흰 종이 대비 6.4:1 (AA)
  grid: '#e6dcc6',       // --color-line       격자. 1.36:1 — 데이터보다 항상 약해야 하므로 의도적으로 낮다
  voidFill: '#f1e7d3',   // --color-hanji-deep 미관측 구간 음영
  congestion: '#c1553b', // --color-terracotta 혼잡 계열(토큰 주석부터 '혼잡'용). 흰 종이 대비 4.54:1 (AA)
  accept: '#3e7c6a',     // --color-jade       수락률 계열. 흰 종이 대비 4.89:1 (AA)
  // 추정 계열. 실측 두 색과 **상대휘도까지** 벌려 둔다(0.086 vs terracotta 0.181 · jade 0.165) —
  // 흑백 인쇄에서 회색조만 남아도 "이 선은 다른 것" 이 보여야 한다. 흰 종이 대비 7.7:1.
  estimate: '#3d4f8f',
} as const;
// 주의: terracotta(0.181)와 jade(0.165)는 상대휘도가 거의 같아 흑백 인쇄·색각 이상에서 서로 구분되지
// 않는다. 그래서 계열 구분을 색에만 맡기지 않고 선 패턴(실선/파선)을 함께 부여한다(WCAG 1.4.1).
// 추정은 셋 중 가장 촘촘한 파선이다 — 색을 못 보는 독자에게도 '끊긴 선 = 추정' 이라는 단서가 남는다.
const SERIES_DASH = { congestion: undefined, accept: '7 4', estimate: '4 3' } as const;

// ── 응답 타입 ────────────────────────────────────────────────────────────
// GET /api/v1/admin/metrics/trend (admin.py get_metrics_trend) — admin-api 는 케이스 변환이 없어
// 백엔드 snake_case 필드명을 그대로 받는다.
export interface TrendDay {
  date: string; // 'YYYY-MM-DD' (KST)
  avg_congestion: number | null; // 현장 관측 없는 날은 null(실측 0과 구분) — 관리자 입력·모의·시드·주차 파생 추정 제외
  samples: number;
  rec_total: number; // 추천 노출 행(browse 제외, 내부 계정 제외)
  rec_accepted: number;
  // 결정 기준(수락 + 거절, 메인 거절 포함, 내부 계정 제외) — 옛 서버는 이 키가 없다.
  decisions?: number;
  accepted?: number;
  rejected?: number;
}
export interface TrendResponse {
  days: number;
  daily: TrendDay[];
  truncated: boolean;
}

// GET /api/v1/admin/dashboard/today (admin.py get_dashboard_today) — 이미 camelCase 로 내려온다.
export interface DashboardTodayResponse {
  hasLogs: boolean;
  avgCongestion: { value: number; changePercent: number } | null;
  anomalyCount: number | null;
  /** 오늘의 **추정** 집계(경주 추정 모드) — 형을 믿지 않으므로 readEstimatedDay 로만 읽는다.
   *  옛 서버면 키가 없다(undefined). */
  estimated?: unknown;
}

// 차트용 표시 행(월/일 라벨 + 0~1 비율)
interface ChartRow {
  date: string;
  avgCongestion: number | null;
  acceptShare: number | null;
}

function fmtPct(v: number | null | undefined, digits = 1): string {
  if (v === null || v === undefined || Number.isNaN(v)) return '—';
  return `${(v * 100).toFixed(digits)}%`;
}

function fmtIsoDateKo(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${y}.${m}.${d}`;
}

function fmtNowKo(d: Date): string {
  return d.toLocaleString('ko-KR', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit',
  }) + ' (KST)';
}

// 로딩/갱신 상태를 값 자리에 그대로 노출하는 작은 헬퍼 — 무한 스켈레톤 대신 텍스트로 대체한다.
// 색은 text-gray-400(흰 배경 대비 2.5:1, AA 미달)에서 muk-soft(6.4:1)로 올렸다 — 상태 라벨도
// 이 리포트에서 값만큼 중요한 정보라 값보다 흐리게 보여선 안 된다.
function ValueOrState({ loading, error, value }: { loading: boolean; error: boolean; value: string | null }) {
  if (loading) return <span className="text-muk-soft">불러오는 중…</span>;
  if (error || value === null) return <span className="text-muk-soft">수집 중</span>;
  return <span>{value}</span>;
}

// 네 조각은 따로 요청한다. 추정은 몇 초가 걸리거나 죽을 수 있는데, 별도 엔드포인트라 실측 KPI 응답은
// 애초에 영향을 받을 수 없다 — 같은 응답에 얹고 서버에서 막는 것보다 강한 보장이다.
const PIECES = ['trend', 'today', 'freshness', 'estimate'] as const;
type Piece = (typeof PIECES)[number];
function fetchPiece(piece: Piece) {
  switch (piece) {
    case 'trend': return adminApi.get(`/api/v1/admin/metrics/trend?days=${REPORT_DAYS}`);
    case 'today': return adminApi.get('/api/v1/admin/dashboard/today');
    case 'freshness': return apiClient.getFreshness();
    case 'estimate': return adminApi.get(`/api/v1/admin/reports/estimated?days=${REPORT_DAYS}`);
  }
}

export default function AdminReportPage() {
  const demo = useAdminDemo();
  const demoToast = useDemoToast();
  const [trend, setTrend] = useState<TrendResponse | null>(null);
  const [trendError, setTrendError] = useState(false);
  const [today, setToday] = useState<DashboardTodayResponse | null>(null);
  const [todayError, setTodayError] = useState(false);
  const [freshness, setFreshness] = useState<{ lastTourapiSync: string | null; source: string | null } | null>(null);
  const [freshnessError, setFreshnessError] = useState(false);
  // 추정 추이 응답 **원문**을 들고 있는다 — 형을 믿지 않으므로 readEstimatedSeries 로만 읽는다.
  // 조회 자체가 실패한 것(reason 도 없음)과 서버가 '못 냈다' 고 답한 것은 다른 사실이라 갈라 둔다.
  const [estimateRaw, setEstimateRaw] = useState<unknown>(undefined);
  const [loading, setLoading] = useState(true);
  // 생성 시각은 마운트 시점에 1회 고정(리렌더마다 바뀌지 않도록).
  const [generatedAt] = useState(() => new Date());

  const activeRef = useRef(false);
  const retryRef = useRef(new Set<Piece>());
  const loadPiece = useCallback(async (piece: Piece) => {
    try {
      const value = await fetchPiece(piece);
      if (!activeRef.current) return;
      retryRef.current.delete(piece);
      if (piece === 'trend') { setTrend(value); setTrendError(false); }
      else if (piece === 'today') { setToday(value); setTodayError(false); }
      else if (piece === 'freshness') {
        setFreshness({ lastTourapiSync: value.lastTourapiSync, source: value.source });
        setFreshnessError(false);
      } else setEstimateRaw(value);
    } catch (err) {
      console.warn(`[report] ${piece} 조회 실패:`, err);
      if (!activeRef.current) return;
      if (adminApiRetryable(err)) retryRef.current.add(piece);
      else retryRef.current.delete(piece);
      // 옛 서버에는 추정 엔드포인트가 없다(404) — 그때 원문은 undefined 로 남고, 화면은
      // '추정 기능이 고장났다' 가 아니라 **아무 말도 하지 않는다**(없는 기능의 고장은 없다).
      if (piece === 'trend') setTrendError(true);
      else if (piece === 'today') setTodayError(true);
      else if (piece === 'freshness') setFreshnessError(true);
    }
  }, []);

  useEffect(() => {
    // 관제 데모(?demo=1)는 서버를 부르지 않는다 — 고정 합성값으로 바로 채운다.
    if (demo) {
      setTrend(buildDemoReportTrend(generatedAt));
      setToday(DEMO_REPORT_TODAY);
      setFreshness(buildDemoReportFreshness(generatedAt));
      setLoading(false);
      return;
    }
    activeRef.current = true;
    // adminApi/apiClient 모두 요청 타임아웃(8~25초)이 있어 유한하게 종료된다.
    Promise.all(PIECES.map(loadPiece)).then(() => { if (activeRef.current) setLoading(false); });
    return () => { activeRef.current = false; };
  }, [demo, generatedAt, loadPiece]);

  // '잠시 후 자동으로 다시 불러옵니다' — 실패한 조각만 60초마다 차례로(서버 동시 처리 2) 다시 부른다.
  usePolling(async () => {
    for (const piece of [...retryRef.current]) {
      if (piece === 'estimate' && measuredHasSamples) continue; // 실측이 있으면 추정은 그리지 않는다.
      await loadPiece(piece);
    }
  }, 60_000);

  // ── 30일 KPI 파생값 ──────────────────────────────────────────────────
  const kpi = useMemo(() => {
    if (!trend || !trend.daily || trend.daily.length === 0) return null;
    const daily = trend.daily;
    const withSamples = daily.filter((d) => d.samples > 0 && d.avg_congestion !== null);
    const sampleDays = withSamples.length;
    let avgCongestion: number | null = null;
    let maxCongestion: number | null = null;
    if (sampleDays > 0) {
      const sumWeighted = withSamples.reduce((acc, d) => acc + (d.avg_congestion as number) * d.samples, 0);
      const sumSamples = withSamples.reduce((acc, d) => acc + d.samples, 0);
      avgCongestion = sumSamples > 0 ? sumWeighted / sumSamples : null;
      maxCongestion = Math.max(...withSamples.map((d) => d.avg_congestion as number));
    }
    const recTotal = daily.reduce((acc, d) => acc + (d.rec_total || 0), 0);
    // 수락률은 결정(수락 + 거절) 기준 — 분자·분모가 같은 모집단이다(lib/adminLoopMetrics). 옛 서버면 노출 기준(basis 'shown').
    const acceptance = periodAcceptance(daily);
    return {
      totalDays: daily.length, sampleDays, avgCongestion, maxCongestion, recTotal, acceptance,
      periodStart: daily[0].date, periodEnd: daily[daily.length - 1].date,
    };
  }, [trend]);

  const chartRows: ChartRow[] = useMemo(() => {
    if (!trend?.daily) return [];
    return trend.daily.map((d) => {
      const [, m, dd] = d.date.split('-');
      return {
        date: `${Number(m)}/${Number(dd)}`,
        avgCongestion: d.avg_congestion,
        // 하루 수락률은 그 날 결정이 5건 이상일 때만(1~2건의 0%·100% 점을 추이로 그리지 않는다).
        acceptShare: dailyAcceptShare(d),
      };
    });
  }, [trend]);

  // ── 30일 **추정** 추이 ────────────────────────────────────────────────
  // 실측이 이기는 규칙은 여기서 끝낸다: 실측 표본일이 문턱(3일, 대시보드와 같은 값) 이상이면 추정 계열을 만들지 않는다.
  // (절반은 실측 · 절반은 추정인 한 줄을 그리면 그 선이 무엇인지 아무도 말할 수 없다.)
  // 문턱이 1일이던 때는 좌석 방송 한 번·수동 입력 한 번이 30일 추정 추이와 총평을 통째로 걷어냈다(I73).
  const estimatedSeries: EstimatedSeries | null = useMemo(
    () => readEstimatedSeries(estimateRaw),
    [estimateRaw],
  );
  const measuredHasSamples = hasMeasuredTrend(kpi?.sampleDays);
  const estimateForChart = !measuredHasSamples && estimatedSeries && estimatedSeries.observedDays > 0
    ? estimatedSeries
    : null;
  const estimateChartRows: ChartRow[] = useMemo(
    () => (estimateForChart
      ? estimatedTrendRows(estimateForChart).map((row) => ({ ...row, acceptShare: null }))
      : []),
    [estimateForChart],
  );
  const estimateSummary = estimateForChart ? estimatedSeriesSummary(estimateForChart) : null;
  // 추정이 없을 때 **왜** 없는지. 실측이 있거나 옛 서버(응답 자체가 없음)면 아무 말도 하지 않는다.
  const estimateNote = measuredHasSamples || estimateForChart
    ? null
    : estimatedSeries
      ? '공영주차 실측(경주 ITS)을 10분 주기로 수집하는 중입니다 — 수집이 누적되면 추정 추이가 표시됩니다.'
      : estimatedSeriesUnavailableNote(estimateRaw);

  // ── 수치 요약 문단(숫자만 — 평가하는 말을 붙이지 않는다) ──────────────
  // 예전 총평은 두 갈래 모두 긍정 문장('안정 구간을 유지했습니다' / '큰 변동 없이 유지되었습니다')이었다 — 숫자가 무엇이든
  // 같은 결론을 말하는 문장은 정보가 아니고, 공문서에 인용되면 판단을 대신한다(P0-5 e). 이제 숫자와 표본 수만 적는다.
  const narrative = useMemo(() => {
    if (loading) return null;
    if (trendError) return '요약을 집계하는 중입니다.';
    if (!kpi) return '요약을 집계하는 중입니다.';

    const sentences: string[] = [];
    if (!hasMeasuredTrend(kpi.sampleDays)) {
      sentences.push(`현장 관측 표본일 ${kpi.sampleDays}일 / ${kpi.totalDays}일(실측 추이 기준 ${MIN_MEASURED_TREND_DAYS}일 미만).`);
      // 값 앞의 '(추정)' 과 뒤의 산출일수를 같은 문장 안에 두어, 한 문장만 인용돼도 오해가 없게 한다.
      if (estimateSummary && estimateSummary.avgCongestion !== null) {
        sentences.push(
          `같은 기간 (추정) 평균 혼잡도 ${fmtPct(estimateSummary.avgCongestion)}`
          + `(공영주차 실측(경주 ITS)·관광 통계 기반 추정 산출 ${estimateSummary.observedDays}일 / ${estimateSummary.totalDays}일).`,
        );
      }
    } else {
      sentences.push(
        `현장 관측 표본 ${kpi.sampleDays}일 / ${kpi.totalDays}일 · 평균 혼잡도 ${fmtPct(kpi.avgCongestion)} · 최고 일평균 ${fmtPct(kpi.maxCongestion)}.`,
      );
    }
    const acc = kpi.acceptance;
    const rateText = acc.rate !== null && hasEnoughSamples(acc.total) ? fmtPct(acc.rate) : insufficientSampleLabel(acc.total);
    if (acc.basis === 'decisions') {
      sentences.push(
        `추천 노출 ${kpi.recTotal.toLocaleString()}건 · 결정 ${acc.total.toLocaleString()}건`
        + `(수락 ${acc.accepted.toLocaleString()} · 거절 ${(acc.rejected ?? 0).toLocaleString()}) · 수락률 ${rateText}.`,
      );
    } else {
      sentences.push(`추천 노출 ${acc.total.toLocaleString()}건 중 수락 ${acc.accepted.toLocaleString()}건 · 수락률 ${rateText}.`);
    }
    return sentences.join(' ');
  }, [loading, trendError, kpi, estimateSummary]);

  // ── 표지 헤더 표시값 ─────────────────────────────────────────────────
  const periodLabel = trendError
    ? '최근 30일'
    : kpi
      ? `${fmtIsoDateKo(kpi.periodStart)} ~ ${fmtIsoDateKo(kpi.periodEnd)} (최근 ${kpi.totalDays}일)`
      : null; // null = 로딩 중(ValueOrState 가 처리)

  // 오늘 스냅샷 — 실측이 있으면 실측, 없으면 **추정**(라벨·근거 필수), 그것도 없으면 '수집 중'.
  // 이 리포트는 의회·평가 제출용이라 추정치를 실측 칸에 섞지 않는다: 값 자체에 '(추정)' 을 붙이고
  // 박스 아래 근거 문장을 따로 적는다. 30일 추이는 추정으로 채우지 않는다(아래 차트 주석 참조).
  const todayEstimate = today && !today.hasLogs ? readEstimatedDay(today.estimated) : null;
  const todayEstimateLine = todayEstimate ? estimateBasisLine(todayEstimate.basis, todayEstimate.dateKst) : null;
  const todayAvgLabel = today && today.hasLogs && today.avgCongestion
    ? fmtPct(today.avgCongestion.value)
    : todayEstimate?.avgCongestion
      ? `${fmtPct(todayEstimate.avgCongestion.value)} (추정)`
      : (todayError ? null : '수집 중');
  const todayAnomalyLabel = today && today.hasLogs && today.anomalyCount !== null
    ? `${today.anomalyCount}건`
    : todayEstimate && typeof todayEstimate.anomalyCount === 'number'
      ? `${todayEstimate.anomalyCount.toLocaleString('ko-KR')}구간 (추정)`
      : (todayError ? null : '수집 중');

  const freshnessLabel = freshnessError
    ? null
    : freshness
      ? (freshness.lastTourapiSync
        ? `ⓒ한국관광공사 관광정보 · ${formatRelativeKo(freshness.lastTourapiSync)} 동기화 (${new Date(freshness.lastTourapiSync).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })})`
        : 'ⓒ한국관광공사 동기화 확인 중')
      : undefined; // undefined = 아직 로딩 중

  return (
    <div className="flex flex-col lg:flex-row h-screen bg-hanok text-hanok-ink font-sans overflow-hidden print:h-auto print:overflow-visible print:bg-white">
      {/* Tailwind 유틸리티로 표현 불가능한 인쇄 규칙만 별도 지정한다(@page·print-color-adjust·recharts SVG 폭). */}
      <style>{`
        @page { size: A4; margin: 14mm; }
        @media print {
          /* 브라우저는 인쇄 시 배경색을 기본적으로 생략한다. 이 리포트는 '미관측 구간' 음영처럼
             배경이 곧 의미인 요소가 있어(빠지면 데이터 없는 구간과 빈 여백이 구분되지 않는다)
             종이 영역에 한해 강제 출력한다. */
          .report-paper, .report-paper * { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
          /* recharts 래퍼 폭은 CSS 로 건드리지 않는다. ResponsiveContainer 가 인쇄 레이아웃 전환 시
             ResizeObserver 로 스스로 다시 측정해 A4 폭에 맞춘다(실제 PDF 출력으로 확인).
             width/height 를 !important 로 덮으면 오히려 0×0 중간 래퍼와 얽혀 차트가 통째로 사라진다. */
        }
      `}</style>

      {/* 사이드바 — 인쇄 시 숨김 */}
      <div className="print:hidden">
        <AdminSidebar />
      </div>

      <main className="flex-1 flex flex-col h-full overflow-hidden print:h-auto print:overflow-visible">
        {/* 상단 컨트롤바 — 인쇄 시 숨김 */}
        <header className="print:hidden lg:h-20 bg-hanok-panel border-b border-hanok-line flex flex-wrap lg:flex-nowrap items-center justify-between gap-2 lg:gap-0 px-4 py-3 lg:px-8 lg:py-0 flex-shrink-0">
          <div className="flex items-center gap-3">
            <BarChart3 className="text-gold-deep" size={22} />
            <h2 className="text-xl font-bold text-hanok-ink">분산정책 성과 리포트</h2>
            <AdminDemoChip />
          </div>
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gold/10 border border-gold/30 text-gold-deep text-sm font-bold">
                <Calendar size={14} /> 최근 30일
              </span>
            </div>
            <button
              type="button"
              // 데모(예시 화면)는 인쇄본·PDF 를 만들지 않는다 — 머리글의 '예시 화면' 칩은 인쇄에서 빠져 종이에 표시가 남지 않는다.
              onClick={() => (demo ? demoToast() : window.print())}
              className="flex items-center gap-2 px-4 py-2 bg-gold hover:bg-gold-deep text-hanok font-bold rounded-lg shadow-sm transition-colors text-sm cursor-pointer"
            >
              <Printer size={16} /> 리포트 인쇄 / PDF 저장
            </button>
          </div>
        </header>

        {/* 리포트 본문 — 화면에서도 인쇄물과 동일한 흰 A4 용지로 미리보기한다 */}
        <div className="flex-1 overflow-y-auto print:overflow-visible print:h-auto bg-hanok-line/20 print:bg-white p-3 lg:p-6 print:p-0 flex justify-center">
          {/* self-start 가 없으면 종이가 첫 화면 높이까지만 하얗다.
              이 div 는 세로 스크롤이 걸린 **가로 플렉스 컨테이너**라 교차축이 세로이고,
              기본 align-items: stretch 가 종이의 높이를 '플렉스 라인의 높이 = 스크롤 컨테이너의
              보이는 높이' 로 고정한다. 내용은 그보다 길어서 넘치는데 bg-white 는 고정된 높이만
              칠하므로, 접힘 아래(차트 2개·총평·각주)는 종이가 아니라 한옥 다크 배경 위에 놓인다.
              2026-09-08 실측: 종이 페인트 872px vs 내용 1605px — 첫 차트가 y=859 에서 시작해
              거의 전부가 검은 배경 위였다. "그래프가 배경색이랑 비슷해서 안 보인다" 의 정체.
              인쇄는 print:h-auto 로 컨테이너 높이 제약이 사라져 원래부터 멀쩡했다 —
              그래서 PDF 만 확인하면 이 버그가 보이지 않는다.
              min-h-full 은 반대쪽을 막는다: 내용이 짧은 상태(로딩·데이터 없음)에서 종이가
              쪼그라들어 반쪽짜리 카드로 보이지 않게 최소 한 화면은 유지한다. 인쇄에서는
              부모 높이가 auto 라 이 백분율이 풀려 저절로 무효가 된다. */}
          <div className="report-paper self-start min-h-full w-full max-w-[210mm] bg-white text-black shadow-xl print:shadow-none rounded-lg print:rounded-none p-5 lg:p-10 print:p-0 flex flex-col gap-8">

            {/* 표지 헤더 */}
            <section className="break-inside-avoid border-b-2 border-black pb-6">
              <p className="text-xs font-bold tracking-widest text-gray-500 uppercase mb-2">
                NextSpot 관광 분산 정책 · B2G 제출용
              </p>
              <h1 className="text-2xl font-black leading-snug">
                경주 황리단길 관광 분산 정책 성과 리포트
              </h1>
              <div className="mt-5 grid grid-cols-3 gap-6 text-sm">
                <div>
                  <div className="text-gray-500 font-semibold mb-1">생성일</div>
                  <div className="font-bold">{fmtNowKo(generatedAt)}</div>
                </div>
                <div>
                  <div className="text-gray-500 font-semibold mb-1">데이터 기간</div>
                  <div className="font-bold"><ValueOrState loading={loading} error={trendError} value={periodLabel} /></div>
                </div>
                <div>
                  <div className="text-gray-500 font-semibold mb-1 flex items-center gap-1">
                    <Satellite size={13} /> 데이터 신선도
                  </div>
                  <div className="font-bold">
                    <ValueOrState loading={loading} error={freshnessError} value={freshnessLabel === undefined ? null : freshnessLabel} />
                  </div>
                </div>
              </div>
            </section>

            {/* KPI 요약 표 */}
            <section className="break-inside-avoid">
              <h2 className="text-base font-bold mb-3 flex items-center gap-2">
                <BarChart3 size={16} /> 기간 내(30일) KPI 요약
              </h2>
              <table className="w-full text-sm border-collapse">
                <tbody>
                  <tr className="border-b border-gray-200">
                    <td className="py-2 pr-4 text-gray-600 w-1/2">평균 혼잡도 (현장 관측 · 표본 가중평균)</td>
                    <td className="py-2 font-bold">
                      <ValueOrState loading={loading} error={trendError} value={kpi ? fmtPct(kpi.avgCongestion) : null} />
                    </td>
                  </tr>
                  <tr className="border-b border-gray-200">
                    <td className="py-2 pr-4 text-gray-600">기간 내 최고 일평균 혼잡도 (현장 관측)</td>
                    <td className="py-2 font-bold">
                      <ValueOrState loading={loading} error={trendError} value={kpi ? fmtPct(kpi.maxCongestion) : null} />
                    </td>
                  </tr>
                  <tr className="border-b border-gray-200">
                    <td className="py-2 pr-4 text-gray-600">현장 관측 표본일수</td>
                    <td className="py-2 font-bold">
                      <ValueOrState
                        loading={loading}
                        error={trendError}
                        value={kpi ? `${kpi.sampleDays}일 / ${kpi.totalDays}일 (${fmtPct(kpi.sampleDays / kpi.totalDays, 0)})` : null}
                      />
                    </td>
                  </tr>
                  <tr className="border-b border-gray-200">
                    <td className="py-2 pr-4 text-gray-600">AI 추천 노출 건수</td>
                    <td className="py-2 font-bold">
                      <ValueOrState loading={loading} error={trendError} value={kpi ? `${kpi.recTotal.toLocaleString()}건` : null} />
                    </td>
                  </tr>
                  {/* 수락률의 표본 — 결정(수락 + 거절). 옛 서버는 결정을 모른다(노출 기준으로 계산됐다고 적는다). */}
                  <tr className="border-b border-gray-200">
                    <td className="py-2 pr-4 text-gray-600">AI 추천 결정 건수 (수락 + 거절)</td>
                    <td className="py-2 font-bold">
                      <ValueOrState
                        loading={loading}
                        error={trendError}
                        value={kpi
                          ? kpi.acceptance.basis === 'decisions'
                            ? `${kpi.acceptance.total.toLocaleString()}건 (수락 ${kpi.acceptance.accepted.toLocaleString()} · 거절 ${(kpi.acceptance.rejected ?? 0).toLocaleString()})`
                            : `결정 기준 집계 없음 — 노출 ${kpi.acceptance.total.toLocaleString()}건 중 수락 ${kpi.acceptance.accepted.toLocaleString()}건`
                          : null}
                      />
                    </td>
                  </tr>
                  <tr className="border-b border-gray-200">
                    <td className="py-2 pr-4 text-gray-600">
                      AI 추천 수락률 ({kpi?.acceptance.basis === 'shown' ? '수락 ÷ 노출' : '수락 ÷ 결정'} · {MIN_RATE_SAMPLES}건부터)
                    </td>
                    <td className="py-2 font-bold">
                      <ValueOrState
                        loading={loading}
                        error={trendError}
                        value={kpi
                          ? kpi.acceptance.rate !== null && hasEnoughSamples(kpi.acceptance.total)
                            ? fmtPct(kpi.acceptance.rate)
                            : insufficientSampleLabel(kpi.acceptance.total)
                          : null}
                      />
                    </td>
                  </tr>
                </tbody>
              </table>
            </section>

            {/* 오늘 현황(참고) — 30일 KPI와 기간이 다르므로 별도 박스로 명확히 분리 표기 */}
            <section className="break-inside-avoid bg-gray-50 border border-gray-200 rounded-md p-4">
              <h3 className="text-sm font-bold mb-2 flex items-center gap-1.5">
                <Clock size={14} /> 참고: 오늘(생성일) 관제 현황 스냅샷
              </h3>
              <p className="text-xs text-gray-500 mb-3">
                아래 두 값은 위 30일 KPI와 별개로, 실시간 관제 대시보드와 동일 산식으로 계산한 &apos;오늘 하루&apos; 기준 값입니다.
              </p>
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <div className="text-gray-500 mb-1">오늘 평균 혼잡도</div>
                  <div className="font-bold">
                    <ValueOrState loading={loading} error={todayError} value={todayAvgLabel} />
                  </div>
                </div>
                <div>
                  <div className="text-gray-500 mb-1">오늘 이상 혼잡 발생</div>
                  <div className="font-bold">
                    <ValueOrState loading={loading} error={todayError} value={todayAnomalyLabel} />
                  </div>
                </div>
              </div>
              {/* 추정을 적었다면 근거와 단위를 같은 박스 안에 — 인쇄물은 툴팁이 없다. */}
              {todayEstimateLine && (
                <p className="mt-3 text-xs text-gray-600 border-t border-dashed border-gray-300 pt-2 leading-relaxed">
                  (추정) 같은 기간을 공영주차 실측(경주 ITS)과 관광 통계로 산출한 추정 지표입니다 —
                  {' '}{todayEstimateLine}. 이상 혼잡은 혼잡도 90% 이상으로 추정된 (대표 관광지 × 10분) 구간 수입니다.
                </p>
              )}
            </section>

            {/* 30일 추이 차트 2개 — 화면과 인쇄(PDF)에서 모두 읽히도록 설계한 리포트 전용 구성.
                계열 구분은 색 + 선 패턴 2중이고, 툴팁이 없는 인쇄에서도 값을 읽을 수 있게
                평균선·최고점 라벨·하단 요약 캡션을 함께 낸다.

                혼잡 추이는 실측 표본일이 **문턱(3일, lib/adminTrendThreshold) 미만일 때** 추정 계열로 채운다(서버 일괄 경로:
                GET /admin/reports/estimated). 문턱을 넘으면 추정은 아예 만들지 않는다 —
                절반은 실측·절반은 추정인 한 줄은 그 선이 무엇인지 아무도 말할 수 없기 때문이다.
                차트·총평·'참고: 30일 추정 요약' 이 같은 문턱을 쓴다(실측 1~2일에 총평은 추정, 차트는 실측 점 한두 개이던 어긋남 — I73).
                추정 계열은 색·선 패턴·범례·캡션이 전부 다르고 근거 문장을 달고 나간다. */}
            <TrendLineChart
              title="30일 일평균 혼잡도 추이"
              seriesName="일평균 혼잡도(현장 관측)"
              data={chartRows}
              dataKey="avgCongestion"
              color={CHART_COLOR.congestion}
              dash={SERIES_DASH.congestion}
              loading={loading}
              error={trendError}
              emptyMessage="혼잡 추이를 수집 중입니다."
              estimate={estimateForChart ? {
                rows: estimateChartRows,
                seriesName: '일평균 혼잡도(추정)',
                basisLine: estimatedSeriesBasisLine(estimateForChart),
                methodNote: estimatedSeriesMethodNote(estimateForChart),
              } : null}
              unavailableNote={estimateNote}
            />
            <TrendLineChart
              title="30일 AI 추천 수락률 추이"
              seriesName="추천 수락률(결정 기준)"
              data={chartRows}
              dataKey="acceptShare"
              color={CHART_COLOR.accept}
              dash={SERIES_DASH.accept}
              loading={loading}
              error={trendError}
              emptyMessage={`결정이 ${MIN_RATE_SAMPLES}건 이상인 날이 없습니다.`}
              observedLabel={`결정 ${MIN_RATE_SAMPLES}건 이상`}
            />

            {/* 참고: 30일 **추정** 요약 — 실측 표본일이 문턱(3일) 미만일 때만 낸다.
                위 KPI 표(실측)와 절대 섞지 않으려고 별도 상자·별도 제목·(추정) 표기를 쓴다.
                인원 수 칸이 없는 이유를 여기서 말한다 — 추정치에는 인원 수가 없고, 0 으로
                채우면 없는 관측을 만들어 내는 것이다. */}
            {!loading && estimateForChart && estimateSummary && (
              <section className="break-inside-avoid border border-dashed border-gray-400 bg-gray-50 rounded-md p-4">
                <h3 className="text-sm font-bold mb-1 flex items-center gap-2">
                  <Info size={14} />
                  참고: 기간 내(30일) {ESTIMATE_BADGE} 요약
                </h3>
                <p className="text-xs text-gray-600 mb-3">
                  같은 기간을 공영주차 실측(경주 ITS)과 관광 통계로 산출한 추정 지표입니다.
                </p>
                <table className="w-full text-sm border-collapse">
                  <tbody>
                    <tr className="border-b border-gray-200">
                      <td className="py-2 pr-4 text-gray-600 w-1/2">평균 혼잡도 (추정, 표본 가중평균)</td>
                      <td className="py-2 font-bold">{fmtPct(estimateSummary.avgCongestion)} (추정)</td>
                    </tr>
                    <tr className="border-b border-gray-200">
                      <td className="py-2 pr-4 text-gray-600">기간 내 최고 일평균 (추정)</td>
                      <td className="py-2 font-bold">
                        {fmtPct(estimateSummary.maxCongestion)} (추정)
                        {estimateSummary.maxDate && ` · ${fmtIsoDateKo(estimateSummary.maxDate)}`}
                      </td>
                    </tr>
                    <tr className="border-b border-gray-200">
                      <td className="py-2 pr-4 text-gray-600">추정 산출일수</td>
                      <td className="py-2 font-bold">
                        {estimateSummary.observedDays}일 / {estimateSummary.totalDays}일
                      </td>
                    </tr>
                  </tbody>
                </table>
                <p className="mt-2 text-xs text-gray-600 leading-relaxed">{ESTIMATE_NO_HEADCOUNT_NOTE}</p>
                <p className="mt-1 text-xs text-gray-600 leading-relaxed">
                  근거: {estimatedSeriesBasisLine(estimateForChart)}<br />
                  {estimatedSeriesMethodNote(estimateForChart)}
                </p>
              </section>
            )}

            {/* 수치 요약 문단 — 숫자와 표본 수만(평가하는 말 없음). */}
            <section className="break-inside-avoid">
              <h2 className="text-base font-bold mb-2">수치 요약</h2>
              <p className="text-sm leading-relaxed bg-gray-50 border border-gray-200 rounded-md p-4">
                {loading ? '불러오는 중…' : narrative}
              </p>
            </section>

            {/* 하단 각주 */}
            <section className="break-inside-avoid mt-auto pt-6 border-t border-gray-300 text-[11px] text-gray-500 leading-relaxed">
              <p>
                본 리포트는 NextSpot 로그 자동 집계로 생성되었습니다({fmtNowKo(generatedAt)}).
                혼잡도는 현장 관측(손님 제보·좌석 방송 등)만 집계하며 관리자 입력·모의·시드·주차 파생 추정은 넣지 않습니다.
                추천 수락률은 수락 ÷ (수락 + 거절)이고 내부 계정(관리자·개발자)은 제외합니다. 추정치는 실측과 구분해 별도 표기합니다.
              </p>
            </section>

          </div>
        </div>
      </main>
    </div>
  );
}

// 30일 추이 라인 차트 1개 — 의회·평가 제출용 인쇄물이 최종 산출물이라, 화면 전용 어포던스(툴팁)에
// 값 읽기를 의존하지 않는다. 인쇄에서 살아남는 것만으로 차트를 읽을 수 있게 구성한다:
//   ① 범례·축 제목·눈금을 muk(15.4:1)/muk-soft(6.4:1)로 명시  ② 평균 기준선(값은 범례) + 최고점 값 라벨
//   ③ 미관측 구간 음영                                        ④ 차트 아래 숫자 요약 캡션
// 계열 구분은 색 + 선 패턴 2중(흑백 인쇄 대비). 표본이 전무하면 축을 그리지 않고 '데이터 없음'
// 패널로 대체한다 — 빈 좌표축만 남으면 '전 구간 0%' 로 읽히기 때문이다.
function TrendLineChart({
  title, seriesName, data, dataKey, color, dash, loading, error, emptyMessage,
  estimate = null, unavailableNote = null, observedLabel = '관측',
}: {
  title: string;
  seriesName: string;
  data: ChartRow[];
  dataKey: 'avgCongestion' | 'acceptShare';
  color: string;
  dash?: string;
  loading: boolean;
  error: boolean;
  emptyMessage: string;
  /** 요약 캡션에서 값이 있는 날을 무엇이라 부를지 — 수락률은 '결정 5건 이상'(그보다 적은 날은 비운다). */
  observedLabel?: string;
  /** 실측 표본일이 문턱(3일) 미만일 때 그릴 **추정** 계열(부모가 hasMeasuredTrend 로 정한다). null 이면 실측 계열이나 '데이터 없음' 패널이다. */
  estimate?: { rows: ChartRow[]; seriesName: string; basisLine: string; methodNote: string } | null;
  /** 추정도 못 그린 이유(있으면 빈 패널 안에 덧붙인다 — 말하지 않으면 '고장' 으로 읽힌다). */
  unavailableNote?: string | null;
}) {
  // 결측 판정은 lib/adminSeriesGaps.ts 한 곳에서만 한다 — 대시보드 차트와 같은 판정을 써야
  // 같은 데이터가 두 화면에서 다른 이야기를 하지 않는다(그 파일 머리말 참조).
  const measured = summarizeSeries(data, (row) => row[dataKey]);
  // **실측이 이긴다** — 단 실측 관측일이 문턱(3일, 대시보드·총평과 같은 hasMeasuredTrend)을 넘었을 때.
  // 한두 날은 추이가 아니다(심사위원의 좌석 방송 한 번으로도 생긴다). 그때도 '0일일 때만' 으로 따로 판정하면
  // 총평은 추정을 말하는데 차트는 '실측' 점 한두 개를 그렸다(I73). 한 선 안에 두 출처를 섞지는 않는다.
  const showEstimate = !loading && !error && estimate !== null && !hasMeasuredTrend(measured.observed);
  const activeData = showEstimate ? estimate.rows : data;
  const activeName = showEstimate ? estimate.seriesName : seriesName;
  const activeColor = showEstimate ? CHART_COLOR.estimate : color;
  const activeDash = showEstimate ? SERIES_DASH.estimate : dash;
  const stats = showEstimate ? summarizeSeries(estimate.rows, (row) => row[dataKey]) : measured;
  const hasData = !loading && !error && stats.observed > 0;
  const formatPercent = (value: unknown) => `${(Number(value) * 100).toFixed(1)}%`;
  // 음영 라벨은 가장 긴 구간 하나에만 붙인다(짧은 구간까지 붙이면 글자가 겹친다).
  const labeledSpan = longestGap(stats.gaps);
  const gapNote = formatGapNote(stats.missingDays);

  return (
    <section className="report-chart break-inside-avoid">
      {/* 제목 + 범례를 한 줄에 — 범례 스와치가 실제 선 두께·패턴·마커를 그대로 재현하므로
          차트를 보지 않고도 어떤 선이 무엇인지 알 수 있다. 평균값을 차트 안(ReferenceLine Label)이
          아니라 여기 두는 이유: 관측일이 오른쪽 끝까지 이어지면 라벨이 추이선 위에 겹쳐 읽히지 않는다. */}
      <div className="flex items-baseline justify-between gap-x-4 gap-y-1 mb-2 flex-wrap">
        <h3 className="text-sm font-bold flex items-center gap-2">
          {title}
          {/* 배지는 제목 옆에 — 잘라 붙인 스크린샷 한 장에도 '추정' 이 함께 따라가야 한다. */}
          {showEstimate && (
            <span className="px-1.5 py-0.5 rounded border border-dashed border-gray-500 text-[10px] font-bold text-gray-700 bg-white">
              {ESTIMATE_BADGE}
            </span>
          )}
        </h3>
        <div className="flex items-center gap-3 flex-wrap">
          <span className="flex items-center gap-1.5 text-xs font-semibold text-muk">
            <svg width="34" height="10" aria-hidden="true" className="flex-shrink-0">
              <line x1="1" y1="5" x2="33" y2="5" stroke={activeColor} strokeWidth="2.75" strokeDasharray={activeDash} />
              <circle cx="17" cy="5" r="3.2" fill={activeColor} stroke="#ffffff" strokeWidth="1.4" />
            </svg>
            {activeName}
          </span>
          {hasData && stats.avg !== null && (
            <span className="flex items-center gap-1.5 text-xs font-semibold text-muk">
              <svg width="34" height="10" aria-hidden="true" className="flex-shrink-0">
                <line x1="1" y1="5" x2="33" y2="5" stroke={CHART_COLOR.inkSoft} strokeWidth="1.25" strokeDasharray="2 3" />
              </svg>
              관측 평균 {fmtPct(stats.avg)}
            </span>
          )}
        </div>
      </div>

      {/* 배경을 상속에 맡기지 않고 차트 칸이 직접 흰 종이를 깐다 — 위 CHART_COLOR 의 대비 수치
          (terracotta 4.54:1 / jade 4.89:1)가 '#ffffff 위' 라는 전제로 계산돼 있기 때문이다.
          조상 어딘가의 레이아웃이 다시 어긋나도 차트만은 약속한 배경 위에 그려진다. */}
      <div className="h-[248px] w-full border border-gray-300 rounded-md p-2 bg-white">
        {loading ? (
          <div className="h-full flex items-center justify-center text-sm text-muk-soft">불러오는 중…</div>
        ) : hasData ? (
          <ResponsiveContainer width="100%" height="100%">
            {/* 위 여백 24 — 최고점/평균선 값 라벨이 100% 근처에 놓여도 잘리지 않을 만큼 */}
            <LineChart data={activeData} margin={{ top: 24, right: 20, bottom: 22, left: 4 }}>
              {/* 격자는 데이터보다 항상 약하게(1.36:1) — 이전 gray-200 과 밝기는 비슷하되 한지 웜톤 */}
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={CHART_COLOR.grid} />

              {/* 미관측 구간 음영 — '선이 없다 = 0' 오독 방지. 인쇄에서도 나오도록 print-color-adjust:exact */}
              {stats.gaps.map((s) => (
                <ReferenceArea
                  key={`void-${s.from}`}
                  x1={s.from}
                  x2={s.to}
                  fill={CHART_COLOR.voidFill}
                  fillOpacity={1}
                  stroke={CHART_COLOR.grid}
                  ifOverflow="extendDomain"
                >
                  {labeledSpan && labeledSpan.from === s.from && (
                    <Label
                      value={formatGapLabel(s)}
                      position="insideBottom"
                      offset={10}
                      fill={CHART_COLOR.inkSoft}
                      fontSize={11}
                      fontWeight={600}
                    />
                  )}
                </ReferenceArea>
              ))}

              <XAxis
                dataKey="date"
                axisLine={{ stroke: CHART_COLOR.inkSoft }}
                tickLine={{ stroke: CHART_COLOR.inkSoft }}
                tick={{ fill: CHART_COLOR.ink, fontSize: 11 }}
                tickMargin={6}
                interval="preserveStartEnd"
                minTickGap={14}
                padding={{ left: 8, right: 8 }}
              >
                <Label value="날짜 (월/일, KST)" position="insideBottom" offset={-16} fill={CHART_COLOR.inkSoft} fontSize={11} />
              </XAxis>
              <YAxis
                axisLine={{ stroke: CHART_COLOR.inkSoft }}
                tickLine={{ stroke: CHART_COLOR.inkSoft }}
                tick={{ fill: CHART_COLOR.ink, fontSize: 11 }}
                domain={[0, 1]}
                ticks={[0, 0.25, 0.5, 0.75, 1]}
                tickFormatter={(v) => `${Math.round(v * 100)}%`}
                width={58}
              >
                {/* 눈금 글자('100%')와 겹치지 않도록 축 폭을 넓히고 제목을 축 바깥쪽 끝에 붙인다 */}
                <Label value="비율 (%)" angle={-90} position="insideLeft" offset={0} fill={CHART_COLOR.inkSoft} fontSize={11} />
              </YAxis>

              {/* 기간 평균 기준선 — 값은 위 범례가 말한다(여기 라벨을 두면 추이선과 겹친다). */}
              {stats.avg !== null && (
                <ReferenceLine y={stats.avg} stroke={CHART_COLOR.inkSoft} strokeDasharray="2 3" strokeWidth={1.25} />
              )}

              <Tooltip
                formatter={formatPercent}
                labelFormatter={(l) => `${l} (KST)`}
                contentStyle={{
                  fontSize: 12, borderRadius: 6,
                  border: `1px solid ${CHART_COLOR.grid}`, color: CHART_COLOR.ink,
                }}
              />

              {/* connectNulls 제거 — 미관측 구간을 직선으로 이으면 없는 관측을 있는 것처럼 그린다.
                  선은 끊고, 끊긴 이유는 위 음영과 아래 캡션이 말한다(정직성 원칙). */}
              <Line
                name={activeName}
                type="monotone"
                dataKey={dataKey}
                stroke={activeColor}
                strokeWidth={2.75}
                strokeDasharray={activeDash}
                dot={{ r: 3.2, fill: activeColor, stroke: '#ffffff', strokeWidth: 1.4 }}
                activeDot={{ r: 6 }}
                connectNulls={false}
                isAnimationActive={false}
              />

              {/* 기간 내 최고점만 값 라벨 — 30개 전부 붙이면 겹쳐서 오히려 안 읽힌다. */}
              {stats.max && (
                <ReferenceDot
                  x={stats.max.date}
                  y={stats.max.value}
                  r={4.5}
                  fill={activeColor}
                  stroke="#ffffff"
                  strokeWidth={1.6}
                  ifOverflow="extendDomain"
                >
                  <Label
                    value={`최고 ${fmtPct(stats.max.value)}`}
                    position="top"
                    offset={8}
                    fill={CHART_COLOR.ink}
                    fontSize={11}
                    fontWeight={700}
                  />
                </ReferenceDot>
              )}
            </LineChart>
          </ResponsiveContainer>
        ) : (
          // 빈 상태는 좌표축 없이 낸다 — 축만 남기면 '전 구간 0%' 로 읽히기 때문.
          <div className="h-full flex flex-col items-center justify-center gap-1 text-center px-6 bg-hanji-deep rounded-sm">
            <p className="text-sm font-bold text-muk">{error ? '추이를 갱신하는 중입니다' : '수집 중'}</p>
            <p className="text-xs text-muk-soft">
              {error ? '잠시 후 자동으로 다시 불러옵니다.' : emptyMessage}
            </p>
            {/* 추정 추이의 상태도 같은 자리에서 말한다 — 비워 두면 '추정 모드가 사라졌다' 로 읽힌다. */}
            {!error && unavailableNote && (
              <p className="text-xs text-muk-soft max-w-prose">{unavailableNote}</p>
            )}
          </div>
        )}
      </div>

      {/* 인쇄에서 살아남는 숫자 요약 — 툴팁 없이도 이 한 줄로 차트를 읽을 수 있게 한다.
          추정을 그렸다면 근거(출처·관측 기간·표본 간격·반경)를 같은 자리에 낸다 — 인쇄물에는
          툴팁도 배너도 없고, 이 줄이 그 숫자가 무엇인지 말하는 유일한 자리다. */}
      <p className="mt-1.5 text-[11px] text-muk-soft leading-relaxed flex gap-1.5">
        <Info size={12} className="flex-shrink-0 mt-0.5" aria-hidden="true" />
        <span>
          {showEstimate && (
            <>
              <span className="font-bold text-muk">{ESTIMATE_BADGE}</span> — {estimate.basisLine}
              <br />
              {estimate.methodNote}
              <br />
            </>
          )}
          {hasData ? (
            <>
              {showEstimate ? '추정 산출' : observedLabel} {stats.observed}일 / {stats.total}일 · 평균 {fmtPct(stats.avg)}
              {stats.max && ` · 최고 ${fmtPct(stats.max.value)} (${stats.max.date})`}
              {stats.min && ` · 최저 ${fmtPct(stats.min.value)} (${stats.min.date})`}
              {gapNote && ` · ${gapNote}`}
            </>
          ) : (
            <>집계 구간 0일 / {stats.total}일 · 수집이 진행되면 추이선이 표시됩니다.</>
          )}
        </span>
      </p>
    </section>
  );
}
