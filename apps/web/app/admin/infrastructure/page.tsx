'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import {
  Building2, Search, Bell, Utensils, MapPin,
  ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, ChevronDown, ChevronUp,
  AlertTriangle, Users, Clock, Activity, Coffee,
  SlidersHorizontal, X, Inbox
} from 'lucide-react';
import { AdminSidebar } from '@/components/AdminSidebar';
import dynamic from 'next/dynamic';
import type { ChartDataPoint } from '@/components/admin/CongestionTrendChart';
import { createPublicClient } from '@/lib/supabase';
import { adminApi } from '@/lib/admin-api';
import { errorMessage } from '@/lib/errors';
import {
  chunk,
  facilityCongestionFrom,
  facilityStatusKey,
  facilityStatusLabel,
  observedLevel,
  staleObservationLine,
  type FacilityCongestion,
} from '@/lib/adminMetricState';
import { getCongestionEstimates } from '@/lib/api-client';
import { logSearchTyping } from '@/lib/actionLog';
import { parseCongestionEstimate } from '@/lib/congestionEstimate';
import { ttlPromiseCache } from '@/lib/ttlPromiseCache';
import { HEATMAP_GRADE_CLASS } from '@/lib/adminHeatmapScale';
import { useBusyThreshold } from '@/components/shell/PublicSettingsProvider';
import { countLabel, emptyOrFailedText, type LoadStatus } from '@/lib/adminLoadState';
import {
  demandPressure,
  demandPressureBasis,
  parseCategoryShares,
  toCategoryCode,
  type CategoryCode,
  type CategoryShares,
} from '@/lib/demandPressure';
import { toast } from 'sonner';
import { MerchantPhotoReview } from '@/components/admin/MerchantPhotoReview';
import { AdminDemoChip } from '@/components/admin/AdminDemoChip';
import { useDemoToast } from '@/components/DemoBadge';
import { useAdminDemo } from '@/lib/adminDemo';
import { usePolling } from '@/lib/usePolling';
import {
  DEMO_CATEGORY_SHARES,
  DEMO_INFRASTRUCTURES,
  DEMO_INGEST_REQUESTS,
  demoChartData,
} from '@/lib/demo/adminInfrastructure';

// --- Types ---
interface Infrastructure {
  id: string;
  name: string;
  type: '음식점' | '카페' | '관광지' | '문화시설';
  // 업종 코드 원문(facilities.type). 한글 라벨은 표시용이고, 온보딩 선호 비율은 이 코드로 찾는다.
  // 라벨에서 코드를 되짚으면 알 수 없는 type 이 '관광지' 로 떨어진 뒤 attraction 선호가
  // 그 시설의 근거로 붙는다 — 없는 사실이 된다. 그래서 코드를 따로 들고 다닌다(모르면 null).
  typeCode: CategoryCode | null;
  // 최신 혼잡 상태. '관측 없음'(none)과 '조회 실패'(unavailable)를 level=0 으로 뭉개지 않는다 —
  // 예전 코드는 둘 다 0.0 으로 만들어 '한산' 으로 그렸고, 그건 없는 사실을 만들어내는 것이었다.
  congestion: FacilityCongestion;
  capacity: string;
}

// facilities 에서 화면이 실제로 쓰는 컬럼만 고른다. select('*') 는 features(파이프라인 출처 기록)까지
// 1,600행 분량으로 끌고 와 브라우저·Supabase 양쪽에 불필요한 부하를 준다.
const FACILITY_COLUMNS = 'id, name, type, capacity';
// PostgREST 는 단일 응답 행수를 기본 1000 으로 캡한다. 실측 시설 수가 1,664 라
// select 한 번으로는 664곳이 **조용히** 누락된다(2026-09-06 프로덕션 확인).
const FACILITY_PAGE_SIZE = 1000;
// 무한 루프 방지 상한(= 20,000곳). 도달하면 페이지네이션이 잘못된 것이므로 멈춘다.
const MAX_FACILITY_PAGES = 20;
// latest_congestion_for_facilities 는 시설당 최대 1행을 돌려주므로 500개씩 끊으면 캡에 걸리지 않는다.
const CONGESTION_CHUNK_SIZE = 500;

// latest_congestion_for_facilities RPC 반환 행(snake_case 그대로).
interface LatestCongestionRow {
  facility_id: string;
  congestion_level: number | null;
  current_count: number | null;
  timestamp: string;
  source: string | null;
  evidence_tier: string | null;
}

// 이상(anomaly) 알림 임계치 — 최신 혼잡도가 이 값 이상이면 관리자 알림 대상(포화 위험).
const ANOMALY_THRESHOLD = 0.9;

const CongestionTrendChart = dynamic(
  () => import('@/components/admin/CongestionTrendChart').then((m) => m.CongestionTrendChart),
  { ssr: false },
);

// 실시간 키워드 게이트웨이(2위 기획) 승인 큐 — GET /api/v1/search/ingest-requests(status=pending) 행.
// snake_case 그대로 사용(adminApi 는 admin-api.ts 도크대로 camelCase 변환을 하지 않는다).
interface IngestRequest {
  id: string;
  contentid: string;
  name: string | null;
  content_type_id: number | null;
  status: string;
  created_at: string;
}

/** 추정 피드 결과를 나눠 쓰는 시간 — 서버(/congestion/estimates) 캐시와 같은 5분. */
const ESTIMATES_TTL_MS = 5 * 60_000;

/** 시설 id → 추정 혼잡도(0..1). 조회 실패는 거부로 넘긴다(캐시가 담아 두지 않게 — 호출부가 빈 맵으로 바꾼다). */
async function fetchEstimateLevels(): Promise<Map<string, number>> {
  const res = await getCongestionEstimates({ timeoutMs: 8000 });
  const out = new Map<string, number>();
  const now = new Date();
  for (const [id, raw] of Object.entries(res?.estimates ?? {})) {
    const est = parseCongestionEstimate(raw, now);
    if (est) out.set(String(id), est.level);
  }
  return out;
}

export default function InfrastructurePage() {
  // 관제 데모(?demo=1): 고정값으로 그리고 백엔드·Supabase 를 부르지 않는다. 쓰기 버튼은 토스트만 띄운다.
  const demo = useAdminDemo();
  const demoToast = useDemoToast();
  const [facilities, setFacilities] = useState<Infrastructure[]>([]);
  const [selectedInfra, setSelectedInfra] = useState<Infrastructure | null>(null);
  const [chartData, setChartData] = useState<ChartDataPoint[]>([]);
  const [chartError, setChartError] = useState<string | null>(null); // 추이 조회 실패 ≠ 오늘 기록 없음
  const [chartRetry, setChartRetry] = useState(0);
  const [activeFilter, setActiveFilter] = useState(demo ? '관광지' : '음식점');
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;
  const [loading, setLoading] = useState(true);
  // 시설 목록 조회 실패와 최신 혼잡도 조회 실패는 서로 다른 사실이라 따로 보관한다.
  // (목록은 왔는데 혼잡만 못 가져온 경우, 목록은 그대로 쓰고 혼잡 칸만 '조회 실패' 로 그린다.)
  const [error, setError] = useState<string | null>(null);
  const [congestionError, setCongestionError] = useState<string | null>(null);
  // 검색(클라이언트 필터)·알림 드롭다운·Override 모달 UI 상태
  const [searchQuery, setSearchQuery] = useState('');
  const [notifOpen, setNotifOpen] = useState(false);
  const [overrideOpen, setOverrideOpen] = useState(false);
  const [overrideLevel, setOverrideLevel] = useState(50); // 0~100(%) 슬라이더 값
  const [overrideSubmitting, setOverrideSubmitting] = useState(false);

  // 적재 요청 대기(실시간 키워드 게이트웨이 승인 큐) — 접이식 섹션 상태.
  const [ingestRequests, setIngestRequests] = useState<IngestRequest[]>([]);
  const [ingestRequestsOpen, setIngestRequestsOpen] = useState(true);
  // 승인 큐 조회도 실패와 '대기 0건' 을 가른다. 이 화면의 다른 지표들과 같은 원칙이다 —
  // 승인 대기가 쌓여 있는데 배지가 '0' 이면 관리자는 이 섹션을 열어 보지 않는다.
  const [ingestStatus, setIngestStatus] = useState<LoadStatus>('loading');
  const [approvingIngestId, setApprovingIngestId] = useState<string | null>(null);

  // 업종별 온보딩 선호 비율(GET /api/v1/preference-stats/categories) — 수요 압력 카드의 두 번째 항.
  // null 은 '아직 못 받음/조회 실패' 다. 그 상태에서는 카드를 그리지 않는다(0% 로 채우지 않는다).
  const [categoryShares, setCategoryShares] = useState<CategoryShares | null>(null);

  const supabase = createPublicClient();

  // 관광객 지도와 같은 추정 피드(/congestion/estimates, 공개 · 서버 5분 캐시)를 시설 목록 조회와 함께 쓴다.
  // 현장 관측이 없거나 오래된 시설은 이 추정을 '· 추정' 라벨과 함께 보인다(I72). 받은 결과는 서버 캐시와 같은 5분만
  // 나눠 쓰고(조용한 목록 갱신이 새 관측에 옛 추정을 짝짓지 않게), 실패는 담아 두지 않아 다음 갱신이 다시 묻는다.
  // 실패한 회차는 조용히 빈 맵 — 그 회차만 예전처럼 관측만으로 그린다.
  const [estimateLevels] = useState(() => ttlPromiseCache(fetchEstimateLevels, ESTIMATES_TTL_MS));
  const loadEstimates = useCallback(
    (): Promise<Map<string, number>> =>
      estimateLevels().catch((err) => {
        console.warn('혼잡 추정 피드 로드 실패(관측만으로 표시):', err);
        return new Map<string, number>();
      }),
    [estimateLevels],
  );

  const fetchIngestRequests = useCallback(async () => {
    if (demo) {
      setIngestRequests([...DEMO_INGEST_REQUESTS]);
      setIngestStatus('ok');
      return;
    }
    setIngestStatus('loading');
    try {
      const data = await adminApi.get('/api/v1/search/ingest-requests?status=pending');
      setIngestRequests(Array.isArray(data) ? data : []);
      setIngestStatus('ok');
    } catch (err) {
      // 라우터 미배선/마이그레이션 미적용 환경도 이 경로로 떨어진다. 예전에는 그걸 이유로
      // 대기 0건과 똑같이 숨겼는데, 그러면 배선이 정상인 운영 환경의 조회 실패까지 같이
      // '대기 0건' 이 된다 — 승인 대기가 남아 있어도 아무도 모른다.
      // 원인 상세는 콘솔에만 남긴다 — 화면에는 다음 행동(다시 시도)만 적는다.
      console.warn('적재 요청 목록 로드 실패:', err);
      setIngestRequests([]);
      setIngestStatus('failed');
    }
  }, [demo]);

  useEffect(() => {
    fetchIngestRequests();
  }, [fetchIngestRequests]);

  // 온보딩 선호 비율 — 화면당 1회. 서버가 10분 TTL 캐시를 들고 있어 재조회는 의미가 없고,
  // 이 값은 시설을 바꿔 가며 볼 때 계속 같다(시설별이 아니라 업종별 통계다).
  useEffect(() => {
    if (demo) {
      setCategoryShares(DEMO_CATEGORY_SHARES);
      return;
    }
    let alive = true;
    (async () => {
      try {
        const data = await adminApi.get('/api/v1/preference-stats/categories');
        if (alive) setCategoryShares(parseCategoryShares(data));
      } catch (err) {
        // 라우터 미배선(404)·권한·장애 모두 이 경로다. 실패를 '표본 0' 으로 만들지 않고
        // null 로 둔다 — 카드가 통째로 사라질 뿐, 없는 숫자를 그리지는 않는다.
        console.warn('온보딩 선호 비율 로드 실패:', err);
        if (alive) setCategoryShares(null);
      }
    })();
    return () => { alive = false; };
  }, [demo]);

  const approveIngestRequest = async (req: IngestRequest) => {
    if (demo) {
      demoToast();
      return;
    }
    setApprovingIngestId(req.id);
    try {
      const res = await adminApi.post('/api/v1/search/ingest-requests/approve', { id: req.id });
      toast.success('적재 요청 승인 완료', {
        description: res?.already_exists
          ? `'${req.name || req.contentid}'은(는) 이미 있는 장소라 그대로 두었습니다.`
          : `'${req.name || req.contentid}'을(를) 적재했습니다.`,
      });
      setIngestRequests(prev => prev.filter(r => r.id !== req.id));
    } catch (err) {
      console.warn('적재 요청 승인 실패:', err);
      toast.error('잠시 후 다시 시도해 주세요.');
    } finally {
      setApprovingIngestId(null);
    }
  };

  // 시설 목록 전체를 페이지네이션으로 받는다(PostgREST 1000행 캡 회피).
  // order('id') 없이 range 를 쓰면 페이지 경계에서 행이 중복/누락될 수 있으므로 정렬을 고정한다.
  const fetchAllFacilities = useCallback(async () => {
    const rows: { id: string; name: string; type: string; capacity: number }[] = [];
    for (let page = 0; page < MAX_FACILITY_PAGES; page++) {
      const from = page * FACILITY_PAGE_SIZE;
      const { data, error: fError } = await supabase
        .from('facilities')
        .select(FACILITY_COLUMNS)
        .order('id', { ascending: true })
        .range(from, from + FACILITY_PAGE_SIZE - 1);
      if (fError) throw fError;
      const batch = data || [];
      rows.push(...batch);
      if (batch.length < FACILITY_PAGE_SIZE) return rows;
    }
    // 상한까지 채웠다면 목록이 잘린 것이다. 잘린 목록을 정상인 척 반환하지 않는다.
    throw new Error(`시설 목록이 상한(${MAX_FACILITY_PAGES * FACILITY_PAGE_SIZE}곳)을 넘었습니다. 페이지네이션을 확인하세요.`);
  }, [supabase]);

  // 시설 1,600여 곳의 최신 혼잡을 **묶어서** 조회한다.
  //
  // 예전에는 시설마다 congestion_logs 를 limit(1) 로 병렬 조회했다 — 화면 한 번 여는 데
  // 1,664 요청이 브라우저와 Supabase 양쪽을 때렸다. DB 에는 이미 같은 일을 한 번에 하는
  // latest_congestion_for_facilities(DISTINCT ON) RPC 가 있다(20260820123000 마이그레이션).
  //
  // 필터가 같은지 확인하고 바꿨다: RPC 는 evidence_tier IN (single_report, corroborated,
  // verified) 로 예전 쿼리와 동일하게 거르고, 여기에 source NOT IN ('seed','simulated') 가
  // 더 붙는다. 프로덕션의 seed 행은 전부 evidence_tier='synthetic' 이라(2026-09-06 확인:
  // seed 1,352행 전부 synthetic) 예전 쿼리에서도 이미 제외되던 행들이다 — 표시 결과는 같다.
  const fetchLatestCongestion = useCallback(async (ids: string[]) => {
    const byFacility = new Map<string, LatestCongestionRow>();
    // RPC 도 PostgREST 응답 캡(1000행)을 받는다. 시설당 1행이므로 500개씩이면 안전하다.
    const responses = await Promise.all(
      chunk(ids, CONGESTION_CHUNK_SIZE).map(async (part) => {
        const { data, error: rpcError } = await supabase
          .rpc('latest_congestion_for_facilities', { facility_ids: part });
        if (rpcError) throw rpcError;
        return (data || []) as LatestCongestionRow[];
      })
    );
    for (const rows of responses) {
      for (const row of rows) byFacility.set(String(row.facility_id), row);
    }
    return byFacility;
  }, [supabase]);

  // 마지막으로 받은 시설 목록 원본 — 혼잡도만 실패했을 때 목록을 다시 받지 않으려고 둔다.
  const facilityRowsRef = useRef<Awaited<ReturnType<typeof fetchAllFacilities>> | null>(null);
  const fetchFacilities = useCallback(async (isSilent = false, congestionOnly = false) => {
    if (demo) {
      const rows: Infrastructure[] = [...DEMO_INFRASTRUCTURES];
      setError(null);
      setCongestionError(null);
      setFacilities(rows);
      setSelectedInfra(prev => prev ?? rows.find(r => r.type === '관광지') ?? rows[0] ?? null);
      setLoading(false);
      return;
    }
    if (!isSilent) setLoading(true);
    try {
      const [facilityRows, estimates] = await Promise.all([
        (congestionOnly && facilityRowsRef.current) || fetchAllFacilities(),
        loadEstimates(),
      ]);
      facilityRowsRef.current = facilityRows;
      const ids = facilityRows.map((f) => String(f.id));

      // 혼잡 조회는 시설 목록과 **별개 실패 경로**다. 여기서 실패해도 시설 목록 자체는
      // 살아 있으므로 목록을 지우지 않고, 혼잡 칸만 '조회 실패' 로 표시한다.
      let latest: Map<string, LatestCongestionRow> | null = null;
      try {
        latest = await fetchLatestCongestion(ids);
        setCongestionError(null);
      } catch (err) {
        console.warn('최신 혼잡도 일괄 조회 실패:', err);
        setCongestionError(errorMessage(err) || '최신 혼잡도를 불러오지 못했습니다.');
        if (congestionOnly) return; // 재시도도 실패 — 그려 둔 목록·차트를 그대로 둔다.
      }

      const typeMap: Record<string, '음식점' | '카페' | '관광지' | '문화시설'> = {
        restaurant: '음식점',
        cafe: '카페',
        attraction: '관광지',
        culture: '문화시설',
      };

      const now = Date.now();
      const mappedInfras: Infrastructure[] = facilityRows.map((f) => {
        const latestLog = latest ? latest.get(String(f.id)) ?? null : null;
        // 조회 실패는 '한산' 이 아니다(unavailable). 24시간 안의 관측이면 그 값, 아니면 관광객 지도와 같은 추정,
        // 그것도 없으면 오래된 관측(날짜와 함께 따로)이나 '없음' 이다 — lib/adminMetricState.facilityCongestionFrom.
        const congestion: FacilityCongestion = facilityCongestionFrom({
          failed: latest === null,
          observedLevel: latestLog?.congestion_level ?? null,
          observedAt: latestLog?.timestamp ?? null,
          estimateLevel: estimates.get(String(f.id)) ?? null,
          now,
        });
        // 인원 수는 CCTV 계수일 때만 실측이다(제보/관리자 개입은 정원×비율 추정값).
        const currentCount = latestLog?.source === 'traffic_cctv' ? latestLog.current_count : null;
        return {
          id: String(f.id),
          name: f.name,
          type: typeMap[f.type] || '관광지',
          typeCode: toCategoryCode(f.type),
          congestion,
          capacity: currentCount == null ? `정원 ${f.capacity}명` : `${currentCount}/${f.capacity}`,
        };
      });

      setError(null);
      setFacilities(mappedInfras);
      setSelectedInfra(prev => {
        if (!prev) return mappedInfras[0] ?? null;
        const updated = mappedInfras.find(item => item.id === prev.id);
        return updated || mappedInfras[0] || null;
      });
    } catch (err) {
      // 시설 목록 조회 실패 — 빈 목록으로 두면 '등록된 장소가 없습니다' 로 읽힌다.
      // 마지막으로 받아둔 목록은 지우지 않고(알림 배지가 0건으로 거짓말하지 않도록) 오류를 표시한다.
      console.warn('시설 목록 로드 실패:', err);
      setError(errorMessage(err) || '시설 목록을 불러오지 못했습니다.');
    } finally {
      if (!isSilent) setLoading(false);
    }
  }, [demo, fetchAllFacilities, fetchLatestCongestion, loadEstimates]);

  // isCurrent: 응답이 왔을 때 아직 그 장소를 보고 있는가 — 늦게 온 앞 장소의 응답이 지금 차트를 덮지 않게 한다.
  const fetchChartData = useCallback(async (facilityId: string, isCurrent: () => boolean) => {
    try {
      // KST '오늘' 00:00 의 UTC 경계(브라우저 로컬 TZ 무관). 로컬 자정으로 자르면 비-KST 브라우저에서 어긋난다.
      const nowKst = new Date(Date.now() + 9 * 60 * 60 * 1000);
      const kstMidnightUtc = new Date(
        Date.UTC(nowKst.getUTCFullYear(), nowKst.getUTCMonth(), nowKst.getUTCDate()) - 9 * 60 * 60 * 1000
      );

      const { data, error: cError } = await supabase
        .from('congestion_logs')
        .select('timestamp, congestion_level')
        .eq('facility_id', facilityId)
        .in('evidence_tier', ['single_report', 'corroborated', 'verified'])
        .gte('timestamp', kstMidnightUtc.toISOString())
        .order('timestamp', { ascending: true });

      if (cError) throw cError;

      const formatted = (data || []).map(log => {
        // 한국 시간대(KST) 시간 포맷팅: HH:MM (UTC epoch +9h 후 getUTC* — 브라우저 로컬 TZ 무관)
        const k = new Date(new Date(log.timestamp).getTime() + 9 * 60 * 60 * 1000);
        const hours = String(k.getUTCHours()).padStart(2, '0');
        const minutes = String(k.getUTCMinutes()).padStart(2, '0');
        return {
          time: `${hours}:${minutes}`,
          demand: Math.round(log.congestion_level * 100)
        };
      });

      if (!isCurrent()) return;
      setChartData(formatted);
      setChartError(null);
    } catch (err) {
      if (!isCurrent()) return;
      // 빈 배열로 두면 '오늘 기록이 없다' 로 읽힌다 — 실패는 실패라고 적는다.
      console.warn('차트 실데이터 로드 실패:', err);
      setChartData([]);
      setChartError(errorMessage(err) || '혼잡도 추이를 불러오지 못했습니다.');
    }
  }, [supabase]);

  // 1. 최초 데이터 패칭
  useEffect(() => {
    fetchFacilities();
  }, [fetchFacilities]);

  // 2. 선택된 인프라 변경 시 차트 데이터 갱신
  useEffect(() => {
    if (!selectedInfra) return;
    if (demo) {
      const c = selectedInfra.congestion;
      const level = c.kind === 'observed' || c.kind === 'estimated' ? c.level : 0.4;
      setChartData(demoChartData(selectedInfra.id, level));
      setChartError(null);
      return;
    }
    let active = true;
    fetchChartData(selectedInfra.id, () => active);
    return () => { active = false; };
  }, [demo, selectedInfra, fetchChartData, chartRetry]);

  // '자동으로 표시됩니다' 라고 적은 세 자리(목록 · 최신 혼잡도 · 추이)에서 실패한 것만 60초마다 다시 부른다.
  usePolling(async () => {
    if (error) await fetchFacilities(true);
    else if (congestionError) await fetchFacilities(true, true);
    if (chartError) setChartRetry((n) => n + 1);
  }, 60_000);

  // 활성 유형 탭 + 검색어(이름/유형, 대소문자 무시) 클라이언트 필터.
  const searchLower = searchQuery.trim().toLowerCase();
  const filteredInfras = facilities.filter(infra => {
    if (infra.type !== activeFilter) return false;
    if (!searchLower) return true;
    return infra.name.toLowerCase().includes(searchLower) || infra.type.toLowerCase().includes(searchLower);
  });

  // 이상 알림: 이미 로드된 시설 데이터에서 임계치 이상 시설만(혼잡도 내림차순). 추가 백엔드 호출 없음.
  // 관측이 없거나 조회에 실패한 시설은 판정 대상이 아니다(0 으로 간주해 '정상' 처리하지 않는다 —
  // 판정 불가라는 사실은 아래 드롭다운의 경고 문구가 따로 알린다).
  const anomalies = facilities
    .map(infra => ({ infra, level: observedLevel(infra.congestion) }))
    .filter((row): row is { infra: Infrastructure; level: number } => row.level !== null && row.level >= ANOMALY_THRESHOLD)
    .sort((a, b) => b.level - a.level);
  // 혼잡도를 못 가져왔으면 '이상 0건' 은 판정 결과가 아니라 판정 불가다.
  const anomalyJudgementBlocked = congestionError !== null || error !== null;

  const totalItems = filteredInfras.length;
  const totalPages = Math.ceil(totalItems / itemsPerPage) || 1;
  const startIndex = (currentPage - 1) * itemsPerPage;
  const paginatedInfras = filteredInfras.slice(startIndex, startIndex + itemsPerPage);

  const getTypeIcon = (type: string) => {
    switch (type) {
      case '음식점': return <Utensils size={18} />;
      case '카페': return <Coffee size={18} />;
      case '관광지': return <MapPin size={18} />;
      case '문화시설': return <Building2 size={18} />;
      default: return <Building2 size={18} />;
    }
  };

  // 상태 점 색. unknown(관측 없음/조회 실패)은 혼잡 등급 색을 쓰지 않고 회색 테두리만 둔다 —
  // 색이 같으면 '측정된 한산' 과 구분이 안 된다. 등급 색·경계는 관광객 지도·관제 히트맵과 같다(PM 4.26 —
  // 한산 파랑 · 여유 초록 · 보통 호박 · 혼잡 빨강, '혼잡' 은 운영자 경계부터).
  const busyAt = useBusyThreshold();
  const getStatusColor = (c: FacilityCongestion) => {
    const key = facilityStatusKey(c, busyAt);
    return key === 'unknown' ? 'bg-transparent border border-dashed border-hanok-muted' : HEATMAP_GRADE_CLASS[key];
  };

  // 관리자 액션: 수동 혼잡도 설정(Override) — 모달을 열어 레벨 선택. 현재 혼잡도를 슬라이더 초기값으로.
  const handleOverride = () => {
    if (!selectedInfra) return;
    // 관측이 없거나 조회에 실패했으면 초기값을 지어내지 않고 슬라이더 중앙(50%)에서 시작한다.
    const level = observedLevel(selectedInfra.congestion);
    setOverrideLevel(level === null ? 50 : Math.round(Math.min(1, Math.max(0, level)) * 100));
    setOverrideOpen(true);
  };

  // Override 확정 — FastAPI(service_role)로 congestion_logs 에 수동 혼잡도 1행 기록 후 목록 무음 갱신.
  const submitOverride = async () => {
    if (!selectedInfra) return;
    if (demo) {
      demoToast();
      setOverrideOpen(false);
      return;
    }
    const level = Math.min(1, Math.max(0, overrideLevel / 100));
    setOverrideSubmitting(true);
    try {
      await adminApi.post(`/api/v1/admin/facilities/${selectedInfra.id}/congestion`, { level });
      toast.success('혼잡 상태 변경 완료', {
        description: `'${selectedInfra.name}'의 혼잡도를 ${overrideLevel}%로 설정했습니다.`,
      });
      setOverrideOpen(false);
      await fetchFacilities(true); // 최신 혼잡도 반영(무음 갱신 — 목록/차트 재조회)
    } catch (err) {
      console.warn('혼잡 상태 변경 실패:', err);
      toast.error('잠시 후 다시 시도해 주세요.');
    } finally {
      setOverrideSubmitting(false);
    }
  };

  // 알림에서 이상 시설 선택 — 해당 유형 탭으로 전환하고 상세를 연다(검색어/페이지 초기화).
  const openAnomaly = (infra: Infrastructure) => {
    setActiveFilter(infra.type);
    setSearchQuery('');
    setCurrentPage(1);
    setSelectedInfra(infra);
    setNotifOpen(false);
  };

  return (
    <div className="flex flex-col lg:flex-row h-screen bg-hanok text-hanok-ink font-sans overflow-hidden">
      <AdminSidebar />

      <main className="flex-1 flex flex-col h-full overflow-hidden">
        {/* Top Header */}
        <header className="lg:h-20 bg-hanok-panel border-b border-hanok-line flex flex-wrap lg:flex-nowrap items-center justify-between gap-2 lg:gap-0 px-4 py-3 lg:px-8 lg:py-0 flex-shrink-0">
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold text-hanok-ink">장소 관리</h2>
            <AdminDemoChip />
          </div>
          <div className="flex w-full lg:w-auto items-center gap-4 lg:gap-6">
            {/* 검색: 로드된 시설을 이름/유형으로 클라이언트 필터 */}
            <div className="relative flex-1 lg:flex-none">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-hanok-muted" size={18} />
              <input
                type="text"
                data-log-value="search"
                value={searchQuery}
                onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); logSearchTyping(e.target.value, 'admin-infrastructure'); }}
                placeholder="장소 검색 (이름·유형)"
                title="이름 또는 유형으로 검색"
                className="pl-10 pr-8 py-2 bg-hanok-card text-hanok-ink placeholder-hanok-muted rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-gold w-full lg:w-64"
              />
              {searchQuery && (
                <button
                  onClick={() => { setSearchQuery(''); setCurrentPage(1); }}
                  title="검색어 지우기"
                  aria-label="검색어 지우기"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-hanok-muted hover:text-hanok-ink"
                >
                  <X size={16} />
                </button>
              )}
            </div>

            {/* 알림: 이상(포화 위험) 시설 수 배지 + 드롭다운(로드된 데이터 기반, 추가 조회 없음) */}
            <div className="relative">
              <button
                onClick={() => setNotifOpen(o => !o)}
                title="혼잡 이상 알림"
                aria-label="혼잡 이상 알림"
                className="relative text-hanok-muted hover:text-hanok-ink transition-colors"
              >
                <Bell size={24} />
                {anomalies.length > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-terracotta text-white text-[11px] font-bold flex items-center justify-center">
                    {anomalies.length}
                  </span>
                )}
                {/* 배지가 아예 없으면 '이상 없음' 으로 읽힌다 — 판정 불가는 다른 표시가 필요하다. */}
                {anomalies.length === 0 && anomalyJudgementBlocked && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-amber-500 text-white text-[11px] font-bold flex items-center justify-center">
                    !
                  </span>
                )}
              </button>
              {notifOpen && (
                <>
                  {/* 바깥 클릭 시 닫기 */}
                  <button
                    className="fixed inset-0 z-30 cursor-default"
                    aria-hidden="true"
                    tabIndex={-1}
                    onClick={() => setNotifOpen(false)}
                  />
                  <div className="absolute right-0 mt-3 w-80 max-w-[calc(100vw-2rem)] max-h-96 overflow-y-auto z-40 bg-hanok-panel border border-hanok-line rounded-xl shadow-xl">
                    <div className="px-4 py-3 border-b border-hanok-line flex items-center justify-between sticky top-0 bg-hanok-panel">
                      <span className="font-bold text-hanok-ink text-sm flex items-center gap-2">
                        <AlertTriangle size={16} className="text-terracotta" />
                        혼잡 이상 알림
                      </span>
                      <span className="text-xs text-hanok-muted">{anomalies.length}건</span>
                    </div>
                    {anomalyJudgementBlocked && (
                      <div className="px-4 py-3 border-b border-hanok-line bg-amber-500/10 text-xs text-amber-800">
                        혼잡 현황을 갱신하는 중입니다 — 갱신된 시설부터 아래에 표시됩니다.
                      </div>
                    )}
                    {anomalies.length === 0 ? (
                      <div className="px-4 py-8 text-center text-sm text-hanok-muted">
                        {anomalyJudgementBlocked ? '혼잡 현황을 갱신하는 중입니다.' : '현재 이상 혼잡 시설이 없습니다.'}
                      </div>
                    ) : (
                      <ul className="py-1">
                        {anomalies.map(({ infra, level }) => (
                          <li key={infra.id}>
                            <button
                              onClick={() => openAnomaly(infra)}
                              className="w-full text-left px-4 py-3 hover:bg-hanok-card transition-colors flex items-center justify-between gap-3"
                            >
                              <span className="flex items-center gap-2 min-w-0">
                                <span className="p-1.5 rounded-lg bg-hanok-card text-hanok-muted flex-shrink-0">
                                  {getTypeIcon(infra.type)}
                                </span>
                                <span className="min-w-0">
                                  <span className="block font-semibold text-hanok-ink text-sm truncate">{infra.name}</span>
                                  <span className="block text-xs text-hanok-muted">{infra.type} · 수용 {infra.capacity}</span>
                                </span>
                              </span>
                              <span className="text-sm font-bold text-terracotta flex-shrink-0">
                                {Math.round(level * 100)}%
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        {/* 적재 요청 대기(실시간 키워드 게이트웨이 승인 큐) — 접이식 섹션 */}
        <div className="flex-shrink-0 border-b border-hanok-line bg-hanok-panel">
          <button
            onClick={() => setIngestRequestsOpen(o => !o)}
            className="w-full px-4 lg:px-8 py-3 flex items-center justify-between text-left hover:bg-hanok-card transition-colors"
          >
            <span className="flex items-center gap-2 text-sm font-semibold text-hanok-ink">
              <Inbox size={16} className={ingestStatus === 'failed' ? 'text-rose-600' : 'text-gold-deep'} />
              적재 요청 대기{' '}
              <span className={ingestStatus === 'failed' ? 'text-rose-700' : undefined}>
                {countLabel(ingestStatus, ingestRequests.length)}
              </span>
            </span>
            {ingestRequestsOpen ? (
              <ChevronUp size={16} className="text-hanok-muted" />
            ) : (
              <ChevronDown size={16} className="text-hanok-muted" />
            )}
          </button>
          {ingestRequestsOpen && (
            <div className="px-4 lg:px-8 pb-4">
              {ingestStatus === 'failed' ? (
                <div className="flex items-start gap-2 bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 my-2">
                  <AlertTriangle size={14} className="text-amber-600 flex-shrink-0 mt-0.5" />
                  <div className="text-xs">
                    <p className="font-bold text-amber-800">승인 큐를 갱신하는 중입니다</p>
                    <p className="text-hanok-muted mt-1">
                      잠시 후 &lsquo;다시 시도&rsquo;를 눌러 주세요.
                    </p>
                    <button
                      onClick={fetchIngestRequests}
                      className="mt-2 text-xs font-semibold text-hanok-ink underline underline-offset-2 hover:text-gold-deep"
                    >
                      다시 시도
                    </button>
                  </div>
                </div>
              ) : ingestRequests.length === 0 ? (
                <p className="text-xs text-hanok-muted py-2">
                  {emptyOrFailedText(ingestStatus, '대기 중인 적재 요청이 없습니다.')}
                </p>
              ) : (
                <ul className="flex flex-col gap-2 max-h-64 overflow-y-auto">
                  {ingestRequests.map(req => (
                    <li
                      key={req.id}
                      className="flex items-center justify-between gap-3 bg-hanok-card border border-hanok-line rounded-xl px-4 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-hanok-ink truncate">{req.name || '(이름 없음)'}</p>
                        <p className="text-xs text-hanok-muted">
                          한국관광공사 콘텐츠 {req.contentid} · {new Date(req.created_at).toLocaleString('ko-KR')}
                        </p>
                      </div>
                      <button
                        onClick={() => approveIngestRequest(req)}
                        disabled={approvingIngestId === req.id}
                        className="shrink-0 text-xs font-semibold bg-gold hover:bg-gold-deep text-white rounded-full px-3 py-1.5 transition-colors disabled:opacity-50"
                      >
                        {approvingIngestId === req.id ? '승인 중...' : '승인'}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        {/* Layout: Master-Detail */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden">
          
          {/* Master List */}
          <div className="w-full lg:w-1/3 bg-hanok-panel border-b lg:border-b-0 lg:border-r border-hanok-line flex flex-col flex-shrink-0 lg:flex-shrink lg:h-full">
            <div className="p-4 border-b border-hanok-line">
              <div className="flex gap-2 overflow-x-auto no-scrollbar pb-2">
                {['음식점', '카페', '관광지', '문화시설'].map(filter => (
                  <button
                    key={filter}
                    onClick={() => {
                      setActiveFilter(filter);
                      setCurrentPage(1);
                    }}
                    className={`px-4 py-1.5 rounded-full text-sm font-medium whitespace-nowrap transition-colors ${
                      activeFilter === filter
                        ? 'bg-gold text-white'
                        : 'bg-hanok-card text-hanok-muted hover:bg-hanok-line'
                    }`}
                  >
                    {filter}
                  </button>
                ))}
              </div>
            </div>
            {/* 목록은 왔지만 혼잡도만 못 가져온 경우 — 모든 시설이 '관측 대기' 로 보이는 이유를 밝힌다. */}
            {!loading && !error && congestionError && (
              <div className="mx-4 mt-4 px-3 py-2 rounded-lg border border-amber-500/30 bg-amber-500/10 text-xs text-amber-800">
                최신 혼잡도를 갱신하는 중입니다 — 갱신이 끝나면 아래 목록에 자동으로 표시됩니다.
              </div>
            )}
            <div className="max-lg:flex-none max-h-80 lg:max-h-none flex-1 overflow-y-auto p-4 flex flex-col gap-3">
              {loading ? (
                <div className="flex flex-col items-center justify-center h-48 text-hanok-muted">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-gold mb-4" />
                  <p>데이터를 불러오는 중...</p>
                </div>
              ) : error ? (
                <div className="p-4 text-center text-amber-800 bg-amber-500/10 rounded-xl border border-amber-500/30">
                  <AlertTriangle className="mx-auto mb-2" size={24} />
                  <p className="text-sm font-semibold">장소 목록을 갱신하는 중입니다</p>
                  <p className="text-xs text-hanok-muted mt-2">잠시 후 자동으로 표시됩니다.</p>
                </div>
              ) : filteredInfras.length === 0 ? (
                // 빈 목록 — 검색 무결과와 '유형 로딩 중' 을 아이콘 + 다음 행동 안내로 구분해 보여준다.
                <div className="flex flex-col items-center text-center gap-2 p-8">
                  <div className="w-12 h-12 rounded-2xl bg-gold/10 border border-gold/30 flex items-center justify-center">
                    <Search size={22} className="text-gold-deep" />
                  </div>
                  <p className="text-sm font-semibold text-hanok-ink">
                    {searchQuery.trim()
                      ? `'${searchQuery.trim()}' 검색 결과가 없습니다.`
                      : '이 유형의 장소를 불러오는 중입니다.'}
                  </p>
                  {searchQuery.trim() && (
                    <p className="text-xs text-hanok-muted">다른 이름이나 유형으로 다시 검색해 보세요.</p>
                  )}
                </div>
              ) : (
                paginatedInfras.map(infra => (
                  <div
                    key={infra.id}
                    onClick={() => setSelectedInfra(infra)}
                    className={`p-4 rounded-xl border cursor-pointer transition-all ${
                      selectedInfra?.id === infra.id
                        ? 'border-gold bg-gold/10 shadow-sm'
                        : 'border-hanok-line bg-hanok-panel hover:border-hanok-line'
                    }`}
                  >
                    <div className="flex justify-between items-start mb-2">
                      <div className="flex items-center gap-2">
                        <span className="p-1.5 rounded-lg bg-hanok-card text-hanok-muted">
                          {getTypeIcon(infra.type)}
                        </span>
                        <h3 className="font-bold text-hanok-ink">{infra.name}</h3>
                      </div>
                      <div
                        title={facilityStatusLabel(infra.congestion, busyAt)}
                        className={`w-3 h-3 rounded-full ${getStatusColor(infra.congestion)} mt-1`}
                      />
                    </div>
                    <div className="text-sm text-hanok-muted flex justify-between mt-3">
                      <span>수용 현황: {infra.capacity}</span>
                      {/* 현장 관측이 아닌 상태는 글자로 적는다 — 추정은 관광객 지도와 같은 값('보통 · 추정'), 조회 실패는
                          '혼잡도 갱신 중'. 지금 상태를 모르면(관측·추정 없음) 아무것도 적지 않는다('관측 대기' 벽 금지). */}
                      {infra.congestion.kind === 'estimated' ? (
                        <span className="rounded-full border border-sky-400/50 bg-sky-500/10 px-2 py-px text-xs font-bold text-sky-700">
                          {facilityStatusLabel(infra.congestion, busyAt)}
                        </span>
                      ) : infra.congestion.kind === 'unavailable' ? (
                        <span className="text-amber-700">{facilityStatusLabel(infra.congestion, busyAt)}</span>
                      ) : null}
                    </div>
                  </div>
                ))
              )}
            </div>
            {/* Pagination Controls */}
            {totalPages > 1 && (
              <div className="flex flex-col gap-2 p-4 border-t border-hanok-line bg-hanok-panel flex-shrink-0">
                <div className="text-xs text-hanok-muted font-medium text-center">
                  총 {totalItems}개 중 {startIndex + 1}-{Math.min(startIndex + itemsPerPage, totalItems)}개 표시
                </div>
                <div className="flex items-center justify-center gap-2">
                  <button
                    onClick={() => setCurrentPage(prev => Math.max(prev - 10, 1))}
                    disabled={currentPage === 1}
                    title="10페이지 이전"
                    className="p-1 rounded border border-hanok-line text-hanok-muted hover:bg-hanok-card disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <ChevronsLeft size={16} />
                  </button>
                  <button
                    onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                    disabled={currentPage === 1}
                    title="이전 페이지"
                    className="p-1 rounded border border-hanok-line text-hanok-muted hover:bg-hanok-card disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <span className="text-xs text-hanok-muted font-semibold px-2">
                    {currentPage} / {totalPages}
                  </span>
                  <button
                    onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
                    disabled={currentPage === totalPages}
                    title="다음 페이지"
                    className="p-1 rounded border border-hanok-line text-hanok-muted hover:bg-hanok-card disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <ChevronRight size={16} />
                  </button>
                  <button
                    onClick={() => setCurrentPage(prev => Math.min(prev + 10, totalPages))}
                    disabled={currentPage === totalPages}
                    title="10페이지 다음"
                    className="p-1 rounded border border-hanok-line text-hanok-muted hover:bg-hanok-card disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <ChevronsRight size={16} />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Detail Panel */}
          <div className="flex-1 bg-hanok p-4 lg:p-8 lg:overflow-y-auto">
            {/* 사장님 가게 사진 사후 관리 — 올라온 사진이 있을 때만 보인다(10-24). */}
            <MerchantPhotoReview />
            {loading && !selectedInfra ? (
              <div className="flex flex-col items-center justify-center h-full text-hanok-muted">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-gold mb-4" />
                <p>상세 정보를 불러오는 중...</p>
              </div>
            ) : selectedInfra ? (
              <div className="max-w-3xl mx-auto flex flex-col gap-6 animate-fade-in">

                {/* Detail Header */}
                <div className="bg-hanok-panel p-6 rounded-2xl border border-hanok-line shadow-sm flex justify-between items-start">
                  <div>
                    <div className="flex items-center gap-2 mb-2">
                      <span className="px-2 py-0.5 rounded text-xs font-semibold bg-gold/15 text-gold-deep">
                        {selectedInfra.type}
                      </span>
                      <span className="text-sm font-medium text-hanok-muted">관리번호 {selectedInfra.id.substring(0, 8)}</span>
                    </div>
                    <h2 className="text-3xl font-black text-hanok-ink">{selectedInfra.name}</h2>
                  </div>
                  <div className="flex flex-col items-end">
                    {/* 현재 상태 = 24시간 안의 현장 관측 또는 관광객 지도와 같은 추정. 그보다 오래된 관측은 '현재 상태' 가
                        아니다 — 날짜를 붙여 아래 한 줄로만 적는다(I72). 둘 다 없으면 상태 칸을 그리지 않는다. */}
                    {facilityStatusLabel(selectedInfra.congestion, busyAt) && (
                      <>
                        <div className="text-sm font-semibold text-hanok-muted mb-1">현재 상태</div>
                        <div className={`flex items-center gap-2 px-3 py-1 rounded-full border ${
                          selectedInfra.congestion.kind === 'estimated' ? 'bg-sky-500/10 border-sky-400/50' : 'bg-hanok-card border-hanok-line'
                        }`}>
                          <div className={`w-3 h-3 rounded-full ${getStatusColor(selectedInfra.congestion)}`} />
                          <span className={`text-sm font-bold ${
                            selectedInfra.congestion.kind === 'observed'
                              ? 'text-hanok-ink'
                              : selectedInfra.congestion.kind === 'estimated' ? 'text-sky-700' : 'text-hanok-muted'
                          }`}>
                            {facilityStatusLabel(selectedInfra.congestion, busyAt)}
                          </span>
                        </div>
                      </>
                    )}
                    {(selectedInfra.congestion.kind === 'observed' || selectedInfra.congestion.kind === 'estimated') && (
                      <div className="text-xs text-hanok-muted mt-1 tabular-nums">
                        {selectedInfra.congestion.kind === 'estimated' ? '추정 혼잡도' : '최신 혼잡도'} {Math.round(selectedInfra.congestion.level * 100)}%
                      </div>
                    )}
                    {staleObservationLine(selectedInfra.congestion, busyAt) && (
                      <div className="text-xs text-hanok-muted mt-1 tabular-nums">{staleObservationLine(selectedInfra.congestion, busyAt)}</div>
                    )}
                  </div>
                </div>

                {/* KPI Overview.
                    수요 압력 카드는 두 항(관측 혼잡 × 업종 선호)이 모두 있을 때만 그린다.
                    하나라도 없으면 카드를 통째로 내리고 수용량 카드가 전폭을 쓴다 — 자리를
                    지키려고 0% 를 채우면 관측한 적 없는 사실이 화면에 남는다. */}
                {(() => {
                  const pressure = demandPressure(
                    observedLevel(selectedInfra.congestion),
                    selectedInfra.typeCode,
                    categoryShares,
                  );
                  return (
                    <div className={`grid gap-6 ${pressure.status === 'ok' ? 'grid-cols-2' : 'grid-cols-1'}`}>
                      <div className="bg-hanok-panel p-6 rounded-2xl border border-hanok-line shadow-sm">
                        <div className="flex items-center gap-2 text-hanok-muted mb-2">
                          <Users size={18} />
                          <span className="font-semibold text-sm">실시간 수용량</span>
                        </div>
                        <div className="text-2xl font-bold text-hanok-ink">{selectedInfra.capacity}</div>
                      </div>
                      {pressure.status === 'ok' && (
                        <div className="bg-hanok-panel p-6 rounded-2xl border border-hanok-line shadow-sm border-l-4 border-l-gold">
                          <div className="flex items-center gap-2 text-hanok-muted mb-2">
                            <Activity size={18} />
                            <span className="font-semibold text-sm">예상 수요 (온보딩 선호 반영)</span>
                          </div>
                          {/* 값 = 지금 붐비는 정도 × 이 업종을 찾는 사람이 얼마나 많은가.
                              예전에는 이 자리가 최신 congestion_logs 한 건의 등급이라, 바로 위
                              '현재 상태' 와 같은 숫자를 같은 라벨로 두 번 그리고 있었다. */}
                          <div className="text-2xl font-bold text-gold-deep tabular-nums">
                            {Math.round(pressure.value * 100)}%
                          </div>
                          {/* 근거를 반드시 함께 둔다 — 근거 없이 숫자만 남기면 지어낸 수치와
                              화면상 구분되지 않는다(이번 감사에서 반복해 나온 결함). */}
                          <p className="text-xs text-hanok-muted mt-1">{demandPressureBasis(pressure)}</p>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Time Series Chart — 오늘 기록이 없으면(조회 실패가 아니면) 카드를 그리지 않는다(빈 카드 금지, I72). */}
                {(chartError || chartData.length > 0) && (
                <div className="bg-hanok-panel p-6 rounded-2xl border border-hanok-line shadow-sm flex flex-col h-[300px]">
                  <h3 className="text-lg font-bold text-hanok-ink mb-4 flex items-center gap-2">
                    <Clock size={20} className="text-hanok-muted" />
                    시간대별 혼잡도 추이 (금일)
                  </h3>
                  <div className="flex-1 w-full">
                    {chartError ? (
                      <div className="flex flex-col items-center justify-center h-full gap-1 text-center px-4">
                        <AlertTriangle className="text-amber-600" size={20} />
                        <p className="text-sm font-semibold text-amber-800">혼잡도 추이를 갱신하는 중입니다</p>
                        <p className="text-xs text-hanok-muted">잠시 후 자동으로 표시됩니다.</p>
                      </div>
                    ) : (
                      <CongestionTrendChart data={chartData} />
                    )}
                  </div>
                </div>
                )}

                {/* Admin Actions */}
                <div className="bg-hanok-panel p-6 rounded-2xl border border-hanok-line shadow-sm flex flex-col gap-4">
                  <h3 className="text-lg font-bold text-hanok-ink flex items-center gap-2">
                    <AlertTriangle size={20} className="text-amber-500" />
                    관리자 액션
                  </h3>
                  {/* (예전 '근처 유저에게 분산 안내 발송' 자리 — 실제로 보내는 경로가 없는 가짜 완료 토스트라 걷어냈다, I72.) */}
                  <button
                    onClick={handleOverride}
                    className="w-full bg-hanok-card border border-hanok-line hover:bg-hanok-line text-hanok-ink font-semibold py-3 rounded-xl transition-colors"
                  >
                    혼잡도 직접 입력
                  </button>
                </div>

              </div>
            ) : (
              <div className="flex flex-col items-center justify-center h-full text-hanok-muted">
                <Building2 size={48} className="mb-4 opacity-50" />
                <p>좌측 목록에서 인프라를 선택하여 상세 정보를 확인하세요.</p>
              </div>
            )}
          </div>
        </div>

        {/* 수동 혼잡도 설정(Override) 모달 */}
        {overrideOpen && selectedInfra && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <button
              className="absolute inset-0 bg-black/60"
              aria-label="닫기"
              onClick={() => { if (!overrideSubmitting) setOverrideOpen(false); }}
            />
            <div className="relative z-10 w-full max-w-md bg-hanok-panel border border-hanok-line rounded-2xl shadow-2xl p-6 flex flex-col gap-5 animate-fade-in">
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="text-lg font-bold text-hanok-ink flex items-center gap-2">
                    <SlidersHorizontal size={18} className="text-gold-deep" />
                    수동 혼잡 상태 변경
                  </h3>
                  <p className="text-sm text-hanok-muted mt-1">
                    &lsquo;{selectedInfra.name}&rsquo;의 현재 혼잡도를 직접 설정합니다.
                  </p>
                </div>
                <button
                  onClick={() => { if (!overrideSubmitting) setOverrideOpen(false); }}
                  className="text-hanok-muted hover:text-hanok-ink"
                  aria-label="닫기"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="flex flex-col gap-3">
                <div className="flex items-end justify-between">
                  <span className="text-sm font-semibold text-hanok-muted">설정 혼잡도</span>
                  <span className="text-3xl font-black text-gold-deep tabular-nums">{overrideLevel}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={overrideLevel}
                  onChange={(e) => setOverrideLevel(Number(e.target.value))}
                  className="w-full accent-gold"
                />
                <div className="flex gap-2">
                  {[
                    { label: '한산', v: 20 },
                    { label: '보통', v: 55 },
                    { label: '혼잡', v: 80 },
                    { label: '포화', v: 95 },
                  ].map(preset => (
                    <button
                      key={preset.label}
                      onClick={() => setOverrideLevel(preset.v)}
                      className={`flex-1 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                        overrideLevel === preset.v
                          ? 'bg-gold text-white border-gold'
                          : 'bg-hanok-card text-hanok-muted border-hanok-line hover:border-gold'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex gap-3 pt-1">
                <button
                  onClick={() => setOverrideOpen(false)}
                  disabled={overrideSubmitting}
                  className="flex-1 bg-hanok-card border border-hanok-line hover:bg-hanok-line text-hanok-ink font-semibold py-2.5 rounded-xl transition-colors disabled:opacity-50"
                >
                  취소
                </button>
                <button
                  onClick={submitOverride}
                  disabled={overrideSubmitting}
                  className="flex-1 bg-gold hover:bg-gold-deep text-white font-semibold py-2.5 rounded-xl transition-colors shadow-sm shadow-gold/30 disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {overrideSubmitting ? (
                    <>
                      <span className="animate-spin rounded-full h-4 w-4 border-b-2 border-white" />
                      적용 중...
                    </>
                  ) : '적용'}
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
