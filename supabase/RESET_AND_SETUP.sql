-- =====================================================================
-- NextSpot — RESET + 관광 스키마/시드 일괄 적용 (Supabase SQL Editor 용)
--
-- ⚠️ 자동 생성 파일 — 직접 수정 금지!
--    이 파일은 scripts/build_reset.mjs 가 supabase/migrations/ 에서 자동 생성한다.
--    스키마 변경은 migrations/ 에 새 마이그레이션을 추가한 뒤
--    `node scripts/build_reset.mjs` 를 재실행해 이 파일을 재생성할 것. (D2, docs/archive/IMPROVEMENT_PLAN.md)
--
-- 사용법: Supabase Dashboard > SQL Editor 에 이 파일 전체를 붙여넣고 [Run].
-- ⚠️ 기존 스키마/데이터를 모두 삭제한 뒤 관광 스키마+경주 시드를 생성합니다(되돌릴 수 없음).
--    DB 비밀번호 공유 없이, 대시보드 SQL Editor 접근만으로 1회 실행하면 됩니다.
-- =====================================================================
DROP TABLE IF EXISTS public.role_audit_log CASCADE;
DROP TABLE IF EXISTS public.business_verification_requests CASCADE;
DROP TABLE IF EXISTS public.facility_owners CASCADE;
DROP TABLE IF EXISTS public.user_feedback CASCADE;
DROP TABLE IF EXISTS public.facility_availability_reports CASCADE;
-- users + facilities 를 함께 참조하는 표(부모 둘보다 반드시 먼저).
DROP TABLE IF EXISTS public.user_coupons CASCADE;
DROP TABLE IF EXISTS public.saved_facilities CASCADE;
-- 구역 혼잡 계층(20261031120000) — facility_zones 는 facilities·zones 를, zone_crowd_snapshots 는 zones 를 참조.
DROP TABLE IF EXISTS public.facility_zones CASCADE;
DROP TABLE IF EXISTS public.zone_crowd_snapshots CASCADE;
DROP TABLE IF EXISTS public.zones CASCADE;
-- facilities 만 참조하는 표.
DROP TABLE IF EXISTS public.merchant_timesales CASCADE;
DROP TABLE IF EXISTS public.area_demand_snapshot_lots CASCADE;
DROP TABLE IF EXISTS public.area_demand_snapshots CASCADE;
DROP TABLE IF EXISTS public.recommendation_outcomes CASCADE;
DROP TABLE IF EXISTS public.model_registry CASCADE;
DROP TABLE IF EXISTS public.facility_source_refs CASCADE;
DROP TABLE IF EXISTS public.tourism_insight_snapshots CASCADE;
DROP TABLE IF EXISTS public.tourism_concentration_forecasts CASCADE;
DROP TABLE IF EXISTS public.recommendations CASCADE;
DROP TABLE IF EXISTS public.congestion_logs CASCADE;
-- users 만 참조하는 표(부모보다 먼저 — 예전에는 users 아래에 있었다. CASCADE 덕에
-- 동작은 했지만 "자식 먼저" 규칙을 깨서 목록을 읽기 어렵게 만들고 있었다).
DROP TABLE IF EXISTS public.inquiries CASCADE;
DROP TABLE IF EXISTS public.user_preference_vectors CASCADE;
-- 부모 — facilities 를 먼저, users 를 마지막에.
DROP TABLE IF EXISTS public.facilities CASCADE;
DROP TABLE IF EXISTS public.users CASCADE;
-- FK 가 없는 독립 표 — 순서 무관. app_events(누적 퍼널 로그)와
-- admin_ingest_requests(운영자 승인 큐)도 전체 리셋 대상이다(상단 ⚠️ 참고).
DROP TABLE IF EXISTS public.system_settings CASCADE;
DROP TABLE IF EXISTS public.app_events CASCADE;
DROP TABLE IF EXISTS public.admin_ingest_requests CASCADE;
-- 서울 실시간 도시데이터 검증 표본(엔진 검증 전용, FK 없음 — CONGESTION_ENGINE_PLAN §5.3).
DROP TABLE IF EXISTS public.seoul_citydata_snapshots CASCADE;
-- 익명 이용 기록(제품 분석, FK 없음 — 20261023090000).
DROP TABLE IF EXISTS public.usage_events CASCADE;
-- 사용자 행동 기록(FK 없음 — 20261112090000). 수정·삭제·TRUNCATE 를 막는 트리거는 DROP TABLE 을 막지 않는다.
DROP TABLE IF EXISTS public.action_logs CASCADE;
DROP FUNCTION IF EXISTS public.get_auth_user_info() CASCADE;
DROP FUNCTION IF EXISTS public.get_auth_user_role() CASCADE;
DROP FUNCTION IF EXISTS public.is_admin_or_dev() CASCADE;
-- 사장님 가게 사진(20261024090000).
DROP FUNCTION IF EXISTS public.set_merchant_photo(UUID, TEXT) CASCADE;
DROP FUNCTION IF EXISTS public.clear_merchant_photo(UUID) CASCADE;
DROP FUNCTION IF EXISTS public.owns_facility_folder(TEXT) CASCADE;
-- 익명 이용 기록 집계(20261024100000).
DROP FUNCTION IF EXISTS public.usage_summary(INTEGER) CASCADE;
-- 사용자 행동 기록(20261112090000) — 서버 도장 · 추가만 가드 트리거 함수와 개발자 전용 읽기 RPC 둘.
DROP FUNCTION IF EXISTS public.action_logs_stamp() CASCADE;
DROP FUNCTION IF EXISTS public.action_logs_guard() CASCADE;
DROP FUNCTION IF EXISTS public.action_logs_batch_cap() CASCADE;
DROP FUNCTION IF EXISTS public.action_log_devices(TIMESTAMPTZ, TIMESTAMPTZ, BOOLEAN, INTEGER) CASCADE;
DROP FUNCTION IF EXISTS public.action_log_rows(TIMESTAMPTZ, TIMESTAMPTZ, TEXT, BIGINT, INTEGER) CASCADE;
DROP FUNCTION IF EXISTS public.guard_users_privileged_columns() CASCADE;
DROP FUNCTION IF EXISTS public.latest_congestion_for_facilities(UUID[]) CASCADE;
DROP FUNCTION IF EXISTS public.apply_localdata_sync(JSONB) CASCADE;
DROP FUNCTION IF EXISTS public.promote_recommendation_model(TEXT) CASCADE;
DROP FUNCTION IF EXISTS public.record_recommendation_outcome(UUID, UUID, TEXT, TEXT, TEXT) CASCADE;
-- 게스트 방문 확인 체감 혼잡 그림자 모드(20261031130000) — RPC 는 인자 둘이 늘었다(위 5인자는 구 DB 정리용).
DROP FUNCTION IF EXISTS public.record_recommendation_outcome(UUID, UUID, TEXT, TEXT, TEXT, TEXT, BOOLEAN) CASCADE;
DROP FUNCTION IF EXISTS public.classify_outcome_congestion_answer() CASCADE;
DROP FUNCTION IF EXISTS public.congestion_level_band(DOUBLE PRECISION) CASCADE;
DROP FUNCTION IF EXISTS public.purge_expired_network_hashes() CASCADE;
DROP FUNCTION IF EXISTS public.guest_crowd_answer_shadow_metrics(INTEGER) CASCADE;
DROP FUNCTION IF EXISTS public.correlate_congestion_report_evidence() CASCADE;
DROP FUNCTION IF EXISTS public.project_outcome_congestion_log() CASCADE;
-- 시설 지역 격리(20261101090000) — 자식 표 트리거 함수 · 지역 고정 트리거 함수 · 격리 상태 점검 · 감시 봉쇄.
DROP FUNCTION IF EXISTS public.reject_non_public_region_facility() CASCADE;
DROP FUNCTION IF EXISTS public.freeze_facility_region() CASCADE;
DROP FUNCTION IF EXISTS public.region_isolation_status() CASCADE;
DROP FUNCTION IF EXISTS public.region_guard_contain() CASCADE;
-- 구역 '평소와 비교' 기준선(20261101091000, 화면 문구 전용).
DROP FUNCTION IF EXISTS public.zone_population_baseline(TEXT[], TIMESTAMPTZ, INTEGER) CASCADE;
DROP FUNCTION IF EXISTS public.merge_guest_account_data(UUID, UUID) CASCADE;
DROP FUNCTION IF EXISTS public.record_facility_availability_report(UUID, UUID, TEXT) CASCADE;
DROP FUNCTION IF EXISTS public.recompute_facility_availability_evidence(UUID) CASCADE;
DROP FUNCTION IF EXISTS public.refresh_facility_availability_after_delete() CASCADE;
DROP FUNCTION IF EXISTS public.log_facility_owner_deletion() CASCADE;
DROP FUNCTION IF EXISTS public.area_demand_points_near(DOUBLE PRECISION, DOUBLE PRECISION, TIMESTAMPTZ, DOUBLE PRECISION, TEXT) CASCADE;
DROP FUNCTION IF EXISTS public.merge_guest_account_data_without_availability(UUID, UUID) CASCADE;
DO $$
DECLARE
  v_job_id BIGINT;
BEGIN
  IF to_regclass('cron.job') IS NOT NULL THEN
    FOR v_job_id IN EXECUTE
      'SELECT jobid FROM cron.job WHERE jobname IN (''nextspot-area-demand-primary'', ''nextspot-area-demand-retry'', ''nextspot-seoul-citydata-primary'', ''nextspot-seoul-citydata-retry'')'
    LOOP
      EXECUTE format('SELECT cron.unschedule(%s)', v_job_id);
    END LOOP;
  END IF;
END;
$$;
DROP FUNCTION IF EXISTS public.request_area_demand_collection(BOOLEAN) CASCADE;
DROP FUNCTION IF EXISTS public.configure_area_demand_collection(TEXT, TEXT) CASCADE;
DROP FUNCTION IF EXISTS public.request_seoul_citydata_collection(BOOLEAN) CASCADE;
DROP FUNCTION IF EXISTS public.configure_seoul_citydata_collection(TEXT) CASCADE;
DROP FUNCTION IF EXISTS public.record_area_demand_snapshot(TEXT, TIMESTAMPTZ, JSONB) CASCADE;
DROP FUNCTION IF EXISTS public.handle_updated_at() CASCADE;

-- ============================= migrations/20250523120000_init.sql =============================
-- 0. Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- NOTE: auth.users is managed by Supabase and already exists in cloud.

-- 1. users 테이블 (Supabase Auth 확장 · 관광객 프로필)
CREATE TABLE IF NOT EXISTS public.users (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    nickname VARCHAR(100),                                   -- 관광객 닉네임(선택)
    preferred_categories JSONB DEFAULT '[]'::jsonb,          -- 선호 카테고리(restaurant/cafe/attraction/culture)
    visit_time_pref VARCHAR(20) CHECK (visit_time_pref IN ('morning', 'afternoon', 'evening')),  -- 선호 방문 시간대
    role VARCHAR(20) DEFAULT 'tourist' CHECK (role IN ('tourist', 'admin')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 2. facilities 테이블 (관광 POI)
CREATE TABLE IF NOT EXISTS public.facilities (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(255) NOT NULL,
    type VARCHAR(50) NOT NULL CHECK (type IN ('restaurant', 'cafe', 'attraction', 'culture')),
    latitude DOUBLE PRECISION NOT NULL,
    longitude DOUBLE PRECISION NOT NULL,
    capacity INT NOT NULL,                                   -- 수용 추정치(좌석/적정 동시 수용 인원)
    operating_hours JSONB DEFAULT '{}'::jsonb,
    features JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 3. congestion_logs 테이블 (혼잡도 이력)
CREATE TABLE IF NOT EXISTS public.congestion_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    facility_id UUID NOT NULL REFERENCES public.facilities(id) ON DELETE CASCADE,
    timestamp TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    current_count INT NOT NULL,
    congestion_level DOUBLE PRECISION NOT NULL CHECK (congestion_level >= 0.0 AND congestion_level <= 1.0),
    source VARCHAR(50) NOT NULL CHECK (source IN ('traffic_cctv', 'tour_api', 'event', 'user_report'))
);

-- 4. recommendations 테이블 (추천 이력)
CREATE TABLE IF NOT EXISTS public.recommendations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    original_facility_id UUID NOT NULL REFERENCES public.facilities(id) ON DELETE SET NULL,
    recommended_facility_id UUID NOT NULL REFERENCES public.facilities(id) ON DELETE SET NULL,
    spot_score DOUBLE PRECISION NOT NULL,
    score_breakdown JSONB DEFAULT '{}'::jsonb,
    accepted BOOLEAN DEFAULT FALSE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 5. user_feedback 테이블 (피드백 루프)
CREATE TABLE IF NOT EXISTS public.user_feedback (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    recommendation_id UUID NOT NULL REFERENCES public.recommendations(id) ON DELETE CASCADE,
    action VARCHAR(20) NOT NULL CHECK (action IN ('accepted', 'rejected', 'ignored')),
    timestamp TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- --- 인덱스 설정 ---
-- congestion_logs: (facility_id, timestamp DESC) 복합 인덱스
CREATE INDEX IF NOT EXISTS idx_congestion_logs_facility_time
ON public.congestion_logs (facility_id, timestamp DESC);

-- recommendations: user_id 인덱스
CREATE INDEX IF NOT EXISTS idx_recommendations_user_id
ON public.recommendations (user_id);

-- user_feedback: user_id 인덱스
CREATE INDEX IF NOT EXISTS idx_user_feedback_user_id
ON public.user_feedback (user_id);


-- --- 트리거 함수: updated_at 자동 업데이트 ---
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ language 'plpgsql';

CREATE TRIGGER update_users_modtime
    BEFORE UPDATE ON public.users
    FOR EACH ROW
    EXECUTE PROCEDURE public.handle_updated_at();

CREATE TRIGGER update_facilities_modtime
    BEFORE UPDATE ON public.facilities
    FOR EACH ROW
    EXECUTE PROCEDURE public.handle_updated_at();


-- --- Realtime 활성화 ---
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    CREATE PUBLICATION supabase_realtime;
  END IF;
END $$;

ALTER PUBLICATION supabase_realtime ADD TABLE public.congestion_logs;
-- Realtime 활성화 확인 완료

-- ============================= migrations/20250523120001_rls.sql =============================
-- 1. RLS 활성화
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.facilities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.congestion_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recommendations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_feedback ENABLE ROW LEVEL SECURITY;

-- 2. 무한 재귀 조회를 방지하기 위한 Security Definer 헬퍼 함수 정의
-- RLS 정책 평가 시 users 테이블을 직접 셀프 조인하면 infinite recursion 에러가 발생합니다.
-- SECURITY DEFINER로 선언된 함수를 통해 auth.uid() 기준의 role을 안전하게 반환합니다.
CREATE OR REPLACE FUNCTION public.get_auth_user_role()
RETURNS VARCHAR
SECURITY DEFINER
SET search_path = public
LANGUAGE plpgsql AS $$
DECLARE
    v_role VARCHAR;
BEGIN
    SELECT role INTO v_role FROM users WHERE id = auth.uid();
    RETURN v_role;
END;
$$;


-- =========================================================================
-- [users] RLS 정책
-- =========================================================================

-- service_role은 전체 권한 허용
CREATE POLICY service_role_all_users ON public.users
    FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 본인 조회 또는 관리자(전체) 조회
CREATE POLICY select_users ON public.users FOR SELECT TO authenticated
    USING (
        id = auth.uid()
        OR public.get_auth_user_role() = 'admin'
    );

-- 본인 정보만 수정 가능
CREATE POLICY update_users ON public.users FOR UPDATE TO authenticated
    USING (id = auth.uid())
    WITH CHECK (id = auth.uid());


-- =========================================================================
-- [facilities] RLS 정책
-- =========================================================================

-- service_role 허용
CREATE POLICY service_role_all_facilities ON public.facilities
    FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 모든 인증된 사용자는 관광 POI 조회 가능
CREATE POLICY select_facilities ON public.facilities FOR SELECT TO authenticated
    USING (true);

-- 관리자(admin)만 POI 등록/수정/삭제 가능
CREATE POLICY admin_all_facilities ON public.facilities FOR ALL TO authenticated
    USING (public.get_auth_user_role() = 'admin')
    WITH CHECK (public.get_auth_user_role() = 'admin');


-- =========================================================================
-- [congestion_logs] RLS 정책
-- =========================================================================

-- service_role 허용 (백엔드 적재용)
CREATE POLICY service_role_all_logs ON public.congestion_logs
    FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 모든 인증된 사용자는 혼잡도 이력 조회 가능
CREATE POLICY select_logs ON public.congestion_logs FOR SELECT TO authenticated
    USING (true);

-- 관리자(admin)는 수동 이력 적재/관리가 가능하게 허용
CREATE POLICY admin_all_logs ON public.congestion_logs FOR ALL TO authenticated
    USING (public.get_auth_user_role() = 'admin')
    WITH CHECK (public.get_auth_user_role() = 'admin');


-- =========================================================================
-- [recommendations] RLS 정책
-- =========================================================================

-- service_role 허용 (FastAPI 추천 엔진 적재용)
CREATE POLICY service_role_all_recommendations ON public.recommendations
    FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 본인의 추천 이력 또는 관리자(전체) 조회 가능
CREATE POLICY select_recommendations ON public.recommendations FOR SELECT TO authenticated
    USING (
        user_id = auth.uid()
        OR public.get_auth_user_role() = 'admin'
    );


-- =========================================================================
-- [user_feedback] RLS 정책
-- =========================================================================

-- service_role 허용
CREATE POLICY service_role_all_feedback ON public.user_feedback
    FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 본인의 피드백 또는 관리자(전체) 조회 가능
CREATE POLICY select_feedback ON public.user_feedback FOR SELECT TO authenticated
    USING (
        user_id = auth.uid()
        OR public.get_auth_user_role() = 'admin'
    );

-- 본인 피드백만 작성(INSERT) 가능
CREATE POLICY insert_feedback ON public.user_feedback FOR INSERT TO authenticated
    WITH CHECK (user_id = auth.uid());

-- ============================= migrations/20250523120002_seed.sql =============================
-- =========================================================================
-- 1. 사용자 시드 데이터 (public.users)
-- =========================================================================
-- NOTE: auth.users는 Supabase Auth에서 관리하므로 직접 INSERT 불가.
-- 테스트 사용자는 Supabase Dashboard > Authentication > Users 에서 수동 생성 후
-- 아래 UUID를 생성된 사용자 UUID로 교체하여 public.users에 프로필을 등록합니다.
--
-- 예시 INSERT (사용자 생성 후 실행):
-- INSERT INTO public.users (id, nickname, preferred_categories, visit_time_pref, role)
-- VALUES
--   ('<생성된-uuid>', '경주여행자', '["restaurant","cafe","attraction"]'::jsonb, 'afternoon', 'tourist')
-- ON CONFLICT (id) DO NOTHING;


-- =========================================================================
-- 2. 관광 POI 시드 데이터 (facilities) — 경주 황리단길 일대
-- =========================================================================
-- 좌표계: 경주 황리단길/황남동 일대(중심 ≈ 35.836, 129.210). 프런트엔드/지도 기본값과 정합.
-- ⚠️ 수기 큐레이션(interim) 데이터 — 이름/좌표/운영시간은 TourAPI 연동(P1) 시 정합·갱신 예정.
-- 일부 POI는 황리단길 중심 150m 이내에 배치되어 fresh seed 에서도 반경 추천이 후보를 산출한다.
INSERT INTO public.facilities (id, name, type, latitude, longitude, capacity, operating_hours, features) VALUES
-- 음식점 (restaurant) - 4개
('f1000000-0000-0000-0000-000000000001', '황남쌈밥', 'restaurant', 35.8378, 129.2096, 60,
 '{"weekday": "10:30-21:00", "weekend": "10:30-21:00"}'::jsonb, '{"cuisine_tags": ["한식","쌈밥"], "signature_menu": "보리쌈밥정식", "barrier_free": true, "average_price": 13000}'::jsonb),
('f1000000-0000-0000-0000-000000000002', '교리김밥 황리단길점', 'restaurant', 35.8369, 129.2103, 30,
 '{"weekday": "08:00-18:00", "weekend": "08:00-18:00"}'::jsonb, '{"cuisine_tags": ["분식","김밥"], "signature_menu": "교리김밥", "average_price": 6000}'::jsonb),
('f1000000-0000-0000-0000-000000000003', '황리단길 한우국밥', 'restaurant', 35.8362, 129.2091, 50,
 '{"weekday": "09:00-20:00", "weekend": "09:00-20:00"}'::jsonb, '{"cuisine_tags": ["한식","국밥"], "signature_menu": "한우국밥", "barrier_free": false, "average_price": 10000}'::jsonb),
('f1000000-0000-0000-0000-000000000004', '경주 한정식 다온', 'restaurant', 35.8385, 129.2088, 80,
 '{"weekday": "11:00-21:30", "weekend": "11:00-21:30"}'::jsonb, '{"cuisine_tags": ["한식","한정식"], "signature_menu": "다온정식", "barrier_free": true, "average_price": 22000}'::jsonb),

-- 카페 (cafe) - 4개
('f2000000-0000-0000-0000-000000000001', '황리단길 감성카페 봄', 'cafe', 35.8366, 129.2099, 40,
 '{"weekday": "10:00-22:00", "weekend": "10:00-23:00"}'::jsonb, '{"signature_menu": "황남빵라떼", "instagrammable": true, "average_price": 6500}'::jsonb),
('f2000000-0000-0000-0000-000000000002', '한옥카페 다랑', 'cafe', 35.8372, 129.2085, 35,
 '{"weekday": "10:30-21:00", "weekend": "10:00-22:00"}'::jsonb, '{"signature_menu": "쑥라떼", "instagrammable": true, "barrier_free": false, "average_price": 7000}'::jsonb),
('f2000000-0000-0000-0000-000000000003', '첨성대뷰 루프탑카페', 'cafe', 35.8358, 129.2110, 50,
 '{"weekday": "11:00-22:00", "weekend": "11:00-23:00"}'::jsonb, '{"signature_menu": "에이드", "instagrammable": true, "barrier_free": true, "average_price": 7500}'::jsonb),
('f2000000-0000-0000-0000-000000000004', '십원빵 황리단길', 'cafe', 35.8375, 129.2094, 20,
 '{"weekday": "10:00-21:00", "weekend": "10:00-21:30"}'::jsonb, '{"signature_menu": "십원빵", "instagrammable": true, "average_price": 4000}'::jsonb),

-- 관광지 (attraction) - 4개
('f3000000-0000-0000-0000-000000000001', '대릉원(천마총)', 'attraction', 35.8389, 129.2099, 800,
 '{"weekday": "09:00-22:00", "weekend": "09:00-22:00"}'::jsonb, '{"barrier_free": true, "entry_fee": 3000, "category": "고분군"}'::jsonb),
('f3000000-0000-0000-0000-000000000002', '첨성대', 'attraction', 35.8347, 129.2189, 600,
 '{"weekday": "00:00-24:00", "weekend": "00:00-24:00"}'::jsonb, '{"barrier_free": true, "entry_fee": 0, "category": "유적"}'::jsonb),
('f3000000-0000-0000-0000-000000000003', '동궁과 월지', 'attraction', 35.8348, 129.2265, 700,
 '{"weekday": "09:00-22:00", "weekend": "09:00-22:00"}'::jsonb, '{"barrier_free": true, "entry_fee": 3000, "category": "야경"}'::jsonb),
('f3000000-0000-0000-0000-000000000004', '월정교', 'attraction', 35.8316, 129.2167, 400,
 '{"weekday": "00:00-24:00", "weekend": "00:00-24:00"}'::jsonb, '{"barrier_free": true, "entry_fee": 0, "category": "야경"}'::jsonb),

-- 문화시설 (culture) - 4개
('f4000000-0000-0000-0000-000000000001', '국립경주박물관', 'culture', 35.8297, 129.2278, 500,
 '{"weekday": "10:00-18:00", "weekend": "10:00-19:00", "closed": "monday"}'::jsonb, '{"barrier_free": true, "entry_fee": 0, "category": "박물관"}'::jsonb),
('f4000000-0000-0000-0000-000000000002', '경주 교촌마을', 'culture', 35.8296, 129.2156, 300,
 '{"weekday": "09:00-18:00", "weekend": "09:00-18:00"}'::jsonb, '{"barrier_free": false, "entry_fee": 0, "category": "한옥마을"}'::jsonb),
('f4000000-0000-0000-0000-000000000003', '경주 최부자댁', 'culture', 35.8302, 129.2161, 150,
 '{"weekday": "09:00-18:00", "weekend": "09:00-18:00", "closed": "monday"}'::jsonb, '{"barrier_free": false, "entry_fee": 0, "category": "고택"}'::jsonb),
('f4000000-0000-0000-0000-000000000004', '황리단길 공예공방거리', 'culture', 35.8360, 129.2085, 100,
 '{"weekday": "10:00-19:00", "weekend": "10:00-20:00"}'::jsonb, '{"barrier_free": true, "entry_fee": 0, "category": "공예"}'::jsonb)
ON CONFLICT (id) DO NOTHING;


-- =========================================================================
-- 3. 7일치 혼잡도 이력 데이터 생성 (congestion_logs)
-- =========================================================================
-- generate_series로 각 POI별 지난 7일(168시간)간 시간대별 관광 혼잡 패턴을 생성한다.
-- 산업(평일 점심·교대) 패턴이 아니라 관광 패턴: 주말·낮 시간대 포화, 카페 오후 피크, 박물관 월요일 휴관.
-- 혼잡도(lvl)를 LATERAL 로 1회 계산해 current_count(=capacity*lvl)와 congestion_level 에 일관 적용.
INSERT INTO public.congestion_logs (facility_id, timestamp, current_count, congestion_level, source)
SELECT
    f.id AS facility_id,
    t AS timestamp,
    ROUND(f.capacity * g.lvl) AS current_count,
    g.lvl AS congestion_level,
    CASE
        WHEN f.type IN ('attraction', 'culture') THEN 'traffic_cctv'
        WHEN f.type IN ('restaurant', 'cafe') THEN 'user_report'
        ELSE 'tour_api'
    END AS source
FROM
    public.facilities f
CROSS JOIN
    generate_series(
        timezone('utc'::text, date_trunc('hour', now()) - interval '7 days'),
        timezone('utc'::text, date_trunc('hour', now())),
        interval '1 hour'
    ) AS t
CROSS JOIN LATERAL (
    SELECT GREATEST(0.0, LEAST(1.0,
        CASE
            -- 음식점: 점심·저녁 피크, 주말 식사시간 포화
            WHEN f.type = 'restaurant' THEN
                CASE
                    WHEN EXTRACT(ISODOW FROM t) IN (6, 7) AND EXTRACT(HOUR FROM t) BETWEEN 11 AND 20 THEN 0.70 + random() * 0.28
                    WHEN EXTRACT(HOUR FROM t) BETWEEN 11 AND 13 THEN 0.60 + random() * 0.25
                    WHEN EXTRACT(HOUR FROM t) BETWEEN 17 AND 19 THEN 0.50 + random() * 0.25
                    WHEN EXTRACT(HOUR FROM t) BETWEEN 9 AND 21 THEN 0.15 + random() * 0.20
                    ELSE 0.02 + random() * 0.05
                END
            -- 카페: 오후 피크, 주말 종일 붐빔
            WHEN f.type = 'cafe' THEN
                CASE
                    WHEN EXTRACT(ISODOW FROM t) IN (6, 7) AND EXTRACT(HOUR FROM t) BETWEEN 11 AND 19 THEN 0.65 + random() * 0.30
                    WHEN EXTRACT(HOUR FROM t) BETWEEN 13 AND 18 THEN 0.50 + random() * 0.25
                    WHEN EXTRACT(HOUR FROM t) BETWEEN 9 AND 21 THEN 0.15 + random() * 0.20
                    ELSE 0.02 + random() * 0.05
                END
            -- 관광지: 낮 시간 피크, 주말 포화
            WHEN f.type = 'attraction' THEN
                CASE
                    WHEN EXTRACT(ISODOW FROM t) IN (6, 7) AND EXTRACT(HOUR FROM t) BETWEEN 10 AND 17 THEN 0.75 + random() * 0.23
                    WHEN EXTRACT(HOUR FROM t) BETWEEN 10 AND 17 THEN 0.45 + random() * 0.25
                    WHEN EXTRACT(HOUR FROM t) BETWEEN 9 AND 18 THEN 0.20 + random() * 0.20
                    ELSE 0.02 + random() * 0.05
                END
            -- 문화시설: 낮 시간 관람, 월요일 휴관, 주말 붐빔
            WHEN f.type = 'culture' THEN
                CASE
                    WHEN EXTRACT(ISODOW FROM t) = 1 THEN 0.0
                    WHEN EXTRACT(ISODOW FROM t) IN (6, 7) AND EXTRACT(HOUR FROM t) BETWEEN 10 AND 17 THEN 0.60 + random() * 0.30
                    WHEN EXTRACT(HOUR FROM t) BETWEEN 10 AND 17 THEN 0.35 + random() * 0.25
                    ELSE 0.03 + random() * 0.05
                END
            ELSE 0.10 + random() * 0.10
        END
    )) AS lvl
) AS g;

-- ============================= migrations/20260531220000_add_inquiries_table.sql =============================
-- 1. Create inquiries table
CREATE TABLE IF NOT EXISTS public.inquiries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
    user_name VARCHAR(100) NOT NULL,
    type VARCHAR(50) NOT NULL,
    title VARCHAR(255) NOT NULL,
    content TEXT NOT NULL,
    status VARCHAR(20) DEFAULT 'new' CHECK (status IN ('new', 'in_progress', 'resolved')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 2. Enable RLS
ALTER TABLE public.inquiries ENABLE ROW LEVEL SECURITY;

-- 3. Create RLS Policies
-- Allow anyone (anonymous or authenticated) to insert inquiries
CREATE POLICY "Allow anonymous or auth inserts on inquiries" 
ON public.inquiries FOR INSERT 
WITH CHECK (true);

-- Allow everyone to select, update, or delete inquiries for simplified testing and management
CREATE POLICY "Allow all select/update/delete on inquiries" 
ON public.inquiries FOR ALL 
USING (true);

-- 4. Create update trigger for updated_at
CREATE TRIGGER update_inquiries_modtime
    BEFORE UPDATE ON public.inquiries
    FOR EACH ROW
    EXECUTE PROCEDURE public.handle_updated_at();

-- ============================= migrations/20260601120000_tighten_inquiries_rls.sql =============================
-- =========================================================================
-- inquiries RLS 강화
-- =========================================================================
-- 배경: 20260531220000_add_inquiries_table.sql 의 "Allow all select/update/delete"
--   정책이 FOR ALL USING(true) 로 역할 한정 없이 선언돼, anon 키만으로 모든 사용자의 문의
--   (user_name/content 등 PII)를 조회·수정·삭제할 수 있었다(특히 무제한 DELETE = 데이터 유실 위험).
--
-- 조치: 과도한 FOR ALL 정책을 제거하고 SELECT/UPDATE 로만 좁힌다. DELETE 정책은 두지 않아
--   기본 거부(default deny)가 되게 한다 — 현재 어떤 UI 흐름도 inquiries DELETE 를 쓰지 않으므로
--   동작 보존. admin/support·mypage/support 의 조회·상태변경(resolve)·익명 insert 는 그대로 유지된다.
--
-- 적용: Supabase SQL Editor 또는 `supabase db push` 로 1회 실행(재실행해도 안전).

DROP POLICY IF EXISTS "Allow all select/update/delete on inquiries" ON public.inquiries;
DROP POLICY IF EXISTS "Allow select on inquiries" ON public.inquiries;
DROP POLICY IF EXISTS "Allow update on inquiries" ON public.inquiries;

CREATE POLICY "Allow select on inquiries"
ON public.inquiries FOR SELECT
USING (true);

CREATE POLICY "Allow update on inquiries"
ON public.inquiries FOR UPDATE
USING (true) WITH CHECK (true);

-- ============================= migrations/20260602120000_add_system_settings.sql =============================
-- =========================================================================
-- system_settings: 관리자 시스템 설정 (단일 행, id=1 고정)
-- =========================================================================
-- admin/settings 페이지가 점검모드·공지문구·혼잡 임계값·콜드스타트 가중치를 읽고/쓴다.
-- 모든 인증 사용자는 읽기 가능(앱 공지/점검 배너 표시용), 쓰기는 admin 만.
-- 적용: Supabase SQL Editor 또는 `supabase db push` 로 1회 실행(재실행해도 안전).

CREATE TABLE IF NOT EXISTS public.system_settings (
    id INT PRIMARY KEY DEFAULT 1,
    maintenance_mode BOOLEAN NOT NULL DEFAULT FALSE,
    notice_text TEXT NOT NULL DEFAULT '',
    congestion_threshold INT NOT NULL DEFAULT 80 CHECK (congestion_threshold BETWEEN 0 AND 100),
    coldstart_weight INT NOT NULL DEFAULT 50 CHECK (coldstart_weight BETWEEN 0 AND 100),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    -- 단일 행만 허용(설정 레코드는 항상 id=1 하나)
    CONSTRAINT system_settings_single_row CHECK (id = 1)
);

-- 기본 설정 행 시드 (없을 때만)
INSERT INTO public.system_settings (id, notice_text)
VALUES (1, '경주 황리단길 실시간 혼잡도와 대안 장소 추천을 제공합니다. 축제·행사 기간에는 혼잡도가 평소보다 높을 수 있습니다.')
ON CONFLICT (id) DO NOTHING;

-- updated_at 자동 갱신 (init.sql 의 handle_updated_at 재사용)
DROP TRIGGER IF EXISTS update_system_settings_modtime ON public.system_settings;
CREATE TRIGGER update_system_settings_modtime
    BEFORE UPDATE ON public.system_settings
    FOR EACH ROW
    EXECUTE PROCEDURE public.handle_updated_at();

-- --- RLS ---
ALTER TABLE public.system_settings ENABLE ROW LEVEL SECURITY;

-- service_role(백엔드) 전체 권한
DROP POLICY IF EXISTS service_role_all_settings ON public.system_settings;
CREATE POLICY service_role_all_settings ON public.system_settings
    FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 모든 인증 사용자 읽기 (앱이 점검모드/공지 배너를 읽어야 함)
DROP POLICY IF EXISTS select_settings ON public.system_settings;
CREATE POLICY select_settings ON public.system_settings
    FOR SELECT TO authenticated USING (true);

-- 수정은 admin 만 (rls.sql 의 get_auth_user_role 재사용; JWT role 이 아닌 users.role 로 판정)
DROP POLICY IF EXISTS admin_update_settings ON public.system_settings;
CREATE POLICY admin_update_settings ON public.system_settings
    FOR UPDATE TO authenticated
    USING (public.get_auth_user_role() = 'admin')
    WITH CHECK (public.get_auth_user_role() = 'admin');

-- ============================= migrations/20260602130000_relax_dashboard_rls.sql =============================
-- [프로토타입] 관리자 인증을 Firebase(Identity Platform)로 이관하면서, 관리자는 Supabase 세션이 없다.
-- admin 대시보드/리포트가 createPublicClient(anon)로도 실데이터를 읽도록, 대시보드용 '읽기' 테이블을
-- anon SELECT 허용으로 완화한다.
--   · 쓰기 및 기존 admin/authenticated RLS 정책은 그대로 유지(워커=authenticated 도 기존대로 동작).
--   · 주의: congestion_logs/recommendations/user_feedback/facilities 의 '읽기'가 공개된다(프로토타입 허용 결정).
-- 멱등: 재실행 가능하도록 DROP IF EXISTS 후 CREATE.

DROP POLICY IF EXISTS anon_select_facilities ON public.facilities;
CREATE POLICY anon_select_facilities ON public.facilities
    FOR SELECT TO anon USING (true);

DROP POLICY IF EXISTS anon_select_logs ON public.congestion_logs;
CREATE POLICY anon_select_logs ON public.congestion_logs
    FOR SELECT TO anon USING (true);

DROP POLICY IF EXISTS anon_select_recommendations ON public.recommendations;
CREATE POLICY anon_select_recommendations ON public.recommendations
    FOR SELECT TO anon USING (true);

DROP POLICY IF EXISTS anon_select_feedback ON public.user_feedback;
CREATE POLICY anon_select_feedback ON public.user_feedback
    FOR SELECT TO anon USING (true);

-- ============================= migrations/20260608120000_add_user_preference_vectors.sql =============================
-- user_preference_vectors: 사용자 8차원 선호 벡터 저장소.
-- (대회 종료 후 GCP Firestore 선호벡터 저장소를 제거하고 Supabase 테이블로 이전 — 로컬 전용 전환.)
-- 백엔드(FastAPI)는 service_role 로 적재/조회하고, 사용자는 본인 벡터만 조회한다.

CREATE TABLE IF NOT EXISTS public.user_preference_vectors (
    user_id UUID PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
    vector JSONB NOT NULL DEFAULT '[]'::jsonb,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.user_preference_vectors ENABLE ROW LEVEL SECURITY;

-- service_role 전체 허용 (FastAPI 추천 엔진이 선호벡터 적재/조회/갱신)
CREATE POLICY service_role_all_pref_vectors ON public.user_preference_vectors
    FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 본인 선호 벡터만 조회 가능 (authenticated). 쓰기는 service_role 백엔드 경유라 별도 정책 없음.
CREATE POLICY select_own_pref_vector ON public.user_preference_vectors FOR SELECT TO authenticated
    USING (user_id = auth.uid());

-- updated_at 자동 갱신 (handle_updated_at 은 20250523120000_init.sql 에서 정의됨)
CREATE TRIGGER update_user_pref_vectors_modtime
    BEFORE UPDATE ON public.user_preference_vectors
    FOR EACH ROW
    EXECUTE PROCEDURE public.handle_updated_at();

-- ============================= migrations/20260707120000_security_hardening.sql =============================
-- =========================================================================
-- 보안 강화 (2026-07-07 전방위 감사 후속) — docs/IMPROVEMENT_PLAN.md WS-A-1/2
-- =========================================================================
-- 1) [P0] users 자기 role 승격(privilege escalation) 차단
--    기존 update_users 의 WITH CHECK 이 행 소유권만 검증해, 로그인 사용자가
--    `UPDATE users SET role='admin'` 으로 자기 role 을 바꿔 admin 전용 정책
--    (admin_all_facilities / admin_all_logs / admin_update_settings)을 탈취할 수 있었다.
-- 2) [P1] anon 의 recommendations / user_feedback 전체 열람 제거
--    (relax_dashboard_rls 가 열었던 사용자 단위 행위 데이터 노출. 관리자 대시보드의
--     해당 지표는 FastAPI /api/v1/admin/metrics — service_role — 경유로 대체된다.)
-- 3) [P1] inquiries 의 무제한(public) 읽기/수정 제거 — PII(user_name/content) 보호.
--    익명 문의 '접수'(INSERT) 는 유지. 관리자 목록/상태변경은 FastAPI /api/v1/admin/inquiries 경유.
-- 4) [P1] recommendations FK 의 NOT NULL + ON DELETE SET NULL 모순 해소
--    (POI 삭제 시 SET NULL 이 NOT NULL 제약을 위반해 삭제가 런타임 에러로 실패했다.
--     이력 보존 의도에 맞게 NULL 허용으로 변경.)
-- 멱등: 재실행 가능하도록 DROP IF EXISTS 후 CREATE.

-- 1) users: 본인 행만 수정 가능 + role 은 변경 불가(권한 상승 차단)
--    get_auth_user_role() 은 SECURITY DEFINER 라 users 정책 안에서 재귀 없이 기존 role 을 읽는다.
--    (동일 문장 스냅샷 기준이므로 NEW.role = OLD.role 강제와 동치 — role 변경은 service_role 전용.)
DROP POLICY IF EXISTS update_users ON public.users;
CREATE POLICY update_users ON public.users FOR UPDATE TO authenticated
    USING (id = auth.uid())
    WITH CHECK (
        id = auth.uid()
        AND role = public.get_auth_user_role()
    );

-- 2) anon 의 사용자 행위 데이터 열람 제거 (facilities/congestion_logs 공개 읽기는 공용 데이터라 유지)
DROP POLICY IF EXISTS anon_select_recommendations ON public.recommendations;
DROP POLICY IF EXISTS anon_select_feedback ON public.user_feedback;

-- 3) inquiries: 무제한 SELECT/UPDATE 정책 제거 → 본인 또는 admin 만
DROP POLICY IF EXISTS "Allow select on inquiries" ON public.inquiries;
DROP POLICY IF EXISTS "Allow update on inquiries" ON public.inquiries;

CREATE POLICY select_own_or_admin_inquiries ON public.inquiries FOR SELECT TO authenticated
    USING (user_id = auth.uid() OR public.get_auth_user_role() = 'admin');

CREATE POLICY admin_update_inquiries ON public.inquiries FOR UPDATE TO authenticated
    USING (public.get_auth_user_role() = 'admin')
    WITH CHECK (public.get_auth_user_role() = 'admin');

-- 4) recommendations FK: 이력 보존형 SET NULL 이 실제로 동작하도록 NOT NULL 해제
ALTER TABLE public.recommendations ALTER COLUMN original_facility_id DROP NOT NULL;
ALTER TABLE public.recommendations ALTER COLUMN recommended_facility_id DROP NOT NULL;

-- ============================= migrations/20260707130000_add_tourapi_fields.sql =============================
-- TourAPI 필드 추가 (2026-07-07) — docs/IMPROVEMENT_PLAN.md WS-B-3
-- 한국관광공사 TourAPI 적재(scripts/ingest_tourapi.py)를 위한 **가산적(additive)** 스키마 확장.
--
-- 설계 결정: 테이블명은 `facilities` 를 유지한다. IMPROVEMENT_PLAN 의 facilities→pois 개명은
--   백엔드 .from("facilities")·프론트 참조 전면 수정을 동반하는 침습적 변경이라
--   D2(스키마 소스 오브 트루스) 결정 확정 전까지 보류한다. 본 마이그레이션은 컬럼 추가만 수행.
--
-- 적용: Supabase SQL Editor 또는 `supabase db push` 로 1회 실행(재실행해도 안전 — IF NOT EXISTS).

-- TourAPI 콘텐츠 식별자 (upsert 기준키)
ALTER TABLE public.facilities ADD COLUMN IF NOT EXISTS contentid VARCHAR(20);

-- TourAPI 관광타입 (관광지 12 / 문화시설 14 / 음식점 39)
ALTER TABLE public.facilities ADD COLUMN IF NOT EXISTS contenttypeid INTEGER;

-- 주소(addr1)
ALTER TABLE public.facilities ADD COLUMN IF NOT EXISTS address TEXT;

-- 무장애(barrier-free) 여부 — detailInfo2 기반. NULL = 정보 없음(미상)
ALTER TABLE public.facilities ADD COLUMN IF NOT EXISTS barrier_free BOOLEAN;

-- 대표 이미지(firstimage)
ALTER TABLE public.facilities ADD COLUMN IF NOT EXISTS image_url TEXT;

-- contentid 부분 유니크 인덱스: TourAPI 적재분의 upsert(on_conflict) 기준.
-- 부분(partial) 인덱스로 두어 contentid 가 NULL 인 기존 수동 시드 행들과 공존 가능하게 한다.
CREATE UNIQUE INDEX IF NOT EXISTS uq_facilities_contentid
ON public.facilities (contentid) WHERE contentid IS NOT NULL;

-- ============================= migrations/20260707140000_add_preference_note.sql =============================
-- users.preference_note 추가 (2026-07-07) — docs/IMPROVEMENT_PLAN.md WS-B-6 / §1 D2
-- 원래 apps/api/sql/add_preference_note.sql 로 방치되어 있던 고아 SQL을
-- D2 결정(migrations/ 단일 소스 오브 트루스)에 따라 정식 마이그레이션으로 승격했다.
-- (승격 전에는 신규 셋업에서 이 컬럼이 조용히 누락되어 자연어 선호 기능의 DB 보존이 실패했다.)
--
-- 자연어 선호 기능(선택): 사용자가 말한 원문 + AI 요약을 보관할 컬럼.
-- 없어도 동작한다(서버가 저장 실패를 무시함).
--
--   POST /api/v1/preferences/parse 가 다음 형태로 기록:
--   { "text": "조용한 한옥카페 선호", "summary": "카페 중심으로 조용한 곳 선호로 이해했어요." }

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS preference_note jsonb;

-- ============================= migrations/20260707150000_add_coupon_incentive.sql =============================
-- 인센티브 항(w3) 데이터 — D1 재결정(2026-07-07): '쿠폰 강도 + 수요 재배치 기여' 결합형.
--   incentive = 0.5 × min(1, coupon_rate/0.20) + 0.5 × max(0, 원본혼잡 − 후보 도착시점 예측혼잡)
-- 쿠폰을 0/1 로 두는 대신 제휴 등급(할인율)을 연속값으로 반영하고, InduSpot 에서 검증된
-- 혼잡분산 항을 도착시점 예측 기준으로 유지한다. 산식 구현: apps/api/app/services/spot/score.py,
-- 상수 공유: packages/shared-types/spot.ts (CI 패리티 테스트로 정합 강제).

-- coupon_rate: 제휴 가맹점 할인율 (0.10 = 10%). 0 = 제휴 없음. 상한은 산식에서 20% 캡.
ALTER TABLE public.facilities ADD COLUMN IF NOT EXISTS coupon_rate DOUBLE PRECISION NOT NULL DEFAULT 0
    CHECK (coupon_rate >= 0 AND coupon_rate <= 1);

-- 데모용 제휴 가맹점 시드: 핫스팟(첨성대·대릉원 등)이 아닌 '분산 목적지' 위주로 등급을 달리 지정해
-- 쿠폰 강도가 수요 재배치 방향으로 차등 작동하는 모습을 시연한다.
-- (TourAPI 적재 행은 contentid 기준이라 name 매칭 무해 — 기본 0 유지.)
UPDATE public.facilities SET coupon_rate = 0.20 WHERE name IN ('황리단길 한우국밥', '황리단길 공예공방거리');
UPDATE public.facilities SET coupon_rate = 0.15 WHERE name IN ('경주 한정식 다온', '한옥카페 다랑');
UPDATE public.facilities SET coupon_rate = 0.10 WHERE name IN ('월정교', '경주 최부자댁');

-- ============================= migrations/20260710120000_add_congestion_timestamp_index.sql =============================
-- congestion_logs: timestamp 단독 인덱스 — 관리자 대시보드 timestamp 범위조회 최적화.
-- 대시보드는 facility_id 없이 timestamp 범위로만 조회한다(.gte/.lte/.order('timestamp')).
-- 기존 (facility_id, timestamp DESC) 복합 인덱스는 선두 컬럼이 facility_id 라
-- timestamp 단독 필터를 타지 못해 seq scan + sort 가 발생 → timestamp 단일 btree 로 해소.
CREATE INDEX IF NOT EXISTS idx_congestion_logs_timestamp
ON public.congestion_logs (timestamp DESC);

-- ============================= migrations/20260710130000_add_user_coupons.sql =============================
-- user_coupons: 사용자 인센티브 지갑('내 쿠폰함').
-- 배경: SPOT 점수의 w3 인센티브 항은 이미 facilities.coupon_rate(제휴 할인율)을 소비하지만
--   (20260707150000_add_coupon_incentive.sql), 그 값이 고객에게는 보이지 않았다.
--   분산 추천을 '수락'하면 실제 쿠폰이 지갑에 발급되도록 이 테이블로 노출한다.
-- 쓰기 경로: FastAPI /api/v1/coupons/issue (service_role) 만 발급/갱신한다.
--   사용자는 본인 쿠폰만 조회한다(20260707120000_security_hardening.sql 의 하드닝 스타일 미러).

CREATE TABLE IF NOT EXISTS public.user_coupons (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    facility_id UUID NOT NULL REFERENCES public.facilities(id) ON DELETE CASCADE,
    -- 발급 시점의 제휴 할인율 스냅샷(0.10 = 10%). facilities.coupon_rate 와 동일한 0~1 CHECK.
    coupon_rate DOUBLE PRECISION NOT NULL CHECK (coupon_rate >= 0 AND coupon_rate <= 1),
    status TEXT NOT NULL DEFAULT 'issued' CHECK (status IN ('issued', 'used')),
    issued_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    used_at TIMESTAMP WITH TIME ZONE,
    -- 한 시설당 사용자 1장 — 재발급은 upsert(on conflict)로 할인율/상태를 갱신한다.
    UNIQUE (user_id, facility_id)
);

-- 본인 쿠폰 목록 조회용 인덱스(내 쿠폰함 = user_id 필터).
CREATE INDEX IF NOT EXISTS idx_user_coupons_user_id ON public.user_coupons (user_id);

-- RLS: 하드닝 스타일 — 읽기는 본인 행만, 쓰기(INSERT/UPDATE)는 service_role(FastAPI) 전용.
--   (anon/authenticated 쓰기 정책 없음 → 발급은 반드시 신뢰 경로를 거친다.)
ALTER TABLE public.user_coupons ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_coupons_select_own ON public.user_coupons;
CREATE POLICY user_coupons_select_own ON public.user_coupons FOR SELECT TO authenticated
    USING (auth.uid() = user_id);

-- service_role 전체 허용(발급/사용 처리). RLS 우회는 이 신뢰 경로 안에서만 일어난다.
DROP POLICY IF EXISTS user_coupons_service_all ON public.user_coupons;
CREATE POLICY user_coupons_service_all ON public.user_coupons
    FOR ALL TO service_role USING (true) WITH CHECK (true);

-- ============================= migrations/20260710160000_handle_new_user.sql =============================
-- =========================================================================
-- auth.users INSERT → public.users 자동 프로비저닝 (익명/신규 인증 사용자 대응)
-- =========================================================================
-- 배경: 관광객 무마찰 익명 로그인(supabase.auth.signInAnonymously — apps/web SessionBootstrap) 도입으로
--   모든 방문자가 실제 auth.users 행을 갖게 된다. 그러나 백엔드 recommendations.fetch_user 는 매칭되는
--   public.users 행이 없으면 404("사용자 정보를 찾을 수 없습니다.")를 던져 추천/코스/쿠폰 흐름을 막는다.
--   따라서 신규 auth 사용자(익명 포함)마다 대응하는 public.users 행이 즉시 존재해야 한다.
--   이 트리거가 그 간극을 메운다 — Supabase 표준 handle_new_user 패턴.
--
-- 동작: auth.users 에 행이 INSERT 될 때(익명 포함) 같은 id 로 public.users 행을 만든다.
--   - SECURITY DEFINER + SET search_path=public: auth 스키마 트리거가 함수 소유자(RLS 우회) 권한으로
--     public.users(RLS 적용 테이블)에 안전하게 INSERT 한다. (기존 get_auth_user_role 과 동일 관용구.)
--   - preferred_categories 는 스키마 기본값('[]'::jsonb)과 동일하게 명시 — 콜드스타트 선호벡터의 안전한 기본.
--     (role='tourist', created_at/updated_at 은 컬럼 DEFAULT, nickname/visit_time_pref 는 NULL 허용.)
--   - ON CONFLICT (id) DO NOTHING: 이미 존재하는 행을 덮어쓰지 않는다 → 기존 사용자 보존 + 재실행 안전.
-- 멱등: 함수는 CREATE OR REPLACE, 트리거는 DROP IF EXISTS 후 재생성.
--
-- ⚠️ 이 마이그레이션만으로 익명 로그인이 켜지지는 않는다(트리거는 '가입 후 프로비저닝'만 담당).
--    실제 활성화하려면 Supabase 대시보드에서
--    Authentication → Sign In / Providers → "Allow anonymous sign-ins" 를 켜야 한다.

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
SECURITY DEFINER
SET search_path = public
LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO public.users (id, preferred_categories)
    VALUES (NEW.id, '[]'::jsonb)
    ON CONFLICT (id) DO NOTHING;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_new_user();

-- ============================= migrations/20260710170000_add_coupon_expiry.sql =============================
-- user_coupons.expires_at: 쿠폰 만료(발급 시각 + 7일).
-- 배경: 발급된 쿠폰이 영구 유효라 인센티브의 '지금 분산하면 이득' 긴급성이 사라졌다.
--   발급 시 만료시각을 못박고, /api/v1/coupons/mine 은 만료를 파생 status('expired')로 노출,
--   /api/v1/coupons/{id}/use 는 만료 쿠폰이면 409 로 거부한다.
-- DB status CHECK 는 issued/used 불변(만료는 애플리케이션 파생) — 이력/제약 단순성 유지.

ALTER TABLE public.user_coupons ADD COLUMN IF NOT EXISTS expires_at TIMESTAMP WITH TIME ZONE;

-- 기존 발급분 백필: issued_at + 7일. (NULL 인 행만 갱신 — 재실행 안전.)
UPDATE public.user_coupons
   SET expires_at = issued_at + interval '7 days'
 WHERE expires_at IS NULL;

-- ============================= migrations/20260710171000_add_user_report_count.sql =============================
-- users.report_count: 혼잡 제보 누적 횟수(제보 보상 게이팅용).
-- 배경: 크라우드소싱 혼잡 제보(POST /api/v1/reports/congestion) 참여를 현물 보상으로 유도한다.
--   제보 3건마다 해당 시설이 제휴(coupon_rate>0)면 쿠폰을 발급(reports 라우터)한다.
-- NOT NULL DEFAULT 0: 기존 사용자도 0 에서 시작(백필 불필요).

ALTER TABLE public.users ADD COLUMN IF NOT EXISTS report_count INT NOT NULL DEFAULT 0;

-- ============================= migrations/20260710172000_congestion_source_honesty.sql =============================
-- congestion_logs.source 정직화 — 실 CCTV/TourAPI 인제스트가 아직 없다(현재 데이터는 전부 합성).
-- 1) source CHECK 제약에 'seed'(시드 합성)·'simulated'(관리자 피크 시뮬)을 추가한다.
-- 2) 데이터 정직화 UPDATE: 실측처럼 보이던 'traffic_cctv'/'tour_api' 라벨(실제로는 전부 시드 합성)을
--    'seed' 로 교정한다. (사용자 제보 'user_report'·관리자 수동 'event' 는 실제 출처라 그대로 둔다.)
--    infrastructures.simulate_peak 는 이제 'simulated' 로 기록한다(코드측 반영).
-- 재실행 안전: DROP CONSTRAINT IF EXISTS 후 재생성. UPDATE 는 제약 해제 상태에서 수행해 순서 무관.

ALTER TABLE public.congestion_logs DROP CONSTRAINT IF EXISTS congestion_logs_source_check;

UPDATE public.congestion_logs
   SET source = 'seed'
 WHERE source IN ('traffic_cctv', 'tour_api');

ALTER TABLE public.congestion_logs
    ADD CONSTRAINT congestion_logs_source_check
    CHECK (source IN ('traffic_cctv', 'tour_api', 'event', 'user_report', 'seed', 'simulated'));

-- ============================= migrations/20260710173000_add_app_events.sql =============================
-- app_events: 경량 제품 분석 이벤트(무인증 POST /api/v1/events/track 적재).
-- 배경: 리텐션/퍼널 계측(랜딩 조회·추천 수락·쿠폰 사용 등)을 남길 곳이 없었다.
--   민감정보가 아닌 익명 이벤트만 기록하며 user_id 는 선택(익명 세션 허용, FK 없음 — 경량 로그).
-- 쓰기/읽기 모두 service_role(FastAPI) 전용 — anon/authenticated 정책 부재로 직접 접근을 차단한다.

CREATE TABLE IF NOT EXISTS public.app_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID,                                   -- 선택(무인증 트래킹은 NULL). FK 미설정(경량 로그).
    event TEXT NOT NULL,                            -- 이벤트명(<=64자, 애플리케이션에서 상한 검증)
    props JSONB NOT NULL DEFAULT '{}'::jsonb,       -- 부가 속성(<=1KB, 애플리케이션에서 상한 검증)
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- 최근 이벤트 조회(퍼널/리텐션 분석) 인덱스.
CREATE INDEX IF NOT EXISTS idx_app_events_created_at ON public.app_events (created_at DESC);

ALTER TABLE public.app_events ENABLE ROW LEVEL SECURITY;

-- service_role 전용(insert/select 포함 전체). anon/authenticated 정책 부재 → 직접 접근 거부.
DROP POLICY IF EXISTS app_events_service_all ON public.app_events;
CREATE POLICY app_events_service_all ON public.app_events
    FOR ALL TO service_role USING (true) WITH CHECK (true);

-- ============================= migrations/20260713090000_add_detail_common_fields.sql =============================
-- 상세 공통 필드 추가 (2026-07-13) — POI 상세 카드(A2)용 TourAPI detailCommon2 확장.
-- scripts/ingest_tourapi.py --details 가 detailCommon2 응답에서 채우는 **가산적(additive)** 스키마 확장.
--
-- 설계 결정: 전부 nullable TEXT — 실데이터가 있을 때만 저장한다('지어내지 않기' 원칙).
--   detailCommon2 미조회/미제공 행은 NULL 로 남고, 프런트는 값이 있을 때만 조건부 렌더한다.
--
-- 적용: Supabase SQL Editor 또는 `supabase db push` 로 1회 실행(재실행해도 안전 — IF NOT EXISTS).

-- 전화번호(tel)
ALTER TABLE public.facilities ADD COLUMN IF NOT EXISTS phone TEXT;

-- 홈페이지 URL(homepage — anchor HTML 로 오면 href 만 추출해 저장)
ALTER TABLE public.facilities ADD COLUMN IF NOT EXISTS homepage TEXT;

-- 개요/소개 텍스트(overview)
ALTER TABLE public.facilities ADD COLUMN IF NOT EXISTS overview TEXT;

-- ============================= migrations/20260715100000_merchant_timesales.sql =============================
-- merchant_timesales: 소상공인 '내 가게 대시보드'(머천트 콘솔) 셀프 타임세일.
-- 배경: 사장님이 직접 15/20/30% 할인율 × 1/2/3시간 지속시간의 한시적 타임세일을 발행/취소할 수 있게 한다.
--   (apps/api/app/routers/merchant.py POST/GET /api/v1/merchant/timesale, /timesale/cancel 이 유일한 쓰기 경로.)
-- ⚠️ 발행이 추천 랭킹(score.py)에 즉시 반영되지는 않는다 — 랭킹 인센티브 연동은 2단계 예정(이번 스코프 아님).
-- 쓰기 경로: FastAPI merchant 라우터(service_role, X-Merchant-Token 가드)만 INSERT/UPDATE(취소) 한다.
--   사장님 프런트(apps/web/app/merchant/*)는 anon 으로 활성 목록만 읽는다(user_coupons 하드닝 스타일 미러).

CREATE TABLE IF NOT EXISTS public.merchant_timesales (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    facility_id UUID NOT NULL REFERENCES public.facilities(id) ON DELETE CASCADE,
    -- 타임세일 할인율(0 초과 ~ 0.5 이하). facilities.coupon_rate(0~1)보다 좁은 상한 —
    -- 셀프서비스 타임세일은 사장님이 직접 발행하므로 남용 방지 캡을 둔다.
    rate NUMERIC NOT NULL CHECK (rate > 0 AND rate <= 0.5),
    starts_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    ends_at TIMESTAMP WITH TIME ZONE NOT NULL,
    canceled_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- 활성 타임세일 조회(facility_id + 미취소 + 미만료)용 인덱스.
CREATE INDEX IF NOT EXISTS idx_merchant_timesales_facility ON public.merchant_timesales (facility_id);

-- RLS: user_coupons(20260710130000) 하드닝 스타일 미러 — 읽기는 anon 허용(대시보드/지도 노출용),
--   쓰기(INSERT/UPDATE)는 service_role(FastAPI merchant 라우터) 전용.
ALTER TABLE public.merchant_timesales ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS merchant_timesales_select_anon ON public.merchant_timesales;
CREATE POLICY merchant_timesales_select_anon ON public.merchant_timesales
    FOR SELECT TO anon USING (true);

DROP POLICY IF EXISTS merchant_timesales_select_authenticated ON public.merchant_timesales;
CREATE POLICY merchant_timesales_select_authenticated ON public.merchant_timesales
    FOR SELECT TO authenticated USING (true);

-- service_role 전체 허용(발행/취소). RLS 우회는 이 신뢰 경로 안에서만 일어난다.
DROP POLICY IF EXISTS merchant_timesales_service_all ON public.merchant_timesales;
CREATE POLICY merchant_timesales_service_all ON public.merchant_timesales
    FOR ALL TO service_role USING (true) WITH CHECK (true);

-- ============================= migrations/20260715110000_facility_is_active.sql =============================
-- 폐업·표출중단 자동 감지(2차 기획 1위) — facilities.is_active.
-- scripts/ingest_tourapi.py 의 --sync 스텝이 TourAPI areaBasedSyncList2 의 showflag 를 실측
-- 대조해 이 컬럼을 갱신한다(showflag='0' → false, showflag='1' → true 복구).
--
-- 실측(2026-07-15, areaCode=35+sigunguCode=2=경주, 587건 전수 스캔): showflag 는 문자열
-- '1'(표출)/'0'(비표출) 두 값만 관측됨(제3값 없음) — 판정 로직은 이 두 값 기준으로 확정 구현한다.
--
-- 설계 결정: NOT NULL DEFAULT true. 컬럼 추가 시 기존 행 전부가 DEFAULT 로 자동 backfill 되므로
--   (Postgres ADD COLUMN ... NOT NULL DEFAULT 관례 — coupon_rate 컬럼과 동일 패턴) 별도 UPDATE 문이
--   필요 없고, 백엔드 필터도 null 분기 없이 단순 `.eq('is_active', true)` 로 충분하다.
--
-- 적용: Supabase SQL Editor 또는 `supabase db push` 로 1회 실행(재실행해도 안전 — IF NOT EXISTS).
-- ⚠️ 사람 작업 — 원격 DB 적용 전까지 백엔드 필터/ingest 동기화 스텝은 컬럼 부재(42703)를 감지해
--   필터 없이(또는 갱신 생략) 폴백하도록 구현되어 있다(오탐/500 방지, 정직한 저하).
ALTER TABLE public.facilities ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true;

-- 비표출(폐업 추정) 시설 조회/집계용 부분 인덱스 — 활성 다수 대비 비활성은 소수라
-- uq_facilities_contentid 와 동일한 부분 인덱스 관례를 따른다.
CREATE INDEX IF NOT EXISTS idx_facilities_is_active_false
ON public.facilities (is_active) WHERE is_active = false;

-- ============================= migrations/20260715110001_ingest_requests.sql =============================
-- admin_ingest_requests: TourAPI 실시간 키워드 검색 결과의 적재 요청(대기 큐).
-- 배경(2위 실시간 키워드 게이트웨이): 관광객이 지도 검색에서 0건(적재 85곳 밖 POI)을 만나면
--   TourAPI 키워드 검색(searchKeyword2)으로 폴백해 결과를 보여주되, 그 자리에서 즉시
--   facilities 에 적재하지 않고 "다음 배치 추가 요청"만 큐잉한다(운영자 검수 게이트 — 무단 대량
--   적재/오탐 방지). 관리자(admin/infrastructure)가 승인하면 백엔드가 detailCommon2/Intro2 로
--   단건 인제스트한 뒤 이 행을 status='approved' 로 갱신한다.
--   (apps/api/app/routers/search.py 가 유일한 쓰기/갱신 경로.)
--
-- 쓰기는 전부 FastAPI(service_role) 경유:
--   - POST /api/v1/search/ingest-request 는 무인증이지만 service_role 로 INSERT/upsert 한다
--     (라우터 자체의 IP 레이트리밋이 1차 방어선).
--   - GET /api/v1/search/ingest-requests, POST /api/v1/search/ingest-requests/approve 는
--     require_admin(X-Admin-Authorization) 가드 뒤에서 service_role 로 조회/갱신한다.
-- anon/authenticated 직접 접근 정책은 두지 않는다(security_hardening.sql 의 보수적 기본 거부 관례).

CREATE TABLE IF NOT EXISTS public.admin_ingest_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    -- TourAPI contentid. UNIQUE 제약은 라우터의 upsert(on_conflict='contentid', ignore_duplicates=True)가
    -- "이미 요청된 곳 재요청은 무시"를 DB 레벨에서 보장하는 데 필요하다(중복 요청 방지).
    contentid TEXT NOT NULL UNIQUE,
    name TEXT,
    content_type_id INT,
    -- 익명 요청 허용(무인증 엔드포인트) — FK 미설정(app_events.user_id 와 동일한 경량 로그 관례).
    requested_by UUID,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    approved_at TIMESTAMP WITH TIME ZONE
);

-- 관리자 대기 목록 조회(status='pending' 최신순) 인덱스.
CREATE INDEX IF NOT EXISTS idx_admin_ingest_requests_status_created
    ON public.admin_ingest_requests (status, created_at DESC);

ALTER TABLE public.admin_ingest_requests ENABLE ROW LEVEL SECURITY;

-- service_role 전용(app_events/merchant_timesales 쓰기 정책과 동일 관례).
-- anon/authenticated 정책 부재 → 직접 접근은 기본 거부된다(백엔드 신뢰 경로만 허용).
DROP POLICY IF EXISTS admin_ingest_requests_service_all ON public.admin_ingest_requests;
CREATE POLICY admin_ingest_requests_service_all ON public.admin_ingest_requests
    FOR ALL TO service_role USING (true) WITH CHECK (true);

-- ============================= migrations/20260715120000_tourism_insights.sql =============================
-- 관광공사 관광지 집중률 30일 전망. POI 실시간 혼잡과 의미가 다르므로 congestion_logs에 섞지 않는다.
CREATE TABLE IF NOT EXISTS public.tourism_concentration_forecasts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tourist_attraction_code TEXT,
    tourist_attraction_name TEXT NOT NULL,
    forecast_date DATE NOT NULL,
    concentration_rate NUMERIC NOT NULL CHECK (concentration_rate BETWEEN 0 AND 100),
    raw JSONB NOT NULL DEFAULT '{}'::jsonb,
    fetched_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tourist_attraction_name, forecast_date)
);

CREATE INDEX IF NOT EXISTS idx_tourism_concentration_date
    ON public.tourism_concentration_forecasts (forecast_date, tourist_attraction_name);

ALTER TABLE public.tourism_concentration_forecasts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tourism_concentration_service_all ON public.tourism_concentration_forecasts;
CREATE POLICY tourism_concentration_service_all ON public.tourism_concentration_forecasts
    FOR ALL TO service_role USING (true) WITH CHECK (true);

-- Tmap 이동 기반 연관 관광지와 지역 수요 API는 제공 스키마 변경에 대비해 원문도 보존한다.
CREATE TABLE IF NOT EXISTS public.tourism_insight_snapshots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    insight_type TEXT NOT NULL CHECK (insight_type IN ('related_attraction', 'regional_stay', 'regional_spend')),
    reference_period TEXT NOT NULL,
    region_code TEXT NOT NULL DEFAULT '47130',
    payload JSONB NOT NULL,
    fetched_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (insight_type, reference_period, region_code)
);

ALTER TABLE public.tourism_insight_snapshots ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tourism_insights_service_all ON public.tourism_insight_snapshots;
CREATE POLICY tourism_insights_service_all ON public.tourism_insight_snapshots
    FOR ALL TO service_role USING (true) WITH CHECK (true);

-- detailImage2 서브 이미지. firstimage 대표 URL과 구분해 순서를 보존한다.
ALTER TABLE public.facilities
    ADD COLUMN IF NOT EXISTS gallery_images JSONB NOT NULL DEFAULT '[]'::jsonb;

-- ============================= migrations/20260715130000_latest_congestion_rpc.sql =============================
-- 시설별 최신 혼잡을 한 번의 DB 왕복으로 반환한다. DISTINCT ON은 기존
-- (facility_id, timestamp DESC) 인덱스를 사용하며 동일 timestamp는 id DESC로 결정한다.
CREATE OR REPLACE FUNCTION public.latest_congestion_for_facilities(facility_ids UUID[])
RETURNS TABLE (
    facility_id UUID,
    congestion_level DOUBLE PRECISION,
    current_count INT,
    "timestamp" TIMESTAMPTZ,
    source VARCHAR
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
    SELECT DISTINCT ON (c.facility_id)
        c.facility_id, c.congestion_level, c.current_count, c.timestamp, c.source
    FROM public.congestion_logs AS c
    WHERE c.facility_id = ANY(facility_ids)
    ORDER BY c.facility_id, c.timestamp DESC, c.id DESC;
$$;

GRANT EXECUTE ON FUNCTION public.latest_congestion_for_facilities(UUID[])
    TO anon, authenticated, service_role;

-- ============================= migrations/20260715140000_oauth_profile_fields.sql =============================
-- OAuth 프로필 필드 + handle_new_user 확장 (2026-07-15) — docs/OAUTH_PLAN.md M1
-- 배경: 익명(무마찰) 세션 위에 카카오·구글 OAuth 연동을 얹는다(linkIdentity 승격).
--   OAuth 가입/연동 시 프로바이더가 주는 닉네임·프로필 이미지를 public.users 에 보존해
--   마이페이지가 실제 이름/아바타를 표시할 수 있게 한다.
--
-- 1) users.avatar_url: OAuth 프로바이더 프로필 이미지 URL(nullable). 익명/이메일 미제공 시 NULL.
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS avatar_url TEXT;

-- 2) handle_new_user() 확장 — auth.users INSERT 시 raw_user_meta_data 에서 프로필을 채운다.
--    · 익명 가입: raw_user_meta_data 가 비어 있어 nickname/avatar_url 은 NULL → 기존 동작과 동일.
--    · OAuth '신규' 가입(기기 B 등 익명 세션 없이 바로 로그인): full_name/name/avatar_url 을 복사.
--    ⚠️ 익명 사용자의 linkIdentity 승격은 auth.users 를 UPDATE 하므로 이 트리거(AFTER INSERT)를
--       타지 않는다. 그 경로의 프로필 백필은 프런트(lib/auth.ts)가 승격 직후 users 를 UPDATE 로 채운다.
--    COALESCE(full_name, name): 프로바이더마다 키가 달라(구글=name, 카카오=full_name/name 혼재) 폴백한다.
--    ON CONFLICT (id) DO NOTHING: 승격 전 익명 INSERT 로 이미 행이 있으면 보존(재실행 안전).
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
SECURITY DEFINER
SET search_path = public
LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO public.users (id, preferred_categories, nickname, avatar_url)
    VALUES (
        NEW.id,
        '[]'::jsonb,
        COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name'),
        NEW.raw_user_meta_data->>'avatar_url'
    )
    ON CONFLICT (id) DO NOTHING;
    RETURN NEW;
END;
$$;

-- 트리거는 20260710160000 에서 이미 생성됨(on_auth_user_created) — 함수만 교체하면 되므로 재생성 불필요.

-- ============================= migrations/20260715150000_saved_facilities.sql =============================
-- saved_facilities: 사용자가 저장한 장소(북마크) — 계정(user_id) 기준 DB 영속화.
-- 배경: 저장 장소가 localStorage(기기 단위)에만 있어 ① 기기 변경 시 유실 ② 로그아웃/전환 시 다음
--   사용자에게 유출됐다. 이제 사용자별로 DB 에 저장해 기기가 바뀌어도 따라오고, RLS 로 사용자 간 격리한다.
-- 스냅샷 보존: 저장 시점의 이름·카테고리·SPOT 점수·사유·좌표를 data(jsonb)에 그대로 담는다(프런트 구조 유지).
-- 익명 세션도 authenticated 역할이라 본인 uid 로 저장 가능 — linkIdentity(승격) 시 uid 유지로 그대로 승계된다.

CREATE TABLE IF NOT EXISTS public.saved_facilities (
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    -- 북마크 식별자(대개 facilities.id UUID; 스냅샷 저장이라 FK/UUID 를 강제하지 않는다).
    facility_id TEXT NOT NULL,
    data JSONB NOT NULL,  -- 저장 시점 북마크 스냅샷(id/name/category/spot/reason/좌표)
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, facility_id)
);

-- 본인 저장 목록 조회 인덱스(PK 선두가 user_id 라 대개 충분하지만 명시).
CREATE INDEX IF NOT EXISTS idx_saved_facilities_user ON public.saved_facilities (user_id);

ALTER TABLE public.saved_facilities ENABLE ROW LEVEL SECURITY;

-- 개인 데이터 — 클라이언트가 본인 행만 직접 CRUD(user_feedback insert 정책과 동일한 auth.uid() 격리).
DROP POLICY IF EXISTS saved_facilities_select_own ON public.saved_facilities;
CREATE POLICY saved_facilities_select_own ON public.saved_facilities FOR SELECT TO authenticated
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS saved_facilities_insert_own ON public.saved_facilities;
CREATE POLICY saved_facilities_insert_own ON public.saved_facilities FOR INSERT TO authenticated
    WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS saved_facilities_update_own ON public.saved_facilities;
CREATE POLICY saved_facilities_update_own ON public.saved_facilities FOR UPDATE TO authenticated
    USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS saved_facilities_delete_own ON public.saved_facilities;
CREATE POLICY saved_facilities_delete_own ON public.saved_facilities FOR DELETE TO authenticated
    USING (auth.uid() = user_id);

-- service_role 전체 허용(백엔드 필요 시).
DROP POLICY IF EXISTS saved_facilities_service_all ON public.saved_facilities;
CREATE POLICY saved_facilities_service_all ON public.saved_facilities
    FOR ALL TO service_role USING (true) WITH CHECK (true);

-- updated_at 자동 갱신(20250523120000_init.sql 의 handle_updated_at 재사용).
DROP TRIGGER IF EXISTS update_saved_facilities_modtime ON public.saved_facilities;
CREATE TRIGGER update_saved_facilities_modtime
    BEFORE UPDATE ON public.saved_facilities
    FOR EACH ROW
    EXECUTE PROCEDURE public.handle_updated_at();

-- ============================= migrations/20260716140000_rejection_lab.sql =============================
-- 거절 실험실(Rejection Lab) — user_feedback 확장.
-- 배경: 기존 피드백은 accepted|rejected|ignored 3종뿐이라 "왜 거절했는지"를 알 수 없었고,
--   preference_vector_service 가 accepted 외 모든 액션을 일괄 -5% 로 학습해
--   단순 '다음' 스와이프·'다른 대안 보기'까지 취향 벡터를 깎는 오학습이 있었다
--   (docs/REJECTION_LAB_AUDIT.md, docs/COMMERCIAL_PRODUCT_IDEAS.md §2).
-- 의도:
--   1) 액션 어휘를 의도별로 분리한다. 결정 액션(accepted_visit_intent/rejected/skipped/
--      dismissed_batch/unsaved)과 품질 신호(helpful/not_helpful)를 구분해, 학습은 명시적
--      거절 이유가 확보된 경우에만 정확히 1회 적용한다.
--   2) 거절은 즉시 학습하지 않고 reason_status='pending' 으로 적재한다. 나중에 실험실 화면에서
--      사용자가 이유(reason_code)를 답하면 learning_scope 에 따라 장기 학습 여부를 결정한다.
--   3) learning_applied_at/learning_version 으로 중복 학습을 차단한다(멱등).
-- 데이터 보존: 기존 행(현재 action='accepted' 1행)을 지우지 않기 위해 legacy 어휘
--   (accepted, rejected, ignored)를 CHECK 에 남긴다. API 입력 Literal 에서만 제외한다.
-- ⚠️ action 은 원래 VARCHAR(20) 이었는데 신규 값 'accepted_visit_intent' 가 21자라 들어가지 않는다.
--   → TEXT 로 확장한다(길이 상한은 CHECK 목록이 대신한다).
-- 재실행 안전: DROP ... IF EXISTS / ADD COLUMN IF NOT EXISTS / CREATE INDEX IF NOT EXISTS.
--   새 테이블·함수를 만들지 않으므로 scripts/build_reset.mjs 의 PRELUDE DROP 목록은 수정 불필요
--   (user_feedback 은 이미 DROP 대상에 포함되어 있다).

-- ---------------------------------------------------------------------------
-- 1) action: 길이 확장 + 신규/legacy 어휘로 CHECK 교체
-- ---------------------------------------------------------------------------
ALTER TABLE public.user_feedback DROP CONSTRAINT IF EXISTS user_feedback_action_check;

ALTER TABLE public.user_feedback ALTER COLUMN action TYPE TEXT;

ALTER TABLE public.user_feedback
    ADD CONSTRAINT user_feedback_action_check
    CHECK (action IN (
        -- 신규 어휘
        'accepted_visit_intent',  -- 실제 방문 수락(길안내/수락) — 쿠폰·성과지표·벡터 +10%
        'rejected',               -- 명시 거절 — reason_status='pending', 장기 학습은 이유 응답 후
        'skipped',                -- 음성 '다음'/나중에 — 학습 없음
        'dismissed_batch',        -- '다른 대안 보기' — 학습 없음
        'unsaved',                -- 저장 해제 — 학습 없음
        'helpful',                -- 만족도 👍 — 품질 신호만, 벡터 학습 없음
        'not_helpful',            -- 만족도 👎 — 품질 신호만, 벡터 학습 없음
        -- legacy(기존 행 보존용. API 입력에선 제외. 'rejected' 는 신규와 어휘 공유)
        'accepted',
        'ignored'
    ));

-- ---------------------------------------------------------------------------
-- 2) 상세 이유 / 학습 상태 컬럼
-- ---------------------------------------------------------------------------
ALTER TABLE public.user_feedback ADD COLUMN IF NOT EXISTS reason_code TEXT;
ALTER TABLE public.user_feedback ADD COLUMN IF NOT EXISTS reason_note TEXT;
ALTER TABLE public.user_feedback ADD COLUMN IF NOT EXISTS reason_status TEXT NOT NULL DEFAULT 'none';
ALTER TABLE public.user_feedback ADD COLUMN IF NOT EXISTS reason_answered_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE public.user_feedback ADD COLUMN IF NOT EXISTS hidden_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE public.user_feedback ADD COLUMN IF NOT EXISTS learning_scope TEXT NOT NULL DEFAULT 'none';
ALTER TABLE public.user_feedback ADD COLUMN IF NOT EXISTS learning_applied_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE public.user_feedback ADD COLUMN IF NOT EXISTS learning_version INT NOT NULL DEFAULT 0;

COMMENT ON COLUMN public.user_feedback.reason_code IS '거절 상세 이유(실험실 응답). NULL=미응답.';
COMMENT ON COLUMN public.user_feedback.reason_note IS '자유 서술 이유(<=200자).';
COMMENT ON COLUMN public.user_feedback.reason_status IS 'none|pending|answered|skipped|expired — pending 만 실험실 목록에 뜬다.';
COMMENT ON COLUMN public.user_feedback.hidden_at IS '사용자가 실험실 목록에서 숨긴 시각. NOT NULL 이면 목록 제외.';
COMMENT ON COLUMN public.user_feedback.learning_scope IS 'none|session|long_term|data_quality — reason_code 로부터 결정. long_term 만 취향 벡터를 움직인다.';
COMMENT ON COLUMN public.user_feedback.learning_applied_at IS '학습 적용 시각. NOT NULL 이면 재적용 금지(멱등 가드).';
COMMENT ON COLUMN public.user_feedback.learning_version IS '적용된 학습 로직 버전. 0=미적용.';

-- CHECK 제약 (재실행 안전을 위해 DROP 후 재생성)
ALTER TABLE public.user_feedback DROP CONSTRAINT IF EXISTS user_feedback_reason_code_check;
ALTER TABLE public.user_feedback
    ADD CONSTRAINT user_feedback_reason_code_check
    CHECK (reason_code IS NULL OR reason_code IN (
        'too_far',          -- long_term
        'too_crowded',      -- long_term
        'not_my_taste',     -- long_term
        'too_expensive',    -- long_term
        'closed',           -- data_quality (취향 학습 금지)
        'inaccurate',       -- data_quality (취향 학습 금지)
        'already_visited',  -- none (재추천 억제만)
        'bad_timing',       -- session
        'other'             -- none
    ));

ALTER TABLE public.user_feedback DROP CONSTRAINT IF EXISTS user_feedback_reason_note_check;
ALTER TABLE public.user_feedback
    ADD CONSTRAINT user_feedback_reason_note_check
    CHECK (reason_note IS NULL OR char_length(reason_note) <= 200);

ALTER TABLE public.user_feedback DROP CONSTRAINT IF EXISTS user_feedback_reason_status_check;
ALTER TABLE public.user_feedback
    ADD CONSTRAINT user_feedback_reason_status_check
    CHECK (reason_status IN ('none', 'pending', 'answered', 'skipped', 'expired'));

ALTER TABLE public.user_feedback DROP CONSTRAINT IF EXISTS user_feedback_learning_scope_check;
ALTER TABLE public.user_feedback
    ADD CONSTRAINT user_feedback_learning_scope_check
    CHECK (learning_scope IN ('none', 'session', 'long_term', 'data_quality'));

-- ---------------------------------------------------------------------------
-- 3) 결정 액션 멱등성 — 방어적 dedupe 후 부분 UNIQUE 인덱스
--    한 추천(recommendation_id)에 결정 액션 행은 하나만 존재해야 중복 학습이 불가능해진다.
--    (helpful/not_helpful 은 결정이 아닌 품질 신호라 제외 — 수락 후에도 남길 수 있어야 한다.)
--    ⚠️ dedupe 는 인덱스 생성 **직전**에 수행해야 한다. 현재 중복은 0건이지만(감사 확인),
--       원격 DB 가 그 사이 앞서갔을 수 있으므로 방어적으로 둔다.
--       가장 이른 행(timestamp ASC)만 남기고, 동률이면 id ASC 로 tiebreak — 결정적 결과.
-- ---------------------------------------------------------------------------
DELETE FROM public.user_feedback f
 WHERE f.action IN ('accepted_visit_intent', 'rejected', 'skipped',
                    'dismissed_batch', 'unsaved', 'accepted', 'ignored')
   AND EXISTS (
       SELECT 1
         FROM public.user_feedback keep
        WHERE keep.recommendation_id = f.recommendation_id
          AND keep.action IN ('accepted_visit_intent', 'rejected', 'skipped',
                              'dismissed_batch', 'unsaved', 'accepted', 'ignored')
          AND (keep.timestamp, keep.id) < (f.timestamp, f.id)
   );

CREATE UNIQUE INDEX IF NOT EXISTS uq_user_feedback_decision_recommendation
    ON public.user_feedback (recommendation_id)
    WHERE action IN ('accepted_visit_intent', 'rejected', 'skipped',
                     'dismissed_batch', 'unsaved', 'accepted', 'ignored');

-- ---------------------------------------------------------------------------
-- 4) 실험실 목록 조회 인덱스 — GET /api/v1/lab/pending (본인·미숨김·최신순 10건)
-- ---------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_user_feedback_lab_pending
    ON public.user_feedback (user_id, timestamp DESC)
    WHERE reason_status = 'pending' AND hidden_at IS NULL;

-- ---------------------------------------------------------------------------
-- 5) RLS — 본인 행 UPDATE 허용(실험실에서 이유 응답/스킵/숨김).
--    service_role_all_feedback(FOR ALL)·select_feedback·insert_feedback 은 20250523120001_rls.sql 에 이미 있다.
--    USING 과 WITH CHECK 를 모두 user_id = auth.uid() 로 묶어 타인 소유로의 이전(user_id 변조)을 막는다.
--    ⚠️ 백엔드는 service_role 로 접근하므로 이 정책을 우회한다 — 소유권 검사는 라우터에서 명시적으로 한다.
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS update_feedback ON public.user_feedback;
CREATE POLICY update_feedback ON public.user_feedback FOR UPDATE TO authenticated
    USING (user_id = auth.uid())
    WITH CHECK (user_id = auth.uid());

-- ============================= migrations/20260716150000_recommendation_source.sql =============================
-- 메인 브라우즈의 '관심 없음'도 나의 실험실로 보내되, SPOT 추천 노출과 섞지 않는다.
-- source='browse' 행은 B2G 수락률·머천트 추천 제안 분모에서 제외해 성과 지표를 보존한다.
ALTER TABLE public.recommendations
    ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'spot';

ALTER TABLE public.recommendations
    DROP CONSTRAINT IF EXISTS recommendations_source_check;

ALTER TABLE public.recommendations
    ADD CONSTRAINT recommendations_source_check
    CHECK (source IN ('spot', 'browse'));

COMMENT ON COLUMN public.recommendations.source IS
    '추천 유입 경로: spot=성과 집계 대상, browse=메인 탐색 거절의 실험실 유입 전용(성과 집계 제외)';

-- ============================= migrations/20260719120000_recommendation_snapshot.sql =============================
-- 생성 당시 추천 수치와 검증된 시설 사실을 고정해, 이후 데이터 변경이 설명을 왜곡하지 않게 한다.
ALTER TABLE public.recommendations
    ADD COLUMN IF NOT EXISTS recommendation_snapshot JSONB;

COMMENT ON COLUMN public.recommendations.recommendation_snapshot IS
    '추천 생성 당시 시설 사실·SPOT 점수·순위·도착 상태 스냅샷. 설명 API는 이 값만 사용한다.';

-- ============================= migrations/20260721120000_localdata_sources.sql =============================
-- 공공 인허가 원본 식별자와 상태를 시설 본문에서 분리해 보존한다.
CREATE TABLE IF NOT EXISTS public.facility_source_refs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    facility_id UUID NOT NULL REFERENCES public.facilities(id) ON DELETE CASCADE,
    source TEXT NOT NULL CHECK (source IN ('tourapi', 'localdata')),
    external_id TEXT NOT NULL,
    source_status TEXT,
    source_updated_at TIMESTAMP WITH TIME ZONE,
    source_hash TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    UNIQUE (source, external_id)
);

CREATE INDEX IF NOT EXISTS idx_facility_source_refs_facility
    ON public.facility_source_refs (facility_id);

CREATE TRIGGER update_facility_source_refs_modtime
    BEFORE UPDATE ON public.facility_source_refs
    FOR EACH ROW EXECUTE PROCEDURE public.handle_updated_at();

ALTER TABLE public.facility_source_refs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "facility source refs are publicly readable"
    ON public.facility_source_refs FOR SELECT USING (true);

-- 한 RPC 호출 안에서만 시설과 출처를 함께 변경한다. 예외가 나면 PostgreSQL이 전부 롤백한다.
CREATE OR REPLACE FUNCTION public.apply_localdata_sync(actions JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    action JSONB;
    target_id UUID;
    inserted_count INT := 0;
    merged_count INT := 0;
    deactivated_count INT := 0;
BEGIN
    IF auth.role() <> 'service_role' THEN
        RAISE EXCEPTION 'service_role required';
    END IF;

    FOR action IN SELECT value FROM jsonb_array_elements(actions)
    LOOP
        target_id := NULLIF(action->>'facility_id', '')::UUID;
        IF target_id IS NULL THEN
            INSERT INTO public.facilities
                (name, type, latitude, longitude, capacity, operating_hours, features, address, is_active)
            VALUES
                (action->>'name', action->>'type', (action->>'latitude')::double precision,
                 (action->>'longitude')::double precision, (action->>'capacity')::int,
                 COALESCE(action->'operating_hours', '{}'::jsonb), COALESCE(action->'features', '{}'::jsonb),
                 action->>'address', COALESCE((action->>'is_active')::boolean, false))
            RETURNING id INTO target_id;
            inserted_count := inserted_count + 1;
        ELSE
            -- LOCALDATA는 풍부한 TourAPI 필드를 덮지 않는다. 폐업 근거만 즉시 우선한다.
            IF COALESCE((action->>'is_active')::boolean, false) = false THEN
                UPDATE public.facilities SET is_active = false WHERE id = target_id;
                deactivated_count := deactivated_count + 1;
            ELSE
                -- 다른 LOCALDATA 휴업/폐업 근거가 하나라도 있으면 재활성화하지 않는다.
                UPDATE public.facilities f SET is_active = true
                WHERE f.id = target_id
                  AND NOT EXISTS (
                    SELECT 1 FROM public.facility_source_refs r
                    WHERE r.facility_id = f.id AND r.source = 'localdata'
                      AND r.external_id <> action->>'external_id'
                      AND COALESCE(r.source_status, '') <> '01'
                  )
                  AND NOT COALESCE((f.features->>'temporarily_inactive_until')::date >=
                                   (now() AT TIME ZONE 'Asia/Seoul')::date, false);
            END IF;
            merged_count := merged_count + 1;
        END IF;

        INSERT INTO public.facility_source_refs
            (facility_id, source, external_id, source_status, source_updated_at, source_hash)
        VALUES
            (target_id, 'localdata', action->>'external_id', action->>'source_status',
             NULLIF(action->>'source_updated_at', '')::timestamptz, action->>'source_hash')
        ON CONFLICT (source, external_id) DO UPDATE SET
            facility_id = EXCLUDED.facility_id,
            source_status = EXCLUDED.source_status,
            source_updated_at = EXCLUDED.source_updated_at,
            source_hash = EXCLUDED.source_hash;
    END LOOP;
    RETURN jsonb_build_object('inserted', inserted_count, 'merged', merged_count,
                              'deactivated', deactivated_count);
END;
$$;

REVOKE ALL ON FUNCTION public.apply_localdata_sync(JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_localdata_sync(JSONB) TO service_role;

-- ============================= migrations/20260819120000_recommendation_trust_loop.sql =============================
-- 추천 신뢰도 폐루프: 비공개 모델 레지스트리, 방문 결과, 혼잡 근거 등급.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'recommendation-models',
    'recommendation-models',
    false,
    52428800,
    ARRAY['application/octet-stream']
)
ON CONFLICT (id) DO UPDATE
SET public = false,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE TABLE IF NOT EXISTS public.model_registry (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    version TEXT NOT NULL UNIQUE,
    storage_path TEXT NOT NULL UNIQUE,
    sha256 TEXT NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
    feature_schema_version TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'candidate'
        CHECK (status IN ('candidate', 'active', 'rejected', 'rolled_back')),
    training_started_at TIMESTAMPTZ NOT NULL,
    training_ended_at TIMESTAMPTZ NOT NULL,
    real_data_count INTEGER NOT NULL CHECK (real_data_count >= 0),
    source_composition JSONB NOT NULL DEFAULT '{}'::jsonb,
    metrics JSONB NOT NULL DEFAULT '{}'::jsonb,
    approved_at TIMESTAMPTZ,
    activated_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    CHECK (training_ended_at >= training_started_at)
);

-- 활성 모델은 언제나 하나뿐이다. 교체는 아래 promote 함수의 한 트랜잭션에서 수행한다.
CREATE UNIQUE INDEX IF NOT EXISTS uq_model_registry_one_active
    ON public.model_registry ((status)) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS idx_model_registry_created_at
    ON public.model_registry (created_at DESC);

ALTER TABLE public.model_registry ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS service_role_all_model_registry ON public.model_registry;
CREATE POLICY service_role_all_model_registry ON public.model_registry
    FOR ALL TO service_role USING (true) WITH CHECK (true);

-- Storage 객체는 공개 정책을 만들지 않는다. service_role만 RLS 우회로 읽고 쓴다.

CREATE OR REPLACE FUNCTION public.promote_recommendation_model(p_version TEXT)
RETURNS public.model_registry
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    promoted public.model_registry;
BEGIN
    IF auth.role() <> 'service_role' THEN
        RAISE EXCEPTION 'service_role required' USING ERRCODE = '42501';
    END IF;

    UPDATE public.model_registry
       SET status = 'rolled_back'
     WHERE status = 'active' AND version <> p_version;

    UPDATE public.model_registry
       SET status = 'active',
           approved_at = COALESCE(approved_at, timezone('utc', now())),
           activated_at = timezone('utc', now())
     WHERE version = p_version AND status IN ('candidate', 'rolled_back', 'active')
     RETURNING * INTO promoted;

    IF promoted.id IS NULL THEN
        RAISE EXCEPTION 'promotable model not found: %', p_version USING ERRCODE = 'P0002';
    END IF;

    RETURN promoted;
END;
$$;
REVOKE ALL ON FUNCTION public.promote_recommendation_model(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.promote_recommendation_model(TEXT) TO service_role;

ALTER TABLE public.congestion_logs
    ADD COLUMN IF NOT EXISTS evidence_tier TEXT NOT NULL DEFAULT 'synthetic',
    ADD COLUMN IF NOT EXISTS reporter_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL;

ALTER TABLE public.congestion_logs
    DROP CONSTRAINT IF EXISTS congestion_logs_evidence_tier_check;
ALTER TABLE public.congestion_logs
    ADD CONSTRAINT congestion_logs_evidence_tier_check
    CHECK (evidence_tier IN ('synthetic', 'single_report', 'corroborated', 'verified'));

-- 기존 seed/simulated 데이터는 항상 synthetic. 운영 검증 소스만 verified로 명시 승격한다.
UPDATE public.congestion_logs
   SET evidence_tier = CASE
       WHEN source IN ('traffic_cctv', 'tour_api', 'event') THEN 'verified'
       WHEN source = 'user_report' THEN 'single_report'
       ELSE 'synthetic'
   END;

CREATE INDEX IF NOT EXISTS idx_congestion_logs_training_evidence
    ON public.congestion_logs (evidence_tier, timestamp DESC, facility_id);

DROP FUNCTION IF EXISTS public.latest_congestion_for_facilities(UUID[]);
CREATE FUNCTION public.latest_congestion_for_facilities(facility_ids UUID[])
RETURNS TABLE (
    facility_id UUID,
    congestion_level DOUBLE PRECISION,
    current_count INT,
    "timestamp" TIMESTAMPTZ,
    source VARCHAR,
    evidence_tier TEXT
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
    SELECT DISTINCT ON (c.facility_id)
        c.facility_id, c.congestion_level, c.current_count, c.timestamp, c.source, c.evidence_tier
    FROM public.congestion_logs AS c
    WHERE c.facility_id = ANY(facility_ids)
    ORDER BY c.facility_id, c.timestamp DESC, c.id DESC;
$$;
GRANT EXECUTE ON FUNCTION public.latest_congestion_for_facilities(UUID[])
    TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.correlate_congestion_report_evidence()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
    matching_users INTEGER;
BEGIN
    IF NEW.source <> 'user_report' OR NEW.reporter_user_id IS NULL THEN
        RETURN NEW;
    END IF;
    SELECT count(DISTINCT reporter_user_id) INTO matching_users
      FROM public.congestion_logs
     WHERE facility_id = NEW.facility_id
       AND source = 'user_report'
       AND reporter_user_id IS NOT NULL
       AND timestamp BETWEEN NEW.timestamp - interval '30 minutes' AND NEW.timestamp + interval '30 minutes'
       AND abs(congestion_level - NEW.congestion_level) <= 0.05;
    IF matching_users >= 2 THEN
        UPDATE public.congestion_logs
           SET evidence_tier = 'corroborated'
         WHERE facility_id = NEW.facility_id
           AND source = 'user_report'
           AND timestamp BETWEEN NEW.timestamp - interval '30 minutes' AND NEW.timestamp + interval '30 minutes'
           AND abs(congestion_level - NEW.congestion_level) <= 0.05;
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS correlate_congestion_report_evidence ON public.congestion_logs;
CREATE TRIGGER correlate_congestion_report_evidence
    AFTER INSERT ON public.congestion_logs
    FOR EACH ROW EXECUTE FUNCTION public.correlate_congestion_report_evidence();

CREATE TABLE IF NOT EXISTS public.recommendation_outcomes (
    recommendation_id UUID PRIMARY KEY REFERENCES public.recommendations(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    navigation_started_at TIMESTAMPTZ NOT NULL,
    arrival_confirmed_at TIMESTAMPTZ,
    rated_at TIMESTAMPTZ,
    rating TEXT CHECK (rating IN ('up', 'down')),
    observed_congestion TEXT CHECK (observed_congestion IN ('quiet', 'normal', 'busy')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    CHECK (arrival_confirmed_at IS NULL OR arrival_confirmed_at >= navigation_started_at),
    CHECK (rated_at IS NULL OR (arrival_confirmed_at IS NOT NULL AND rated_at >= arrival_confirmed_at)),
    CHECK ((rated_at IS NULL AND rating IS NULL) OR (rated_at IS NOT NULL AND rating IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS idx_recommendation_outcomes_user
    ON public.recommendation_outcomes (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_recommendation_outcomes_training
    ON public.recommendation_outcomes (arrival_confirmed_at DESC)
    WHERE observed_congestion IS NOT NULL;

ALTER TABLE public.recommendation_outcomes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS service_role_all_recommendation_outcomes ON public.recommendation_outcomes;
CREATE POLICY service_role_all_recommendation_outcomes ON public.recommendation_outcomes
    FOR ALL TO service_role USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS select_own_recommendation_outcomes ON public.recommendation_outcomes;
CREATE POLICY select_own_recommendation_outcomes ON public.recommendation_outcomes
    FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.record_recommendation_outcome(
    p_recommendation_id UUID,
    p_user_id UUID,
    p_stage TEXT,
    p_rating TEXT DEFAULT NULL,
    p_observed_congestion TEXT DEFAULT NULL
)
RETURNS public.recommendation_outcomes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    rec_owner UUID;
    current_row public.recommendation_outcomes;
    server_now TIMESTAMPTZ := timezone('utc', now());
BEGIN
    IF auth.role() <> 'service_role' THEN
        RAISE EXCEPTION 'service_role required' USING ERRCODE = '42501';
    END IF;
    IF p_stage NOT IN ('navigation_started', 'arrival_confirmed', 'rated') THEN
        RAISE EXCEPTION 'invalid outcome stage' USING ERRCODE = '22023';
    END IF;
    IF p_stage = 'rated' AND p_rating NOT IN ('up', 'down') THEN
        RAISE EXCEPTION 'rating required for rated stage' USING ERRCODE = '22023';
    END IF;
    IF p_stage <> 'rated' AND p_rating IS NOT NULL THEN
        RAISE EXCEPTION 'rating is only valid for rated stage' USING ERRCODE = '22023';
    END IF;
    IF p_observed_congestion IS NOT NULL
       AND p_observed_congestion NOT IN ('quiet', 'normal', 'busy') THEN
        RAISE EXCEPTION 'invalid observed congestion' USING ERRCODE = '22023';
    END IF;

    SELECT user_id INTO rec_owner
      FROM public.recommendations
     WHERE id = p_recommendation_id;
    IF rec_owner IS NULL THEN
        RAISE EXCEPTION 'recommendation not found' USING ERRCODE = 'P0002';
    END IF;
    IF rec_owner <> p_user_id THEN
        RAISE EXCEPTION 'recommendation owner mismatch' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO current_row
      FROM public.recommendation_outcomes
     WHERE recommendation_id = p_recommendation_id
     FOR UPDATE;

    IF current_row.recommendation_id IS NULL THEN
        IF p_stage <> 'navigation_started' THEN
            RAISE EXCEPTION 'navigation_started must be recorded first' USING ERRCODE = '22023';
        END IF;
        INSERT INTO public.recommendation_outcomes (
            recommendation_id, user_id, navigation_started_at
        ) VALUES (p_recommendation_id, p_user_id, server_now)
        RETURNING * INTO current_row;
        RETURN current_row;
    END IF;

    IF p_stage = 'arrival_confirmed' AND current_row.arrival_confirmed_at IS NULL THEN
        UPDATE public.recommendation_outcomes
           SET arrival_confirmed_at = server_now, updated_at = server_now
         WHERE recommendation_id = p_recommendation_id
         RETURNING * INTO current_row;
    ELSIF p_stage = 'rated' THEN
        IF current_row.arrival_confirmed_at IS NULL THEN
            RAISE EXCEPTION 'arrival_confirmed must be recorded first' USING ERRCODE = '22023';
        END IF;
        IF current_row.rated_at IS NULL THEN
            UPDATE public.recommendation_outcomes
               SET rated_at = server_now,
                   rating = p_rating,
                   observed_congestion = p_observed_congestion,
                   updated_at = server_now
             WHERE recommendation_id = p_recommendation_id
             RETURNING * INTO current_row;
        ELSIF current_row.rating = p_rating
              AND current_row.observed_congestion IS NULL
              AND p_observed_congestion IS NOT NULL THEN
            UPDATE public.recommendation_outcomes
               SET observed_congestion = p_observed_congestion, updated_at = server_now
             WHERE recommendation_id = p_recommendation_id
             RETURNING * INTO current_row;
        ELSIF current_row.rating <> p_rating THEN
            RAISE EXCEPTION 'rating cannot be changed' USING ERRCODE = '22023';
        END IF;
    END IF;

    RETURN current_row;
END;
$$;
REVOKE ALL ON FUNCTION public.record_recommendation_outcome(UUID, UUID, TEXT, TEXT, TEXT)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_recommendation_outcome(UUID, UUID, TEXT, TEXT, TEXT)
    TO service_role;

-- ============================= migrations/20260820123000_connect_congestion_collection.sql =============================
-- 현장 혼잡 수집 경로 연결
-- 1) 방문 완료 후 체감 혼잡을 recommendation_outcomes 에만 두지 않고 congestion_logs 로 투영한다.
-- 2) 사장 좌석 방송을 별도 출처로 보존하고, 매장 운영자가 직접 확인한 현장값이므로
--    merchant_report/verified 로 즉시 학습 가능한 관측에 포함한다.

ALTER TABLE public.congestion_logs
    DROP CONSTRAINT IF EXISTS congestion_logs_source_check;
ALTER TABLE public.congestion_logs
    ADD CONSTRAINT congestion_logs_source_check
    CHECK (source IN (
        'traffic_cctv', 'tour_api', 'event', 'user_report', 'merchant_report', 'seed', 'simulated'
    ));

ALTER TABLE public.congestion_logs
    ADD COLUMN IF NOT EXISTS origin_outcome_id UUID
    REFERENCES public.recommendation_outcomes(recommendation_id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_congestion_logs_origin_outcome
    ON public.congestion_logs(origin_outcome_id)
    WHERE origin_outcome_id IS NOT NULL;

-- 공개 현재 혼잡 조회는 실제 현장 관측만 반환한다. seed/simulated는 개발 이력으로 보존하되
-- 지도·추천의 '지금 혼잡' 후보가 될 수 없다.
CREATE OR REPLACE FUNCTION public.latest_congestion_for_facilities(facility_ids UUID[])
RETURNS TABLE (
    facility_id UUID,
    congestion_level DOUBLE PRECISION,
    current_count INT,
    "timestamp" TIMESTAMPTZ,
    source VARCHAR,
    evidence_tier TEXT
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
    SELECT DISTINCT ON (c.facility_id)
        c.facility_id, c.congestion_level, c.current_count, c.timestamp, c.source, c.evidence_tier
    FROM public.congestion_logs AS c
    WHERE c.facility_id = ANY(facility_ids)
      AND c.evidence_tier IN ('single_report', 'corroborated', 'verified')
      AND c.source NOT IN ('seed', 'simulated')
    ORDER BY c.facility_id, c.timestamp DESC, c.id DESC;
$$;

CREATE OR REPLACE FUNCTION public.project_outcome_congestion_log()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    target_facility_id UUID;
    target_capacity INTEGER;
    normalized_level DOUBLE PRECISION;
BEGIN
    -- rated 멱등 재요청이나 다른 필드 갱신으로 동일 관측을 중복 적재하지 않는다.
    IF NEW.observed_congestion IS NULL
       OR (TG_OP = 'UPDATE' AND OLD.observed_congestion IS NOT NULL) THEN
        RETURN NEW;
    END IF;

    normalized_level := CASE NEW.observed_congestion
        WHEN 'quiet' THEN 0.2
        WHEN 'normal' THEN 0.5
        WHEN 'busy' THEN 0.8
        ELSE NULL
    END;
    IF normalized_level IS NULL THEN
        RETURN NEW;
    END IF;

    SELECT r.recommended_facility_id, f.capacity
      INTO target_facility_id, target_capacity
      FROM public.recommendations AS r
      JOIN public.facilities AS f ON f.id = r.recommended_facility_id
     WHERE r.id = NEW.recommendation_id;

    IF target_facility_id IS NULL THEN
        RETURN NEW;
    END IF;

    INSERT INTO public.congestion_logs (
        facility_id, timestamp, current_count, congestion_level,
        source, evidence_tier, reporter_user_id, origin_outcome_id
    ) VALUES (
        target_facility_id,
        COALESCE(NEW.updated_at, timezone('utc', now())),
        round(COALESCE(target_capacity, 0) * normalized_level),
        normalized_level,
        'user_report',
        'single_report',
        NEW.user_id,
        NEW.recommendation_id
    ) ON CONFLICT (origin_outcome_id) WHERE origin_outcome_id IS NOT NULL DO NOTHING;

    -- congestion_logs 의 correlate_congestion_report_evidence 트리거가 같은 시설·30분 내
    -- 서로 다른 사용자 2명 이상 일치 시 관련 행을 corroborated 로 승격한다.
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS project_outcome_congestion_log ON public.recommendation_outcomes;
CREATE TRIGGER project_outcome_congestion_log
    AFTER INSERT OR UPDATE OF observed_congestion ON public.recommendation_outcomes
    FOR EACH ROW EXECUTE FUNCTION public.project_outcome_congestion_log();

-- 마이그레이션 전에 이미 받은 체감 혼잡도도 같은 단일 관측으로 한 번만 이관한다.
INSERT INTO public.congestion_logs (
    facility_id, timestamp, current_count, congestion_level,
    source, evidence_tier, reporter_user_id, origin_outcome_id
)
SELECT
    r.recommended_facility_id,
    COALESCE(o.updated_at, o.rated_at, timezone('utc', now())),
    round(COALESCE(f.capacity, 0) * CASE o.observed_congestion
        WHEN 'quiet' THEN 0.2 WHEN 'normal' THEN 0.5 WHEN 'busy' THEN 0.8 END),
    CASE o.observed_congestion
        WHEN 'quiet' THEN 0.2 WHEN 'normal' THEN 0.5 WHEN 'busy' THEN 0.8 END,
    'user_report', 'single_report', o.user_id, o.recommendation_id
FROM public.recommendation_outcomes AS o
JOIN public.recommendations AS r ON r.id = o.recommendation_id
JOIN public.facilities AS f ON f.id = r.recommended_facility_id
WHERE o.observed_congestion IS NOT NULL
ON CONFLICT (origin_outcome_id) WHERE origin_outcome_id IS NOT NULL DO NOTHING;

-- ============================= migrations/20260820220000_add_area_demand_snapshots.sql =============================
-- 경주시 ITS 실측 주차 현황을 15분 단위로 보존한다.
-- 이 테이블은 장소 내부 혼잡이나 예상 대기시간이 아니라, 주변 공영주차 수요의 원본 관측만 저장한다.

CREATE TABLE public.area_demand_snapshots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    source TEXT NOT NULL
        CHECK (source IN ('gyeongju_its', 'national_parking_api')),
    observed_at TIMESTAMPTZ NOT NULL,
    bucket_at TIMESTAMPTZ NOT NULL,
    total_spaces INTEGER NOT NULL CHECK (total_spaces > 0),
    available_spaces INTEGER NOT NULL
        CHECK (available_spaces >= 0 AND available_spaces <= total_spaces),
    occupancy DOUBLE PRECISION GENERATED ALWAYS AS (
        1.0 - available_spaces::DOUBLE PRECISION / total_spaces::DOUBLE PRECISION
    ) STORED,
    live_lot_count INTEGER NOT NULL CHECK (live_lot_count > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    CONSTRAINT area_demand_snapshots_bucket_aligned CHECK (
        bucket_at = date_bin(
            INTERVAL '15 minutes',
            observed_at,
            TIMESTAMPTZ '1970-01-01 00:00:00+00'
        )
    ),
    CONSTRAINT area_demand_snapshots_source_bucket_key UNIQUE (source, bucket_at)
);

CREATE TABLE public.area_demand_snapshot_lots (
    snapshot_id UUID NOT NULL
        REFERENCES public.area_demand_snapshots(id) ON DELETE CASCADE,
    source_lot_id TEXT NOT NULL CHECK (btrim(source_lot_id) <> ''),
    name TEXT NOT NULL CHECK (btrim(name) <> ''),
    latitude DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90.0 AND 90.0),
    longitude DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180.0 AND 180.0),
    total_spaces INTEGER NOT NULL CHECK (total_spaces > 0),
    available_spaces INTEGER NOT NULL
        CHECK (available_spaces >= 0 AND available_spaces <= total_spaces),
    occupancy DOUBLE PRECISION GENERATED ALWAYS AS (
        1.0 - available_spaces::DOUBLE PRECISION / total_spaces::DOUBLE PRECISION
    ) STORED,
    PRIMARY KEY (snapshot_id, source_lot_id)
);

CREATE INDEX idx_area_demand_snapshots_source_observed
    ON public.area_demand_snapshots(source, observed_at DESC);

ALTER TABLE public.area_demand_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.area_demand_snapshot_lots ENABLE ROW LEVEL SECURITY;

-- 정책을 만들지 않아 브라우저 anon/authenticated 역할은 직접 읽거나 쓸 수 없다.
-- 수집 및 향후 검증된 통계 조회는 서버 service_role 경로에서만 수행한다.

COMMENT ON TABLE public.area_demand_snapshots IS
    '15분 단위 주변 공영주차 실측 집계. 장소 내부 혼잡 또는 예측값이 아님.';
COMMENT ON TABLE public.area_demand_snapshot_lots IS
    'area_demand_snapshots 수집 시점의 주차장별 전체면·잔여면 원본 관측.';
COMMENT ON COLUMN public.area_demand_snapshots.bucket_at IS
    'observed_at을 UTC epoch 기준 15분으로 내린 멱등 수집 키.';
COMMENT ON COLUMN public.area_demand_snapshots.occupancy IS
    '1 - available_spaces / total_spaces로 DB가 계산한 주변 주차 점유율.';

-- 부모 집계와 주차장별 원본을 한 트랜잭션에서 교체한다. 호출자는 집계값이나 버킷을 보내지 않는다.
-- 같은 15분 버킷의 재시도는 한 행을 갱신하며, 늦게 도착한 오래된 관측은 최신 행을 되돌리지 않는다.
CREATE OR REPLACE FUNCTION public.record_area_demand_snapshot(
    p_source TEXT,
    p_observed_at TIMESTAMPTZ,
    p_lots JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
    v_bucket_at TIMESTAMPTZ;
    v_lot JSONB;
    v_source_lot_id TEXT;
    v_name TEXT;
    v_latitude DOUBLE PRECISION;
    v_longitude DOUBLE PRECISION;
    v_total INTEGER;
    v_available INTEGER;
    v_total_spaces BIGINT := 0;
    v_available_spaces BIGINT := 0;
    v_live_lot_count INTEGER;
    v_existing public.area_demand_snapshots%ROWTYPE;
    v_snapshot public.area_demand_snapshots%ROWTYPE;
BEGIN
    IF p_source IS NULL
       OR p_source NOT IN ('gyeongju_its', 'national_parking_api') THEN
        RAISE EXCEPTION 'unsupported area demand source'
            USING ERRCODE = '22023';
    END IF;
    IF p_observed_at IS NULL OR NOT isfinite(p_observed_at) THEN
        RAISE EXCEPTION 'observed_at must be a finite timestamp'
            USING ERRCODE = '22023';
    END IF;
    IF p_lots IS NULL
       OR jsonb_typeof(p_lots) IS DISTINCT FROM 'array'
       OR jsonb_array_length(p_lots) = 0
       OR jsonb_array_length(p_lots) > 500 THEN
        RAISE EXCEPTION 'lots must be a non-empty array with at most 500 items'
            USING ERRCODE = '22023';
    END IF;

    v_live_lot_count := jsonb_array_length(p_lots);
    FOR v_lot IN
        SELECT item FROM jsonb_array_elements(p_lots) AS entries(item)
    LOOP
        IF jsonb_typeof(v_lot) IS DISTINCT FROM 'object' THEN
            RAISE EXCEPTION 'every lot must be an object'
                USING ERRCODE = '22023';
        END IF;

        v_source_lot_id := btrim(COALESCE(v_lot->>'source_lot_id', ''));
        v_name := btrim(COALESCE(v_lot->>'name', ''));
        IF v_source_lot_id = '' OR v_name = '' THEN
            RAISE EXCEPTION 'lot source_lot_id and name are required'
                USING ERRCODE = '22023';
        END IF;
        IF jsonb_typeof(v_lot->'latitude') IS DISTINCT FROM 'number'
           OR jsonb_typeof(v_lot->'longitude') IS DISTINCT FROM 'number'
           OR jsonb_typeof(v_lot->'total_spaces') IS DISTINCT FROM 'number'
           OR jsonb_typeof(v_lot->'available_spaces') IS DISTINCT FROM 'number'
           OR (v_lot->>'total_spaces') !~ '^[0-9]+$'
           OR (v_lot->>'available_spaces') !~ '^[0-9]+$' THEN
            RAISE EXCEPTION 'lot coordinates and space counts must be numeric'
                USING ERRCODE = '22023';
        END IF;

        BEGIN
            v_latitude := (v_lot->>'latitude')::DOUBLE PRECISION;
            v_longitude := (v_lot->>'longitude')::DOUBLE PRECISION;
            v_total := (v_lot->>'total_spaces')::INTEGER;
            v_available := (v_lot->>'available_spaces')::INTEGER;
        EXCEPTION
            WHEN numeric_value_out_of_range OR invalid_text_representation THEN
                RAISE EXCEPTION 'lot numeric value is out of range'
                    USING ERRCODE = '22023';
        END;

        IF v_latitude NOT BETWEEN -90.0 AND 90.0
           OR v_longitude NOT BETWEEN -180.0 AND 180.0
           OR v_total <= 0
           OR v_available < 0
           OR v_available > v_total THEN
            RAISE EXCEPTION 'lot coordinates or space counts are invalid'
                USING ERRCODE = '22023';
        END IF;
        v_total_spaces := v_total_spaces + v_total;
        v_available_spaces := v_available_spaces + v_available;
    END LOOP;

    IF EXISTS (
        SELECT 1
        FROM jsonb_array_elements(p_lots) AS entries(item)
        GROUP BY btrim(item->>'source_lot_id')
        HAVING count(*) > 1
    ) THEN
        RAISE EXCEPTION 'duplicate source_lot_id in lots'
            USING ERRCODE = '22023';
    END IF;
    IF v_total_spaces > 2147483647 OR v_available_spaces > 2147483647 THEN
        RAISE EXCEPTION 'aggregate space count is out of range'
            USING ERRCODE = '22023';
    END IF;

    v_bucket_at := date_bin(
        INTERVAL '15 minutes',
        p_observed_at,
        TIMESTAMPTZ '1970-01-01 00:00:00+00'
    );
    PERFORM pg_advisory_xact_lock(
        hashtextextended(p_source || ':' || extract(epoch FROM v_bucket_at)::BIGINT::TEXT, 0)
    );

    SELECT snapshot.*
      INTO v_existing
      FROM public.area_demand_snapshots AS snapshot
     WHERE snapshot.source = p_source
       AND snapshot.bucket_at = v_bucket_at
     FOR UPDATE;

    IF FOUND AND v_existing.observed_at > p_observed_at THEN
        RETURN to_jsonb(v_existing) || jsonb_build_object('stored', false);
    END IF;

    IF v_existing.id IS NULL THEN
        INSERT INTO public.area_demand_snapshots (
            source, observed_at, bucket_at, total_spaces, available_spaces, live_lot_count
        ) VALUES (
            p_source, p_observed_at, v_bucket_at,
            v_total_spaces::INTEGER, v_available_spaces::INTEGER, v_live_lot_count
        )
        RETURNING * INTO v_snapshot;
    ELSE
        UPDATE public.area_demand_snapshots
           SET observed_at = p_observed_at,
               total_spaces = v_total_spaces::INTEGER,
               available_spaces = v_available_spaces::INTEGER,
               live_lot_count = v_live_lot_count
         WHERE id = v_existing.id
        RETURNING * INTO v_snapshot;
    END IF;

    DELETE FROM public.area_demand_snapshot_lots
     WHERE snapshot_id = v_snapshot.id;

    FOR v_lot IN
        SELECT item FROM jsonb_array_elements(p_lots) AS entries(item)
    LOOP
        INSERT INTO public.area_demand_snapshot_lots (
            snapshot_id, source_lot_id, name, latitude, longitude,
            total_spaces, available_spaces
        ) VALUES (
            v_snapshot.id,
            btrim(v_lot->>'source_lot_id'),
            btrim(v_lot->>'name'),
            (v_lot->>'latitude')::DOUBLE PRECISION,
            (v_lot->>'longitude')::DOUBLE PRECISION,
            (v_lot->>'total_spaces')::INTEGER,
            (v_lot->>'available_spaces')::INTEGER
        );
    END LOOP;

    RETURN to_jsonb(v_snapshot) || jsonb_build_object('stored', true);
END;
$$;

REVOKE ALL ON FUNCTION public.record_area_demand_snapshot(TEXT, TIMESTAMPTZ, JSONB)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_area_demand_snapshot(TEXT, TIMESTAMPTZ, JSONB)
    TO service_role;

-- ============================= migrations/20260821130000_correct_verified_facility_coordinates.sql =============================
-- Kakao Local의 유일한 엄격 동명 후보로 확인된 교촌마을 좌표를 교정한다.
-- 월정교·발명체험교육관은 동명/명칭변경 가능성이 있어 자동 수정하지 않는다.
UPDATE public.facilities
SET latitude = 35.8300213535354,
    longitude = 129.217092468907,
    features = COALESCE(features, '{}'::jsonb) || jsonb_build_object(
        'coordinate_source', 'kakao',
        'kakao_place_id', '25182534',
        'kakao_place_url', 'https://place.map.kakao.com/25182534',
        'coordinate_verified_at', '2026-08-21T00:00:00+09:00'
    ),
    updated_at = now()
WHERE id = 'f4000000-0000-0000-0000-000000000002';

-- ============================= migrations/20260821140000_deactivate_unverified_demo_facilities.sql =============================
-- 초기 화면 검증용으로 수기 배치했던 장소는 주소와 외부 장소 ID가 없어 운영 추천에 쓸 수 없다.
-- 삭제하지 않고 비활성화해 기존 추천/로그 FK는 보존한다. Kakao/TourAPI로 검증된 장소는 별도 행을 쓴다.
UPDATE public.facilities
SET is_active = false,
    features = COALESCE(features, '{}'::jsonb) || jsonb_build_object(
        'production_eligible', false,
        'deactivation_reason', 'unverified_demo_seed',
        'deactivated_at', '2026-08-21T00:00:00+09:00'
    ),
    updated_at = now()
WHERE id IN (
    'f1000000-0000-0000-0000-000000000001',
    'f1000000-0000-0000-0000-000000000002',
    'f1000000-0000-0000-0000-000000000003',
    'f1000000-0000-0000-0000-000000000004',
    'f2000000-0000-0000-0000-000000000001',
    'f2000000-0000-0000-0000-000000000002',
    'f2000000-0000-0000-0000-000000000003',
    'f2000000-0000-0000-0000-000000000004',
    'f3000000-0000-0000-0000-000000000001',
    'f3000000-0000-0000-0000-000000000002',
    'f3000000-0000-0000-0000-000000000003',
    'f3000000-0000-0000-0000-000000000004',
    'f4000000-0000-0000-0000-000000000001',
    'f4000000-0000-0000-0000-000000000003',
    'f4000000-0000-0000-0000-000000000004'
);

-- ============================= migrations/20260821150000_verify_woljeonggyo.sql =============================
-- 월정교는 초기 데모 좌표가 실제 교량에서 약 286m 벗어나 있었다.
-- 경주시·한국관광공사가 안내하는 주소(경주시 교동 274)와 일치하는
-- Kakao Local의 유일한 경주 월정교 장소를 수동 검증해 운영 장소로 승격한다.
UPDATE public.facilities
SET latitude = 35.82929954620109,
    longitude = 129.21812129691938,
    address = '경북 경주시 교동 274',
    operating_hours = '{"weekday":"09:00-22:00","weekend":"09:00-22:00"}'::jsonb,
    is_active = true,
    features = (
        COALESCE(features, '{}'::jsonb)
        - 'deactivation_reason'
        - 'deactivated_at'
    ) || jsonb_build_object(
        'production_eligible', true,
        'coordinate_source', 'kakao_manual_verified',
        'kakao_place_id', '1839209698',
        'kakao_place_url', 'https://place.map.kakao.com/1839209698',
        'coordinate_verified_at', '2026-08-21T15:00:00+09:00',
        'address_source', 'gyeongju_visitkorea',
        'opening_hours_source', 'visitkorea'
    ),
    updated_at = now()
WHERE id = 'f3000000-0000-0000-0000-000000000004'
  AND name = '월정교';

-- ============================= migrations/20260824120000_area_demand_ten_minute_buckets.sql =============================
-- 주변 주차 수요 수집 주기를 15분에서 10분으로 높인다.
-- 기존 행은 15분 cadence로 명시해 그대로 보존하고, 이후 RPC 기록만 10분 버킷을 사용한다.

ALTER TABLE public.area_demand_snapshots
    DROP CONSTRAINT IF EXISTS area_demand_snapshots_bucket_aligned;

ALTER TABLE public.area_demand_snapshots
    ADD COLUMN IF NOT EXISTS bucket_minutes SMALLINT;

-- 이 migration 전에 존재한 행은 모두 기존 RPC가 만든 15분 정렬 행이다.
UPDATE public.area_demand_snapshots
   SET bucket_minutes = 15
 WHERE bucket_minutes IS NULL;

ALTER TABLE public.area_demand_snapshots
    ALTER COLUMN bucket_minutes SET DEFAULT 10,
    ALTER COLUMN bucket_minutes SET NOT NULL;

ALTER TABLE public.area_demand_snapshots
    DROP CONSTRAINT IF EXISTS area_demand_snapshots_bucket_cadence_valid;
ALTER TABLE public.area_demand_snapshots
    ADD CONSTRAINT area_demand_snapshots_bucket_cadence_valid CHECK (
        (bucket_minutes = 15 AND bucket_at = date_bin(
            INTERVAL '15 minutes', observed_at,
            TIMESTAMPTZ '1970-01-01 00:00:00+00'
        ))
        OR
        (bucket_minutes = 10 AND bucket_at = date_bin(
            INTERVAL '10 minutes', observed_at,
            TIMESTAMPTZ '1970-01-01 00:00:00+00'
        ))
    );

COMMENT ON TABLE public.area_demand_snapshots IS
    '10분 단위 주변 공영주차 실측 집계. 전환 전 15분 원본은 bucket_minutes=15로 보존. 장소 내부 혼잡 또는 예측값이 아님.';
COMMENT ON COLUMN public.area_demand_snapshots.bucket_at IS
    'observed_at을 UTC epoch 기준 bucket_minutes 간격으로 내린 멱등 수집 키.';
COMMENT ON COLUMN public.area_demand_snapshots.bucket_minutes IS
    '수집 버킷 간격. 전환 전 원본은 15, 현재 수집은 10.';

-- 검증과 자식 원본 교체는 기존 RPC와 동일하고, 서버가 보내지 않는 버킷만 10분으로 계산한다.
CREATE OR REPLACE FUNCTION public.record_area_demand_snapshot(
    p_source TEXT,
    p_observed_at TIMESTAMPTZ,
    p_lots JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
    v_bucket_at TIMESTAMPTZ;
    v_lot JSONB;
    v_source_lot_id TEXT;
    v_name TEXT;
    v_latitude DOUBLE PRECISION;
    v_longitude DOUBLE PRECISION;
    v_total INTEGER;
    v_available INTEGER;
    v_total_spaces BIGINT := 0;
    v_available_spaces BIGINT := 0;
    v_live_lot_count INTEGER;
    v_existing public.area_demand_snapshots%ROWTYPE;
    v_snapshot public.area_demand_snapshots%ROWTYPE;
BEGIN
    IF p_source IS NULL
       OR p_source NOT IN ('gyeongju_its', 'national_parking_api') THEN
        RAISE EXCEPTION 'unsupported area demand source'
            USING ERRCODE = '22023';
    END IF;
    IF p_observed_at IS NULL OR NOT isfinite(p_observed_at) THEN
        RAISE EXCEPTION 'observed_at must be a finite timestamp'
            USING ERRCODE = '22023';
    END IF;
    IF p_lots IS NULL
       OR jsonb_typeof(p_lots) IS DISTINCT FROM 'array'
       OR jsonb_array_length(p_lots) = 0
       OR jsonb_array_length(p_lots) > 500 THEN
        RAISE EXCEPTION 'lots must be a non-empty array with at most 500 items'
            USING ERRCODE = '22023';
    END IF;

    v_live_lot_count := jsonb_array_length(p_lots);
    FOR v_lot IN
        SELECT item FROM jsonb_array_elements(p_lots) AS entries(item)
    LOOP
        IF jsonb_typeof(v_lot) IS DISTINCT FROM 'object' THEN
            RAISE EXCEPTION 'every lot must be an object'
                USING ERRCODE = '22023';
        END IF;

        v_source_lot_id := btrim(COALESCE(v_lot->>'source_lot_id', ''));
        v_name := btrim(COALESCE(v_lot->>'name', ''));
        IF v_source_lot_id = '' OR v_name = '' THEN
            RAISE EXCEPTION 'lot source_lot_id and name are required'
                USING ERRCODE = '22023';
        END IF;
        IF jsonb_typeof(v_lot->'latitude') IS DISTINCT FROM 'number'
           OR jsonb_typeof(v_lot->'longitude') IS DISTINCT FROM 'number'
           OR jsonb_typeof(v_lot->'total_spaces') IS DISTINCT FROM 'number'
           OR jsonb_typeof(v_lot->'available_spaces') IS DISTINCT FROM 'number'
           OR (v_lot->>'total_spaces') !~ '^[0-9]+$'
           OR (v_lot->>'available_spaces') !~ '^[0-9]+$' THEN
            RAISE EXCEPTION 'lot coordinates and space counts must be numeric'
                USING ERRCODE = '22023';
        END IF;

        BEGIN
            v_latitude := (v_lot->>'latitude')::DOUBLE PRECISION;
            v_longitude := (v_lot->>'longitude')::DOUBLE PRECISION;
            v_total := (v_lot->>'total_spaces')::INTEGER;
            v_available := (v_lot->>'available_spaces')::INTEGER;
        EXCEPTION
            WHEN numeric_value_out_of_range OR invalid_text_representation THEN
                RAISE EXCEPTION 'lot numeric value is out of range'
                    USING ERRCODE = '22023';
        END;

        IF v_latitude NOT BETWEEN -90.0 AND 90.0
           OR v_longitude NOT BETWEEN -180.0 AND 180.0
           OR v_total <= 0
           OR v_available < 0
           OR v_available > v_total THEN
            RAISE EXCEPTION 'lot coordinates or space counts are invalid'
                USING ERRCODE = '22023';
        END IF;
        v_total_spaces := v_total_spaces + v_total;
        v_available_spaces := v_available_spaces + v_available;
    END LOOP;

    IF EXISTS (
        SELECT 1
        FROM jsonb_array_elements(p_lots) AS entries(item)
        GROUP BY btrim(item->>'source_lot_id')
        HAVING count(*) > 1
    ) THEN
        RAISE EXCEPTION 'duplicate source_lot_id in lots'
            USING ERRCODE = '22023';
    END IF;
    IF v_total_spaces > 2147483647 OR v_available_spaces > 2147483647 THEN
        RAISE EXCEPTION 'aggregate space count is out of range'
            USING ERRCODE = '22023';
    END IF;

    v_bucket_at := date_bin(
        INTERVAL '10 minutes',
        p_observed_at,
        TIMESTAMPTZ '1970-01-01 00:00:00+00'
    );
    PERFORM pg_advisory_xact_lock(
        hashtextextended(p_source || ':' || extract(epoch FROM v_bucket_at)::BIGINT::TEXT, 0)
    );

    SELECT snapshot.*
      INTO v_existing
      FROM public.area_demand_snapshots AS snapshot
     WHERE snapshot.source = p_source
       AND snapshot.bucket_at = v_bucket_at
     FOR UPDATE;

    IF FOUND AND v_existing.observed_at > p_observed_at THEN
        RETURN to_jsonb(v_existing) || jsonb_build_object('stored', false);
    END IF;

    IF v_existing.id IS NULL THEN
        INSERT INTO public.area_demand_snapshots (
            source, observed_at, bucket_at, bucket_minutes,
            total_spaces, available_spaces, live_lot_count
        ) VALUES (
            p_source, p_observed_at, v_bucket_at, 10,
            v_total_spaces::INTEGER, v_available_spaces::INTEGER, v_live_lot_count
        )
        RETURNING * INTO v_snapshot;
    ELSE
        UPDATE public.area_demand_snapshots
           SET observed_at = p_observed_at,
               bucket_minutes = 10,
               total_spaces = v_total_spaces::INTEGER,
               available_spaces = v_available_spaces::INTEGER,
               live_lot_count = v_live_lot_count
         WHERE id = v_existing.id
        RETURNING * INTO v_snapshot;
    END IF;

    DELETE FROM public.area_demand_snapshot_lots
     WHERE snapshot_id = v_snapshot.id;

    FOR v_lot IN
        SELECT item FROM jsonb_array_elements(p_lots) AS entries(item)
    LOOP
        INSERT INTO public.area_demand_snapshot_lots (
            snapshot_id, source_lot_id, name, latitude, longitude,
            total_spaces, available_spaces
        ) VALUES (
            v_snapshot.id,
            btrim(v_lot->>'source_lot_id'),
            btrim(v_lot->>'name'),
            (v_lot->>'latitude')::DOUBLE PRECISION,
            (v_lot->>'longitude')::DOUBLE PRECISION,
            (v_lot->>'total_spaces')::INTEGER,
            (v_lot->>'available_spaces')::INTEGER
        );
    END LOOP;

    RETURN to_jsonb(v_snapshot) || jsonb_build_object('stored', true);
END;
$$;

REVOKE ALL ON FUNCTION public.record_area_demand_snapshot(TEXT, TIMESTAMPTZ, JSONB)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_area_demand_snapshot(TEXT, TIMESTAMPTZ, JSONB)
    TO service_role;

-- ============================= migrations/20260824130000_schedule_area_demand_collection.sql =============================
-- GitHub Actions의 best-effort 예약 대신 Supabase 내부 Cron이 10분 수집을 책임진다.
-- 비밀값은 migration/cron command에 넣지 않고 Vault에서 실행 시점에만 읽는다.

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- service_role로만 호출하는 설정 RPC. 운영 토큰을 SQL 파일이나 cron.job.command에 남기지 않고
-- 최초 설정과 이후 회전에 같은 경로를 사용한다.
CREATE OR REPLACE FUNCTION public.configure_area_demand_collection(
    p_api_url TEXT,
    p_admin_token TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, vault, pg_temp
AS $$
DECLARE
    v_secret_id UUID;
BEGIN
    IF NULLIF(btrim(p_api_url), '') IS NULL
       OR p_api_url !~ '^https://[^[:space:]]+$' THEN
        RAISE EXCEPTION 'area demand collector URL must use HTTPS';
    END IF;
    IF length(COALESCE(p_admin_token, '')) < 16 THEN
        RAISE EXCEPTION 'area demand collector token is invalid';
    END IF;

    SELECT secret.id
      INTO v_secret_id
      FROM vault.secrets AS secret
     WHERE secret.name = 'nextspot_area_demand_api_url'
     ORDER BY secret.created_at DESC
     LIMIT 1;

    IF v_secret_id IS NULL THEN
        PERFORM vault.create_secret(
            btrim(p_api_url),
            'nextspot_area_demand_api_url',
            'NextSpot area-demand collector HTTPS endpoint'
        );
    ELSE
        PERFORM vault.update_secret(
            v_secret_id,
            btrim(p_api_url),
            'nextspot_area_demand_api_url',
            'NextSpot area-demand collector HTTPS endpoint'
        );
    END IF;

    v_secret_id := NULL;
    SELECT secret.id
      INTO v_secret_id
      FROM vault.secrets AS secret
     WHERE secret.name = 'nextspot_area_demand_admin_token'
     ORDER BY secret.created_at DESC
     LIMIT 1;

    IF v_secret_id IS NULL THEN
        PERFORM vault.create_secret(
            p_admin_token,
            'nextspot_area_demand_admin_token',
            'Existing Render ADMIN_API_TOKEN used by the scheduled collector'
        );
    ELSE
        PERFORM vault.update_secret(
            v_secret_id,
            p_admin_token,
            'nextspot_area_demand_admin_token',
            'Existing Render ADMIN_API_TOKEN used by the scheduled collector'
        );
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.configure_area_demand_collection(TEXT, TEXT)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.configure_area_demand_collection(TEXT, TEXT)
    TO service_role;

CREATE OR REPLACE FUNCTION public.request_area_demand_collection(
    p_only_if_missing BOOLEAN DEFAULT false
)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, vault, net, extensions, pg_temp
AS $$
DECLARE
    v_bucket_at TIMESTAMPTZ;
    v_api_url TEXT;
    v_admin_token TEXT;
    v_request_id BIGINT;
BEGIN
    v_bucket_at := date_bin(
        INTERVAL '10 minutes',
        clock_timestamp(),
        TIMESTAMPTZ '1970-01-01 00:00:00+00'
    );

    -- :06/:16/... 재시도는 현재 10분 버킷이 이미 저장됐다면 외부 호출도 하지 않는다.
    IF p_only_if_missing AND EXISTS (
        SELECT 1
          FROM public.area_demand_snapshots AS snapshot
         WHERE snapshot.source = 'gyeongju_its'
           AND snapshot.bucket_minutes = 10
           AND snapshot.bucket_at = v_bucket_at
    ) THEN
        RETURN NULL;
    END IF;

    SELECT secret.decrypted_secret
      INTO v_api_url
      FROM vault.decrypted_secrets AS secret
     WHERE secret.name = 'nextspot_area_demand_api_url'
     ORDER BY secret.created_at DESC
     LIMIT 1;

    SELECT secret.decrypted_secret
      INTO v_admin_token
      FROM vault.decrypted_secrets AS secret
     WHERE secret.name = 'nextspot_area_demand_admin_token'
     ORDER BY secret.created_at DESC
     LIMIT 1;

    IF NULLIF(btrim(v_api_url), '') IS NULL THEN
        RAISE EXCEPTION 'Vault secret nextspot_area_demand_api_url is missing';
    END IF;
    IF NULLIF(btrim(v_admin_token), '') IS NULL THEN
        RAISE EXCEPTION 'Vault secret nextspot_area_demand_admin_token is missing';
    END IF;
    IF v_api_url !~ '^https://[^[:space:]]+$' THEN
        RAISE EXCEPTION 'area demand collector URL must use HTTPS';
    END IF;

    SELECT net.http_post(
        url := rtrim(v_api_url, '/'),
        headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'X-Admin-Authorization', 'Bearer ' || v_admin_token,
            'User-Agent', 'NextSpot-Supabase-Cron/1.0'
        ),
        body := jsonb_build_object(
            'scheduler', 'supabase_cron',
            'requested_at', clock_timestamp()
        ),
        timeout_milliseconds := 90000
    )
      INTO v_request_id;

    RETURN v_request_id;
END;
$$;

COMMENT ON FUNCTION public.request_area_demand_collection(BOOLEAN) IS
    'Vault 인증으로 실측 주차 스냅샷 수집 API를 비동기 호출한다. true이면 현재 10분 버킷 누락 시에만 호출.';

REVOKE ALL ON FUNCTION public.request_area_demand_collection(BOOLEAN)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.request_area_demand_collection(BOOLEAN)
    TO service_role;

-- RESET/재적용과 migration 재시도 시 동일 이름의 예약을 중복 생성하지 않는다.
DO $$
DECLARE
    v_job_id BIGINT;
BEGIN
    FOR v_job_id IN
        SELECT jobid
          FROM cron.job
         WHERE jobname IN (
             'nextspot-area-demand-primary',
             'nextspot-area-demand-retry'
         )
    LOOP
        PERFORM cron.unschedule(v_job_id);
    END LOOP;
END;
$$;

-- 정각의 공용 인프라 부하를 피해 각 10분 버킷의 3분 시점에 실행한다.
SELECT cron.schedule(
    'nextspot-area-demand-primary',
    '3,13,23,33,43,53 * * * *',
    $command$SELECT public.request_area_demand_collection(false);$command$
);

-- 3분 뒤에도 해당 버킷이 비어 있을 때만 보충 호출한다.
SELECT cron.schedule(
    'nextspot-area-demand-retry',
    '6,16,26,36,46,56 * * * *',
    $command$SELECT public.request_area_demand_collection(true);$command$
);

-- ============================= migrations/20260825120000_atomic_account_merge.sql =============================
-- 기존 계정 로그인 시 소유 증명된 익명 계정 데이터를 한 트랜잭션으로 승계한다.
-- target의 기존 취향/프로필/중복 북마크·쿠폰을 우선 보존하고, target에 없는 데이터만 이동한다.

-- 계정 삭제 시 문의의 작성자 연결만 끊고 본문을 남기던 SET NULL을 제거한다. 사용자의 탈퇴 요청은
-- 해당 계정이 작성한 문의까지 함께 삭제해야 하므로 auth.users → public.users 삭제에 연쇄한다.
ALTER TABLE public.inquiries DROP CONSTRAINT IF EXISTS inquiries_user_id_fkey;
ALTER TABLE public.inquiries
    ADD CONSTRAINT inquiries_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

CREATE OR REPLACE FUNCTION public.merge_guest_account_data(
    p_guest_user_id UUID,
    p_target_user_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    guest_profile public.users%ROWTYPE;
    target_profile public.users%ROWTYPE;
    recommendations_count INTEGER := 0;
    feedback_count INTEGER := 0;
    outcomes_count INTEGER := 0;
    saved_count INTEGER := 0;
    coupons_count INTEGER := 0;
    reports_count INTEGER := 0;
    inquiries_count INTEGER := 0;
    vector_moved BOOLEAN := FALSE;
BEGIN
    IF auth.role() <> 'service_role' THEN
        RAISE EXCEPTION 'service_role required' USING ERRCODE = '42501';
    END IF;
    IF p_guest_user_id IS NULL OR p_target_user_id IS NULL THEN
        RAISE EXCEPTION 'user ids are required' USING ERRCODE = '22023';
    END IF;
    IF p_guest_user_id = p_target_user_id THEN
        RETURN jsonb_build_object(
            'recommendations', 0, 'user_feedback', 0, 'recommendation_outcomes', 0,
            'saved_facilities', 0, 'user_coupons', 0, 'congestion_reports', 0,
            'inquiries', 0, 'preference_vector_moved', FALSE
        );
    END IF;

    -- 두 프로필을 결정적 순서로 잠가 동시 병합에서도 부분 상태가 보이지 않게 한다.
    PERFORM 1
      FROM public.users
     WHERE id IN (p_guest_user_id, p_target_user_id)
     ORDER BY id
     FOR UPDATE;

    SELECT * INTO guest_profile FROM public.users WHERE id = p_guest_user_id;
    SELECT * INTO target_profile FROM public.users WHERE id = p_target_user_id;
    IF guest_profile.id IS NULL OR target_profile.id IS NULL THEN
        RAISE EXCEPTION 'guest or target profile not found' USING ERRCODE = 'P0002';
    END IF;

    UPDATE public.recommendations SET user_id = p_target_user_id WHERE user_id = p_guest_user_id;
    GET DIAGNOSTICS recommendations_count = ROW_COUNT;

    UPDATE public.user_feedback SET user_id = p_target_user_id WHERE user_id = p_guest_user_id;
    GET DIAGNOSTICS feedback_count = ROW_COUNT;

    UPDATE public.recommendation_outcomes SET user_id = p_target_user_id WHERE user_id = p_guest_user_id;
    GET DIAGNOSTICS outcomes_count = ROW_COUNT;

    -- 같은 장소를 양쪽 계정이 저장/발급받은 경우 기존 계정 행을 진실로 유지한다.
    DELETE FROM public.saved_facilities AS guest_saved
     USING public.saved_facilities AS target_saved
     WHERE guest_saved.user_id = p_guest_user_id
       AND target_saved.user_id = p_target_user_id
       AND guest_saved.facility_id = target_saved.facility_id;
    UPDATE public.saved_facilities SET user_id = p_target_user_id WHERE user_id = p_guest_user_id;
    GET DIAGNOSTICS saved_count = ROW_COUNT;

    DELETE FROM public.user_coupons AS guest_coupon
     USING public.user_coupons AS target_coupon
     WHERE guest_coupon.user_id = p_guest_user_id
       AND target_coupon.user_id = p_target_user_id
       AND guest_coupon.facility_id = target_coupon.facility_id;
    UPDATE public.user_coupons SET user_id = p_target_user_id WHERE user_id = p_guest_user_id;
    GET DIAGNOSTICS coupons_count = ROW_COUNT;

    -- 기존 계정의 학습 벡터가 있으면 보존하고, 없을 때만 게스트 벡터를 승계한다.
    IF EXISTS (SELECT 1 FROM public.user_preference_vectors WHERE user_id = p_target_user_id) THEN
        DELETE FROM public.user_preference_vectors WHERE user_id = p_guest_user_id;
    ELSE
        UPDATE public.user_preference_vectors
           SET user_id = p_target_user_id
         WHERE user_id = p_guest_user_id;
        vector_moved := FOUND;
    END IF;

    UPDATE public.congestion_logs
       SET reporter_user_id = p_target_user_id
     WHERE reporter_user_id = p_guest_user_id;
    GET DIAGNOSTICS reports_count = ROW_COUNT;

    UPDATE public.inquiries SET user_id = p_target_user_id WHERE user_id = p_guest_user_id;
    GET DIAGNOSTICS inquiries_count = ROW_COUNT;

    -- 기존 계정에 값이 없을 때만 게스트 프로필/초기 취향을 채우며 제보 횟수는 합산한다.
    UPDATE public.users
       SET nickname = COALESCE(NULLIF(target_profile.nickname, ''), guest_profile.nickname),
           avatar_url = COALESCE(target_profile.avatar_url, guest_profile.avatar_url),
           visit_time_pref = COALESCE(target_profile.visit_time_pref, guest_profile.visit_time_pref),
           preferred_categories = CASE
               WHEN target_profile.preferred_categories IS NULL
                 OR target_profile.preferred_categories = '[]'::jsonb
               THEN COALESCE(guest_profile.preferred_categories, '[]'::jsonb)
               ELSE target_profile.preferred_categories
           END,
           preference_note = COALESCE(target_profile.preference_note, guest_profile.preference_note),
           report_count = COALESCE(target_profile.report_count, 0) + COALESCE(guest_profile.report_count, 0)
     WHERE id = p_target_user_id;

    -- 재시도 시 제보 횟수가 다시 합산되지 않게 이미 승계한 게스트 프로필을 비운다.
    UPDATE public.users
       SET preferred_categories = '[]'::jsonb,
           preference_note = NULL,
           report_count = 0
     WHERE id = p_guest_user_id;

    RETURN jsonb_build_object(
        'recommendations', recommendations_count,
        'user_feedback', feedback_count,
        'recommendation_outcomes', outcomes_count,
        'saved_facilities', saved_count,
        'user_coupons', coupons_count,
        'congestion_reports', reports_count,
        'inquiries', inquiries_count,
        'preference_vector_moved', vector_moved
    );
END;
$$;

REVOKE ALL ON FUNCTION public.merge_guest_account_data(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.merge_guest_account_data(UUID, UUID) TO service_role;

-- ============================= migrations/20260825190000_add_facility_availability_reports.sql =============================
-- 카카오맵 등 공식 상세에서 사용자가 직접 확인한 단기 영업 상태를 수집한다.
-- 단일 제보는 화면 참고용이며, 서로 다른 사용자 2명의 최근 일치 제보만 추천 자격에 사용한다.

CREATE TABLE IF NOT EXISTS public.facility_availability_reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    facility_id UUID NOT NULL REFERENCES public.facilities(id) ON DELETE CASCADE,
    reporter_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    status TEXT NOT NULL CHECK (status IN ('open', 'closed')),
    evidence_tier TEXT NOT NULL DEFAULT 'single_report'
        CHECK (evidence_tier IN ('single_report', 'corroborated')),
    corroborating_count INTEGER NOT NULL DEFAULT 1 CHECK (corroborating_count >= 1),
    reported_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL,
    UNIQUE (facility_id, reporter_user_id)
);

CREATE INDEX IF NOT EXISTS idx_facility_availability_effective
    ON public.facility_availability_reports (facility_id, status, reported_at DESC)
    WHERE evidence_tier = 'corroborated';
CREATE INDEX IF NOT EXISTS idx_facility_availability_expiry
    ON public.facility_availability_reports (expires_at);

ALTER TABLE public.facility_availability_reports ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS service_role_all_facility_availability_reports
    ON public.facility_availability_reports;
CREATE POLICY service_role_all_facility_availability_reports
    ON public.facility_availability_reports FOR ALL TO service_role
    USING (TRUE) WITH CHECK (TRUE);
DROP POLICY IF EXISTS select_own_facility_availability_reports
    ON public.facility_availability_reports;
CREATE POLICY select_own_facility_availability_reports
    ON public.facility_availability_reports FOR SELECT TO authenticated
    USING (reporter_user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.record_facility_availability_report(
    p_facility_id UUID,
    p_reporter_user_id UUID,
    p_status TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    server_now TIMESTAMPTZ := clock_timestamp();
    matching_count INTEGER;
    current_row public.facility_availability_reports%ROWTYPE;
BEGIN
    IF auth.role() <> 'service_role' THEN
        RAISE EXCEPTION 'service_role required' USING ERRCODE = '42501';
    END IF;
    IF p_status NOT IN ('open', 'closed') THEN
        RAISE EXCEPTION 'invalid availability status' USING ERRCODE = '22023';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.facilities WHERE id = p_facility_id) THEN
        RAISE EXCEPTION 'facility not found' USING ERRCODE = 'P0002';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = p_reporter_user_id) THEN
        RAISE EXCEPTION 'reporter not found' USING ERRCODE = 'P0002';
    END IF;

    PERFORM pg_advisory_xact_lock(hashtextextended(p_facility_id::TEXT, 0));

    INSERT INTO public.facility_availability_reports (
        facility_id, reporter_user_id, status, evidence_tier,
        corroborating_count, reported_at, expires_at
    ) VALUES (
        p_facility_id, p_reporter_user_id, p_status, 'single_report',
        1, server_now,
        server_now + CASE WHEN p_status = 'open' THEN INTERVAL '30 minutes' ELSE INTERVAL '60 minutes' END
    )
    ON CONFLICT (facility_id, reporter_user_id) DO UPDATE
       SET status = EXCLUDED.status,
           evidence_tier = 'single_report',
           corroborating_count = 1,
           reported_at = EXCLUDED.reported_at,
           expires_at = EXCLUDED.expires_at;

    -- 현재 시설의 두 상태를 모두 다시 계산한다. 사용자가 의견을 바꾼 경우 이전 상태가
    -- corroborated 로 남는 것을 막는다. open/closed 표가 같으면 어느 쪽도 추천 판단에
    -- 사용하지 않는다. 2명 이상이면서 반대 상태보다 많은 쪽만 corroborated 로 승격한다.
    WITH counts AS (
        SELECT status,
               COUNT(DISTINCT reporter_user_id) FILTER (
                   WHERE reported_at >= server_now - INTERVAL '30 minutes'
               )::INTEGER AS user_count
          FROM public.facility_availability_reports
         WHERE facility_id = p_facility_id
         GROUP BY status
    )
    UPDATE public.facility_availability_reports AS report
       SET corroborating_count = counts.user_count,
           evidence_tier = CASE
               WHEN counts.user_count >= 2
                AND counts.user_count > COALESCE((
                    SELECT opposing.user_count
                      FROM counts AS opposing
                     WHERE opposing.status <> report.status
                ), 0)
               THEN 'corroborated'
               ELSE 'single_report'
           END,
           expires_at = CASE
               WHEN counts.user_count >= 2
                AND counts.user_count > COALESCE((
                    SELECT opposing.user_count
                      FROM counts AS opposing
                     WHERE opposing.status <> report.status
                ), 0)
               THEN server_now + CASE
                   WHEN report.status = 'open' THEN INTERVAL '30 minutes'
                   ELSE INTERVAL '60 minutes'
               END
               ELSE report.reported_at + CASE
                   WHEN report.status = 'open' THEN INTERVAL '30 minutes'
                   ELSE INTERVAL '60 minutes'
               END
           END
      FROM counts
     WHERE report.facility_id = p_facility_id
       AND report.status = counts.status;

    SELECT COUNT(DISTINCT reporter_user_id)::INTEGER
      INTO matching_count
      FROM public.facility_availability_reports
     WHERE facility_id = p_facility_id
       AND status = p_status
       AND reported_at >= server_now - INTERVAL '30 minutes';

    SELECT * INTO current_row
      FROM public.facility_availability_reports
     WHERE facility_id = p_facility_id
       AND reporter_user_id = p_reporter_user_id;

    RETURN jsonb_build_object(
        'facility_id', current_row.facility_id,
        'status', current_row.status,
        'evidence_tier', current_row.evidence_tier,
        'corroborating_count', matching_count,
        'reported_at', current_row.reported_at,
        'expires_at', current_row.expires_at
    );
END;
$$;

REVOKE ALL ON FUNCTION public.record_facility_availability_report(UUID, UUID, TEXT)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_facility_availability_report(UUID, UUID, TEXT)
    TO service_role;

-- 익명 사용자가 영업 상태를 제보한 뒤 기존 계정으로 로그인해도 같은 사람을 두 명으로 세지 않는다.
-- 직전 migration의 계정 병합 본체를 보존하고, 영업 제보 병합까지 같은 트랜잭션에서 수행하는 래퍼로 확장한다.
ALTER FUNCTION public.merge_guest_account_data(UUID, UUID)
    RENAME TO merge_guest_account_data_without_availability;
REVOKE ALL ON FUNCTION public.merge_guest_account_data_without_availability(UUID, UUID)
    FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.merge_guest_account_data(
    p_guest_user_id UUID,
    p_target_user_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    result JSONB;
    affected_facility_ids UUID[];
    moved_count INTEGER := 0;
    server_now TIMESTAMPTZ := clock_timestamp();
BEGIN
    IF auth.role() <> 'service_role' THEN
        RAISE EXCEPTION 'service_role required' USING ERRCODE = '42501';
    END IF;

    -- 기존 병합 함수가 사용자 행 잠금과 나머지 데이터 병합을 수행한다. 이 래퍼에서 오류가
    -- 발생하면 같은 호출 트랜잭션 전체가 롤백되어 부분 병합이 남지 않는다.
    result := public.merge_guest_account_data_without_availability(
        p_guest_user_id, p_target_user_id
    );
    IF p_guest_user_id = p_target_user_id THEN
        RETURN result || jsonb_build_object('availability_reports', 0);
    END IF;

    SELECT ARRAY_AGG(DISTINCT facility_id)
      INTO affected_facility_ids
      FROM public.facility_availability_reports
     WHERE reporter_user_id IN (p_guest_user_id, p_target_user_id);

    -- 양쪽 계정이 같은 장소를 이미 확인했다면 target 한 건만 보존한다. 그렇지 않은 게스트
    -- 제보만 target으로 이동하므로 동일인이 corroborating_count를 두 번 올릴 수 없다.
    DELETE FROM public.facility_availability_reports AS guest_report
     USING public.facility_availability_reports AS target_report
     WHERE guest_report.reporter_user_id = p_guest_user_id
       AND target_report.reporter_user_id = p_target_user_id
       AND guest_report.facility_id = target_report.facility_id;

    UPDATE public.facility_availability_reports
       SET reporter_user_id = p_target_user_id
     WHERE reporter_user_id = p_guest_user_id;
    GET DIAGNOSTICS moved_count = ROW_COUNT;

    IF affected_facility_ids IS NOT NULL THEN
        WITH counts AS (
            SELECT facility_id, status,
                   COUNT(DISTINCT reporter_user_id) FILTER (
                       WHERE reported_at >= server_now - INTERVAL '30 minutes'
                   )::INTEGER AS user_count
              FROM public.facility_availability_reports
             WHERE facility_id = ANY(affected_facility_ids)
             GROUP BY facility_id, status
        )
        UPDATE public.facility_availability_reports AS report
           SET corroborating_count = counts.user_count,
               evidence_tier = CASE
                   WHEN counts.user_count >= 2
                    AND counts.user_count > COALESCE((
                        SELECT opposing.user_count
                          FROM counts AS opposing
                         WHERE opposing.facility_id = report.facility_id
                           AND opposing.status <> report.status
                    ), 0)
                   THEN 'corroborated'
                   ELSE 'single_report'
               END
          FROM counts
         WHERE report.facility_id = counts.facility_id
           AND report.status = counts.status;
    END IF;

    RETURN result || jsonb_build_object('availability_reports', moved_count);
END;
$$;

REVOKE ALL ON FUNCTION public.merge_guest_account_data(UUID, UUID)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.merge_guest_account_data(UUID, UUID)
    TO service_role;

-- ============================= migrations/20260825210000_recompute_availability_after_delete.sql =============================
-- 한 사용자의 탈퇴/게스트 병합/관리 정리로 제보가 삭제되면 남은 근거의 인원수와
-- corroborated 상태를 즉시 다시 계산한다. 삭제 전 2명이었던 근거를 1명으로 남겨 두지 않는다.

-- 최근 30분에 속하지 않는 보존 행은 일치 인원이 0일 수 있다. 이 값은 추천에 쓰이지 않으며
-- 다음 정리/덮어쓰기 전까지 사실 그대로 저장할 수 있게 한다.
ALTER TABLE public.facility_availability_reports
    DROP CONSTRAINT IF EXISTS facility_availability_reports_corroborating_count_check;
ALTER TABLE public.facility_availability_reports
    ADD CONSTRAINT facility_availability_reports_corroborating_count_check
    CHECK (corroborating_count >= 0);

CREATE OR REPLACE FUNCTION public.recompute_facility_availability_evidence(
    p_facility_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    server_now TIMESTAMPTZ := clock_timestamp();
BEGIN
    WITH counts AS (
        SELECT status,
               COUNT(DISTINCT reporter_user_id) FILTER (
                   WHERE reported_at >= server_now - INTERVAL '30 minutes'
               )::INTEGER AS user_count
          FROM public.facility_availability_reports
         WHERE facility_id = p_facility_id
         GROUP BY status
    )
    UPDATE public.facility_availability_reports AS report
       SET corroborating_count = counts.user_count,
           evidence_tier = CASE
               WHEN counts.user_count >= 2
                AND counts.user_count > COALESCE((
                    SELECT opposing.user_count
                      FROM counts AS opposing
                     WHERE opposing.status <> report.status
                ), 0)
               THEN 'corroborated'
               ELSE 'single_report'
           END
      FROM counts
     WHERE report.facility_id = p_facility_id
       AND report.status = counts.status;
END;
$$;

REVOKE ALL ON FUNCTION public.recompute_facility_availability_evidence(UUID)
    FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.refresh_facility_availability_after_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    PERFORM public.recompute_facility_availability_evidence(OLD.facility_id);
    RETURN OLD;
END;
$$;

REVOKE ALL ON FUNCTION public.refresh_facility_availability_after_delete()
    FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_refresh_facility_availability_after_delete
    ON public.facility_availability_reports;
CREATE TRIGGER trg_refresh_facility_availability_after_delete
AFTER DELETE ON public.facility_availability_reports
FOR EACH ROW
EXECUTE FUNCTION public.refresh_facility_availability_after_delete();

-- ============================= migrations/20260827140000_rbac_roles_and_ownership.sql =============================
-- 사장님 콘솔 개편 P0 — 4단계 계정 역할(RBAC) + 가게 소유권 스키마.
-- 계획: docs/MERCHANT_CONSOLE_RBAC_PLAN.md (로컬 전용 문서)
--
-- 이 마이그레이션은 **스키마만** 만든다. 기존 동작은 1비트도 바뀌지 않는다 —
-- 아무도 새 역할이 아니고(전원 'tourist'), 새 표는 비어 있으며, 백엔드는 아직 이걸 읽지 않는다.
-- 가드 교체는 P1(백엔드), 화면은 P2 에서 한다.
--
-- 왜 하는가(1순위 동기는 UX 가 아니라 보안):
--   POST /api/v1/merchant/seat-status 와 /merchant/timesale 이 본문의 facility_id 를 그대로
--   신뢰한다. 공유 토큰(프런트 번들에 포함, 기본값 공개)만 있으면 **누구나 아무 가게의**
--   좌석 상태를 방송할 수 있고, 그 방송은 congestion_logs 에 evidence_tier='verified' 로
--   기록된다 — 모델 승격 게이트가 학습에 쓰는 유일한 등급이다(CONGESTION_TRUST_SPEC).
--   즉 외부인이 학습 데이터를 오염시킬 수 있는 경로가 열려 있다. facility_owners 가 그 구멍을 닫는다.
--
-- 멱등: 재실행 가능(IF NOT EXISTS / DROP ... IF EXISTS 후 CREATE).

-- =========================================================================
-- 1. users.role 을 4단계로 확장
-- =========================================================================
-- 기존 CHECK 는 ('tourist','admin') 2종이었다. 제약 이름은 컬럼 정의 시 자동 생성된
-- users_role_check 다(초기 마이그레이션의 인라인 CHECK). 이름이 다른 환경도 있을 수 있어
-- DO 블록으로 실제 이름을 찾아 지운다.
DO $$
DECLARE
    v_constraint TEXT;
BEGIN
    SELECT conname INTO v_constraint
      FROM pg_constraint
     WHERE conrelid = 'public.users'::regclass
       AND contype = 'c'
       -- 'tourist' 로 매칭한다: users 에는 visit_time_pref 등 다른 CHECK 도 있어
       -- '%role%' 로 찾으면 엉뚱한 제약을 지울 수 있다. 새로 만드는 제약도 'tourist' 를
       -- 포함하므로 재실행 시 자기 자신을 찾아 지운다 → 멱등.
       AND pg_get_constraintdef(oid) ILIKE '%tourist%'
     LIMIT 1;
    IF v_constraint IS NOT NULL THEN
        EXECUTE format('ALTER TABLE public.users DROP CONSTRAINT %I', v_constraint);
    END IF;
END $$;

ALTER TABLE public.users
    ADD CONSTRAINT users_role_check
    CHECK (role IN ('tourist', 'merchant', 'admin', 'developer'));

-- developer 는 admin 의 상위집합이다. 기존 RLS 8곳의 `get_auth_user_role() = 'admin'` 을
-- 이 헬퍼로 바꿔 developer 도 통과하게 한다(정책 교체는 아래 4절).
CREATE OR REPLACE FUNCTION public.is_admin_or_dev()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT public.get_auth_user_role() IN ('admin', 'developer');
$$;

-- =========================================================================
-- 2. users 의 민감 컬럼을 클라이언트가 직접 못 바꾸게 (트리거)
-- =========================================================================
-- 기존 update_users 정책은 `id = auth.uid()` 만 본다 → 본인이 role 을 바꿀 수 있다.
-- (RESET_AND_SETUP 후반의 재정의본은 role 을 잠갔지만, 정책은 컬럼 단위 제어가 없어
--  앞으로 추가될 민감 컬럼마다 정책을 고쳐야 한다.) 트리거로 한 곳에 모은다.
--
-- 막을 대상은 **클라이언트 경유 두 롤(authenticated·anon)** 뿐이다. 그 외(service_role =
-- 백엔드, postgres = SQL Editor 부트스트랩)는 통과시킨다.
--
-- ⚠️ SECURITY INVOKER(기본값)여야 한다. SECURITY DEFINER 로 두면 함수 안에서 current_user 가
--    **함수 소유자**로 바뀌어 호출자 롤을 알 수 없다 — service_role 백엔드와 SQL Editor 의
--    최초 developer 지정이 둘 다 막힌다. 이 함수는 OLD/NEW 비교만 하므로 권한 상승이 필요 없다.
CREATE OR REPLACE FUNCTION public.guard_users_privileged_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF current_user NOT IN ('authenticated', 'anon') THEN
        RETURN NEW;
    END IF;
    IF NEW.role IS DISTINCT FROM OLD.role THEN
        RAISE EXCEPTION 'role 은 직접 변경할 수 없습니다(백엔드 전용)';
    END IF;
    RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS guard_users_privileged_columns ON public.users;
CREATE TRIGGER guard_users_privileged_columns
    BEFORE UPDATE ON public.users
    FOR EACH ROW
    EXECUTE FUNCTION public.guard_users_privileged_columns();

-- =========================================================================
-- 3. facility_owners — 가게 소유권 (역할과 별개의 축)
-- =========================================================================
-- 'merchant' 역할은 "콘솔에 들어갈 수 있다"만 뜻한다. **어느 가게를 관리하는가**는 여기서 정한다.
-- 한 사장님이 여러 지점을, 한 가게에 여러 계정(공동창업자)이 붙을 수 있다.
-- 직원(staff) 계정은 만들지 않기로 했으므로 member_role 컬럼은 두지 않는다.
CREATE TABLE IF NOT EXISTS public.facility_owners (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    facility_id  UUID NOT NULL REFERENCES public.facilities(id) ON DELETE CASCADE,
    -- ⚠️ CASCADE 아님(의도적): 탈퇴해도 "누가 언제 이 가게를 관리했나" 이력을 남긴다.
    --    좌석 방송이 verified 학습 데이터가 되는 이상 감사 대상이다. 탈퇴 처리는
    --    행 삭제가 아니라 revoked_at 갱신 + users 익명화로 한다(P1).
    user_id      UUID NOT NULL REFERENCES public.users(id),
    granted_by   UUID REFERENCES public.users(id) ON DELETE SET NULL,
    granted_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    revoked_at   TIMESTAMPTZ,
    verification_request_id UUID,
    note         TEXT
);

-- 같은 (가게, 사용자)의 **활성** 행은 하나만. 회수 후 재부여는 가능하다.
CREATE UNIQUE INDEX IF NOT EXISTS facility_owners_active_uq
    ON public.facility_owners (facility_id, user_id) WHERE revoked_at IS NULL;
-- '내 가게 목록' 조회 경로.
CREATE INDEX IF NOT EXISTS facility_owners_user_idx
    ON public.facility_owners (user_id) WHERE revoked_at IS NULL;
-- 소유권 검사(가게 → 소유자) 경로.
CREATE INDEX IF NOT EXISTS facility_owners_facility_idx
    ON public.facility_owners (facility_id) WHERE revoked_at IS NULL;

ALTER TABLE public.facility_owners ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS facility_owners_service_all ON public.facility_owners;
CREATE POLICY facility_owners_service_all ON public.facility_owners
    FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 읽기만 허용한다. 쓰기(부여/회수)는 백엔드 /dev 경로 전용 — 프런트 직접 INSERT 금지.
DROP POLICY IF EXISTS facility_owners_select_own ON public.facility_owners;
CREATE POLICY facility_owners_select_own ON public.facility_owners
    FOR SELECT TO authenticated
    USING (user_id = auth.uid() OR public.is_admin_or_dev());

-- =========================================================================
-- 4. business_verification_requests — 사업자 인증 요청
-- =========================================================================
-- 오프라인 인증(개발자에게 연락 → 실물 증거 확인)은 유지하되, 요청·심사·결과를 시스템이 기록한다.
-- 승인 한 번으로 역할 임명 + 소유권 부여가 원자적으로 처리되고 감사 이력이 남는다.
--
-- ⚠️ 증빙 보관 정책: 인증이 끝나면 보관하지 않는다. 승인·거절·철회 어느 쪽이든 결정과
--    같은 트랜잭션에서 Storage 파일을 지우고 document_path·business_number_last4 를 NULL 로
--    비운다(P1 백엔드). 사업자등록번호 **전체**는 어느 시점에도 저장하지 않는다.
CREATE TABLE IF NOT EXISTS public.business_verification_requests (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id       UUID NOT NULL REFERENCES public.users(id),
    -- 기존 POI 선택(권장). 없으면 store_name 자유 입력으로 받고 개발자가 나중에 매핑한다.
    facility_id   UUID REFERENCES public.facilities(id) ON DELETE SET NULL,
    store_name    TEXT NOT NULL,
    -- 연락처는 필수다: 아이디 계정·카카오 계정은 이메일이 없을 수 있다.
    contact       TEXT NOT NULL,
    business_number_last4 TEXT CHECK (business_number_last4 IS NULL OR business_number_last4 ~ '^[0-9]{4}$'),
    document_path TEXT,
    status        TEXT NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'approved', 'rejected', 'withdrawn')),
    reviewed_by   UUID REFERENCES public.users(id) ON DELETE SET NULL,
    reviewed_at   TIMESTAMPTZ,
    review_note   TEXT,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 한 사용자가 같은 가게에 pending 을 여러 개 쌓지 못하게. facility_id 가 NULL 인
-- 자유 입력 요청은 이 인덱스에 걸리지 않으므로 store_name 기준으로 따로 막는다.
CREATE UNIQUE INDEX IF NOT EXISTS bvr_pending_facility_uq
    ON public.business_verification_requests (user_id, facility_id)
    WHERE status = 'pending' AND facility_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS bvr_pending_freeform_uq
    ON public.business_verification_requests (user_id, lower(store_name))
    WHERE status = 'pending' AND facility_id IS NULL;
-- 개발자 심사 큐(대기 먼저, 오래된 순).
CREATE INDEX IF NOT EXISTS bvr_status_idx
    ON public.business_verification_requests (status, created_at);

ALTER TABLE public.business_verification_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS bvr_service_all ON public.business_verification_requests;
CREATE POLICY bvr_service_all ON public.business_verification_requests
    FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 본인 요청 조회 + 관리자/개발자는 전체 조회(관리자는 '신청 현황' 읽기 전용).
DROP POLICY IF EXISTS bvr_select_own_or_staff ON public.business_verification_requests;
CREATE POLICY bvr_select_own_or_staff ON public.business_verification_requests
    FOR SELECT TO authenticated
    USING (user_id = auth.uid() OR public.is_admin_or_dev());

-- 본인 요청 생성 — pending 으로만. 심사 필드는 손댈 수 없다.
DROP POLICY IF EXISTS bvr_insert_own ON public.business_verification_requests;
CREATE POLICY bvr_insert_own ON public.business_verification_requests
    FOR INSERT TO authenticated
    WITH CHECK (
        user_id = auth.uid()
        AND status = 'pending'
        AND reviewed_by IS NULL
        AND reviewed_at IS NULL
    );

-- 본인 철회만. 승인/거절은 service_role(개발자 API) 전용이다.
DROP POLICY IF EXISTS bvr_withdraw_own ON public.business_verification_requests;
CREATE POLICY bvr_withdraw_own ON public.business_verification_requests
    FOR UPDATE TO authenticated
    USING (user_id = auth.uid() AND status = 'pending')
    WITH CHECK (user_id = auth.uid() AND status = 'withdrawn');

-- =========================================================================
-- 5. role_audit_log — 권한 변경 감사
-- =========================================================================
-- 모든 임명·회수·심사는 백엔드가 여기 한 줄씩 남긴다. **삭제 API 는 만들지 않는다.**
-- actor_id NULL = 시스템/최초 SQL 부트스트랩(첫 developer 지정).
CREATE TABLE IF NOT EXISTS public.role_audit_log (
    id          BIGSERIAL PRIMARY KEY,
    actor_id    UUID REFERENCES public.users(id) ON DELETE SET NULL,
    target_id   UUID NOT NULL,
    action      TEXT NOT NULL
                CHECK (action IN ('role_change', 'owner_grant', 'owner_revoke', 'verification_review')),
    from_value  TEXT,
    to_value    TEXT,
    reason      TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS role_audit_log_target_idx
    ON public.role_audit_log (target_id, created_at DESC);
CREATE INDEX IF NOT EXISTS role_audit_log_created_idx
    ON public.role_audit_log (created_at DESC);

ALTER TABLE public.role_audit_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS role_audit_log_service_all ON public.role_audit_log;
CREATE POLICY role_audit_log_service_all ON public.role_audit_log
    FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 읽기는 관리자·개발자만. 쓰기 정책은 두지 않는다(service_role 전용).
DROP POLICY IF EXISTS role_audit_log_select_staff ON public.role_audit_log;
CREATE POLICY role_audit_log_select_staff ON public.role_audit_log
    FOR SELECT TO authenticated
    USING (public.is_admin_or_dev());

-- =========================================================================
-- 6. system_settings.merchant_console_enabled — 사고 시 콘솔 즉시 차단 스위치
-- =========================================================================
-- FALSE 면 /merchant/* 전 엔드포인트가 503 을 돌려준다(maintenance_mode 패턴).
ALTER TABLE public.system_settings
    ADD COLUMN IF NOT EXISTS merchant_console_enabled BOOLEAN NOT NULL DEFAULT TRUE;

-- =========================================================================
-- 7. 기존 admin 전용 RLS 를 is_admin_or_dev() 로 교체
-- =========================================================================
-- developer 가 admin 의 상위집합이 되도록. 정책 본문은 그대로고 판정 함수만 바꾼다.
DROP POLICY IF EXISTS select_users ON public.users;
CREATE POLICY select_users ON public.users FOR SELECT TO authenticated
    USING (id = auth.uid() OR public.is_admin_or_dev());

DROP POLICY IF EXISTS admin_all_facilities ON public.facilities;
CREATE POLICY admin_all_facilities ON public.facilities FOR ALL TO authenticated
    USING (public.is_admin_or_dev())
    WITH CHECK (public.is_admin_or_dev());

DROP POLICY IF EXISTS select_own_or_admin_inquiries ON public.inquiries;
CREATE POLICY select_own_or_admin_inquiries ON public.inquiries FOR SELECT TO authenticated
    USING (user_id = auth.uid() OR public.is_admin_or_dev());

DROP POLICY IF EXISTS admin_update_inquiries ON public.inquiries;
CREATE POLICY admin_update_inquiries ON public.inquiries FOR UPDATE TO authenticated
    USING (public.is_admin_or_dev())
    WITH CHECK (public.is_admin_or_dev());

DROP POLICY IF EXISTS admin_all_logs ON public.congestion_logs;
CREATE POLICY admin_all_logs ON public.congestion_logs FOR ALL TO authenticated
    USING (public.is_admin_or_dev())
    WITH CHECK (public.is_admin_or_dev());

DROP POLICY IF EXISTS select_recommendations ON public.recommendations;
CREATE POLICY select_recommendations ON public.recommendations FOR SELECT TO authenticated
    USING (user_id = auth.uid() OR public.is_admin_or_dev());

DROP POLICY IF EXISTS select_feedback ON public.user_feedback;
CREATE POLICY select_feedback ON public.user_feedback FOR SELECT TO authenticated
    USING (user_id = auth.uid() OR public.is_admin_or_dev());

DROP POLICY IF EXISTS admin_update_settings ON public.system_settings;
CREATE POLICY admin_update_settings ON public.system_settings
    FOR UPDATE TO authenticated
    USING (public.is_admin_or_dev())
    WITH CHECK (public.is_admin_or_dev());

-- ============================= migrations/20260902130000_role_change_requests.sql =============================
-- 계정 역할 변경 신청 — business_verification_requests 를 '사업자 전용'에서 '역할 신청' 큐로 넓힌다.
--
-- 왜 새 표를 만들지 않는가:
--   신청 → 개발자 심사 → 역할 임명 + 감사 로그의 파이프라인이 이미 여기 다 있다. 표를 하나 더
--   만들면 심사 화면·승인 로직·RLS·증빙 삭제 정책을 통째로 두 벌 유지해야 하고, 두 큐 중
--   어느 쪽을 봐야 하는지 개발자가 매번 판단해야 한다. 컬럼 하나가 정직하고 싸다.
--
-- 어떤 역할까지 신청 대상인가:
--   merchant — 가게 사장님. 기존 사업자 인증 그대로다(가게 매핑 + 소유권 부여가 따라온다).
--   admin    — 정부기관 관제 담당자. 소속 확인은 오프라인이고, 시스템은 요청·결정만 기록한다.
--   developer 는 **넣지 않는다.** 팀 내부 권한이라 신청 대상이 아니며, 신청으로 얻을 수 있게
--   두면 심사 실수 한 번이 곧 전체 권한 위임이 된다. 개발자 임명은 /dev 콘솔에서 직접 한다.
--
-- 기존 행은 전부 사업자 신청이므로 DEFAULT 'merchant' 가 곧 정확한 백필이다.
--
-- 멱등: 재실행 가능(ADD COLUMN IF NOT EXISTS + 제약은 이름으로 확인 후 추가).

ALTER TABLE public.business_verification_requests
    ADD COLUMN IF NOT EXISTS requested_role TEXT NOT NULL DEFAULT 'merchant';

-- CHECK 은 따로 붙인다. ADD COLUMN IF NOT EXISTS 의 인라인 CHECK 은 컬럼이 이미 있으면
-- 통째로 건너뛰어, 컬럼만 먼저 만들어진 환경에 제약이 영영 안 붙는다.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conrelid = 'public.business_verification_requests'::regclass
           AND conname = 'bvr_requested_role_check'
    ) THEN
        ALTER TABLE public.business_verification_requests
            ADD CONSTRAINT bvr_requested_role_check
            CHECK (requested_role IN ('merchant', 'admin'));
    END IF;
END $$;

-- 심사 큐는 대기 → 오래된 순으로 본다. 역할별로 나눠 보는 화면이 생겼으므로 인덱스도 맞춘다.
CREATE INDEX IF NOT EXISTS bvr_role_status_idx
    ON public.business_verification_requests (requested_role, status, created_at);

-- 한 사용자가 pending 을 여러 개 쌓지 못하게 막는 기존 부분 유니크 인덱스 2개는
-- (user_id, facility_id) / (user_id, lower(store_name)) 기준이라 그대로 둔다.
-- 관리자 신청은 facility_id 가 NULL 이고 store_name 에 소속 기관명이 들어가므로
-- freeform 인덱스에 걸린다 — 같은 소속으로 두 번 신청하는 것만 막히고, 사업자 신청과는
-- store_name 이 달라 충돌하지 않는다. 의도한 동작이다.

-- INSERT RLS 정책(bvr_insert_own)은 status/reviewed_* 만 검사하므로 새 컬럼의 영향이 없다.
-- 실제 쓰기는 어차피 service_role(백엔드 /api/v1/account)이 한다.

-- ============================= migrations/20260903120000_nickname_source.sql =============================
-- 닉네임 출처 추적 — 프로바이더에서 이름을 바꿔도 앱에는 옛 이름이 굳어 있던 문제.
--
-- 증상(2026-09-02 실측): 카카오 계정으로 로그인했는데 닉네임이 '윤성1' 로 떴다.
--   auth.users.raw_user_meta_data 는 이미 '오윤성' 을 주고 있었는데
--   public.users.nickname 은 첫 가입(2026-07-15) 때 값 그대로였다.
--
-- 원인: 프로필 백필이 **NULL 인 칼럼만** 채운다. 사용자가 마이페이지에서 직접 정한 이름을
--   로그인할 때마다 덮어쓰지 않으려는 의도였는데, 그 대가로 프로바이더 유래 이름도 영영
--   갱신되지 않았다. 둘을 구분할 정보가 없어서 생긴 문제다 — 그 정보를 여기서 만든다.
--
--   'provider' : 소셜 프로바이더가 준 이름. 로그인할 때 최신 값으로 맞춘다.
--   'user'     : 사용자가 직접 지정. **어떤 경우에도 덮어쓰지 않는다.**
--   NULL       : 닉네임이 없거나 출처를 알 수 없다.
--
-- 닉네임에 유일성 제약은 없다(있던 적도 없다). 두 계정이 같은 이름을 써도 무방하며,
-- 닉네임으로 사용자를 찾는 코드도 없다 — 표시용 값이다.
--
-- 멱등: 재실행 가능(ADD COLUMN IF NOT EXISTS · 제약은 이름 확인 후 · 백필은 NULL 만).

ALTER TABLE public.users ADD COLUMN IF NOT EXISTS nickname_source TEXT;

-- CHECK 을 따로 붙이는 이유: ADD COLUMN IF NOT EXISTS 의 인라인 CHECK 은 컬럼이 이미 있으면
-- 통째로 건너뛰어, 컬럼만 먼저 생긴 환경에 제약이 영영 안 붙는다.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conrelid = 'public.users'::regclass
           AND conname = 'users_nickname_source_check'
    ) THEN
        ALTER TABLE public.users
            ADD CONSTRAINT users_nickname_source_check
            CHECK (nickname_source IS NULL OR nickname_source IN ('provider', 'user'));
    END IF;
END $$;

-- 기존 행 백필 — 지금 프로바이더가 주는 이름과 **같으면** 프로바이더 유래로 본다.
--
-- 다르면 사용자가 바꾼 건지 프로바이더 쪽이 바뀐 건지 알 수 없다. 그때는 'user' 로 둔다:
-- 사용자가 고른 이름이 로그인 한 번에 사라지는 쪽이, 옛 이름이 남아 있는 쪽보다 나쁘다
-- (옛 이름은 마이페이지에서 직접 고칠 수 있지만, 지워진 이름은 되돌릴 방법이 없다).
UPDATE public.users u
   SET nickname_source = CASE
        WHEN u.nickname = COALESCE(
                 a.raw_user_meta_data->>'full_name',
                 a.raw_user_meta_data->>'name'
             ) THEN 'provider'
        ELSE 'user'
       END
  FROM auth.users a
 WHERE a.id = u.id
   AND u.nickname IS NOT NULL
   AND u.nickname_source IS NULL;

-- handle_new_user 확장 — 가입 시점에 출처를 같이 남긴다.
-- 이 트리거로 들어온 닉네임은 정의상 프로바이더 유래다(익명 가입은 메타가 비어 NULL).
-- 나머지 동작은 20260715140000 판과 동일하다.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
SECURITY DEFINER
SET search_path = public
LANGUAGE plpgsql AS $$
DECLARE
    v_nickname TEXT;
BEGIN
    v_nickname := COALESCE(
        NEW.raw_user_meta_data->>'full_name',
        NEW.raw_user_meta_data->>'name'
    );
    INSERT INTO public.users (id, preferred_categories, nickname, avatar_url, nickname_source)
    VALUES (
        NEW.id,
        '[]'::jsonb,
        v_nickname,
        NEW.raw_user_meta_data->>'avatar_url',
        CASE WHEN v_nickname IS NOT NULL THEN 'provider' END
    )
    ON CONFLICT (id) DO NOTHING;
    RETURN NEW;
END;
$$;

-- 트리거(on_auth_user_created)는 20260710160000 에서 이미 만들었다 — 함수만 교체하면 된다.
--
-- ⚠️ 익명 세션의 linkIdentity 승격은 auth.users 를 UPDATE 하므로 이 트리거(AFTER INSERT)를
--    타지 않는다. 그 경로와 '로그인할 때마다 갱신'은 프런트가 담당한다
--    (apps/web/lib/auth.ts syncProfileFromProvider → lib/oauthFlow.ts resolveProfileSync).

-- ============================= migrations/20260904090000_account_deletion_fk_fix.sql =============================
-- 계정 삭제가 인증 신청 이력이 있는 계정에서 영구 실패하는 버그 수정.
--
-- 무엇이 깨져 있었나:
--   DELETE /api/v1/account/me (apps/api/app/routers/account.py) 는 auth.users 행을 지운다.
--   auth.users → public.users 는 ON DELETE CASCADE 이므로 public.users 행도 함께 지워진다.
--   그런데 20260827140000_rbac_roles_and_ownership.sql 이 만든 두 FK 가
--     facility_owners.user_id                  → public.users(id)   -- ON DELETE 절 없음
--     business_verification_requests.user_id   → public.users(id)   -- ON DELETE 절 없음
--   ON DELETE 절이 없으면 NO ACTION 이다. 즉 자식 행이 하나라도 남아 있으면 부모 삭제가
--   FK 위반으로 막힌다. 결과: **사업자/관리자 인증을 한 번이라도 신청한 계정은 탈퇴가
--   영원히 실패한다**(500). 신청을 철회(withdrawn)하거나 거절당해도 행은 남으므로 마찬가지다.
--   소유권을 받은 사장님 계정도 같은 이유로 탈퇴할 수 없다.
--
-- 이 마이그레이션의 목표는 단 하나 — **탈퇴가 실제로 성공하게 만드는 것**이다.
--
-- 나머지 users 참조 FK 는 이미 안전하다(전수 확인함):
--   CASCADE  — recommendations, user_feedback, user_preference_vectors, user_coupons,
--              saved_facilities, recommendation_outcomes, facility_availability_reports,
--              inquiries(20260825120000 에서 SET NULL → CASCADE 로 교체됨)
--   SET NULL — congestion_logs.reporter_user_id, facility_owners.granted_by,
--              business_verification_requests.reviewed_by, role_audit_log.actor_id
--   FK 없음  — app_events.user_id, admin_ingest_requests.requested_by (경량 로그 관례),
--              role_audit_log.target_id (⚠️ 의도적 — 아래 3절 참고),
--              facility_owners.verification_request_id
--              (컬럼만 있고 REFERENCES 가 없다. business_verification_requests 를 가리키는
--               FK 는 DB 어디에도 없으므로 이번 삭제 경로를 막지 않는다. 무결성이 느슨한
--               것은 별개 이슈이고, 지금 FK 를 새로 걸면 **없던 삭제 차단이 생기므로**
--               이 마이그레이션에서는 손대지 않는다.)
--
-- 멱등: 제약을 이름으로 추측하지 않고 카탈로그에서 실제 FK 를 찾아 지운 뒤 다시 만든다.
--   (두 FK 모두 CREATE TABLE 안의 인라인 REFERENCES 로 만들어져 마이그레이션 파일에
--    이름이 적혀 있지 않다 — 실제 이름은 PostgreSQL 기본 규칙인 <표>_<컬럼>_fkey 이지만,
--    이름이 다른 환경까지 덮도록 20260827140000 의 users_role_check 처리와 같은 DO 블록을 쓴다.)

-- =========================================================================
-- 1. business_verification_requests.user_id → ON DELETE CASCADE
-- =========================================================================
-- 왜 CASCADE 인가: 계정이 사라진 뒤의 신청 행은 감사 가치가 없다. 심사 결과(승인/거절)는
--   role_audit_log 에 'verification_review' 로 이미 따로 남아 있고(그쪽은 계정 삭제에
--   영향을 받지 않는다 — 3절), 이 표에 남는 것은 contact(연락처)·store_name(상호) 같은
--   **PII 뿐**이다. 탈퇴한 사용자의 연락처를 붙들고 있는 것은 감사가 아니라 유출 위험이다.
--   증빙 파일(document_path)은 심사 종료 시점에 이미 지워지는 정책이라 남을 것이 없다.
DO $$
DECLARE
    v_name TEXT;
BEGIN
    FOR v_name IN
        SELECT conname
          FROM pg_constraint
         WHERE conrelid = 'public.business_verification_requests'::regclass
           AND contype = 'f'
           AND confrelid = 'public.users'::regclass
           AND pg_get_constraintdef(oid) LIKE 'FOREIGN KEY (user_id)%'
    LOOP
        EXECUTE format(
            'ALTER TABLE public.business_verification_requests DROP CONSTRAINT %I', v_name
        );
    END LOOP;
END $$;

ALTER TABLE public.business_verification_requests
    ADD CONSTRAINT business_verification_requests_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

-- =========================================================================
-- 2. facility_owners.user_id → ON DELETE CASCADE (+ 이력은 role_audit_log 로 옮겨 보존)
-- =========================================================================
-- 여기는 판단이 다르다. 원래 주석("CASCADE 아님(의도적): 탈퇴해도 누가 언제 이 가게를
-- 관리했나 이력을 남긴다")은 옳은 문제의식이었지만, 그 전제였던 "탈퇴 처리는 행 삭제가
-- 아니라 revoked_at 갱신 + users 익명화로 한다(P1)" 가 **구현되지 않았다.** 실제 탈퇴
-- 경로는 auth.users 를 하드 삭제한다. 그래서 지금의 NO ACTION 은 이력을 지키는 게 아니라
-- 그냥 탈퇴를 막고 있을 뿐이다.
--
-- 검토한 대안:
--   (a) ON DELETE SET NULL — user_id 가 NOT NULL 이라 불가. NOT NULL 을 벗기면 가능은
--       하지만, 소유 이력에서 '누가'를 지우면 남는 건 "언제 어떤 가게에 누군지 모를
--       사람이 있었다"뿐이라 감사 가치가 사라진다. 게다가 부분 유니크 인덱스
--       facility_owners_active_uq (facility_id, user_id) WHERE revoked_at IS NULL 은
--       NULL 을 서로 다른 값으로 보므로 익명화된 활성 행이 무한히 쌓일 수 있다.
--   (b) FK 자체를 제거 — 삭제는 통과하지만 존재하지 않는 user_id 를 가리키는 행이
--       남는다. authz.require_facility_owner 는 revoked_at IS NULL 인 행으로 소유권을
--       판정하므로, 죽은 계정의 활성 소유 행을 남겨 두는 것은 권한 판정 경로에 쓰레기를
--       남기는 일이다. 무결성 없이 이력만 남기는 것도 정직하지 않다.
--   (c) ON DELETE RESTRICT / NO ACTION 유지 + 백엔드가 먼저 정리 — 지금 버그의 재생산이다.
--       탈퇴 API 한 곳에 정리 로직을 얹으면, 앞으로 생길 다른 삭제 경로마다 같은 걸
--       빠뜨린다(이번에 놓친 것과 똑같은 종류의 드리프트).
--
-- 결정: **(d) ON DELETE CASCADE + 삭제 직전에 role_audit_log 로 이력을 옮긴다.**
--   감사 기록을 담당하는 표는 원래부터 role_audit_log 다. 그 표의 target_id 는
--   **일부러 FK 가 없는 UUID** 이고 actor_id 는 ON DELETE SET NULL 이라, 계정이 삭제돼도
--   로그 줄은 그대로 남는다 — 즉 계정 수명과 무관하게 살아남도록 설계된 유일한 표다.
--   소유 이력을 그쪽으로 옮기면 "누가 언제 이 가게를 관리했나"는 보존되고, 권한 판정에
--   쓰이는 facility_owners 에는 죽은 행이 남지 않는다.
--   (dev.py 의 정상 회수 경로는 지금도 삭제가 아니라 revoked_at 갱신이므로 이 트리거를
--    타지 않는다. 여기서 잡는 것은 계정 삭제 연쇄 같은 **물리 삭제**뿐이다.)
CREATE OR REPLACE FUNCTION public.log_facility_owner_deletion()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER  -- role_audit_log 는 RLS 가 켜져 있고 쓰기 정책이 service_role 전용이다.
                  -- 계정 삭제는 supabase_auth_admin 롤로 들어오므로 호출자 권한으로는
                  -- INSERT 가 막힌다. 표 소유자(postgres) 권한으로 실행해 그 벽을 넘는다.
SET search_path = public
AS $$
BEGIN
    -- ⚠️ 실패해도 삭제를 되돌리지 않는다. 이 마이그레이션의 목적 자체가 "탈퇴가 성공하게
    --    만드는 것"인데, 감사 로그 쓰기 실패로 탈퇴가 다시 막히면 본말전도다.
    --    (authz.log_role_audit 도 같은 원칙 — "실패해도 주 작업을 되돌리지 않되 경고로 남긴다".)
    BEGIN
        INSERT INTO public.role_audit_log (actor_id, target_id, action, from_value, reason)
        -- actor_id NULL = 시스템. from_value 에 facility_id 를 넣는 것은
        -- dev.py revoke_facility_owner 의 owner_revoke 기록 관례와 같다.
        VALUES (NULL, OLD.user_id, 'owner_revoke', OLD.facility_id::TEXT,
                'facility_owners 행 물리 삭제(계정 삭제 연쇄) — granted_at=' ||
                COALESCE(OLD.granted_at::TEXT, 'unknown') ||
                ', revoked_at=' || COALESCE(OLD.revoked_at::TEXT, 'active'));
    EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'role_audit_log 기록 실패(facility_owners 삭제는 계속 진행): %', SQLERRM;
    END;
    RETURN NULL;  -- AFTER 트리거의 반환값은 무시된다.
END $$;

DROP TRIGGER IF EXISTS log_facility_owner_deletion ON public.facility_owners;
CREATE TRIGGER log_facility_owner_deletion
    AFTER DELETE ON public.facility_owners
    FOR EACH ROW
    EXECUTE FUNCTION public.log_facility_owner_deletion();

DO $$
DECLARE
    v_name TEXT;
BEGIN
    FOR v_name IN
        SELECT conname
          FROM pg_constraint
         WHERE conrelid = 'public.facility_owners'::regclass
           AND contype = 'f'
           AND confrelid = 'public.users'::regclass
           AND pg_get_constraintdef(oid) LIKE 'FOREIGN KEY (user_id)%'
    LOOP
        EXECUTE format('ALTER TABLE public.facility_owners DROP CONSTRAINT %I', v_name);
    END LOOP;
END $$;

ALTER TABLE public.facility_owners
    ADD CONSTRAINT facility_owners_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

-- =========================================================================
-- 3. 왜 role_audit_log 는 손대지 않는가
-- =========================================================================
-- target_id 는 UUID NOT NULL 이면서 FK 가 없다. 실수처럼 보이지만 이 표에서는 그게 맞다 —
-- FK 를 걸면 (1) 계정 삭제가 또 막히거나 (2) CASCADE 로 감사 로그가 지워진다. 둘 다
-- "삭제 API 는 만들지 않는다"(dev.py)는 이 표의 존재 이유와 정면으로 충돌한다.
-- 감사 로그는 계정보다 오래 살아야 한다. 그대로 둔다.

-- ============================= migrations/20260904091000_inquiries_insert_ownership.sql =============================
-- inquiries INSERT 정책의 신원 위조 구멍 차단.
--
-- 무엇이 깨져 있었나:
--   20260531220000_add_inquiries_table.sql 의
--     CREATE POLICY "Allow anonymous or auth inserts on inquiries"
--       ON public.inquiries FOR INSERT WITH CHECK (true);
--   에는 TO 절도, 소유권 조건도 없다. WITH CHECK (true) 는 "무엇이든 통과"라는 뜻이므로
--   anon 키만 있으면(프런트 번들에 들어 있다) **아무나 남의 user_id 로 문의를 넣을 수 있다.**
--   그 문의는 관리자 화면(/admin/support)에 피해자가 보낸 것처럼 뜨고,
--   select_own_or_admin_inquiries 때문에 정작 피해자 본인의 '내 문의' 목록에도 나타난다.
--   또 SELECT/UPDATE 는 20260601120000·20260707120000 에서 이미 조여졌는데 INSERT 만
--   그때 함께 조여지지 않고 남아 있었다 — 하드닝의 누락분이다.
--
-- 익명 문의 경로는 유지해야 한다(로그인 없이도 문의할 수 있어야 한다). 다행히
-- inquiries.user_id 는 처음부터 NULL 허용 컬럼이고(초기 정의에 NOT NULL 이 없고, 이후
-- 어떤 마이그레이션도 NOT NULL 을 붙이지 않았다 — 20260825120000 은 FK 의 ON DELETE 만
-- SET NULL → CASCADE 로 바꿨다), 그래서 "NULL 이거나 본인" 형태를 쓸 수 있다.
--
-- 멱등: DROP POLICY IF EXISTS → CREATE POLICY.

-- 구 정책 제거. 이름에 공백이 있어 큰따옴표가 필요하다.
DROP POLICY IF EXISTS "Allow anonymous or auth inserts on inquiries" ON public.inquiries;

DROP POLICY IF EXISTS inquiries_insert_own_or_anonymous ON public.inquiries;
CREATE POLICY inquiries_insert_own_or_anonymous ON public.inquiries
    FOR INSERT TO anon, authenticated
    -- user_id IS NULL  = 익명 문의(세션 없이 보낸 문의).
    -- user_id = auth.uid() = 로그인/익명세션 사용자의 본인 문의.
    -- 그 외(남의 uid)는 거부된다. 앱은 익명 세션(signInAnonymously)을 쓰므로 대부분
    -- 두 번째 가지를 타고, 익명 세션 부팅이 실패한 경우에만 첫 번째 가지로 떨어진다.
    WITH CHECK (user_id IS NULL OR user_id = auth.uid());

-- service_role(백엔드 admin 라우터)용 명시 정책 — 다른 표들(user_coupons, saved_facilities,
-- facility_owners …)이 모두 갖고 있는 *_service_all 관례를 여기에도 맞춘다.
-- 구 정책은 TO 절이 없어 PUBLIC(=service_role 포함)에 적용됐다. 위에서 TO anon, authenticated
-- 로 좁혔으므로, service_role 의 BYPASSRLS 에만 기대지 않도록 명시적으로 열어 둔다.
DROP POLICY IF EXISTS inquiries_service_all ON public.inquiries;
CREATE POLICY inquiries_service_all ON public.inquiries
    FOR ALL TO service_role USING (true) WITH CHECK (true);

-- ⚠️ 프런트와 한 세트다. apps/web/app/mypage/support/page.tsx 가 로그아웃 상태에서
--    하드코딩 UUID(a2222222-…)를 보내고 있었다. 이 정책이 적용되면 그 INSERT 는 거부된다.
--    같은 커밋에서 "세션 있으면 실제 uid, 없으면 NULL" 로 고쳤다.

-- ============================= migrations/20260904120000_area_demand_points_rpc.sql =============================
-- 후보 지점 주변 2km 주차 수요 시계열을 Postgres 한 번의 GROUP BY 로 집계한다.
--
-- 왜: 추천은 후보 **한 곳마다** 이 시계열을 필요로 하는데, 지금까지는 백엔드가 56일치
-- 주차장 원본(area_demand_snapshot_lots 수십만 행)을 프로세스 메모리에 통째로 올려 두고
-- 후보마다 파이썬 루프로 다시 훑었다. 후보당 0.28~6.4초가 나와 프런트 10초 타임아웃 안에
-- 추천이 끝나지 않았고, 상주 캐시도 52MB 를 차지했다. 집계 자체는 DB 가 한 번의 왕복으로
-- 할 수 있는 일이다.
--
-- ⚠️ 이 함수는 파이썬 aggregate_nearby_points() 와 **같은 값**을 내야 한다. 아래 수식은
--    apps/api/app/services/area_demand_forecast_service.py 의 집계와 spot/travel.py 의
--    calculate_haversine_distance() 를 연산 순서까지 그대로 옮긴 것이다. 바꾸려면 양쪽을
--    같이 바꾸고 test_area_demand_forecast_service.py 의 대조 테스트를 갱신할 것.
--
--    거리 = round(6371000 * (2 * asin(min(1, sqrt(a)))), 1)          -- 데시미터 반올림까지 동일
--      a  = sin((rad(lat2) - rad(lat1)) / 2)^2
--           + cos(rad(lat1)) * cos(rad(lat2)) * sin((rad(lng2) - rad(lng1)) / 2)^2
--    점유율 = 1 - available_spaces / total_spaces
--    가중치 = min(total_spaces, 500) / (1 + 거리 / 500)
--    수요   = clamp(Σ(점유율 * 가중치) / Σ가중치, 0, 1)              -- 스냅샷(=관측 시점)별
--
--    radians 를 먼저 취한 뒤 빼는 순서(rad(a) - rad(b), rad(a-b) 아님)까지 파이썬과 같다.

-- 반환 타입은 SETOF 가 아니라 JSONB 단일 값이다. PostgREST 는 단일 응답 행수를 캡하는데
-- (Supabase 기본 1000, apps/api/app/core/supabase.py 의 fetch_all_rows 주석 참조) 56일치
-- 시계열은 10분 간격 기준 8,064 포인트라 SETOF 로 돌려주면 **조용히 잘린다**. 잘린 시계열은
-- 백테스트 품질 게이트를 통과할 수도 있어(표본만 줄어듦) 눈에 띄지 않는 오염이 된다.
-- 한 행짜리 JSONB 는 그 캡에 걸리지 않고 왕복도 한 번이다.
CREATE OR REPLACE FUNCTION public.area_demand_points_near(
    p_latitude DOUBLE PRECISION,
    p_longitude DOUBLE PRECISION,
    p_since TIMESTAMPTZ,
    p_radius_m DOUBLE PRECISION DEFAULT 2000.0,
    p_source TEXT DEFAULT 'gyeongju_its'
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
    v_earth_m CONSTANT DOUBLE PRECISION := 6371000.0;
    v_sigma DOUBLE PRECISION;
    v_lat_delta DOUBLE PRECISION;
    v_lng_delta DOUBLE PRECISION;
    v_lat_min DOUBLE PRECISION;
    v_lat_max DOUBLE PRECISION;
    v_lng_min DOUBLE PRECISION;
    v_lng_max DOUBLE PRECISION;
    v_far_lat DOUBLE PRECISION;
    v_cos_product DOUBLE PRECISION;
    v_points JSONB;
BEGIN
    IF p_latitude IS NULL OR p_longitude IS NULL OR p_since IS NULL THEN
        RAISE EXCEPTION 'latitude, longitude and since are required'
            USING ERRCODE = '22023';
    END IF;
    IF p_latitude NOT BETWEEN -90.0 AND 90.0
       OR p_longitude NOT BETWEEN -180.0 AND 180.0 THEN
        RAISE EXCEPTION 'latitude or longitude is out of range'
            USING ERRCODE = '22023';
    END IF;
    IF p_radius_m IS NULL OR p_radius_m <= 0.0 OR p_radius_m > 50000.0 THEN
        RAISE EXCEPTION 'radius_m must be greater than 0 and at most 50000'
            USING ERRCODE = '22023';
    END IF;
    IF p_source IS NULL
       OR p_source NOT IN ('gyeongju_its', 'national_parking_api') THEN
        RAISE EXCEPTION 'unsupported area demand source'
            USING ERRCODE = '22023';
    END IF;

    -- 경계 상자 — 삼각함수를 돌리기 전에 값싼 BETWEEN 으로 후보 주차장을 걸러낸다.
    -- **반드시 반경 원의 상위집합**이어야 한다(하나라도 덜 걸러지는 건 괜찮지만, 반경 안
    -- 주차장을 하나라도 빠뜨리면 추천 품질이 조용히 나빠진다). 그래서 근사치가 아니라
    -- 구면 삼각법에서 유도한 상한을 쓴다. σ 는 중심각(= 거리 / 지구반지름).
    --
    --   위도: cos σ = sinφ0·sinφ + cosφ0·cosφ·cosΔλ ≤ cos(φ0-φ) 이므로 σ ≥ |φ0-φ|.
    --         따라서 |Δφ| ≤ degrees(σ) 가 정확한 상한이다.
    --   경도: 위 항등식을 정리하면
    --         2·cosφ0·cosφ·sin²(Δλ/2) = cos(φ0-φ) - cos σ ≤ 1 - cos σ = 2·sin²(σ/2)
    --         ⇒ |Δλ| ≤ 2·asin( sin(σ/2) / sqrt(cosφ0·cosφ) ).
    --         cosφ 는 위도 상한에서 가장 작아지므로(|φ| ≤ |φ0| + Δφ) 그 값을 대입하면
    --         모든 φ 에 대해 안전한 상한이 된다.
    --
    -- 거리 자체를 데시미터로 반올림하기 때문에 반경 경계에서 2000.04m 가 2000.0m 로 내려와
    -- 통과할 수 있다. 반올림 폭과 libm 오차를 덮으려고 반경에 1m 를 더해 상자를 잡는다.
    v_sigma := (p_radius_m + 1.0) / v_earth_m;
    v_lat_delta := degrees(v_sigma);
    v_lat_min := greatest(-90.0, p_latitude - v_lat_delta);
    v_lat_max := least(90.0, p_latitude + v_lat_delta);

    v_far_lat := least(90.0, abs(p_latitude) + v_lat_delta);
    v_cos_product := cos(radians(p_latitude)) * cos(radians(v_far_lat));
    IF v_cos_product <= 0.0 THEN
        -- 극점을 포함하면 경도는 아무 의미가 없다. 경도 필터를 포기한다.
        v_lng_delta := 180.0;
    ELSE
        v_lng_delta := degrees(
            2.0 * asin(least(1.0, sin(v_sigma / 2.0) / sqrt(v_cos_product)))
        );
    END IF;
    IF v_lng_delta >= 180.0
       OR p_longitude - v_lng_delta < -180.0
       OR p_longitude + v_lng_delta > 180.0 THEN
        -- 날짜변경선을 걸치면 BETWEEN 한 구간으로 표현되지 않는다. 속도보다 정확도.
        v_lng_min := -180.0;
        v_lng_max := 180.0;
    ELSE
        v_lng_min := p_longitude - v_lng_delta;
        v_lng_max := p_longitude + v_lng_delta;
    END IF;

    SELECT jsonb_agg(
               -- 객체가 아니라 배열([관측시각, 수요, 주차장수])로 담는다. 한 지점당 최대
               -- 8천 포인트라 키 이름을 8천 번 반복해 보내는 비용이 무시할 수 없다.
               jsonb_build_array(
                   -- 세션 timezone 설정에 좌우되지 않도록 UTC ISO-8601 을 명시적으로 만든다.
                   to_char(grouped.observed_at AT TIME ZONE 'UTC',
                           'YYYY-MM-DD"T"HH24:MI:SS.US') || '+00:00',
                   grouped.demand_level,
                   grouped.lot_count
               )
               ORDER BY grouped.observed_at
           )
      INTO v_points
      FROM (
            SELECT
                weighted.snapshot_id,
                weighted.observed_at,
                least(1.0, greatest(0.0,
                    sum(weighted.lot_occupancy * weighted.lot_weight)
                    / sum(weighted.lot_weight)
                )) AS demand_level,
                count(*)::INTEGER AS lot_count
            FROM (
                    SELECT
                        scanned.snapshot_id,
                        scanned.observed_at,
                        scanned.lot_occupancy,
                        scanned.lot_capacity
                            / (1.0 + scanned.distance_m / 500.0) AS lot_weight
                    FROM (
                            SELECT
                                snap.id AS snapshot_id,
                                snap.observed_at AS observed_at,
                                1.0 - lot.available_spaces::DOUBLE PRECISION
                                      / lot.total_spaces::DOUBLE PRECISION AS lot_occupancy,
                                least(lot.total_spaces, 500)::DOUBLE PRECISION AS lot_capacity,
                                round(
                                    (v_earth_m * (2.0 * asin(least(1.0, sqrt(
                                        power(sin((radians(lot.latitude)
                                                   - radians(p_latitude)) / 2.0), 2)
                                        + cos(radians(p_latitude)) * cos(radians(lot.latitude))
                                          * power(sin((radians(lot.longitude)
                                                       - radians(p_longitude)) / 2.0), 2)
                                    )))))::NUMERIC,
                                    1
                                )::DOUBLE PRECISION AS distance_m
                            FROM public.area_demand_snapshots AS snap
                            JOIN public.area_demand_snapshot_lots AS lot
                              ON lot.snapshot_id = snap.id
                            WHERE snap.source = p_source
                              AND snap.observed_at >= p_since
                              AND lot.latitude BETWEEN v_lat_min AND v_lat_max
                              AND lot.longitude BETWEEN v_lng_min AND v_lng_max
                              -- 스키마 CHECK 가 보장하지만 파이썬 집계도 같은 방어를 한다.
                              AND lot.total_spaces > 0
                              AND lot.available_spaces >= 0
                              AND lot.available_spaces <= lot.total_spaces
                            -- OFFSET 0 은 최적화 방벽이다. 없으면 플래너가 서브쿼리를 끌어올려
                            -- 값비싼 거리식을 경계 상자 필터보다 먼저(=모든 행에) 계산할 수 있다.
                            OFFSET 0
                         ) AS scanned
                    WHERE scanned.distance_m <= p_radius_m
                 ) AS weighted
            GROUP BY weighted.snapshot_id, weighted.observed_at
            HAVING sum(weighted.lot_weight) > 0.0
           ) AS grouped;

    RETURN jsonb_build_object(
        'source', p_source,
        'radius_m', p_radius_m,
        'since', to_char(p_since AT TIME ZONE 'UTC',
                         'YYYY-MM-DD"T"HH24:MI:SS.US') || '+00:00',
        'point_count', jsonb_array_length(COALESCE(v_points, '[]'::JSONB)),
        'points', COALESCE(v_points, '[]'::JSONB)
    );
END;
$$;

COMMENT ON FUNCTION public.area_demand_points_near(
    DOUBLE PRECISION, DOUBLE PRECISION, TIMESTAMPTZ, DOUBLE PRECISION, TEXT
) IS
    '지정 좌표 반경 내 주차장 원본을 관측 시점별 거리·규모 가중 점유율로 집계한다. '
    'aggregate_nearby_points(파이썬)와 같은 값을 내야 한다.';

-- area_demand_* 테이블은 RLS 가 켜져 있고 정책이 없다(브라우저 역할은 읽을 수 없다).
-- 기존 record_area_demand_snapshot 과 같은 경계를 유지한다 — 서버 service_role 전용.
REVOKE ALL ON FUNCTION public.area_demand_points_near(
    DOUBLE PRECISION, DOUBLE PRECISION, TIMESTAMPTZ, DOUBLE PRECISION, TEXT
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.area_demand_points_near(
    DOUBLE PRECISION, DOUBLE PRECISION, TIMESTAMPTZ, DOUBLE PRECISION, TEXT
) TO service_role;

-- ============================= migrations/20260904200000_business_documents_bucket.sql =============================
-- 사업자등록증 증빙 업로드 — 비공개 버킷과 그 접근 규칙.
--
-- 배경: business_verification_requests.document_path 칼럼과, 심사가 끝나면 그 파일을 지우는
-- 코드(app/routers/dev.py _clear_evidence)는 예전부터 있었다. 그런데 **버킷 자체가 없었고,
-- 프런트에 업로드 경로도 없었다.** 즉 신청자는 서류를 낼 방법이 없었고, 심사자는 신청서에
-- 적힌 가게 이름과 facility_id 를 대조할 근거가 없었다(그 facility_id 는 신청자가 본문에
-- 적어 보낸 값이라 아무도 검증하지 않는다).
--
-- 보관 정책은 기존 결정을 그대로 따른다: **확인이 끝나면 보관하지 않는다.** 승인이든 반려든
-- 결정과 같은 호출에서 파일과 사업자번호 뒤 4자리를 지운다(dev.py). 그래서 이 버킷은
-- 장기 보관소가 아니라 심사 대기열의 임시 첨부다.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'business-documents',
    'business-documents',
    false,                                   -- 공개 URL 없음. 심사자는 서명 URL 로만 본다.
    5242880,                                 -- 5MB. 휴대폰으로 찍은 등록증 한 장이면 충분하다.
    ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
ON CONFLICT (id) DO UPDATE
SET public = false,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 업로드는 **자기 폴더에만**. 경로는 '<uid>/<파일명>' 규약이고 첫 세그먼트를 auth.uid() 와
-- 대조한다. 이게 없으면 로그인한 누구나 남의 uid 폴더에 파일을 올려, 그 사람의 신청서에
-- 붙은 증빙인 것처럼 보이게 만들 수 있다.
DROP POLICY IF EXISTS business_documents_insert_own ON storage.objects;
CREATE POLICY business_documents_insert_own ON storage.objects
    FOR INSERT TO authenticated
    WITH CHECK (
        bucket_id = 'business-documents'
        AND (storage.foldername(name))[1] = auth.uid()::text
    );

-- 자기가 올린 것만 다시 볼 수 있다(업로드가 됐는지 확인하는 용도).
-- 심사자(developer)는 이 정책으로 보지 않는다 — 백엔드가 service_role 로 서명 URL 을 만든다.
-- service_role 은 RLS 를 우회하므로 별도 정책이 필요 없다.
DROP POLICY IF EXISTS business_documents_select_own ON storage.objects;
CREATE POLICY business_documents_select_own ON storage.objects
    FOR SELECT TO authenticated
    USING (
        bucket_id = 'business-documents'
        AND (storage.foldername(name))[1] = auth.uid()::text
    );

-- 지우는 것은 서버만 한다(심사 종료 시 _clear_evidence). 신청자가 임의로 지우면 심사자가
-- 보던 근거가 심사 도중 사라진다 — DELETE 정책을 일부러 두지 않는다.

-- ============================= migrations/20260905090000_congestion_logs_column_grants.sql =============================
-- congestion_logs 의 신원 컬럼을 브라우저 역할에서 가린다.
--
-- 문제: 이 표에는 anon·authenticated 대상 `USING (true)` SELECT 정책이 두 개 걸려 있다
-- (20260602130000, 20250523120001). 그 정책들이 쓰일 당시 이 표는 facility_id/timestamp/
-- level/source 뿐이라 실제로 공용 데이터였고, 20260707120000 이 recommendations·user_feedback
-- 에서 anon 읽기를 걷어낼 때도 "공용 데이터라 유지" 라고 명시적으로 남겨 두었다.
--
-- 그 뒤 20260819120000 이 `reporter_user_id` 를, 20260820123000 이 `origin_outcome_id` 를
-- 추가했다. 정책은 다시 검토되지 않았다. 배포된 번들에서 anon 키를 꺼내면
--   /rest/v1/congestion_logs?select=reporter_user_id,facility_id,timestamp
-- 로 **사용자 → 장소 → 분 단위 방문 이력**이 통째로 조회된다. 제보·좌석 방송·도착 확인
-- 세 경로가 전부 이 컬럼을 채운다.
--
-- ── 왜 컬럼 단위 REVOKE 만으로는 안 되는가 ────────────────────────────────
-- PostgreSQL 에서 **테이블 단위 SELECT 가 있으면 컬럼 단위 권한은 검사되지 않는다.**
-- 그래서 `REVOKE SELECT (reporter_user_id) ...` 한 줄만 넣으면 아무 일도 일어나지 않는다
-- (고쳤다고 믿게 되는 쪽이 안 고친 것보다 나쁘다). 테이블 권한을 걷고 공개 컬럼만 다시 준다.
--
-- 행 접근은 기존 RLS 정책이 그대로 담당한다 — 정책은 '어느 행', 이 GRANT 는 '어느 컬럼'이다.
-- service_role 은 RLS 와 컬럼 ACL 을 모두 우회하므로 백엔드 적재·학습 쿼리는 영향이 없다.
--
-- ⚠️ 앞으로 이 표에 컬럼을 추가하면 **기본적으로 브라우저에서 안 보인다.** 화면에 필요한
--    컬럼이면 그때 GRANT 를 함께 넣어야 한다. 번거롭지만 이게 이번 사고의 정확한 반대편이다 —
--    지금까지는 컬럼을 더하면 아무도 모르게 공개됐다.
--
-- 멱등: REVOKE/GRANT 는 반복 실행해도 같은 상태로 수렴한다.

REVOKE SELECT ON public.congestion_logs FROM anon, authenticated;

GRANT SELECT (
    id,
    facility_id,
    timestamp,
    current_count,
    congestion_level,
    source,
    evidence_tier
) ON public.congestion_logs TO anon, authenticated;

-- 가리는 컬럼(부여 목록에 **없다**): reporter_user_id, origin_outcome_id.

-- ============================= migrations/20260906120000_admin_override_source.sql =============================
-- 관리자 수동 혼잡 개입에 **전용 source 값**을 준다.
--
-- 배경: 관리자 콘솔의 혼잡 슬라이더는 congestion_logs 에 source='event' 로 기록해 왔다.
-- 그런데 마이그레이션 20260819120000 이
--     source IN ('traffic_cctv','tour_api','event') → evidence_tier='verified'
-- 로 백필하며 'event' 를 **운영 검증 소스**로 분류했다. 그래서 source 만 봐서는
-- '측정된 이벤트 관측' 과 '사람이 슬라이더로 넣은 값' 을 구분할 수 없었고, 그 값이
-- scripts/train.py 의 학습 정답으로 들어갔다(7aa7646 에서 tier 를 single_report 로 내려
-- 실질 피해는 먼저 막았다 — 이 마이그레이션은 그 나머지 절반, 이름 정리다).
--
-- 왜 이름까지 정리하나: tier 만 고치면 '이 행이 무엇인지' 는 여전히 로그에서 복원할 수 없다.
-- 나중에 데이터 품질을 따질 때 관리자 개입분을 골라낼 수 없으면 전체 수치를 믿을 수 없다.
--
-- ⚠️ 적용 순서: **이 마이그레이션이 백엔드 배포보다 먼저** 가야 한다. 코드가 먼저 나가면
--    CHECK 위반으로 관리자 오버라이드가 통째로 500 이 된다. 반대 순서(먼저 적용 + 구 코드)는
--    무해하다 — 구 코드는 계속 'event' 를 쓰고 그 값은 여전히 허용된다.
--
-- 기존 행은 건드리지 않는다. 과거의 source='event' 행은 관리자 개입인지 실제 이벤트 관측인지
-- 구분할 근거가 없으므로 **추측해서 다시 쓰지 않는다.** 구분이 되는 것은 이 시점 이후부터다.
--
-- 멱등: 재실행 가능(제약을 이름으로 지우고 다시 만든다).

ALTER TABLE public.congestion_logs
    DROP CONSTRAINT IF EXISTS congestion_logs_source_check;
ALTER TABLE public.congestion_logs
    ADD CONSTRAINT congestion_logs_source_check
    CHECK (source IN (
        'traffic_cctv', 'tour_api', 'event', 'user_report', 'merchant_report',
        'admin_override', 'seed', 'simulated'
    ));

-- 아래 두 곳은 새 값을 **이미 올바르게** 처리하므로 손대지 않는다(확인하고 남긴다):
--   · latest_congestion_for_facilities — source 는 거부목록('seed','simulated')이라 통과하고,
--     tier 허용목록('single_report','corroborated','verified')에도 든다 → 지도·추천에 그대로 반영.
--   · correlate_congestion_report_evidence — source <> 'user_report' 면 즉시 반환하므로
--     관리자 개입이 다른 제보를 corroborated 로 승격시키지 않는다.

-- ============================= migrations/20260907090000_congestion_logs_admin_read_only.sql =============================
-- 관리자·개발자의 congestion_logs 직접 쓰기를 막는다 (읽기만 남긴다).
--
-- 무엇이 문제였나: `admin_all_logs` 가 `FOR ALL TO authenticated` 였다. SELECT 뿐 아니라
-- INSERT/UPDATE/DELETE 다. 그래서 `role='admin'` 계정은 번들에 들어 있는 anon 키와 자기
-- JWT 만으로 브라우저에서 `congestion_logs` 에 `evidence_tier='verified'` 행을 직접 넣거나,
-- 이미 있는 행을 verified 로 UPDATE 할 수 있었다.
--
-- 왜 그게 나쁜가: `evidence_tier='verified'` 는 **모델 학습의 정답**이다(scripts/train.py 가
-- {verified, corroborated} 를 학습 데이터로 쓴다). 그래서 이 저장소는 관리자 슬라이더로 넣는
-- 값조차 `single_report` 로 낮춰 두었는데(app/routers/admin.py `_ADMIN_OVERRIDE_SOURCE`),
-- **같은 사람이 그 강등을 우회하는 직접 쓰기 경로를 그대로 갖고 있었다.** 강등에 의미가 없었다.
--
-- 그리고 admin 은 이제 내부 팀 권한이 아니다 — 신청·심사로 부여되는 **외부 관제 담당자**
-- 자리다(20260827140000). 외부인에게 학습 정답을 직접 쓰게 둘 이유가 없다.
--
-- 무엇이 바뀌나: 관리자 화면의 쓰기 경로는 전부 우리 API 를 거친다
-- (`POST /admin/congestion-override` → service_role). service_role 은 RLS 를 우회하므로
-- 이 변경의 영향을 받지 않는다. 즉 화면 동작은 그대로이고, **브라우저에서 직접 쓰는 경로만**
-- 사라진다.
--
-- 되돌리려면: 아래 정책을 다시 `FOR ALL` 로 만들면 된다(권장하지 않는다).

DROP POLICY IF EXISTS admin_all_logs ON public.congestion_logs;

-- 이름을 바꾼다 — `all` 이 아니게 됐으므로 이름이 계속 `admin_all_logs` 면 다음 사람이
-- 정책 목록만 보고 여전히 전권인 줄 안다.
DROP POLICY IF EXISTS admin_read_logs ON public.congestion_logs;
CREATE POLICY admin_read_logs ON public.congestion_logs FOR SELECT TO authenticated
    USING (public.is_admin_or_dev());

-- ============================= migrations/20260907091000_inquiry_reply.sql =============================
-- =========================================================================
-- inquiries: 관리자 답변 본문을 담을 자리를 만든다
-- =========================================================================
-- 무엇이 깨져 있었나:
--   /admin/support 의 '답변 전송' 은 답변을 어디에도 보내지 않았다. 관리자가 답변을 쓰고
--   버튼을 누르면 프런트는 `PATCH /api/v1/admin/inquiries/{id}` 를 **status='resolved' 하나만**
--   담아 호출했다. 쓴 글은 컴포넌트 state 에서 사라지고 티켓은 닫힌다. 관리자는 답했다고
--   믿고, 문의자는 아무것도 받지 못한다 — 사람 사이의 연락이 조용히 사라지는 종류의 결함이다.
--
--   근본 원인이 스키마에 있었다: 20260531220000 이 만든 inquiries 에는 **답변을 담을 컬럼이
--   아예 없다.** 이후 어떤 마이그레이션도 추가하지 않았다(20260601120000·20260707120000·
--   20260904091000 은 전부 RLS 만 손댔다). 컬럼이 없으니 백엔드 PATCH 모델도 status 만
--   받았고, 화면은 그 사실을 몰라 "답변이 전송되었습니다" 라고 알렸다.
--
-- 무엇을 더하는가:
--   reply_body   — 관리자가 쓴 답변 본문. NULL = 아직 답하지 않음(빈 문자열과 구분한다).
--   replied_at   — 답변이 저장된 시각. 문의자 화면이 "언제 답이 왔는지" 를 말할 근거다.
--   replied_by   — 답한 관리자. ON DELETE SET NULL — 담당자 계정이 지워져도 **답변 본문은
--                  남아야 한다.** 문의자가 이미 읽은 답이 계정 정리 때문에 사라지면 안 된다.
--                  (같은 이유로 CASCADE 를 쓰지 않는다. inquiries.user_id 의 FK 는 계정 삭제
--                   요구를 따르느라 CASCADE 지만(20260825120000), replied_by 는 문의자가 아니라
--                   담당자라 삭제 대상이 아니다.)
--
-- 전달 채널:
--   메일·푸시 인프라가 이 저장소에 없다. 그래서 전달은 **앱 내 표시**다 — 문의자는
--   /mypage/inquiries 에서 자기 문의와 답변을 본다. 그 화면이 있어야 '답변했다' 가 사실이 된다.
--
-- ── RLS: 문의자가 자기 답변을 읽을 수 있는가 ───────────────────────────────
--   읽을 수 있다. 이미 그렇게 돼 있어 새 정책을 만들지 않는다:
--     · 20260707120000 의 select_own_or_admin_inquiries 가
--         FOR SELECT TO authenticated USING (user_id = auth.uid() OR ...admin)
--       이다. RLS 정책은 **행** 단위라 컬럼이 늘어도 그대로 적용된다 — 자기 행이 보이면
--       그 행의 reply_body 도 보인다.
--     · 컬럼 단위 GRANT 는 이 표에 걸려 있지 않다. 20260905090000 이 congestion_logs 에
--       한 REVOKE/GRANT (신원 컬럼 가리기)는 그 표에만 적용된다. 그래서 congestion_logs 와
--       달리 여기서는 "컬럼을 더하면 브라우저에서 안 보인다" 는 함정이 없다.
--   즉 이 파일은 컬럼만 더하면 충분하다. 정책을 '혹시 몰라서' 다시 쓰지 않는 이유는,
--   멀쩡히 도는 정책을 DROP/CREATE 하는 순간 그 사이의 요청이 거부되기 때문이다.
--
--   ⚠️ 남는 한계(정책으로 해결할 수 없다): 세션 없이 접수된 문의는 user_id 가 NULL 이다
--      (20260904091000 이 익명 문의 경로를 그렇게 열어 뒀다). NULL 은 auth.uid() 와 절대
--      같아지지 않으므로 **그 문의의 답변은 앱 안에서 아무도 볼 수 없다.** 관리자 화면이
--      답변 전에 그 사실을 경고한다(app/admin/support/page.tsx). 스키마로 고칠 문제가
--      아니라 '연락처 없는 익명 문의' 라는 접수 방식 자체의 성질이다.
--
-- ── 인덱스 ────────────────────────────────────────────────────────────────
--   /mypage/inquiries 가 `user_id = ? ORDER BY created_at DESC` 로 조회한다. 지금은 PK
--   인덱스뿐이라 전체 스캔이다. 표가 작아 당장은 티가 안 나지만, 이 조회는 사용자가 화면을
--   열 때마다 도는 경로라 처음부터 인덱스를 붙여 둔다.
--
-- 배포 순서 안전성: 이 마이그레이션이 **적용되기 전에도** 백엔드는 정상 동작한다.
--   admin.py 의 _is_missing_reply_columns 폴백이 '컬럼 없음' 오류만 골라내 상태 변경만
--   수행하고 응답으로 reply_saved=false 를 알린다(500 이 아니다). 화면은 그때 "답변 저장은
--   아직 불가" 라고 말한다 — account.py 의 requested_role 폴백과 같은 방식이다.
--
-- 멱등: ADD COLUMN IF NOT EXISTS / CREATE INDEX IF NOT EXISTS — 재실행해도 안전하다.
-- 적용: Supabase SQL Editor 에 붙여넣어 1회 실행.

alter table public.inquiries
  add column if not exists reply_body text,
  add column if not exists replied_at timestamptz,
  add column if not exists replied_by uuid references public.users(id) on delete set null;

-- '내 문의' 목록 조회 경로(user_id 필터 + 최신순).
create index if not exists inquiries_user_created_idx
    on public.inquiries (user_id, created_at desc);

-- ============================= migrations/20260908090000_congestion_threshold_75.sql =============================
-- '혼잡' 등급 경계를 80 → 75 로 맞춘다.
--
-- 왜 지금 필요한가: 이 값은 오랫동안 **아무 데도 연결돼 있지 않았다**(검토목록 6번). 관리자
-- 화면에서 저장은 됐지만 읽는 곳이 없었다. 2026-09-07 에 `GET /api/v1/system/public-settings`
-- 로 관광객 앱에 배선하면서 비로소 화면에 영향을 주기 시작했다.
--
-- 그런데 두 값이 어긋나 있었다:
--   · DB 칼럼 기본값이자 저장된 값  = 80
--   · 프런트에 하드코딩돼 있던 경계 = 0.75  (course/page.tsx, main/page.tsx, 지도 마커·히트맵)
-- 배선을 켜는 순간 경계가 0.75 → 0.80 으로 움직여, 코드는 아무것도 안 바꿨는데 화면의 '혼잡'
-- 판정만 조용히 관대해진다. 사용자가 **75 로 통일**하기로 정했다.
--
-- 행만 고치면 안 되는 이유: 칼럼 DEFAULT 가 80 이라 새로 세팅하는 환경(RESET_AND_SETUP.sql,
-- 로컬·심사용 복제본)은 다시 80 으로 시작한다. 그러면 "환경마다 혼잡 기준이 다르다" 가 되고,
-- 그건 이 지표를 근거로 쓰는 모든 화면의 신뢰를 깎는다. 그래서 **기본값과 현재 행을 함께** 바꾼다.
--
-- 앱 폴백(설정을 못 읽을 때)은 이미 75 다(lib/congestionScale.ts DEFAULT_BUSY_THRESHOLD).
-- 이 마이그레이션이 적용되면 세 값(칼럼 기본값·저장값·앱 폴백)이 전부 75 로 일치한다.

ALTER TABLE public.system_settings
    ALTER COLUMN congestion_threshold SET DEFAULT 75;

-- 저장된 값도 함께 옮긴다. 80 을 의도적으로 골라 둔 환경이 있을 수 있으므로 **80 인 행만**
-- 건드린다(관리자가 이미 다른 값으로 조정해 뒀다면 그 선택을 덮지 않는다).
UPDATE public.system_settings
SET congestion_threshold = 75
WHERE congestion_threshold = 80;

-- ============================= migrations/20260908091000_clear_default_notice_text.sql =============================
-- 공지 배너의 기본 문구를 비운다.
--
-- 무슨 일이 있었나: `system_settings.notice_text` 에는 초기 마이그레이션(20260602120000)이
-- 시드로 넣은 문장이 들어 있었다.
--
--   "경주 황리단길 실시간 혼잡도와 대안 장소 추천을 제공합니다.
--    축제·행사 기간에는 혼잡도가 평소보다 높을 수 있습니다."
--
-- 이 값은 **여태 아무도 읽지 않아서** 화면에 나타난 적이 없다(검토목록 6번 — 설정 4개가 어디에도
-- 연결돼 있지 않았다). 2026-09-07 에 `GET /api/v1/system/public-settings` 로 관광객 앱에
-- 배선하자 그 순간부터 모든 방문자의 화면 상단에 고정 배너로 뜨기 시작했다.
--
-- 왜 비우나: 저 문장은 **공지가 아니라 서비스 소개**다. 공지 자리에 상시 안내를 넣어 두면
-- 진짜 공지(축제 통제·점검 예정 같은 것)가 올라왔을 때 사용자가 그것도 늘 있던 배너로 읽고
-- 넘긴다. 공지 채널은 비워 두어야 공지로 작동한다.
--
-- 조건부로 비우는 이유: 그 사이 담당자가 **실제 공지를 써 넣었을 수 있다.** 시드 문구와 정확히
-- 같을 때만 비운다 — 사람이 고른 문장을 마이그레이션이 말없이 지우면 안 된다.
--
-- 새 환경도 함께 정리된다: RESET_AND_SETUP.sql 은 마이그레이션을 순서대로 이어 붙이므로,
-- 위 시드 INSERT 뒤에 이 UPDATE 가 실행되어 신규 셋업도 빈 공지로 시작한다.
-- (칼럼 DEFAULT 는 원래 '' 이므로 손댈 것이 없다.)
--
-- 공지를 다시 쓰려면 관리자 설정 화면에서 입력하면 된다(저장 경로는 살아 있다).

UPDATE public.system_settings
SET notice_text = ''
WHERE notice_text = '경주 황리단길 실시간 혼잡도와 대안 장소 추천을 제공합니다. 축제·행사 기간에는 혼잡도가 평소보다 높을 수 있습니다.';

-- ============================= migrations/20260908120000_parking_derived_congestion_source.sql =============================
-- 주차 실측에서 파생한 혼잡 **추정치**에 전용 source 값을 준다.
--
-- 배경: congestion_logs 에는 두 달 동안 실제 현장 관측이 사실상 한 건뿐이다(실측
-- 2026-09-08: 7/02~7/09 시드 덩어리 + 8/21 낱개 1건). 관제 대시보드·히트맵·통계가 통째로
-- 비어 있다. 반면 경주 ITS 공영주차 실측은 살아 있다(area_demand_snapshots, 10분 주기).
-- 시연 마감까지 시설 단위 실시간 데이터를 구할 방법이 없으므로 그 주차 실측에서 구역
-- 혼잡을 계산해 시설별 추정치를 만든다. 산식과 한계는
-- docs/PARKING_DERIVED_CONGESTION.md 와 app/services/parking_derived_congestion_service.py.
--
-- ── 왜 기존 source 에 섞지 않는가 ────────────────────────────────────────────
-- 섞으면 **나중에 골라낼 수 없다.** 이 표는 이미 '측정' 과 '사람의 주장' 과 '데모용 합성'
-- 이 한 칸에 들어와 있고(20260906120000 이 그중 하나를 뒤늦게 갈라냈다), 그때마다 과거
-- 행은 구분할 근거가 없어 손대지 못한 채 남았다. 새 종류를 넣을 때 이름을 따로 주는 것이
-- 그 반복을 끊는 유일한 방법이다.
--
-- ── 추정치가 실측으로 팔리지 않게 하는 세 겹 ─────────────────────────────────
--   1. source='parking_derived'        — 이 마이그레이션.
--   2. evidence_tier='synthetic'       — 적재 코드가 명시적으로 넣는다(컬럼 기본값도 동일).
--   3. scripts/train.py NEVER_TRAINABLE_SOURCES 에 추가 — tier 로 이미 막히지만 두 겹.
--
-- 그래서 이 행들은:
--   · 학습 정답이 되지 않는다 — train.py 는 {verified, corroborated} 만 쓴다.
--   · 추천·지도의 '지금 혼잡' 이 되지 않는다 — 아래 latest_congestion_for_facilities 와
--     app/routers/infrastructures.py::_fetch_latest_one 이 둘 다 tier 허용목록
--     {single_report, corroborated, verified} 로 거른다. 즉 SPOT 점수에 닿지 않는다.
--   · 관리자 대시보드·수집 통계에는 **보인다.** 거기가 이 값을 원한 자리이고, 화면은
--     '주차 실측 기반 추정' 으로 라벨한다.
--
-- ⚠️ 적용 순서: **이 마이그레이션이 백엔드 배포보다 먼저** 가야 한다. 코드가 먼저 나가도
--    서버는 500 이 되지 않는다 — 적재 엔드포인트가 CHECK/NOT NULL 위반을 골라내
--    409 migration_not_applied 로 돌려준다(_is_missing_source_migration). 반대 순서
--    (먼저 적용 + 구 코드)는 완전히 무해하다.
--
-- 기존 행은 건드리지 않는다. 이 마이그레이션은 UPDATE 를 하나도 하지 않는다.
--
-- 멱등: 재실행 가능(제약·인덱스를 이름으로 지우고 다시 만든다).

-- 1) source 허용목록에 새 값 추가.
--    20260906120000 까지의 값을 **전부** 유지한다 — 하나라도 빠지면 그 경로의 INSERT 가 죽는다.
ALTER TABLE public.congestion_logs
    DROP CONSTRAINT IF EXISTS congestion_logs_source_check;
ALTER TABLE public.congestion_logs
    ADD CONSTRAINT congestion_logs_source_check
    CHECK (source IN (
        'traffic_cctv', 'tour_api', 'event', 'user_report', 'merchant_report',
        'admin_override', 'seed', 'simulated', 'parking_derived'
    ));

-- 2) current_count 의 NOT NULL 을 푼다.
--
--    주차 파생 추정치는 **인원수를 모른다.** 주차 점유율에서 사람 수로 가는 환산 계수가
--    없기 때문이다. 기존 경로들처럼 capacity × level 로 채우면 관측한 적 없는 인원수를
--    지어내는 것이고, 이 표에 그런 숫자가 이미 여럿 있다는 것이 문제의 일부다.
--    (읽는 쪽은 이미 NULL 을 다룬다: infrastructures._exact_current_count 는 traffic_cctv
--     가 아니면 애초에 None 을 돌려주고, latest_congestion_for_facilities 의 반환 타입도
--     nullable INT 다. 대시보드 집계는 congestion_level 만 쓴다.)
--
--    기존 행에는 영향이 없다(제약을 푸는 방향이라 재작성도 잠금도 없다).
ALTER TABLE public.congestion_logs
    ALTER COLUMN current_count DROP NOT NULL;

-- 3) 같은 관측을 두 번 넣지 못하게 한다.
--
--    적재 코드가 먼저 확인하지만(_existing_rows_at), 두 관리자가 동시에 누르면 확인과
--    INSERT 사이가 벌어진다. 그때 조용히 두 배로 쌓이면 대시보드 평균이 바뀌지 않아
--    **아무도 눈치채지 못한다.** 부분 인덱스라 다른 source 는 전혀 제약받지 않는다.
CREATE UNIQUE INDEX IF NOT EXISTS uq_congestion_logs_parking_derived
    ON public.congestion_logs (facility_id, "timestamp")
    WHERE source = 'parking_derived';

-- 4) 추천·지도의 '지금 혼잡' 조회에서 이 source 를 이름으로도 배제한다.
--
--    tier 필터가 이미 막는다(synthetic 은 허용목록에 없다). 그런데도 이름을 한 겹 더 거는
--    이유는 seed/simulated 를 그렇게 다뤄 왔기 때문이다 — 누군가 나중에 이 행들의 tier 를
--    올리는 순간(오분류든 실수든) 추정치가 추천 순위에 들어간다. 두 겹이면 그 한 번의
--    실수로는 뚫리지 않는다.
--
--    본문은 20260820123000 의 정의를 그대로 옮기고 NOT IN 목록만 늘렸다.
CREATE OR REPLACE FUNCTION public.latest_congestion_for_facilities(facility_ids UUID[])
RETURNS TABLE (
    facility_id UUID,
    congestion_level DOUBLE PRECISION,
    current_count INT,
    "timestamp" TIMESTAMPTZ,
    source VARCHAR,
    evidence_tier TEXT
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
    SELECT DISTINCT ON (c.facility_id)
        c.facility_id, c.congestion_level, c.current_count, c.timestamp, c.source, c.evidence_tier
    FROM public.congestion_logs AS c
    WHERE c.facility_id = ANY(facility_ids)
      AND c.evidence_tier IN ('single_report', 'corroborated', 'verified')
      AND c.source NOT IN ('seed', 'simulated', 'parking_derived')
    ORDER BY c.facility_id, c.timestamp DESC, c.id DESC;
$$;

COMMENT ON CONSTRAINT congestion_logs_source_check ON public.congestion_logs IS
    'parking_derived 는 공영주차 점유율에서 파생한 추정치다. 현장 관측이 아니며 항상 evidence_tier=synthetic 으로 적재된다.';

-- ============================= migrations/20260920120000_seoul_citydata_snapshots.sql =============================
-- 서울 실시간 도시데이터(OA-21285) 검증 표본 — docs/CONGESTION_ENGINE_PLAN.md §5.3 Phase 1.
--
-- 왜 새 테이블인가: 서울 대상지는 경주 시설과 무관하고, 이 값은 우리 추정기를 **채점하는 정답**이다.
-- congestion_logs 에 넣으면 source CHECK(정직성 제약)를 넓혀야 하고, 추천·학습 경로가 서울 행을
-- 경주 시설의 관측으로 오인할 여지가 생긴다. 정답과 같은 버킷의 추정(level_est)을 **같은 행**에 두면
-- 지표(등급 일치율·순위 상관·위험 오분류율)가 SQL 한 번이다.
--
-- 서울 API 는 과거 데이터를 주지 않는다 — 표본은 이 표에 쌓인 날부터만 존재한다(§2-6).
-- 적재는 API(service_role)만 한다. 읽기는 관리자 API 가 supabase_admin 으로 한다.
-- 10분 주기 호출 예약은 별도 파일(20260920121000_schedule_seoul_citydata_collection.sql)이다 —
-- 표를 먼저 만들고, Render 에 SEOUL_OPENDATA_KEY 를 넣은 뒤에 예약을 켠다.

CREATE TABLE IF NOT EXISTS public.seoul_citydata_snapshots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    -- 응답의 AREA_CD(POI…). 요청은 이름으로 하므로 코드가 비어 올 가능성까지 열어 둔다.
    area_cd TEXT,
    area_nm TEXT NOT NULL CHECK (btrim(area_nm) <> ''),
    -- 수집 시각(UTC)을 10분으로 내린 값. 같은 버킷 재호출은 이 키로 덮어쓴다(멱등).
    bucket_at TIMESTAMPTZ NOT NULL,
    -- PPLTN_TIME(KST, 시간대 표기 없음)을 +09:00 으로 해석한 서울시 인구 집계 시각.
    observed_at TIMESTAMPTZ NOT NULL,
    fetched_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    congest_lvl TEXT NOT NULL CHECK (congest_lvl IN ('여유', '보통', '약간 붐빔', '붐빔')),
    ppltn_min INTEGER CHECK (ppltn_min IS NULL OR ppltn_min >= 0),
    ppltn_max INTEGER CHECK (ppltn_max IS NULL OR ppltn_max >= 0),
    -- 서울시 자체 예측(FCST_PPLTN) 원문. 30분 전망 오차의 비교 기준선으로만 쓴다(§6).
    fcst JSONB NOT NULL DEFAULT '[]'::jsonb,
    -- 추정에 실제로 쓴 실시간 주차장 원문(CUR_PRK_YN='Y' + 면수 검증 통과분만).
    prk JSONB NOT NULL DEFAULT '[]'::jsonb,
    live_lot_count INTEGER NOT NULL DEFAULT 0 CHECK (live_lot_count >= 0),
    parking_level DOUBLE PRECISION CHECK (parking_level IS NULL OR parking_level BETWEEN 0 AND 1),
    tourism_level DOUBLE PRECISION CHECK (tourism_level IS NULL OR tourism_level BETWEEN 0 AND 1),
    -- 우리 추정기(congestion_estimator_service.blend_level)의 값. 실시간 주차장이 없으면 NULL —
    -- 숫자를 지어내지 않는다(§5.1).
    level_est DOUBLE PRECISION CHECK (level_est IS NULL OR level_est BETWEEN 0 AND 1),
    -- 산식이 바뀌면 이 값을 올린다. 지표는 같은 버전끼리만 비교한다.
    estimator_version TEXT NOT NULL,
    CONSTRAINT seoul_citydata_snapshots_ppltn_range
        CHECK (ppltn_min IS NULL OR ppltn_max IS NULL OR ppltn_min <= ppltn_max),
    CONSTRAINT seoul_citydata_snapshots_bucket_unique UNIQUE (area_nm, bucket_at)
);

CREATE INDEX IF NOT EXISTS idx_seoul_citydata_snapshots_area_bucket
    ON public.seoul_citydata_snapshots (area_nm, bucket_at DESC);

ALTER TABLE public.seoul_citydata_snapshots ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS seoul_citydata_snapshots_service_all ON public.seoul_citydata_snapshots;
CREATE POLICY seoul_citydata_snapshots_service_all ON public.seoul_citydata_snapshots
    FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 2026-10-30부터 새 public 테이블은 Data API 권한을 자동으로 받지 않는다.
-- 수집·관리자 API 는 service_role 로 이 표를 읽고 쓰므로 명시적으로 허용한다.
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.seoul_citydata_snapshots TO service_role;

-- 익명·로그인 사용자에게는 어떤 경로로도 열지 않는다(RLS 정책이 없어 이미 막히지만 두 겹으로).
REVOKE ALL ON TABLE public.seoul_citydata_snapshots FROM anon, authenticated;

COMMENT ON TABLE public.seoul_citydata_snapshots IS
    '서울 실시간 도시데이터 10분 표본(정답: 서울시 인구 등급) + 같은 버킷의 우리 추정(level_est). 엔진 검증 전용 — congestion_logs 와 섞지 않는다.';

-- 적용 후 SQL Editor 에서 `NOTIFY pgrst, 'reload schema';` 를 따로 실행한다(DEPLOY_AND_ENV §1-1).
-- 빼먹으면 API 가 한동안 이 표를 못 보고 수집·상태 엔드포인트가 409 migration_not_applied 를 낸다.

-- ============================= migrations/20260920121000_schedule_seoul_citydata_collection.sql =============================
-- 서울 실시간 도시데이터 10분 수집 예약 — docs/CONGESTION_ENGINE_PLAN.md §5.3-1 · §8.
--
-- ⚠️ 사람이 **순서대로** 적용한다(자동 적용 없음):
--   1. Render 에 SEOUL_OPENDATA_KEY 를 넣고 재배포가 끝날 때까지 기다린다.
--      키 없이 예약부터 켜면 10분마다 503 seoul_key_missing 이 쌓인다(무해하지만 소음이다).
--   2. 20260920120000_seoul_citydata_snapshots.sql 을 먼저 적용하고 `NOTIFY pgrst, 'reload schema';`.
--   3. 이 파일을 적용한다.
--   4. 수집 URL 을 Vault 에 넣는다(값을 이 파일이나 cron 명령에 적지 않는다):
--        select public.configure_seoul_citydata_collection(
--          'https://<Render API 호스트>/api/v1/engine-validation/seoul/collect');
--      토큰은 **새로 만들지 않는다** — 경주 수집기가 이미 쓰는 Vault 비밀
--      nextspot_area_demand_admin_token 을 그대로 읽는다. 토큰 회전은 기존
--      configure_area_demand_collection 한 번으로 두 수집기에 같이 반영된다.
--
-- 모양은 20260824130000_schedule_area_demand_collection.sql 과 같다(Vault 에서 실행 시점에만 읽기,
-- net.http_post 발사 후 잊기, 버킷이 비었을 때만 보충 호출, 같은 이름 예약은 지우고 다시 만들기).
-- 분(minute)은 경주 잡(3·13·…/6·16·…)과 겹치지 않게 4·14·…(주)와 9·19·…(보충)로 둔다 —
-- Render 무료 인스턴스 하나가 두 수집을 같은 순간에 받지 않게 하려는 것이다.
--
-- 호출 예산: 대상지 1곳 기준 주 호출 144회/일(§4 반영 1). 보충 호출은 그 버킷이 **비었을 때만**
-- 나가므로 정상일 때는 0회, 서울 API 가 계속 실패하는 최악에도 288회/일을 넘지 않는다.

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- service_role 로만 호출하는 설정 RPC. URL 만 받는다(토큰은 경주 수집기의 Vault 비밀을 공유).
CREATE OR REPLACE FUNCTION public.configure_seoul_citydata_collection(
    p_api_url TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, vault, pg_temp
AS $$
DECLARE
    v_secret_id UUID;
BEGIN
    IF NULLIF(btrim(p_api_url), '') IS NULL
       OR p_api_url !~ '^https://[^[:space:]]+$' THEN
        RAISE EXCEPTION 'seoul citydata collector URL must use HTTPS';
    END IF;

    SELECT secret.id
      INTO v_secret_id
      FROM vault.secrets AS secret
     WHERE secret.name = 'nextspot_seoul_citydata_api_url'
     ORDER BY secret.created_at DESC
     LIMIT 1;

    IF v_secret_id IS NULL THEN
        PERFORM vault.create_secret(
            btrim(p_api_url),
            'nextspot_seoul_citydata_api_url',
            'NextSpot Seoul citydata collector HTTPS endpoint'
        );
    ELSE
        PERFORM vault.update_secret(
            v_secret_id,
            btrim(p_api_url),
            'nextspot_seoul_citydata_api_url',
            'NextSpot Seoul citydata collector HTTPS endpoint'
        );
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.configure_seoul_citydata_collection(TEXT)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.configure_seoul_citydata_collection(TEXT)
    TO service_role;

CREATE OR REPLACE FUNCTION public.request_seoul_citydata_collection(
    p_only_if_missing BOOLEAN DEFAULT false
)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, vault, net, extensions, pg_temp
AS $$
DECLARE
    v_bucket_at TIMESTAMPTZ;
    v_api_url TEXT;
    v_admin_token TEXT;
    v_request_id BIGINT;
BEGIN
    v_bucket_at := date_bin(
        INTERVAL '10 minutes',
        clock_timestamp(),
        TIMESTAMPTZ '1970-01-01 00:00:00+00'
    );

    -- :09/:19/... 보충 호출은 현재 10분 버킷에 이미 행이 있으면 외부 호출을 하지 않는다.
    -- 대상지가 여럿이면 "한 곳이라도 저장됐으면 건너뛴다" 가 된다 — 나머지 대상지의 실패는
    -- API 의 대상지별 상태(GET /seoul/status)에 남고, 다음 버킷에서 다시 시도된다.
    IF p_only_if_missing AND EXISTS (
        SELECT 1
          FROM public.seoul_citydata_snapshots AS snapshot
         WHERE snapshot.bucket_at = v_bucket_at
    ) THEN
        RETURN NULL;
    END IF;

    SELECT secret.decrypted_secret
      INTO v_api_url
      FROM vault.decrypted_secrets AS secret
     WHERE secret.name = 'nextspot_seoul_citydata_api_url'
     ORDER BY secret.created_at DESC
     LIMIT 1;

    SELECT secret.decrypted_secret
      INTO v_admin_token
      FROM vault.decrypted_secrets AS secret
     WHERE secret.name = 'nextspot_area_demand_admin_token'
     ORDER BY secret.created_at DESC
     LIMIT 1;

    IF NULLIF(btrim(v_api_url), '') IS NULL THEN
        RAISE EXCEPTION 'Vault secret nextspot_seoul_citydata_api_url is missing';
    END IF;
    IF NULLIF(btrim(v_admin_token), '') IS NULL THEN
        RAISE EXCEPTION 'Vault secret nextspot_area_demand_admin_token is missing';
    END IF;
    IF v_api_url !~ '^https://[^[:space:]]+$' THEN
        RAISE EXCEPTION 'seoul citydata collector URL must use HTTPS';
    END IF;

    SELECT net.http_post(
        url := rtrim(v_api_url, '/'),
        headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'X-Admin-Authorization', 'Bearer ' || v_admin_token,
            'User-Agent', 'NextSpot-Supabase-Cron/1.0'
        ),
        body := jsonb_build_object(
            'scheduler', 'supabase_cron',
            'requested_at', clock_timestamp()
        ),
        timeout_milliseconds := 90000
    )
      INTO v_request_id;

    RETURN v_request_id;
END;
$$;

COMMENT ON FUNCTION public.request_seoul_citydata_collection(BOOLEAN) IS
    'Vault 인증으로 서울 실시간 도시데이터 수집 API를 비동기 호출한다. true이면 현재 10분 버킷 누락 시에만 호출.';

REVOKE ALL ON FUNCTION public.request_seoul_citydata_collection(BOOLEAN)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.request_seoul_citydata_collection(BOOLEAN)
    TO service_role;

-- RESET/재적용과 migration 재시도 시 동일 이름의 예약을 중복 생성하지 않는다.
DO $$
DECLARE
    v_job_id BIGINT;
BEGIN
    FOR v_job_id IN
        SELECT jobid
          FROM cron.job
         WHERE jobname IN (
             'nextspot-seoul-citydata-primary',
             'nextspot-seoul-citydata-retry'
         )
    LOOP
        PERFORM cron.unschedule(v_job_id);
    END LOOP;
END;
$$;

-- 경주 잡(3·13·…)과 1분 어긋나게 각 10분 버킷의 4분 시점에 실행한다.
SELECT cron.schedule(
    'nextspot-seoul-citydata-primary',
    '4,14,24,34,44,54 * * * *',
    $command$SELECT public.request_seoul_citydata_collection(false);$command$
);

-- 5분 뒤에도 해당 버킷이 비어 있을 때만 보충 호출한다(같은 버킷 안 — 9분 시점).
SELECT cron.schedule(
    'nextspot-seoul-citydata-retry',
    '9,19,29,39,49,59 * * * *',
    $command$SELECT public.request_seoul_citydata_collection(true);$command$
);

-- ============================= migrations/20260920140000_seoul_citydata_retry_budget.sql =============================
-- 서울 수집 보충 호출을 하루 두 번꼴로 줄인다 — 인증키 일 호출 한도 1,000회에 맞추기 위해서다.
--
-- 왜: `20260920121000` 은 주 호출(:04/:14/…)과 보충 호출(:09/:19/…)을 **둘 다 10분 주기**로 걸었다.
-- 대상지가 5곳이므로 정상일 때는 주 호출만 돌아 하루 720회(= 144회 × 5곳)로 한도 안이다.
-- 문제는 **나쁜 날**이다: 주 호출이 계속 실패하면 보충 호출이 매 버킷 깨어나 하루 720회를 더 쓴다
-- (합계 1,440회). 그러면 한도를 넘겨 ERROR-337 이 뜨고, 장애가 끝난 뒤에도 **그날 남은 시간 전체**를
-- 수집하지 못한다 — 보충 호출이 고치려던 것보다 더 큰 구멍을 자기가 만든다.
--
-- 그래서 보충 호출만 시간당 2회(:09, :39)로 줄인다. 최악의 날에도 720 + 240 = 960회로 한도 안이다.
-- 주 호출의 10분 주기는 **그대로 둔다** — 버킷 해상도가 검증 지표(30분 전망 오차)의 기반이라
-- 여기를 성기게 하면 표본이 아니라 지표가 무뎌진다.
--
-- 되돌리려면 이 파일의 cron.schedule 두 번째 인자를 '9,19,29,39,49,59 * * * *' 로 바꿔 다시 적용한다.
--
-- ⚠️ 사람이 Supabase SQL Editor 에 붙여넣어 적용한다. 적용 후 확인:
--      SELECT jobname, schedule, active FROM cron.job WHERE jobname LIKE 'nextspot-seoul%';

DO $$
DECLARE
    v_job_id BIGINT;
BEGIN
    FOR v_job_id IN
        SELECT jobid
          FROM cron.job
         WHERE jobname = 'nextspot-seoul-citydata-retry'
    LOOP
        PERFORM cron.unschedule(v_job_id);
    END LOOP;
END;
$$;

-- 같은 함수를 그대로 쓴다(p_only_if_missing = true → 그 버킷에 행이 있으면 외부 호출 없음).
SELECT cron.schedule(
    'nextspot-seoul-citydata-retry',
    '9,39 * * * *',
    $command$SELECT public.request_seoul_citydata_collection(true);$command$
);

-- ============================= migrations/20261023090000_usage_events.sql =============================
-- 익명 이용 기록(제품 분석) — 어떤 화면을 열고, 추천 카드에서 무엇을 눌렀는지.
--
-- 왜: 방문자 단위 기록이 없어 '첫 카드를 본 사람 중 몇 %가 대안으로 걸어갔나' 같은 실적을 셀 수 없었다
-- (10-21 심사 방문 분석 때 방문자를 구분하지 못했다). 외부 분석 업체 없이 우리 DB 에 쌓는다(10-23 PM 결정).
--
-- 담는 것: 브라우저가 만든 익명 번호(anon_id·session_id), 이벤트 이름, 화면 경로, 작은 속성(장소 종류·id·순위 등).
-- 담지 않는 것: 이름·계정·위치·검색어. user_id 칼럼이 없어 계정과 이어지지 않는다.
-- 쓰기: 브라우저(anon·authenticated — 관광객은 익명 세션이라 authenticated)가 INSERT 만, 칼럼을 골라서.
--   created_at·id 는 서버가 정한다. 이벤트 이름 화이트리스트(lib/usageEvents.ts 와 같은 목록)와 길이 상한을
--   CHECK 로 걸어 행 하나가 ~1.3 KB 를 넘지 않는다.
-- 읽기: service_role(SQL Editor·관리자 API)만. 1년 지난 행은 매일 지운다(개인정보 안내 화면과 같은 약속).

CREATE TABLE IF NOT EXISTS public.usage_events (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    anon_id TEXT NOT NULL CHECK (char_length(anon_id) BETWEEN 8 AND 64),
    session_id TEXT CHECK (session_id IS NULL OR char_length(session_id) BETWEEN 8 AND 64),
    event TEXT NOT NULL CHECK (event IN (
        'page_view',
        'rec_shown',
        'rec_accept',
        'rec_drive',
        'rec_next',
        'rec_later',
        'visit_arrived',
        'visit_congestion',
        'congestion_report'
    )),
    page TEXT CHECK (page IS NULL OR char_length(page) <= 120),
    locale TEXT CHECK (locale IS NULL OR char_length(locale) <= 8),
    props JSONB NOT NULL DEFAULT '{}'::jsonb
        CHECK (jsonb_typeof(props) = 'object' AND pg_column_size(props) <= 1024)
);

CREATE INDEX IF NOT EXISTS idx_usage_events_created_at
    ON public.usage_events (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_usage_events_event_created_at
    ON public.usage_events (event, created_at DESC);

ALTER TABLE public.usage_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS usage_events_insert_any ON public.usage_events;
CREATE POLICY usage_events_insert_any ON public.usage_events
    FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS usage_events_service_all ON public.usage_events;
CREATE POLICY usage_events_service_all ON public.usage_events
    FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 2026-10-30부터 새 public 테이블은 Data API 권한을 자동으로 받지 않는다 — 전부 명시한다.
-- 브라우저는 고른 칼럼에만 INSERT(읽기 없음). supabase-js insert 는 return=minimal 이라 SELECT 가 필요 없다.
REVOKE ALL ON TABLE public.usage_events FROM anon, authenticated;
GRANT INSERT (anon_id, session_id, event, page, locale, props) ON TABLE public.usage_events TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.usage_events TO service_role;

COMMENT ON TABLE public.usage_events IS
    '익명 이용 기록(화면·추천 카드 반응). 계정·위치·검색어 없음. 브라우저는 INSERT 만, 읽기는 service_role. 1년 보관.';

-- 1년 보관 — 매일 03:23 KST(18:23 UTC)에 지난 행을 지운다. 재적용해도 같은 이름 예약이 겹치지 않게 먼저 지운다.
CREATE EXTENSION IF NOT EXISTS pg_cron;
DO $$
DECLARE
    v_job_id BIGINT;
BEGIN
    FOR v_job_id IN
        SELECT jobid FROM cron.job WHERE jobname = 'nextspot-usage-events-retention'
    LOOP
        PERFORM cron.unschedule(v_job_id);
    END LOOP;
END;
$$;

SELECT cron.schedule(
    'nextspot-usage-events-retention',
    '23 18 * * *',
    $command$DELETE FROM public.usage_events WHERE created_at < now() - interval '365 days';$command$
);

-- 적용 후 SQL Editor 에서 `NOTIFY pgrst, 'reload schema';` 를 따로 실행한다(DEPLOY_AND_ENV §1-1).
-- 빼먹으면 브라우저 INSERT 가 한동안 404(표 없음)로 실패한다 — 웹은 첫 실패 뒤 그 탭에서 기록을 멈춘다.

-- 집계 예시(읽기 전용 — SQL Editor 에서 필요한 것만 골라 실행):
--
-- 일별 방문자(익명 번호 기준, KST):
--   select (created_at at time zone 'Asia/Seoul')::date as day, count(distinct anon_id) as visitors
--     from public.usage_events group by 1 order by 1 desc limit 30;
--
-- 최근 7일 /main 흐름 — 추천 카드를 본 방문자 → 바로 갈래요(도보·자동차) → 도착 확인:
--   select count(distinct anon_id) filter (where event = 'rec_shown' and page = '/main') as saw_card,
--          count(distinct anon_id) filter (where event in ('rec_accept', 'rec_drive')) as went,
--          count(distinct anon_id) filter (where event = 'visit_arrived') as arrived
--     from public.usage_events where created_at > now() - interval '7 days';
--
-- 버튼별 횟수(최근 7일): select event, count(*) from public.usage_events
--   where created_at > now() - interval '7 days' group by 1 order by 2 desc;

-- ============================= migrations/20261024090000_merchant_photos.sql =============================
-- 사장님 가게 사진 — 사장님 콘솔에서 올린 사진을 카드의 첫 사진으로(디벨롭 로드맵 3, 10-24 PM: 바로 공개 · 관리자 사후 관리).
--
-- 왜 features.merchant_photo 인가: image_url 은 밤 TourAPI 적재가 '사진 없음 확정'이면 지운다(ingest_tourapi 의 clear_image)
-- — 사장님 사진을 거기 두면 다음 날 사라진다. features 는 적재가 {**기존, **새} 로 병합하므로 이 키가 남는다.
-- 화면 경로(추천 API·지도 API·Supabase 직접 읽기)는 모두 features 를 싣는다(지도 API 는 차단목록 방식 — 새 키는 내려간다).
--
-- 저장: 공개 버킷 facility-photos, 경로 = '<facility_id>/<파일>'. 올리기·지우기는 그 가게의 현재 사장님(facility_owners,
-- revoked_at IS NULL)만 — 관리자는 지우기도 된다. 읽기는 공개 URL(카드가 바로 띄운다).
-- 기록: set_merchant_photo(가게, 경로) — 가게 주인을 다시 확인하고 features.merchant_photo = {path, updated_at}.
-- 내리기: clear_merchant_photo(가게) — 그 가게 사장님 또는 관리자(is_admin_or_dev). 앞 경로를 돌려줘 웹이 파일도 지운다.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'facility-photos',
    'facility-photos',
    true,                                    -- 카드가 공개 URL 로 바로 띄운다.
    5242880,                                 -- 5MB — 휴대폰 사진 한 장.
    ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET public = true,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 경로의 첫 폴더가 지금 이 사람이 관리하는 가게 id 인가(스토리지 정책·RPC 공용).
CREATE OR REPLACE FUNCTION public.owns_facility_folder(p_name TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.facility_owners o
         WHERE o.user_id = auth.uid()
           AND o.revoked_at IS NULL
           AND o.facility_id::text = (storage.foldername(p_name))[1]
    );
$$;
REVOKE ALL ON FUNCTION public.owns_facility_folder(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owns_facility_folder(TEXT) TO authenticated;

DROP POLICY IF EXISTS facility_photos_insert_owner ON storage.objects;
CREATE POLICY facility_photos_insert_owner ON storage.objects
    FOR INSERT TO authenticated
    WITH CHECK (bucket_id = 'facility-photos' AND public.owns_facility_folder(name));

-- 지우기(storage remove)는 그 객체를 볼 수 있어야 한다 — 사장님은 자기 가게 폴더만.
DROP POLICY IF EXISTS facility_photos_select_owner ON storage.objects;
CREATE POLICY facility_photos_select_owner ON storage.objects
    FOR SELECT TO authenticated
    USING (bucket_id = 'facility-photos' AND (public.owns_facility_folder(name) OR public.is_admin_or_dev()));

DROP POLICY IF EXISTS facility_photos_delete_owner ON storage.objects;
CREATE POLICY facility_photos_delete_owner ON storage.objects
    FOR DELETE TO authenticated
    USING (bucket_id = 'facility-photos' AND (public.owns_facility_folder(name) OR public.is_admin_or_dev()));

CREATE OR REPLACE FUNCTION public.set_merchant_photo(p_facility_id UUID, p_path TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_photo JSONB;
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.facility_owners
         WHERE facility_id = p_facility_id AND user_id = auth.uid() AND revoked_at IS NULL
    ) THEN
        RAISE EXCEPTION 'not_facility_owner' USING ERRCODE = '42501';
    END IF;
    IF p_path IS NULL
       OR char_length(p_path) > 200
       OR split_part(p_path, '/', 1) <> p_facility_id::text
       OR position('..' IN p_path) > 0 THEN
        RAISE EXCEPTION 'invalid_photo_path' USING ERRCODE = '22023';
    END IF;
    v_photo := jsonb_build_object('path', p_path, 'updated_at', now());
    UPDATE public.facilities
       SET features = COALESCE(features, '{}'::jsonb) || jsonb_build_object('merchant_photo', v_photo)
     WHERE id = p_facility_id;
    RETURN v_photo;
END;
$$;
REVOKE ALL ON FUNCTION public.set_merchant_photo(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_merchant_photo(UUID, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.clear_merchant_photo(p_facility_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_prev TEXT;
BEGIN
    IF NOT (
        EXISTS (
            SELECT 1 FROM public.facility_owners
             WHERE facility_id = p_facility_id AND user_id = auth.uid() AND revoked_at IS NULL
        )
        OR public.is_admin_or_dev()
    ) THEN
        RAISE EXCEPTION 'not_facility_owner' USING ERRCODE = '42501';
    END IF;
    SELECT features -> 'merchant_photo' ->> 'path' INTO v_prev FROM public.facilities WHERE id = p_facility_id;
    UPDATE public.facilities SET features = features - 'merchant_photo' WHERE id = p_facility_id;
    RETURN v_prev;
END;
$$;
REVOKE ALL ON FUNCTION public.clear_merchant_photo(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clear_merchant_photo(UUID) TO authenticated;

-- 적용 후 SQL Editor 에서 `NOTIFY pgrst, 'reload schema';` — RPC 두 개를 PostgREST 가 봐야 콘솔이 부를 수 있다.
--
-- 관리자 사후 내리기(문제 사진): select public.clear_merchant_photo('<facility_id>');  -- 관리자 계정 세션에서
-- 또는 SQL Editor(서비스 역할): update public.facilities set features = features - 'merchant_photo' where id = '<facility_id>';

-- ============================= migrations/20261024100000_usage_summary.sql =============================
-- 익명 이용 기록 집계 — 관제 대시보드의 '서비스 이용 현황' 패널(10-24).
--
-- usage_events 는 브라우저가 쓰기만 하고 읽지 못한다(20261023090000). 관리자 화면도 같은 브라우저 클라이언트라
-- 행을 직접 읽을 수 없으므로, 관리자(is_admin_or_dev)에게만 **집계 숫자**를 돌려주는 함수를 둔다 — 행·익명 번호는
-- 밖으로 나가지 않는다. 기간은 1~90일(기본 7일), 날짜는 KST.
--   visitors  기간 안 익명 방문자 수
--   saw_card  /main 에서 추천 카드를 본 방문자
--   went      바로 갈래요(도보·자동차)를 누른 방문자
--   arrived   도착 확인을 한 방문자
--   daily     날짜별 방문자 [{day, visitors}]
--   events    이벤트별 횟수 {event: n}

CREATE OR REPLACE FUNCTION public.usage_summary(p_days INTEGER DEFAULT 7)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_days INTEGER := LEAST(GREATEST(COALESCE(p_days, 7), 1), 90);
    v_since TIMESTAMPTZ;
BEGIN
    IF NOT public.is_admin_or_dev() THEN
        RAISE EXCEPTION 'admin_only' USING ERRCODE = '42501';
    END IF;
    v_since := now() - make_interval(days => v_days);
    RETURN jsonb_build_object(
        'days', v_days,
        'visitors', (SELECT count(DISTINCT anon_id) FROM public.usage_events WHERE created_at >= v_since),
        'saw_card', (SELECT count(DISTINCT anon_id) FROM public.usage_events
                      WHERE created_at >= v_since AND event = 'rec_shown' AND page = '/main'),
        'went', (SELECT count(DISTINCT anon_id) FROM public.usage_events
                  WHERE created_at >= v_since AND event IN ('rec_accept', 'rec_drive')),
        'arrived', (SELECT count(DISTINCT anon_id) FROM public.usage_events
                     WHERE created_at >= v_since AND event = 'visit_arrived'),
        'daily', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('day', d, 'visitors', n) ORDER BY d)
              FROM (
                  SELECT (created_at AT TIME ZONE 'Asia/Seoul')::date AS d, count(DISTINCT anon_id) AS n
                    FROM public.usage_events
                   WHERE created_at >= v_since
                   GROUP BY 1
              ) t
        ), '[]'::jsonb),
        'events', COALESCE((
            SELECT jsonb_object_agg(event, n)
              FROM (
                  SELECT event, count(*) AS n
                    FROM public.usage_events
                   WHERE created_at >= v_since
                   GROUP BY event
              ) e
        ), '{}'::jsonb)
    );
END;
$$;
REVOKE ALL ON FUNCTION public.usage_summary(INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.usage_summary(INTEGER) TO authenticated;

-- 적용 후 `NOTIFY pgrst, 'reload schema';` — PostgREST 가 이 RPC 를 봐야 관제 패널이 부를 수 있다.

-- ============================= migrations/20261031120000_crowd_zones.sql =============================
-- 구역 혼잡 데이터 계층 — docs/SEOUL_TESTBED_PLAN.md §3 · §6 S1·S2 · §7 Q4.
--
-- 공급원(서울 공공 API 지금 · 경주 통신사 나중)이 무엇이든 추천 엔진은 **정규화된 구역 혼잡 관측** 하나만
-- 보게 한다. 이 파일은 그 저장소 세 개와 서울 구역 9곳의 정의를 만든다:
--
--   zones                 구역 정의(서울 주요 장소 다각형 · 경주 통신사 격자 · 행정 구역)
--   zone_crowd_snapshots  구역 × 10분 버킷 정규화 관측(API 의 seoul_citydata_service 가 이중 저장)
--   facility_zones        시설 → 구역 매핑(S3 에서 채운다 — 지금은 빈 표)
--
-- 기존 seoul_citydata_snapshots 는 **그대로 둔다**(§7 Q4). 그 표는 추정기 검증의 정답 + 같은 버킷의 추정을
-- 한 행에 둔 검증 전용 표이고, 지표·보정·대안 패널이 계속 읽는다. 새 표는 공급원과 무관한 모양이다.
--
-- 서울은 **내부 전용**이다(§7 A1). 세 표 모두 익명·로그인 사용자에게 열지 않고, 읽기·쓰기는 API 가
-- service_role 로만 한다(관리자·개발자 화면은 API 를 거친다).
--
-- 멱등: 표·인덱스는 IF NOT EXISTS, 정책은 DROP 후 CREATE, 시드는 ON CONFLICT DO UPDATE.
-- ⚠️ 사람이 Supabase SQL Editor 에 붙여넣어 적용하고, 이어서 `NOTIFY pgrst, 'reload schema';` 를 실행한다.
--    적용 전에도 수집은 멈추지 않는다 — API 가 이 표가 없으면 이중 저장만 건너뛰고 상태에
--    migration_not_applied 를 남긴다(crowd/store.py).

CREATE TABLE IF NOT EXISTS public.zones (
    -- '<region>:<공급원 구역 코드>' — 서울은 'seoul:POI007' 처럼 서울시 주요 장소 코드를 쓴다.
    zone_id TEXT PRIMARY KEY CHECK (zone_id ~ '^[a-z][a-z0-9_]*:[^[:space:]]+$'),
    region TEXT NOT NULL CHECK (region ~ '^[a-z][a-z0-9_]*$'),
    kind TEXT NOT NULL CHECK (kind IN ('hotspot_polygon', 'grid_cell', 'admin_area')),
    name TEXT NOT NULL CHECK (btrim(name) <> ''),
    -- 이 구역의 관측을 주는 공급원(zone_crowd_snapshots.source 와 같은 값).
    provider TEXT NOT NULL CHECK (btrim(provider) <> ''),
    provider_zone_code TEXT,
    -- 공급원에 요청할 때 쓰는 이름(서울은 이름으로 호출한다 — SEOUL_CITYDATA_TARGETS 표기와 같다).
    provider_zone_name TEXT,
    -- 분산 평가에서 함께 비교하는 권역(서울: jongno · hongdae · validation).
    cluster TEXT,
    centroid_lat DOUBLE PRECISION NOT NULL CHECK (centroid_lat BETWEEN -90 AND 90),
    centroid_lng DOUBLE PRECISION NOT NULL CHECK (centroid_lng BETWEEN -180 AND 180),
    -- 다각형이 없을 때의 둘레 근사(같은 넓이 원의 반지름, m).
    radius_m INTEGER CHECK (radius_m IS NULL OR radius_m > 0),
    -- GeoJSON Polygon/MultiPolygon(WGS84). 서울 다각형은 S3 시설 매핑 때 적재한다.
    geometry JSONB CHECK (geometry IS NULL OR jsonb_typeof(geometry) = 'object'),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT zones_provider_code_unique UNIQUE (provider, provider_zone_code)
);

CREATE INDEX IF NOT EXISTS idx_zones_region_cluster ON public.zones (region, cluster);

CREATE TABLE IF NOT EXISTS public.zone_crowd_snapshots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    zone_id TEXT NOT NULL REFERENCES public.zones(zone_id) ON DELETE CASCADE,
    source TEXT NOT NULL CHECK (btrim(source) <> ''),
    -- 수집 시각(UTC)을 10분으로 내린 값. 같은 (구역, 공급원, 버킷) 재수집은 덮어쓴다(멱등).
    bucket_at TIMESTAMPTZ NOT NULL,
    -- 공급원이 집계한 시각(서울 PPLTN_TIME). 받은 시각은 fetched_at.
    observed_at TIMESTAMPTZ NOT NULL,
    fetched_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    period_seconds INTEGER CHECK (period_seconds IS NULL OR period_seconds > 0),
    population_min INTEGER CHECK (population_min IS NULL OR population_min >= 0),
    population_max INTEGER CHECK (population_max IS NULL OR population_max >= 0),
    population_point DOUBLE PRECISION CHECK (population_point IS NULL OR population_point >= 0),
    -- 0~1 정규화 단계와 공급원의 원래 단계·눈금(서울: 4등급 구간 중앙값, 'seoul_congest_4').
    level DOUBLE PRECISION CHECK (level IS NULL OR level BETWEEN 0 AND 1),
    level_label TEXT,
    level_scale TEXT NOT NULL CHECK (btrim(level_scale) <> ''),
    -- 공급원 예측(대상 시각별). 서울은 FCST_PPLTN 을 정규화해 싣는다.
    forecast JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(forecast) = 'array'),
    -- 품질 플래그(지연·대체값·결측 등).
    quality JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(quality) = 'object'),
    CONSTRAINT zone_crowd_snapshots_population_range
        CHECK (population_min IS NULL OR population_max IS NULL OR population_min <= population_max),
    CONSTRAINT zone_crowd_snapshots_bucket_unique UNIQUE (zone_id, source, bucket_at)
);

CREATE INDEX IF NOT EXISTS idx_zone_crowd_snapshots_zone_bucket
    ON public.zone_crowd_snapshots (zone_id, bucket_at DESC);

CREATE TABLE IF NOT EXISTS public.facility_zones (
    facility_id UUID NOT NULL REFERENCES public.facilities(id) ON DELETE CASCADE,
    zone_id TEXT NOT NULL REFERENCES public.zones(zone_id) ON DELETE CASCADE,
    method TEXT NOT NULL CHECK (method IN ('point_in_polygon', 'nearest_grid', 'radius', 'manual')),
    weight DOUBLE PRECISION NOT NULL DEFAULT 1 CHECK (weight > 0 AND weight <= 1),
    computed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (facility_id, zone_id)
);

CREATE INDEX IF NOT EXISTS idx_facility_zones_zone ON public.facility_zones (zone_id);

-- ── 권한: service_role 만(서울은 내부 전용 — §7 A1) ─────────────────────────────

ALTER TABLE public.zones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.zone_crowd_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.facility_zones ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS zones_service_all ON public.zones;
CREATE POLICY zones_service_all ON public.zones
    FOR ALL TO service_role USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS zone_crowd_snapshots_service_all ON public.zone_crowd_snapshots;
CREATE POLICY zone_crowd_snapshots_service_all ON public.zone_crowd_snapshots
    FOR ALL TO service_role USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS facility_zones_service_all ON public.facility_zones;
CREATE POLICY facility_zones_service_all ON public.facility_zones
    FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 2026-10-30부터 새 public 테이블은 Data API 권한을 자동으로 받지 않는다 — service_role 에 명시한다.
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.zones TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.zone_crowd_snapshots TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.facility_zones TO service_role;

-- 익명·로그인 사용자에게는 어떤 경로로도 열지 않는다(정책이 없어 이미 막히지만 두 겹으로).
REVOKE ALL ON TABLE public.zones FROM anon, authenticated;
REVOKE ALL ON TABLE public.zone_crowd_snapshots FROM anon, authenticated;
REVOKE ALL ON TABLE public.facility_zones FROM anon, authenticated;

-- ── 서울 구역 9곳(S2) ──────────────────────────────────────────────────────────
-- 코드·이름: 서울 열린데이터광장 OA-21285 '서울시 주요 121장소 목록.xlsx'(2026-04-02 판).
-- 중심·반지름: 같은 곳 '서울시 주요 121장소 영역.zip'(WGS84 다각형)의 넓이 중심 · 같은 넓이 원의 반지름.
-- apps/api/app/services/crowd/seoul_provider.py 의 SEOUL_ZONES 와 같은 값이다(테스트가 대조한다).
-- 계획의 '인사동·익선동'은 공식 목록에 한 장소로 없다(인사동 POI078 · 익선동 POI116 이 따로) — 인사동을 넣었다.
INSERT INTO public.zones (
    zone_id, region, kind, name, provider, provider_zone_code, provider_zone_name,
    cluster, centroid_lat, centroid_lng, radius_m
) VALUES
    ('seoul:POI008', 'seoul', 'hotspot_polygon', '경복궁', 'seoul_citydata', 'POI008', '경복궁', 'jongno', 37.579876, 126.976764, 375),
    ('seoul:POI066', 'seoul', 'hotspot_polygon', '북촌한옥마을', 'seoul_citydata', 'POI066', '북촌한옥마을', 'jongno', 37.582236, 126.984001, 597),
    ('seoul:POI078', 'seoul', 'hotspot_polygon', '인사동', 'seoul_citydata', 'POI078', '인사동', 'jongno', 37.573863, 126.986063, 328),
    ('seoul:POI012', 'seoul', 'hotspot_polygon', '창덕궁·종묘', 'seoul_citydata', 'POI012', '창덕궁·종묘', 'jongno', 37.578695, 126.993351, 592),
    ('seoul:POI007', 'seoul', 'hotspot_polygon', '홍대 관광특구', 'seoul_citydata', 'POI007', '홍대 관광특구', 'hongdae', 37.553919, 126.921276, 634),
    ('seoul:POI073', 'seoul', 'hotspot_polygon', '연남동', 'seoul_citydata', 'POI073', '연남동', 'hongdae', 37.561617, 126.922338, 351),
    ('seoul:POI053', 'seoul', 'hotspot_polygon', '합정역', 'seoul_citydata', 'POI053', '합정역', 'hongdae', 37.549376, 126.911733, 392),
    ('seoul:POI003', 'seoul', 'hotspot_polygon', '명동 관광특구', 'seoul_citydata', 'POI003', '명동 관광특구', 'validation', 37.564149, 126.981851, 542),
    ('seoul:POI002', 'seoul', 'hotspot_polygon', '동대문 관광특구', 'seoul_citydata', 'POI002', '동대문 관광특구', 'validation', 37.567311, 127.011023, 440)
ON CONFLICT (zone_id) DO UPDATE SET
    region = EXCLUDED.region,
    kind = EXCLUDED.kind,
    name = EXCLUDED.name,
    provider = EXCLUDED.provider,
    provider_zone_code = EXCLUDED.provider_zone_code,
    provider_zone_name = EXCLUDED.provider_zone_name,
    cluster = EXCLUDED.cluster,
    centroid_lat = EXCLUDED.centroid_lat,
    centroid_lng = EXCLUDED.centroid_lng,
    radius_m = EXCLUDED.radius_m,
    updated_at = now();

COMMENT ON TABLE public.zones IS
    '구역 정의(서울 주요 장소 · 경주 통신사 격자 등). 공급원과 무관한 혼잡 계층의 기준 — SEOUL_TESTBED_PLAN §3.3. service_role 전용.';
COMMENT ON TABLE public.zone_crowd_snapshots IS
    '구역 × 10분 버킷 정규화 혼잡 관측(CrowdObservation). 서울은 seoul_citydata_snapshots 와 이중 저장 — SEOUL_TESTBED_PLAN §3.2. service_role 전용.';
COMMENT ON TABLE public.facility_zones IS
    '시설 → 구역 매핑(점-다각형 포함 · 가장 가까운 격자 등). S3 에서 채운다 — SEOUL_TESTBED_PLAN §3.4. service_role 전용.';

-- 적용 후 SQL Editor 에서 `NOTIFY pgrst, 'reload schema';` 를 따로 실행한다(DEPLOY_AND_ENV §1-1).

-- ============================= migrations/20261031130000_guest_crowd_answer_shadow.sql =============================
-- 게스트 방문 확인 체감 혼잡 — 그림자 모드(D3, docs/PRODUCT_EVALUATION_PLAN.md §6 A3' 답).
--
-- 문제: 방문 확인의 체감 혼잡(recommendation_outcomes.observed_congestion)은 project_outcome_congestion_log
--   트리거(20260820123000)가 congestion_logs 의 user_report 로 옮기고, correlate_congestion_report_evidence 가
--   30분 안의 서로 다른 계정 둘이 일치하면 corroborated 로 올린다. 게스트(익명 세션)는 브라우저·시크릿 창마다
--   공짜로 생기므로 한 사람이 게스트 둘로 '두 사람의 일치'를 꾸밀 수 있었다(10-30 에 명시 제보를 막은 이유와 같다).
--
-- 결정(10-31): 게스트 답은 **받되**, 2주 그림자 모드 동안은 실시간 판정에 넣지 않는다. 숫자를 보고 켠다.
--   · 그림자(기본): 답은 방문 결과 행에 '게스트 답' 표시와 함께 남는다. congestion_logs 로 옮기지 않으므로
--     지도·추천 순위·corroborated 판정·쿠폰 보상 어디에도 들어가지 않는다. 로그인 사용자는 이전과 같다.
--   · 실시간(API GUEST_CROWD_ANSWERS_LIVE=true 일 때만): 게스트 답도 user_report 가 되지만, 게스트가 낀 일치는
--     '서로 다른 네트워크 둘 이상' 또는 '로그인 사용자·실측 하나 이상'이 있어야 corroborated 가 된다.
--     로그인 사용자끼리의 일치 규칙은 그대로다.
--
-- 게스트 판정 — **DB 가 auth.users.is_anonymous 로 직접 본다**(API 가 넘기는 값을 믿지 않는다).
--   · API 의 JWT is_anonymous 와 같은 근거이고(Supabase 가 둘을 같이 관리한다), 이 트리거는 RPC 말고 다른 경로가
--     observed_congestion 을 써도 똑같이 걸린다.
--   · 마이그레이션과 API 배포 순서에 묶이지 않는다 — 구 API(이 열을 모름)가 그대로 돌아도 게스트 답은 그림자로 간다.
--   · auth.users 행이 없으면(정상 경로에서는 없다) 게스트로 본다 — 모르면 실시간에 넣지 않는 쪽이 안전하다.
--   · 판정은 답한 그 순간에 한 번 하고 observed_answer_mode 에 남긴다. 나중에 게스트가 계정을 만들거나
--     merge_guest_account_data 로 계정에 합쳐져도 '그때 게스트로 답했다'는 기록은 바뀌지 않는다.
--
-- 네트워크 키 — observed_network_hash / congestion_logs.reporter_network_hash
--   · API 가 IPv4 /24 · IPv6 /64 대역을 서버 비밀값으로 HMAC 한 32자 hex 만 넘긴다(app/core/network_key.py).
--     원본 IP 는 DB 에 들어오지 않는다. 게스트 답에만 남기고 로그인 사용자 답에서는 트리거가 지운다.
--   · 쓰는 곳: 그림자 측정(같은 네트워크에서 여러 게스트가 답하는지)과, 실시간 모드의 '서로 다른 네트워크 둘' 규칙.
--   · 보관: 30일. 아래 pg_cron 이 매일 지난 값을 NULL 로 지운다(답 자체는 남는다).
--   · 브라우저 공개: congestion_logs 는 컬럼 GRANT 라 새 컬럼은 비공개다(20260905090000). recommendation_outcomes 는
--     본인 행 SELECT 정책이 있어 본인은 자기 행의 해시를 볼 수 있다 — 자기 네트워크의 키 해시라 남의 정보가 없다.
--
-- 적용 순서: 이 마이그레이션 → API 배포 순서가 맞다. 반대 순서(API 먼저)도 깨지지 않는다 — API 는 새 RPC 인자를
--   못 찾으면 옛 인자로 다시 부르되, 게스트 답은 빼고 평가만 저장한다(닫힌 쪽 실패 — 계정 사용자는 오늘과 같다). 구 API + 새 DB 도 무해하다: 새 RPC 는 추가 인자에
--   기본값이 있어 옛 5개 인자 호출을 그대로 받는다.
-- 멱등: 컬럼 IF NOT EXISTS, 함수 CREATE OR REPLACE(시그니처가 바뀌는 RPC 는 DROP 후 생성), 트리거 DROP IF EXISTS 후 생성,
--   cron 은 같은 이름을 먼저 지우고 다시 건다.

-- ── 1. 방문 결과: 답의 출처 표시 · 답한 시각 · 네트워크 키 ─────────────────────────────────────────
ALTER TABLE public.recommendation_outcomes
    ADD COLUMN IF NOT EXISTS observed_answer_mode TEXT
        CHECK (observed_answer_mode IN ('registered', 'guest_shadow', 'guest_live')),
    ADD COLUMN IF NOT EXISTS observed_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS observed_network_hash TEXT
        CHECK (observed_network_hash ~ '^[0-9a-f]{32}$');

COMMENT ON COLUMN public.recommendation_outcomes.observed_answer_mode IS
    '체감 혼잡 답의 출처(20261031130000): registered=계정 사용자(실시간 반영), guest_shadow=게스트(저장만, 실시간 판정 제외), '
    'guest_live=게스트(GUEST_CROWD_ANSWERS_LIVE 로 실시간 반영). NULL 은 이 마이그레이션 전의 답이거나 답이 없는 행.';
COMMENT ON COLUMN public.recommendation_outcomes.observed_network_hash IS
    '게스트 답의 네트워크 키 — IPv4 /24 · IPv6 /64 대역의 HMAC(서버 비밀값) 32자. 원본 IP 아님. 30일 뒤 NULL(pg_cron).';

CREATE INDEX IF NOT EXISTS idx_recommendation_outcomes_observed_at
    ON public.recommendation_outcomes (observed_at DESC)
    WHERE observed_answer_mode IS NOT NULL;

-- ── 2. 혼잡 로그: 게스트 출처 · 네트워크 키(실시간 모드에서만 채워진다) ───────────────────────────
ALTER TABLE public.congestion_logs
    ADD COLUMN IF NOT EXISTS reporter_is_guest BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS reporter_network_hash TEXT
        CHECK (reporter_network_hash ~ '^[0-9a-f]{32}$');
-- 브라우저 GRANT 는 주지 않는다 — 공개 컬럼 7개(20260905090000)만 보인다.

-- ── 3. 혼잡 단계 띠(한산·보통·혼잡) — 3단계 답과 연속 실측값을 같은 눈금으로 비교한다 ───────────────
-- 사용자 답은 0.2·0.5·0.8 이고 실측은 0~1 연속값이다. 경계 0.35·0.65 는 세 값의 중간점이다.
CREATE OR REPLACE FUNCTION public.congestion_level_band(p_level DOUBLE PRECISION)
RETURNS SMALLINT
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
    SELECT CASE
        WHEN p_level IS NULL THEN NULL
        WHEN p_level < 0.35 THEN 0
        WHEN p_level < 0.65 THEN 1
        ELSE 2
    END::SMALLINT;
$$;

-- ── 4. 답 분류(BEFORE) — 게스트인지 DB 가 정하고, 실시간 요청은 게스트에게만 의미가 있다 ─────────────
CREATE OR REPLACE FUNCTION public.classify_outcome_congestion_answer()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_is_anonymous BOOLEAN;
BEGIN
    IF NEW.observed_congestion IS NULL THEN
        NEW.observed_answer_mode := NULL;
        NEW.observed_network_hash := NULL;
        NEW.observed_at := NULL;
        RETURN NEW;
    END IF;

    -- 이미 받은 답은 다시 분류하지 않는다(멱등 재요청 · 다른 필드 갱신).
    IF TG_OP = 'UPDATE' AND OLD.observed_congestion IS NOT NULL THEN
        NEW.observed_answer_mode := OLD.observed_answer_mode;
        NEW.observed_network_hash := OLD.observed_network_hash;
        NEW.observed_at := OLD.observed_at;
        RETURN NEW;
    END IF;

    SELECT u.is_anonymous INTO v_is_anonymous FROM auth.users AS u WHERE u.id = NEW.user_id;
    NEW.observed_at := timezone('utc', now());
    IF NOT COALESCE(v_is_anonymous, true) THEN
        NEW.observed_answer_mode := 'registered';
        NEW.observed_network_hash := NULL;  -- 계정 사용자의 네트워크 키는 남기지 않는다(최소 수집)
    ELSIF NEW.observed_answer_mode IS DISTINCT FROM 'guest_live' THEN
        -- 실시간은 호출자(RPC)가 GUEST_CROWD_ANSWERS_LIVE 로 명시 요청했을 때만. 그 밖에는 전부 그림자.
        NEW.observed_answer_mode := 'guest_shadow';
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.classify_outcome_congestion_answer() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS classify_outcome_congestion_answer ON public.recommendation_outcomes;
CREATE TRIGGER classify_outcome_congestion_answer
    BEFORE INSERT OR UPDATE OF observed_congestion ON public.recommendation_outcomes
    FOR EACH ROW EXECUTE FUNCTION public.classify_outcome_congestion_answer();

-- ── 5. 혼잡 로그 투영(AFTER) — 그림자 답은 건너뛴다 ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.project_outcome_congestion_log()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    target_facility_id UUID;
    target_capacity INTEGER;
    normalized_level DOUBLE PRECISION;
    is_guest_answer BOOLEAN;
BEGIN
    -- rated 멱등 재요청이나 다른 필드 갱신으로 동일 관측을 중복 적재하지 않는다.
    IF NEW.observed_congestion IS NULL
       OR (TG_OP = 'UPDATE' AND OLD.observed_congestion IS NOT NULL) THEN
        RETURN NEW;
    END IF;

    -- 게스트 그림자 답은 방문 결과 행에만 남는다 — 지도·추천·corroborated 판정에 들어가지 않는다.
    IF NEW.observed_answer_mode = 'guest_shadow' THEN
        RETURN NEW;
    END IF;
    is_guest_answer := NEW.observed_answer_mode = 'guest_live';

    normalized_level := CASE NEW.observed_congestion
        WHEN 'quiet' THEN 0.2
        WHEN 'normal' THEN 0.5
        WHEN 'busy' THEN 0.8
        ELSE NULL
    END;
    IF normalized_level IS NULL THEN
        RETURN NEW;
    END IF;

    SELECT r.recommended_facility_id, f.capacity
      INTO target_facility_id, target_capacity
      FROM public.recommendations AS r
      JOIN public.facilities AS f ON f.id = r.recommended_facility_id
     WHERE r.id = NEW.recommendation_id;

    IF target_facility_id IS NULL THEN
        RETURN NEW;
    END IF;

    INSERT INTO public.congestion_logs (
        facility_id, timestamp, current_count, congestion_level,
        source, evidence_tier, reporter_user_id, origin_outcome_id,
        reporter_is_guest, reporter_network_hash
    ) VALUES (
        target_facility_id,
        COALESCE(NEW.observed_at, NEW.updated_at, timezone('utc', now())),
        round(COALESCE(target_capacity, 0) * normalized_level),
        normalized_level,
        'user_report',
        'single_report',
        NEW.user_id,
        NEW.recommendation_id,
        COALESCE(is_guest_answer, false),
        CASE WHEN is_guest_answer THEN NEW.observed_network_hash END
    ) ON CONFLICT (origin_outcome_id) WHERE origin_outcome_id IS NOT NULL DO NOTHING;

    -- congestion_logs 의 correlate_congestion_report_evidence 트리거가 교차검증(corroborated 승격)을 맡는다.
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS project_outcome_congestion_log ON public.recommendation_outcomes;
CREATE TRIGGER project_outcome_congestion_log
    AFTER INSERT OR UPDATE OF observed_congestion ON public.recommendation_outcomes
    FOR EACH ROW EXECUTE FUNCTION public.project_outcome_congestion_log();

-- ── 6. 교차검증 — 로그인 사용자끼리는 그대로, 게스트가 끼면 네트워크·실측 조건을 더한다 ───────────────
CREATE OR REPLACE FUNCTION public.correlate_congestion_report_evidence()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
    matching_users INTEGER;
    registered_users INTEGER;
    guest_networks INTEGER;
    measured_agrees BOOLEAN;
BEGIN
    IF NEW.source <> 'user_report' OR NEW.reporter_user_id IS NULL THEN
        RETURN NEW;
    END IF;
    SELECT count(DISTINCT reporter_user_id),
           count(DISTINCT reporter_user_id) FILTER (WHERE NOT reporter_is_guest),
           count(DISTINCT reporter_network_hash) FILTER (WHERE reporter_is_guest)
      INTO matching_users, registered_users, guest_networks
      FROM public.congestion_logs
     WHERE facility_id = NEW.facility_id
       AND source = 'user_report'
       AND reporter_user_id IS NOT NULL
       AND timestamp BETWEEN NEW.timestamp - interval '30 minutes' AND NEW.timestamp + interval '30 minutes'
       AND abs(congestion_level - NEW.congestion_level) <= 0.05;
    IF matching_users < 2 THEN
        RETURN NEW;
    END IF;

    -- 게스트만으로 된 일치: 서로 다른 네트워크 둘 이상이거나, 같은 단계의 실측이 30분 안에 있어야 한다.
    -- (게스트 + 로그인 사용자 하나 이상, 또는 로그인 사용자끼리는 예전 규칙 그대로 통과한다.)
    IF registered_users = 0 AND guest_networks < 2 THEN
        SELECT EXISTS (
            SELECT 1
              FROM public.congestion_logs AS m
             WHERE m.facility_id = NEW.facility_id
               AND m.evidence_tier = 'verified'
               AND m.source NOT IN ('user_report', 'admin_override', 'seed', 'simulated')
               AND m.timestamp BETWEEN NEW.timestamp - interval '30 minutes' AND NEW.timestamp + interval '30 minutes'
               AND public.congestion_level_band(m.congestion_level) = public.congestion_level_band(NEW.congestion_level)
        ) INTO measured_agrees;
        IF NOT measured_agrees THEN
            RETURN NEW;
        END IF;
    END IF;

    UPDATE public.congestion_logs
       SET evidence_tier = 'corroborated'
     WHERE facility_id = NEW.facility_id
       AND source = 'user_report'
       AND timestamp BETWEEN NEW.timestamp - interval '30 minutes' AND NEW.timestamp + interval '30 minutes'
       AND abs(congestion_level - NEW.congestion_level) <= 0.05;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS correlate_congestion_report_evidence ON public.congestion_logs;
CREATE TRIGGER correlate_congestion_report_evidence
    AFTER INSERT ON public.congestion_logs
    FOR EACH ROW EXECUTE FUNCTION public.correlate_congestion_report_evidence();

-- ── 7. 방문 결과 RPC — 네트워크 키 · 실시간 요청을 받는다(추가 인자는 기본값이 있어 옛 호출도 그대로) ──
DROP FUNCTION IF EXISTS public.record_recommendation_outcome(UUID, UUID, TEXT, TEXT, TEXT);
CREATE OR REPLACE FUNCTION public.record_recommendation_outcome(
    p_recommendation_id UUID,
    p_user_id UUID,
    p_stage TEXT,
    p_rating TEXT DEFAULT NULL,
    p_observed_congestion TEXT DEFAULT NULL,
    p_network_hash TEXT DEFAULT NULL,
    p_guest_answer_live BOOLEAN DEFAULT false
)
RETURNS public.recommendation_outcomes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    rec_owner UUID;
    current_row public.recommendation_outcomes;
    server_now TIMESTAMPTZ := timezone('utc', now());
    -- 실시간 '요청'일 뿐이다 — 게스트가 아니면 분류 트리거가 registered 로 덮는다.
    requested_mode TEXT := CASE WHEN COALESCE(p_guest_answer_live, false) THEN 'guest_live' END;
BEGIN
    IF auth.role() <> 'service_role' THEN
        RAISE EXCEPTION 'service_role required' USING ERRCODE = '42501';
    END IF;
    IF p_stage NOT IN ('navigation_started', 'arrival_confirmed', 'rated') THEN
        RAISE EXCEPTION 'invalid outcome stage' USING ERRCODE = '22023';
    END IF;
    IF p_stage = 'rated' AND p_rating NOT IN ('up', 'down') THEN
        RAISE EXCEPTION 'rating required for rated stage' USING ERRCODE = '22023';
    END IF;
    IF p_stage <> 'rated' AND p_rating IS NOT NULL THEN
        RAISE EXCEPTION 'rating is only valid for rated stage' USING ERRCODE = '22023';
    END IF;
    IF p_observed_congestion IS NOT NULL
       AND p_observed_congestion NOT IN ('quiet', 'normal', 'busy') THEN
        RAISE EXCEPTION 'invalid observed congestion' USING ERRCODE = '22023';
    END IF;
    IF p_network_hash IS NOT NULL AND p_network_hash !~ '^[0-9a-f]{32}$' THEN
        RAISE EXCEPTION 'invalid network hash' USING ERRCODE = '22023';
    END IF;

    SELECT user_id INTO rec_owner
      FROM public.recommendations
     WHERE id = p_recommendation_id;
    IF rec_owner IS NULL THEN
        RAISE EXCEPTION 'recommendation not found' USING ERRCODE = 'P0002';
    END IF;
    IF rec_owner <> p_user_id THEN
        RAISE EXCEPTION 'recommendation owner mismatch' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO current_row
      FROM public.recommendation_outcomes
     WHERE recommendation_id = p_recommendation_id
     FOR UPDATE;

    IF current_row.recommendation_id IS NULL THEN
        IF p_stage <> 'navigation_started' THEN
            RAISE EXCEPTION 'navigation_started must be recorded first' USING ERRCODE = '22023';
        END IF;
        INSERT INTO public.recommendation_outcomes (
            recommendation_id, user_id, navigation_started_at
        ) VALUES (p_recommendation_id, p_user_id, server_now)
        RETURNING * INTO current_row;
        RETURN current_row;
    END IF;

    IF p_stage = 'arrival_confirmed' AND current_row.arrival_confirmed_at IS NULL THEN
        UPDATE public.recommendation_outcomes
           SET arrival_confirmed_at = server_now, updated_at = server_now
         WHERE recommendation_id = p_recommendation_id
         RETURNING * INTO current_row;
    ELSIF p_stage = 'rated' THEN
        IF current_row.arrival_confirmed_at IS NULL THEN
            RAISE EXCEPTION 'arrival_confirmed must be recorded first' USING ERRCODE = '22023';
        END IF;
        IF current_row.rated_at IS NULL THEN
            UPDATE public.recommendation_outcomes
               SET rated_at = server_now,
                   rating = p_rating,
                   observed_congestion = p_observed_congestion,
                   observed_answer_mode = requested_mode,
                   observed_network_hash = p_network_hash,
                   updated_at = server_now
             WHERE recommendation_id = p_recommendation_id
             RETURNING * INTO current_row;
        ELSIF current_row.rating = p_rating
              AND current_row.observed_congestion IS NULL
              AND p_observed_congestion IS NOT NULL THEN
            UPDATE public.recommendation_outcomes
               SET observed_congestion = p_observed_congestion,
                   observed_answer_mode = requested_mode,
                   observed_network_hash = p_network_hash,
                   updated_at = server_now
             WHERE recommendation_id = p_recommendation_id
             RETURNING * INTO current_row;
        ELSIF current_row.rating <> p_rating THEN
            RAISE EXCEPTION 'rating cannot be changed' USING ERRCODE = '22023';
        END IF;
    END IF;

    RETURN current_row;
END;
$$;
REVOKE ALL ON FUNCTION public.record_recommendation_outcome(UUID, UUID, TEXT, TEXT, TEXT, TEXT, BOOLEAN)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_recommendation_outcome(UUID, UUID, TEXT, TEXT, TEXT, TEXT, BOOLEAN)
    TO service_role;

-- ── 8. 네트워크 키 보관 30일 ─────────────────────────────────────────────────────────────────
-- 답·로그 행은 남기고 키만 지운다. 그림자 측정 창(최대 30일)과 같은 길이다.
CREATE OR REPLACE FUNCTION public.purge_expired_network_hashes()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_outcomes INTEGER;
    v_logs INTEGER;
BEGIN
    UPDATE public.recommendation_outcomes
       SET observed_network_hash = NULL
     WHERE observed_network_hash IS NOT NULL
       AND COALESCE(observed_at, updated_at) < timezone('utc', now()) - interval '30 days';
    GET DIAGNOSTICS v_outcomes = ROW_COUNT;
    UPDATE public.congestion_logs
       SET reporter_network_hash = NULL
     WHERE reporter_network_hash IS NOT NULL
       AND timestamp < timezone('utc', now()) - interval '30 days';
    GET DIAGNOSTICS v_logs = ROW_COUNT;
    RETURN v_outcomes + v_logs;
END;
$$;
REVOKE ALL ON FUNCTION public.purge_expired_network_hashes() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_expired_network_hashes() TO service_role;

-- 매일 03:37 KST(18:37 UTC). 재적용해도 같은 이름 예약이 겹치지 않게 먼저 지운다.
CREATE EXTENSION IF NOT EXISTS pg_cron;
DO $$
DECLARE
    v_job_id BIGINT;
BEGIN
    FOR v_job_id IN
        SELECT jobid FROM cron.job WHERE jobname = 'nextspot-network-hash-retention'
    LOOP
        PERFORM cron.unschedule(v_job_id);
    END LOOP;
END;
$$;

SELECT cron.schedule(
    'nextspot-network-hash-retention',
    '37 18 * * *',
    $command$SELECT public.purge_expired_network_hashes();$command$
);

-- ── 9. 그림자 측정 집계(관리자 API 전용 — service_role) ─────────────────────────────────────────
-- 숫자만 돌려준다(행·계정·네트워크 키는 밖으로 나가지 않는다). 기간 1~30일(기본 14일, 키 보관 30일을 넘지 않는다).
--   answers                     답 수(registered · guest_shadow · guest_live)
--   guest_accounts              답한 게스트 계정 수
--   agreement.<a>_vs_<b>        {comparable, agree} — a 의 답마다 같은 장소 ±30분 안에서 시각이 가장 가까운 b 하나와
--                               혼잡 단계 띠(congestion_level_band)가 같은가. b: registered = 계정 사용자 user_report
--                               (본인 것 제외 — 계정 사용자 방문 답의 투영분 포함), measured = 실측(verified,
--                               user_report·admin_override·seed·simulated 제외). 기준선으로 계정 사용자 답도 같은 방식으로 잰다.
--   networks                    게스트 답 중 네트워크 키가 있는 수 · 서로 다른 키 수 · 게스트 계정 둘 이상이 쓴 키에서 온 답 수
--                               · 같은 장소·같은 키·30분 안에 다른 게스트 계정과 겹친 답 수(의심 묶음)
CREATE OR REPLACE FUNCTION public.guest_crowd_answer_shadow_metrics(p_days INTEGER DEFAULT 14)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_days INTEGER := LEAST(GREATEST(COALESCE(p_days, 14), 1), 30);
    v_since TIMESTAMPTZ;
    v_result JSONB;
BEGIN
    IF auth.role() <> 'service_role' THEN
        RAISE EXCEPTION 'service_role required' USING ERRCODE = '42501';
    END IF;
    v_since := timezone('utc', now()) - make_interval(days => v_days);

    WITH answers AS (
        SELECT o.recommendation_id,
               o.user_id,
               o.observed_answer_mode AS mode,
               o.observed_network_hash AS network_hash,
               o.observed_at,
               r.recommended_facility_id AS facility_id,
               public.congestion_level_band(CASE o.observed_congestion
                   WHEN 'quiet' THEN 0.2 WHEN 'normal' THEN 0.5 WHEN 'busy' THEN 0.8 END) AS band
          FROM public.recommendation_outcomes AS o
          JOIN public.recommendations AS r ON r.id = o.recommendation_id
         WHERE o.observed_congestion IS NOT NULL
           AND o.observed_answer_mode IS NOT NULL
           AND o.observed_at >= v_since
    ),
    scored AS (
        SELECT a.*,
               (a.mode <> 'registered') AS is_guest,
               reg.band AS registered_band,
               mea.band AS measured_band
          FROM answers AS a
          LEFT JOIN LATERAL (
              SELECT public.congestion_level_band(c.congestion_level) AS band
                FROM public.congestion_logs AS c
               WHERE c.facility_id = a.facility_id
                 AND c.source = 'user_report'
                 AND NOT c.reporter_is_guest
                 AND c.reporter_user_id IS DISTINCT FROM a.user_id
                 AND c.timestamp BETWEEN a.observed_at - interval '30 minutes' AND a.observed_at + interval '30 minutes'
               ORDER BY abs(extract(epoch FROM c.timestamp - a.observed_at)), c.id
               LIMIT 1
          ) AS reg ON true
          LEFT JOIN LATERAL (
              SELECT public.congestion_level_band(c.congestion_level) AS band
                FROM public.congestion_logs AS c
               WHERE c.facility_id = a.facility_id
                 AND c.evidence_tier = 'verified'
                 AND c.source NOT IN ('user_report', 'admin_override', 'seed', 'simulated')
                 AND c.timestamp BETWEEN a.observed_at - interval '30 minutes' AND a.observed_at + interval '30 minutes'
               ORDER BY abs(extract(epoch FROM c.timestamp - a.observed_at)), c.id
               LIMIT 1
          ) AS mea ON true
    ),
    guest_network_users AS (
        SELECT network_hash, count(DISTINCT user_id) AS accounts
          FROM answers
         WHERE mode <> 'registered' AND network_hash IS NOT NULL
         GROUP BY network_hash
    ),
    clustered AS (
        SELECT count(DISTINCT a1.recommendation_id) AS n
          FROM answers AS a1
          JOIN answers AS a2
            ON a2.facility_id = a1.facility_id
           AND a2.network_hash = a1.network_hash
           AND a2.user_id <> a1.user_id
           AND a2.mode <> 'registered'
           AND abs(extract(epoch FROM a2.observed_at - a1.observed_at)) <= 1800
         WHERE a1.mode <> 'registered'
    )
    SELECT jsonb_build_object(
        'days', v_days,
        'since', v_since,
        'answers', jsonb_build_object(
            'registered', (SELECT count(*) FROM answers WHERE mode = 'registered'),
            'guest_shadow', (SELECT count(*) FROM answers WHERE mode = 'guest_shadow'),
            'guest_live', (SELECT count(*) FROM answers WHERE mode = 'guest_live')
        ),
        'guest_accounts', (SELECT count(DISTINCT user_id) FROM answers WHERE mode <> 'registered'),
        'agreement', jsonb_build_object(
            'guest_vs_registered', (SELECT jsonb_build_object(
                'comparable', count(*) FILTER (WHERE registered_band IS NOT NULL),
                'agree', count(*) FILTER (WHERE registered_band = band)) FROM scored WHERE is_guest),
            'guest_vs_measured', (SELECT jsonb_build_object(
                'comparable', count(*) FILTER (WHERE measured_band IS NOT NULL),
                'agree', count(*) FILTER (WHERE measured_band = band)) FROM scored WHERE is_guest),
            'registered_vs_registered', (SELECT jsonb_build_object(
                'comparable', count(*) FILTER (WHERE registered_band IS NOT NULL),
                'agree', count(*) FILTER (WHERE registered_band = band)) FROM scored WHERE NOT is_guest),
            'registered_vs_measured', (SELECT jsonb_build_object(
                'comparable', count(*) FILTER (WHERE measured_band IS NOT NULL),
                'agree', count(*) FILTER (WHERE measured_band = band)) FROM scored WHERE NOT is_guest)
        ),
        'networks', jsonb_build_object(
            'guest_answers_with_network', (SELECT count(*) FROM answers
                                            WHERE mode <> 'registered' AND network_hash IS NOT NULL),
            'distinct_networks', (SELECT count(*) FROM guest_network_users),
            'answers_from_shared_networks', (SELECT count(*) FROM answers AS a
                                              JOIN guest_network_users AS g ON g.network_hash = a.network_hash
                                             WHERE a.mode <> 'registered' AND g.accounts >= 2),
            'same_place_cluster_answers', (SELECT n FROM clustered)
        )
    ) INTO v_result;
    RETURN v_result;
END;
$$;
REVOKE ALL ON FUNCTION public.guest_crowd_answer_shadow_metrics(INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guest_crowd_answer_shadow_metrics(INTEGER) TO service_role;

-- 적용 후 SQL Editor 에서 `NOTIFY pgrst, 'reload schema';` 를 따로 실행한다(DEPLOY_AND_ENV §1-1) —
-- 빼먹으면 API 가 새 RPC 인자를 못 찾아 옛 인자로 다시 부르고, 그동안 게스트 답은 저장하지 않는다(평가만 저장).

-- ============================= migrations/20261101090000_facility_region_isolation.sql =============================
-- 시설 지역 격리 — 서울 시설은 어떤 브라우저 역할에도 보이지 않는다(docs/SEOUL_TESTBED_PLAN.md §6 S3 · §7 A1).
--
-- 왜: S3 에서 서울 시설을 같은 facilities 표에 적재한다. 서울은 내부(개발자) 전용 테스트베드라
--   관광객·게스트·사장님·관제(admin)·심사 계정 화면에는 한 행도 나오면 안 된다. 그런데 관제 화면 약 20곳이
--   facilities·congestion_logs 를 지역 조건 없이 브라우저에서 바로 읽는다. 그래서 화면을 고치는 대신
--   **DB 가 브라우저 역할(anon·authenticated)에게 경주 행만 돌려주게** 한다(설계 B). 내부 서울 화면은
--   역할을 확인하는 API 코드(service_role)만 그린다.
--
-- 무엇을 하나:
--   1) facilities.region TEXT NOT NULL DEFAULT 'gyeongju' — 지금 행과 기존 적재기는 그대로 경주다.
--   2) 서울 좌표 상자(위도 37.41~37.72 · 경도 126.76~127.19)와 region 이 서로를 요구하는 CHECK 두 개.
--      위반 행이 있으면 경고가 아니라 **예외로 멈춘다**(사람 작업 '사전 점검' 쿼리가 0행이어야 한다).
--   3) **새 RESTRICTIVE 정책** facilities_public_region_only — anon·authenticated 는 region='gyeongju' 만.
--      제한 정책은 허용 정책과 AND 로 묶이므로, 옛 마이그레이션(20260602130000 · 20260827140000)을 다시 돌려
--      USING (true) 허용 정책이 되살아나도 서울은 열리지 않는다. 이름이 새것이라 옛 파일이 지우지도 못한다.
--      허용 정책 세 개(select_facilities · anon_select_facilities · admin_all_facilities)에도 같은 조건을 넣는다(두 겹).
--      service_role 은 RLS 를 우회한다(API·적재기).
--   4) 자식 표 6개 트리거 — 경주가 아닌 시설을 가리키는 행을 막는다(P0001 'facility_region_not_public').
--      congestion_logs 는 공개 혼잡 기록이라 서울 행이 들어가면 관제·지도 숫자가 섞인다. 나머지는 브라우저
--      임베드(facilities!...)와 제보·타임세일·가게 소유·사업자 인증 경로를 닫는다.
--   5) 방문 확인 투영(project_outcome_congestion_log)을 경주 시설로 한정 — 20261031130000 본문을 그대로 옮기고
--      facilities 조인에 한 줄만 더했다. 서울 방문 확인의 체감 혼잡 답은 recommendation_outcomes 에만 남고
--      공개 congestion_logs 로 가지 않는다(4 의 트리거에 걸려 500 이 나는 대신 조용히 건너뛴다).
--   6) region 은 바뀌지 않는다(freeze 트리거) — 경주 행이 서울로, 서울 행이 경주로 넘어가는 일이 없다.
--   7) 추천 이력(recommendations · user_feedback) RESTRICTIVE 정책 — 관제(admin·심사 계정)는 '전체 조회' 정책
--      (is_admin_or_dev)으로 남의 추천 행을 읽는다. 개발자의 서울 추천 행에는 시설 이름·구역 이름이 JSON 으로
--      복사돼 있어 facilities 정책이 닿지 않는다. 그래서 본인 행이 아니면 '서울 표시가 없고 + 가리키는 시설이
--      호출자에게 보이는' 행만 남긴다. 경주 행은 언제나 통과한다(시설이 지워져 NULL 이어도).
--   8) 격리 상태 점검 함수 region_isolation_status() — 위 장치가 전부 살아 있을 때만 1. service_role 전용.
--      이 마이그레이션 끝, 서울 적재 사전 점검, 30분마다 도는 region-guard 워크플로가 읽는다.
--   9) 봉쇄 함수 region_guard_contain() — region-guard 가 DB 쪽 깨짐(상태 0 · anon 이 서울 행을 봄)을 찾으면
--      부른다. RLS 를 다시 켜고 위 RESTRICTIVE 정책 세 개를 이 파일과 같은 정의로 다시 만든다(service_role 전용).
--
-- 다른 SQL 쓰기 경로 점검(바꿀 필요 없음): apply_localdata_sync 는 경주 LOCALDATA 출처만 맞춘다 ·
--   record_facility_availability_report 는 /reports/availability 로만 닿고 API 가 지역을 거른다(P0001 → 404) ·
--   시드 INSERT 는 경주 행이다.
--
-- 멱등: 컬럼 IF NOT EXISTS, 제약은 pg_constraint 확인 후 추가, 정책·트리거는 DROP IF EXISTS 후 생성,
--   함수는 CREATE OR REPLACE. 마지막 DO 블록이 격리 완료를 확인하고, 아니면 예외로 멈춘다.
-- ⚠️ 사람이 Supabase SQL Editor 에 붙여넣어 적용한다. 서울 적재 전에 반드시 먼저. 적용 후
--    `NOTIFY pgrst, 'reload schema';` 를 따로 실행한다(DEPLOY_AND_ENV §1-1).

-- ── 1. 지역 컬럼 ─────────────────────────────────────────────────────────────────────────
ALTER TABLE public.facilities
    ADD COLUMN IF NOT EXISTS region TEXT NOT NULL DEFAULT 'gyeongju';

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conrelid = 'public.facilities'::regclass
           AND conname = 'facilities_region_known'
    ) THEN
        ALTER TABLE public.facilities
            ADD CONSTRAINT facilities_region_known CHECK (region IN ('gyeongju', 'seoul'));
    END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS idx_facilities_region_active
    ON public.facilities (region, is_active);

COMMENT ON COLUMN public.facilities.region IS
    '서비스 지역(20261101090000). gyeongju = 공개 서비스, seoul = 내부 테스트베드(개발자 전용 — 브라우저 역할에는 '
    'RESTRICTIVE 정책 facilities_public_region_only 가 경주 행만 돌려준다). 한 번 정하면 바뀌지 않는다(freeze 트리거).';

-- ── 2. 서울 좌표 상자 ↔ 지역 CHECK ─────────────────────────────────────────────────────────
-- 서울 상자 안의 시설은 서울이어야 하고, 서울 시설은 서울 상자 안에 있어야 한다. 경주 적재기가 실수로 서울 좌표를
-- 경주로 넣거나, 서울 적재기가 좌표가 틀린 행을 넣는 일을 DB 가 막는다.
-- NOT VALID 로 붙인 뒤 VALIDATE 한다. 위반 행이 남아 있으면 반쯤 걸린 제약을 남기지 않고 **예외로 멈춘다** —
-- VALIDATE 못 한 제약을 그대로 두면 경주 야간 upsert 가 나중에 엉뚱하게 실패한다.
DO $$
DECLARE
    v_violators INTEGER;
BEGIN
    SELECT count(*) INTO v_violators
      FROM public.facilities AS f
     WHERE (f.region <> 'seoul'
            AND f.latitude BETWEEN 37.41 AND 37.72
            AND f.longitude BETWEEN 126.76 AND 127.19)
        OR (f.region = 'seoul'
            AND NOT (f.latitude BETWEEN 37.41 AND 37.72
                     AND f.longitude BETWEEN 126.76 AND 127.19));
    IF v_violators > 0 THEN
        RAISE EXCEPTION 'facilities_seoul_bbox_violation: % row(s) break the Seoul bbox/region rule — fix or hide them first (HANDOVER pre-check)', v_violators
            USING ERRCODE = '23514';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conrelid = 'public.facilities'::regclass
           AND conname = 'facilities_seoul_coords_need_seoul_region'
    ) THEN
        ALTER TABLE public.facilities
            ADD CONSTRAINT facilities_seoul_coords_need_seoul_region CHECK (
                region = 'seoul'
                OR NOT (latitude BETWEEN 37.41 AND 37.72 AND longitude BETWEEN 126.76 AND 127.19)
            ) NOT VALID;
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conrelid = 'public.facilities'::regclass
           AND conname = 'facilities_seoul_region_needs_seoul_coords'
    ) THEN
        ALTER TABLE public.facilities
            ADD CONSTRAINT facilities_seoul_region_needs_seoul_coords CHECK (
                region <> 'seoul'
                OR (latitude BETWEEN 37.41 AND 37.72 AND longitude BETWEEN 126.76 AND 127.19)
            ) NOT VALID;
    END IF;

    ALTER TABLE public.facilities VALIDATE CONSTRAINT facilities_seoul_coords_need_seoul_region;
    ALTER TABLE public.facilities VALIDATE CONSTRAINT facilities_seoul_region_needs_seoul_coords;
END;
$$;

-- ── 3. 브라우저 역할은 경주 행만 — RESTRICTIVE 정책 + 허용 정책 다시 쓰기 ──────────────────────────
ALTER TABLE public.facilities ENABLE ROW LEVEL SECURITY;

-- 핵심. 제한 정책은 모든 허용 정책과 AND 로 묶인다. 이 이름은 이전 마이그레이션 어디에도 없다.
DROP POLICY IF EXISTS facilities_public_region_only ON public.facilities;
CREATE POLICY facilities_public_region_only ON public.facilities
    AS RESTRICTIVE
    FOR ALL
    TO anon, authenticated
    USING (region = 'gyeongju')
    WITH CHECK (region = 'gyeongju');

-- 두 겹: 허용 정책에도 같은 조건(제한 정책이 사라져도 지금 정책만으로 서울이 닫힌다).
DROP POLICY IF EXISTS select_facilities ON public.facilities;
CREATE POLICY select_facilities ON public.facilities FOR SELECT TO authenticated
    USING (region = 'gyeongju');

DROP POLICY IF EXISTS anon_select_facilities ON public.facilities;
CREATE POLICY anon_select_facilities ON public.facilities FOR SELECT TO anon
    USING (region = 'gyeongju');

DROP POLICY IF EXISTS admin_all_facilities ON public.facilities;
CREATE POLICY admin_all_facilities ON public.facilities FOR ALL TO authenticated
    USING (region = 'gyeongju' AND public.is_admin_or_dev())
    WITH CHECK (region = 'gyeongju' AND public.is_admin_or_dev());

-- ── 4. 자식 표 — 경주가 아닌 시설을 가리키는 행을 막는다 ─────────────────────────────────────────
-- SECURITY DEFINER: 호출자(authenticated)는 RLS 때문에 서울 행을 못 보므로, 함수 소유자 권한으로 region 을 읽는다.
-- facility_id 가 NULL 이거나(사업자 인증 요청은 NULL 허용) 시설이 없으면(FK 가 따로 막는다) 통과시킨다.
CREATE OR REPLACE FUNCTION public.reject_non_public_region_facility()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_region TEXT;
BEGIN
    IF NEW.facility_id IS NULL THEN
        RETURN NEW;
    END IF;
    SELECT f.region INTO v_region FROM public.facilities AS f WHERE f.id = NEW.facility_id;
    IF v_region IS NOT NULL AND v_region <> 'gyeongju' THEN
        RAISE EXCEPTION 'facility_region_not_public' USING ERRCODE = 'P0001';
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.reject_non_public_region_facility() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_congestion_logs_public_region ON public.congestion_logs;
CREATE TRIGGER trg_congestion_logs_public_region
    BEFORE INSERT OR UPDATE OF facility_id ON public.congestion_logs
    FOR EACH ROW EXECUTE FUNCTION public.reject_non_public_region_facility();

DROP TRIGGER IF EXISTS trg_facility_source_refs_public_region ON public.facility_source_refs;
CREATE TRIGGER trg_facility_source_refs_public_region
    BEFORE INSERT OR UPDATE OF facility_id ON public.facility_source_refs
    FOR EACH ROW EXECUTE FUNCTION public.reject_non_public_region_facility();

DROP TRIGGER IF EXISTS trg_merchant_timesales_public_region ON public.merchant_timesales;
CREATE TRIGGER trg_merchant_timesales_public_region
    BEFORE INSERT OR UPDATE OF facility_id ON public.merchant_timesales
    FOR EACH ROW EXECUTE FUNCTION public.reject_non_public_region_facility();

DROP TRIGGER IF EXISTS trg_facility_owners_public_region ON public.facility_owners;
CREATE TRIGGER trg_facility_owners_public_region
    BEFORE INSERT OR UPDATE OF facility_id ON public.facility_owners
    FOR EACH ROW EXECUTE FUNCTION public.reject_non_public_region_facility();

DROP TRIGGER IF EXISTS trg_facility_availability_reports_public_region ON public.facility_availability_reports;
CREATE TRIGGER trg_facility_availability_reports_public_region
    BEFORE INSERT OR UPDATE OF facility_id ON public.facility_availability_reports
    FOR EACH ROW EXECUTE FUNCTION public.reject_non_public_region_facility();

-- bvr_insert_own 정책은 로그인 사용자가 아무 facility_id 로나 요청을 넣게 둔다 — 서울 시설 id 는 여기서 막는다.
DROP TRIGGER IF EXISTS trg_business_verification_requests_public_region ON public.business_verification_requests;
CREATE TRIGGER trg_business_verification_requests_public_region
    BEFORE INSERT OR UPDATE OF facility_id ON public.business_verification_requests
    FOR EACH ROW EXECUTE FUNCTION public.reject_non_public_region_facility();

-- ── 5. 방문 확인 투영 — 경주 시설만 공개 혼잡 기록으로 옮긴다 ─────────────────────────────────────
-- 20261031130000_guest_crowd_answer_shadow.sql §5 본문 그대로 + facilities 조인의 `AND f.region = 'gyeongju'` 한 줄.
-- 서울 시설이면 target_facility_id 가 NULL 이 되어 아무것도 넣지 않고 돌아간다(답은 방문 결과 행에 남는다).
-- 트리거는 같은 함수를 가리키므로 다시 만들지 않는다.
CREATE OR REPLACE FUNCTION public.project_outcome_congestion_log()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    target_facility_id UUID;
    target_capacity INTEGER;
    normalized_level DOUBLE PRECISION;
    is_guest_answer BOOLEAN;
BEGIN
    -- rated 멱등 재요청이나 다른 필드 갱신으로 동일 관측을 중복 적재하지 않는다.
    IF NEW.observed_congestion IS NULL
       OR (TG_OP = 'UPDATE' AND OLD.observed_congestion IS NOT NULL) THEN
        RETURN NEW;
    END IF;

    -- 게스트 그림자 답은 방문 결과 행에만 남는다 — 지도·추천·corroborated 판정에 들어가지 않는다.
    IF NEW.observed_answer_mode = 'guest_shadow' THEN
        RETURN NEW;
    END IF;
    is_guest_answer := NEW.observed_answer_mode = 'guest_live';

    normalized_level := CASE NEW.observed_congestion
        WHEN 'quiet' THEN 0.2
        WHEN 'normal' THEN 0.5
        WHEN 'busy' THEN 0.8
        ELSE NULL
    END;
    IF normalized_level IS NULL THEN
        RETURN NEW;
    END IF;

    SELECT r.recommended_facility_id, f.capacity
      INTO target_facility_id, target_capacity
      FROM public.recommendations AS r
      JOIN public.facilities AS f ON f.id = r.recommended_facility_id
                                 AND f.region = 'gyeongju'
     WHERE r.id = NEW.recommendation_id;

    IF target_facility_id IS NULL THEN
        RETURN NEW;
    END IF;

    INSERT INTO public.congestion_logs (
        facility_id, timestamp, current_count, congestion_level,
        source, evidence_tier, reporter_user_id, origin_outcome_id,
        reporter_is_guest, reporter_network_hash
    ) VALUES (
        target_facility_id,
        COALESCE(NEW.observed_at, NEW.updated_at, timezone('utc', now())),
        round(COALESCE(target_capacity, 0) * normalized_level),
        normalized_level,
        'user_report',
        'single_report',
        NEW.user_id,
        NEW.recommendation_id,
        COALESCE(is_guest_answer, false),
        CASE WHEN is_guest_answer THEN NEW.observed_network_hash END
    ) ON CONFLICT (origin_outcome_id) WHERE origin_outcome_id IS NOT NULL DO NOTHING;

    -- congestion_logs 의 correlate_congestion_report_evidence 트리거가 교차검증(corroborated 승격)을 맡는다.
    RETURN NEW;
END;
$$;

-- ── 6. 지역은 바뀌지 않는다 ───────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.freeze_facility_region()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF OLD.region IS DISTINCT FROM NEW.region THEN
        RAISE EXCEPTION 'facility_region_immutable' USING ERRCODE = 'P0001';
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.freeze_facility_region() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_facilities_freeze_region ON public.facilities;
CREATE TRIGGER trg_facilities_freeze_region
    BEFORE UPDATE OF region ON public.facilities
    FOR EACH ROW EXECUTE FUNCTION public.freeze_facility_region();

-- ── 7. 추천 이력 — 남의 서울 추천 행은 어떤 브라우저 역할에도 보이지 않는다 ──────────────────────────
-- select_recommendations · select_feedback(20260827140000)은 `user_id = auth.uid() OR is_admin_or_dev()` 라 관제
-- 계정이 개발자의 서울 추천 행(스냅샷의 시설 이름 · breakdown 의 구역 이름)을 브라우저에서 바로 읽는다.
-- 제한 정책은 허용 정책과 AND 로 묶인다 — 본인 행이거나, 다음을 모두 만족할 때만 남는다:
--   · 스냅샷에 지역 표시가 없다(API 는 경주가 아닌 추천에만 recommendation_snapshot.region 을 적는다) —
--     서울 시설이 지워져 id 가 NULL 이 돼도 스냅샷의 이름은 이 조건이 막는다.
--   · 가리키는 시설이 호출자에게 보인다(EXISTS 는 호출자의 facilities RLS 로 돈다 → 서울 시설은 안 보인다).
-- 경주 행은 표시가 없고 시설이 보이거나(또는 지워져 NULL) — 관제 숫자는 그대로다.
-- 피드백은 자기 추천 행이 호출자에게 보일 때만(recommendations RLS 를 그대로 따른다).
ALTER TABLE public.recommendations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS recommendations_public_region_only ON public.recommendations;
CREATE POLICY recommendations_public_region_only ON public.recommendations
    AS RESTRICTIVE
    FOR SELECT
    TO anon, authenticated
    USING (
        user_id = auth.uid()
        OR (
            (recommendation_snapshot ->> 'region') IS NULL
            AND (recommended_facility_id IS NULL
                 OR EXISTS (SELECT 1 FROM public.facilities AS f WHERE f.id = recommendations.recommended_facility_id))
            AND (original_facility_id IS NULL
                 OR EXISTS (SELECT 1 FROM public.facilities AS f WHERE f.id = recommendations.original_facility_id))
        )
    );

ALTER TABLE public.user_feedback ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS user_feedback_public_region_only ON public.user_feedback;
CREATE POLICY user_feedback_public_region_only ON public.user_feedback
    AS RESTRICTIVE
    FOR SELECT
    TO anon, authenticated
    USING (
        user_id = auth.uid()
        OR EXISTS (SELECT 1 FROM public.recommendations AS r WHERE r.id = user_feedback.recommendation_id)
    );

-- ── 8. 격리 상태 점검 — 장치가 전부 살아 있을 때만 1 ─────────────────────────────────────────────
-- 상수를 돌려주지 않고 카탈로그를 직접 본다. 누가 옛 마이그레이션을 다시 돌리거나 트리거를 끄거나 투영 함수를
-- 옛 본문으로 덮으면 0 이 된다. region-guard 워크플로가 30분마다 읽고, 0 이면 봉쇄(§9)를 부르고 서울 행을 비활성화한다.
--   · facilities RLS 켜짐
--   · facilities_public_region_only 가 RESTRICTIVE 이고 anon·authenticated 를 덮으며 USING·WITH CHECK 둘 다 지역 조건
--   · 자식 트리거 6개 + freeze 트리거가 있고 꺼져 있지 않음(tgenabled <> 'D'), 올바른 함수를 가리킴
--   · recommendations · user_feedback 의 제한 정책(§7)이 RESTRICTIVE 로 있고 두 표의 RLS 가 켜짐
--   · 방문 확인 투영 본문에 경주 조건이 있음
CREATE OR REPLACE FUNCTION public.region_isolation_status()
RETURNS INTEGER
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
    v_facilities REGCLASS := to_regclass('public.facilities');
    v_guard_fn REGPROCEDURE := to_regprocedure('public.reject_non_public_region_facility()');
    v_freeze_fn REGPROCEDURE := to_regprocedure('public.freeze_facility_region()');
    v_projection_fn REGPROCEDURE := to_regprocedure('public.project_outcome_congestion_log()');
    v_ok BOOLEAN;
    v_child_triggers INTEGER;
BEGIN
    IF v_facilities IS NULL OR v_guard_fn IS NULL OR v_freeze_fn IS NULL OR v_projection_fn IS NULL THEN
        RETURN 0;
    END IF;

    SELECT c.relrowsecurity INTO v_ok FROM pg_class AS c WHERE c.oid = v_facilities;
    IF NOT COALESCE(v_ok, false) THEN
        RETURN 0;
    END IF;

    SELECT EXISTS (
        SELECT 1
          FROM pg_policy AS p
         WHERE p.polrelid = v_facilities
           AND p.polname = 'facilities_public_region_only'
           AND NOT p.polpermissive
           AND p.polcmd = '*'
           AND (SELECT array_agg(r.rolname::TEXT) FROM pg_roles AS r WHERE r.oid = ANY (p.polroles))
               @> ARRAY['anon', 'authenticated']
           AND pg_get_expr(p.polqual, p.polrelid) LIKE '%region = ''gyeongju''%'
           AND pg_get_expr(p.polwithcheck, p.polrelid) LIKE '%region = ''gyeongju''%'
    ) INTO v_ok;
    IF NOT v_ok THEN
        RETURN 0;
    END IF;

    SELECT count(*) INTO v_child_triggers
      FROM pg_trigger AS t
     WHERE NOT t.tgisinternal
       AND t.tgenabled <> 'D'
       AND t.tgfoid = v_guard_fn::OID
       AND (t.tgrelid, t.tgname) IN (
           (to_regclass('public.congestion_logs')::OID, 'trg_congestion_logs_public_region'::NAME),
           (to_regclass('public.facility_source_refs')::OID, 'trg_facility_source_refs_public_region'::NAME),
           (to_regclass('public.merchant_timesales')::OID, 'trg_merchant_timesales_public_region'::NAME),
           (to_regclass('public.facility_owners')::OID, 'trg_facility_owners_public_region'::NAME),
           (to_regclass('public.facility_availability_reports')::OID, 'trg_facility_availability_reports_public_region'::NAME),
           (to_regclass('public.business_verification_requests')::OID, 'trg_business_verification_requests_public_region'::NAME)
       );
    IF v_child_triggers <> 6 THEN
        RETURN 0;
    END IF;

    SELECT EXISTS (
        SELECT 1
          FROM pg_trigger AS t
         WHERE t.tgrelid = v_facilities
           AND t.tgname = 'trg_facilities_freeze_region'
           AND NOT t.tgisinternal
           AND t.tgenabled <> 'D'
           AND t.tgfoid = v_freeze_fn::OID
    ) INTO v_ok;
    IF NOT v_ok THEN
        RETURN 0;
    END IF;

    -- 추천 이력 제한 정책 두 개(§7) — RESTRICTIVE · SELECT · anon·authenticated · 본인 조건과 시설/추천 가시성 조건.
    SELECT count(*) = 2 INTO v_ok
      FROM pg_policy AS p
     WHERE NOT p.polpermissive
       AND p.polcmd = 'r'
       AND (SELECT array_agg(r.rolname::TEXT) FROM pg_roles AS r WHERE r.oid = ANY (p.polroles))
           @> ARRAY['anon', 'authenticated']
       AND (
           (p.polrelid = to_regclass('public.recommendations')
            AND p.polname = 'recommendations_public_region_only'
            AND pg_get_expr(p.polqual, p.polrelid) LIKE '%auth.uid()%'
            AND pg_get_expr(p.polqual, p.polrelid) LIKE '%''region''%'
            AND pg_get_expr(p.polqual, p.polrelid) LIKE '%facilities%')
        OR (p.polrelid = to_regclass('public.user_feedback')
            AND p.polname = 'user_feedback_public_region_only'
            AND pg_get_expr(p.polqual, p.polrelid) LIKE '%auth.uid()%'
            AND pg_get_expr(p.polqual, p.polrelid) LIKE '%recommendations%')
       );
    IF NOT COALESCE(v_ok, false) THEN
        RETURN 0;
    END IF;
    SELECT bool_and(c.relrowsecurity) AND count(*) = 2 INTO v_ok
      FROM pg_class AS c
     WHERE c.oid IN (to_regclass('public.recommendations'), to_regclass('public.user_feedback'));
    IF NOT COALESCE(v_ok, false) THEN
        RETURN 0;
    END IF;

    SELECT position('f.region = ''gyeongju''' IN p.prosrc) > 0 INTO v_ok
      FROM pg_proc AS p
     WHERE p.oid = v_projection_fn;
    IF NOT COALESCE(v_ok, false) THEN
        RETURN 0;
    END IF;

    RETURN 1;
END;
$$;
REVOKE ALL ON FUNCTION public.region_isolation_status() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.region_isolation_status() TO service_role;

-- ── 9. 봉쇄 — region-guard 가 DB 쪽 깨짐을 찾았을 때 부른다(service_role 전용) ─────────────────────────
-- 서울 행을 is_active=false 로 내려도 행은 facilities 에 남는다. 브라우저 경로(anon 탐침 · 관제 시설 목록)는
-- is_active 로 거르지 않으므로 비활성화만으로는 노출이 멈추지 않는다. 브라우저에서 서울을 가리는 장치는
-- RESTRICTIVE 정책뿐이라, 감시가 그것을 이 파일과 **같은 정의**로 되살린다(테스트가 두 정의가 같은지 잠근다).
-- 트리거·투영 함수 같은 쓰기 쪽 장치는 되살리지 않는다 — 상태가 1 로 돌아오지 않으면 감시가 계속 실패로 알린다.
-- 돌려주는 값: 봉쇄 뒤의 region_isolation_status().
CREATE OR REPLACE FUNCTION public.region_guard_contain()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
    ALTER TABLE public.facilities ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS facilities_public_region_only ON public.facilities;
    CREATE POLICY facilities_public_region_only ON public.facilities
        AS RESTRICTIVE
        FOR ALL
        TO anon, authenticated
        USING (region = 'gyeongju')
        WITH CHECK (region = 'gyeongju');

    ALTER TABLE public.recommendations ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS recommendations_public_region_only ON public.recommendations;
    CREATE POLICY recommendations_public_region_only ON public.recommendations
        AS RESTRICTIVE
        FOR SELECT
        TO anon, authenticated
        USING (
            user_id = auth.uid()
            OR (
                (recommendation_snapshot ->> 'region') IS NULL
                AND (recommended_facility_id IS NULL
                     OR EXISTS (SELECT 1 FROM public.facilities AS f WHERE f.id = recommendations.recommended_facility_id))
                AND (original_facility_id IS NULL
                     OR EXISTS (SELECT 1 FROM public.facilities AS f WHERE f.id = recommendations.original_facility_id))
            )
        );

    ALTER TABLE public.user_feedback ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS user_feedback_public_region_only ON public.user_feedback;
    CREATE POLICY user_feedback_public_region_only ON public.user_feedback
        AS RESTRICTIVE
        FOR SELECT
        TO anon, authenticated
        USING (
            user_id = auth.uid()
            OR EXISTS (SELECT 1 FROM public.recommendations AS r WHERE r.id = user_feedback.recommendation_id)
        );

    RETURN public.region_isolation_status();
END;
$$;
REVOKE ALL ON FUNCTION public.region_guard_contain() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.region_guard_contain() TO service_role;

-- ── 10. 끝까지 격리됐는지 확인 — 아니면 예외로 멈춘다(반쯤 적용된 상태로 서울 적재가 시작되지 않게) ─────────
DO $$
BEGIN
    IF public.region_isolation_status() <> 1 THEN
        RAISE EXCEPTION 'region isolation incomplete';
    END IF;
END;
$$;

-- 적용 후 SQL Editor 에서 `NOTIFY pgrst, 'reload schema';` 를 따로 실행한다(DEPLOY_AND_ENV §1-1).

-- ============================= migrations/20261101091000_zone_population_baseline.sql =============================
-- 구역 '평소와 비교' 기준선 — 화면 문구 전용(docs/SEOUL_TESTBED_PLAN.md §6 S3).
--
-- 추천 순위는 **절대 혼잡 단계**(서울시 4등급 → 0~1)로 정한다. 이 함수는 순위에 들어가지 않고, 내부 서울 화면의
-- '평소보다 붐빔 · 평소 수준 · 평소보다 한산' 한 줄만 만든다(엔진 score 는 읽지 않는다).
--
-- 기준선 = 같은 구역 · 같은 KST 시(hour) · 같은 요일 구분(평일 / 주말)의 지난 p_days 일 인구 중간값 분포.
--   · 인구 = 서울시 실시간 인구 구간의 가운데 (population_min + population_max) / 2.
--   · 먼저 겹친 관측을 하나로 합친다 — DISTINCT ON (zone_id, observed_at). 서울시 PPLTN_TIME 은 10분 버킷 여러 개에
--     같은 값으로 반복되고, 홍대는 10분마다 · 나머지는 30분마다 모은다. 합치지 않으면 자주 모은 구역·시각이
--     기준선을 끌고 간다. 같은 관측이 여러 번이면 가장 늦게 받은(fetched_at) 행을 쓴다.
--   · 서울시가 실측 대신 대체값을 넣은 관측(quality.replaced = true)과 인구 구간이 빈 관측은 뺀다.
--   · p_at 에서 1시간 안쪽의 관측은 뺀다 — '지금'이 자기 기준선에 섞이지 않게.
--   · samples = 합친 뒤의 서로 다른 관측 수. 표본이 몇 개면 문구를 띄울지는 API 가 정한다.
--   · 표본이 0인 구역은 행이 없다.
--
-- 권한: service_role 전용(서울은 내부 전용 — §7 A1). SECURITY INVOKER 라 호출자의 RLS 를 그대로 따른다
--   (zone_crowd_snapshots 는 service_role 정책만 있다).
-- 의존: 20261031120000_crowd_zones.sql(zone_crowd_snapshots).
-- 멱등: CREATE OR REPLACE. 적용 후 `NOTIFY pgrst, 'reload schema';` 를 따로 실행한다(DEPLOY_AND_ENV §1-1).

CREATE OR REPLACE FUNCTION public.zone_population_baseline(
    p_zone_ids TEXT[],
    p_at TIMESTAMPTZ,
    p_days INTEGER DEFAULT 28
)
RETURNS TABLE (
    zone_id TEXT,
    samples INTEGER,
    p25 DOUBLE PRECISION,
    p50 DOUBLE PRECISION,
    p75 DOUBLE PRECISION
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
    WITH target AS (
        SELECT (p_at AT TIME ZONE 'Asia/Seoul') AS local_at,
               LEAST(GREATEST(COALESCE(p_days, 28), 1), 90) AS days
    ),
    deduped AS (
        SELECT DISTINCT ON (s.zone_id, s.observed_at)
               s.zone_id AS zone_id,
               s.observed_at AS observed_at,
               (s.population_min::DOUBLE PRECISION + s.population_max::DOUBLE PRECISION) / 2 AS population_mid
          FROM public.zone_crowd_snapshots AS s, target AS t
         WHERE s.zone_id = ANY (p_zone_ids)
           AND s.observed_at >= p_at - make_interval(days => t.days)
           AND s.observed_at < p_at - interval '1 hour'
           AND s.population_min IS NOT NULL
           AND s.population_max IS NOT NULL
           AND (s.quality ->> 'replaced') IS DISTINCT FROM 'true'
         ORDER BY s.zone_id, s.observed_at, s.fetched_at DESC, s.id
    ),
    matched AS (
        SELECT d.zone_id AS zone_id, d.population_mid AS population_mid
          FROM deduped AS d, target AS t
         WHERE extract(hour FROM (d.observed_at AT TIME ZONE 'Asia/Seoul')) = extract(hour FROM t.local_at)
           AND (extract(isodow FROM (d.observed_at AT TIME ZONE 'Asia/Seoul')) IN (6, 7))
               = (extract(isodow FROM t.local_at) IN (6, 7))
    )
    SELECT m.zone_id,
           count(*)::INTEGER,
           percentile_cont(0.25) WITHIN GROUP (ORDER BY m.population_mid),
           percentile_cont(0.50) WITHIN GROUP (ORDER BY m.population_mid),
           percentile_cont(0.75) WITHIN GROUP (ORDER BY m.population_mid)
      FROM matched AS m
     GROUP BY m.zone_id
     ORDER BY m.zone_id;
$$;

REVOKE ALL ON FUNCTION public.zone_population_baseline(TEXT[], TIMESTAMPTZ, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.zone_population_baseline(TEXT[], TIMESTAMPTZ, INTEGER) TO service_role;

COMMENT ON FUNCTION public.zone_population_baseline(TEXT[], TIMESTAMPTZ, INTEGER) IS
    '구역 인구의 평소 분포(같은 KST 시 · 평일/주말, 관측 중복 제거) — 화면의 ''평소와 비교'' 문구 전용, 추천 순위에 쓰지 않는다. service_role 전용.';

-- ============================= migrations/20261112090000_action_logs.sql =============================
-- 사용자 행동 기록(action_logs) — 화면 방문·누름·입력·검색·음성·지도 조작 등 웹의 모든 동작을 행 단위로 남긴다.
--
-- 왜(2026-11-12): 부처 조사 뒤 공모전 재심사가 예정돼 있다. 심사위원이 서비스를 실제로 썼는지(언제 · 어느 기기로 ·
--   어느 계정으로 · 무엇을 눌렀는지)를 나중에 행으로 보여 줄 수 있어야 한다. usage_events(20261023090000)는 계정과
--   잇지 않고 추천 카드 이벤트 몇 개만 남겨 이 질문에 답하지 못한다.
--   결정(사용자, 11-12): 모든 방문을 남긴다 · 로그인 상태면 계정과 잇는다 · 원본 IP 를 남기고 1년 보관한다 ·
--   입력 내용은 검색·음성 문장만(브라우저가 가린 뒤) 남긴다.
--
-- 쓰기: 브라우저(apps/web/lib/actionLog.ts)가 공개 anon 키로 직접 INSERT 한다 — usage_events 와 같은 길.
--   · 브라우저가 정하는 칼럼은 9개뿐이다(occurred_at · device_id · session_id · seq · event · page · host · locale · props).
--     칼럼 GRANT 라 다른 칼럼을 보내면 그 INSERT 는 권한 오류로 거절된다.
--   · 나머지(received_at · user_id · is_anonymous · account_role · ip · ip_chain · user_agent)는 BEFORE INSERT 트리거가
--     보낸 값을 무시하고 서버에서 찍는다 — 수신 시각은 now(), 계정은 JWT(auth.uid · is_anonymous 클레임)와
--     public.users.role, IP·UA 는 PostgREST 가 넘기는 요청 헤더. 헤더가 없거나 깨져도 기록은 남긴다(그 칸만 NULL).
--   · 이벤트 이름은 아래 CHECK 목록뿐(lib/actionLog.ts 의 ACTION_LOG_EVENTS 와 같은 순서 — 하나를 더하면 둘 다 고친다).
-- 읽기: 브라우저 역할(anon·authenticated)에는 SELECT 가 없다. service_role(SQL Editor·API)과, users.role = 'developer'
--   만 통과하는 읽기 RPC 둘(action_log_devices · action_log_rows). 심사위원이 관리자 계정을 쓰므로 admin 은 통과하지 않는다.
-- 추가만(위·변조 방지): UPDATE 는 언제나, DELETE 는 365일이 안 된 행이면, TRUNCATE 는 언제나 트리거가 거절한다.
--   service_role 도 SELECT·INSERT 만 갖는다. 테이블 소유자(SQL Editor 의 postgres)는 트리거를 끄거나 표를 지울 수 있다 —
--   이 장치는 앱 역할과 실수로부터 기록을 지키는 것이지 DB 소유자를 막는 것은 아니다.
-- 보관: 1년. 매일 pg_cron 이 365일 지난 행을 지운다(DELETE 가드는 그 행들만 통과시킨다).
-- user_id 에 FK 를 걸지 않는다 — 계정이 지워져도 그 기간의 기록은 남아야 하고, ON DELETE SET NULL 이었다면 UPDATE 가드에
--   막혀 계정 삭제 자체가 실패한다. 이메일은 읽을 때 auth.users 에서 찾는다(지워진 계정이면 NULL).
-- 멱등: 표·인덱스 IF NOT EXISTS, 함수 CREATE OR REPLACE(읽기 RPC 는 DROP IF EXISTS 후 생성), 정책·트리거 DROP IF EXISTS
--   후 생성, cron 은 같은 이름을 먼저 지우고 다시 건다.

-- ── 1. 표 ───────────────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.action_logs (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    -- 브라우저가 쓰는 칼럼
    occurred_at TIMESTAMPTZ,
    device_id TEXT NOT NULL CHECK (char_length(device_id) BETWEEN 8 AND 64),
    session_id TEXT NOT NULL CHECK (char_length(session_id) BETWEEN 8 AND 64),
    seq INTEGER CHECK (seq IS NULL OR seq >= 0),
    event TEXT NOT NULL CHECK (event IN (
        'session_start',
        'page_view',
        'click',
        'input',
        'submit',
        'search',
        'voice',
        'key',
        'swipe',
        'scroll',
        'map',
        'visibility',
        'heartbeat',
        'api',
        'error',
        'auth'
    )),
    page TEXT CHECK (page IS NULL OR char_length(page) <= 200),
    host TEXT CHECK (host IS NULL OR char_length(host) <= 100),
    locale TEXT CHECK (locale IS NULL OR char_length(locale) <= 16),
    props JSONB NOT NULL DEFAULT '{}'::jsonb
        CHECK (jsonb_typeof(props) = 'object' AND pg_column_size(props) <= 4096),
    -- 서버가 찍는 칼럼(트리거가 덮어쓴다)
    user_id UUID,
    is_anonymous BOOLEAN,
    account_role TEXT,
    ip TEXT CHECK (ip IS NULL OR char_length(ip) <= 64),
    ip_chain TEXT CHECK (ip_chain IS NULL OR char_length(ip_chain) <= 300),
    user_agent TEXT CHECK (user_agent IS NULL OR char_length(user_agent) <= 400)
);

-- ── 2. 서버 도장(BEFORE INSERT) — 브라우저가 보낸 서버 칼럼 값은 쓰지 않는다 ─────────────────────────────
-- SECURITY DEFINER: anon·authenticated 는 public.users 를 못 읽는다(RLS). auth.uid()·auth.jwt()·request.headers 는
-- 세션 설정이라 소유자 권한으로 돌아도 호출한 요청의 값이다.
CREATE OR REPLACE FUNCTION public.action_logs_stamp()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_role TEXT;
    v_raw TEXT;
    v_headers JSONB := '{}'::jsonb;
    v_xff TEXT;
BEGIN
    NEW.received_at := now();
    -- supabase-js 묶음 INSERT 는 한 행에 없는 키를 NULL 로 채운다 — props 하나 때문에 묶음 전체를 잃지 않게 한다.
    NEW.props := COALESCE(NEW.props, '{}'::jsonb);

    -- 계정: 로그인(게스트 익명 세션 포함) 상태면 잇는다. 로그인 전 방문은 user_id·is_anonymous·account_role 이 NULL.
    NEW.user_id := v_uid;
    IF v_uid IS NULL THEN
        NEW.is_anonymous := NULL;
        NEW.account_role := NULL;
    ELSE
        NEW.is_anonymous := COALESCE((auth.jwt() ->> 'is_anonymous')::boolean, false);
        SELECT u.role INTO v_role FROM public.users AS u WHERE u.id = v_uid;
        NEW.account_role := v_role;
    END IF;

    -- 요청 헤더: PostgREST 가 소문자 이름의 JSON 문자열로 넘긴다. SQL Editor·cron 에서는 없다. 없거나 깨져도 '{}'.
    BEGIN
        v_raw := current_setting('request.headers', true);
        IF v_raw IS NOT NULL AND btrim(v_raw) <> '' THEN
            v_headers := v_raw::jsonb;
        END IF;
        IF jsonb_typeof(v_headers) IS DISTINCT FROM 'object' THEN
            v_headers := '{}'::jsonb;
        END IF;
    EXCEPTION WHEN OTHERS THEN
        v_headers := '{}'::jsonb;
    END;

    -- ip: cf-connecting-ip → x-real-ip → x-forwarded-for 첫 값(앞뒤 공백 제거) 중 처음 비어 있지 않은 것.
    -- ip_chain: x-forwarded-for 원문 — 배포 뒤 어느 헤더가 실제 손님 IP 를 싣는지 사람이 대조한다(파일 끝 확인 쿼리).
    v_xff := NULLIF(v_headers ->> 'x-forwarded-for', '');
    NEW.ip := left(COALESCE(
        NULLIF(btrim(v_headers ->> 'cf-connecting-ip'), ''),
        NULLIF(btrim(v_headers ->> 'x-real-ip'), ''),
        NULLIF(btrim(split_part(v_xff, ',', 1)), '')
    ), 64);
    NEW.ip_chain := left(v_xff, 300);
    NEW.user_agent := left(NULLIF(btrim(v_headers ->> 'user-agent'), ''), 400);

    -- 남용 방지: anon 키는 번들에 공개돼 있고, 이 표는 1년 동안 지울 수 없다. 같은 IP 에서 1분에 600줄을 넘으면
    -- 조용히 버린다(탭 하나는 1분에 많아야 수십 줄 — 심사장처럼 IP 를 함께 써도 닿기 어렵다). 묶음 크기 상한은
    -- 아래 action_logs_batch_cap. IP 를 꾸밀 수 있는 헤더라면 이 문턱도 우회된다 — 배포 뒤 헤더 확인(파일 끝).
    IF NEW.ip IS NOT NULL AND (
        SELECT count(*) FROM public.action_logs AS l
         WHERE l.ip = NEW.ip AND l.received_at > now() - interval '1 minute'
    ) >= 600 THEN
        RETURN NULL;
    END IF;
    RETURN NEW;
END;
$$;
-- 트리거 함수는 직접 부를 수 없고, 트리거 발화는 EXECUTE 권한을 보지 않는다 — 호출 권한은 아무에게도 주지 않는다.
REVOKE ALL ON FUNCTION public.action_logs_stamp() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS action_logs_stamp ON public.action_logs;
CREATE TRIGGER action_logs_stamp
    BEFORE INSERT ON public.action_logs
    FOR EACH ROW EXECUTE FUNCTION public.action_logs_stamp();

-- 요청 하나에 50줄까지(웹 묶음 상한과 같다 — lib/actionLog.ts ACTION_LOG_LIMITS.batchRows). 넘으면 묶음 전체 거절.
CREATE OR REPLACE FUNCTION public.action_logs_batch_cap()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
    -- 브라우저 경유 두 역할에만 건다(SQL Editor·service_role 의 정리·이관은 막지 않는다).
    IF current_user IN ('anon', 'authenticated') AND (SELECT count(*) FROM new_rows) > 50 THEN
        RAISE EXCEPTION 'action_logs_batch_too_large' USING ERRCODE = '22023';
    END IF;
    RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.action_logs_batch_cap() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS action_logs_batch_cap ON public.action_logs;
CREATE TRIGGER action_logs_batch_cap
    AFTER INSERT ON public.action_logs
    REFERENCING NEW TABLE AS new_rows
    FOR EACH STATEMENT EXECUTE FUNCTION public.action_logs_batch_cap();

-- ── 3. 추가만 — UPDATE 언제나 · 365일 안 DELETE · TRUNCATE 거절 ─────────────────────────────────────────
-- SECURITY INVOKER(기본값): OLD 와 now() 만 본다.
CREATE OR REPLACE FUNCTION public.action_logs_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF OLD.received_at > now() - interval '365 days' THEN
            RAISE EXCEPTION 'action_logs_retained_365_days' USING ERRCODE = '42501',
                HINT = '365일이 지난 행만 지울 수 있다(보관 cron nextspot-action-logs-retention).';
        END IF;
        RETURN OLD;
    END IF;
    RAISE EXCEPTION 'action_logs_append_only' USING ERRCODE = '42501',
        DETAIL = format('%s is not allowed on public.action_logs', TG_OP);
END;
$$;
REVOKE ALL ON FUNCTION public.action_logs_guard() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS action_logs_no_update ON public.action_logs;
CREATE TRIGGER action_logs_no_update
    BEFORE UPDATE ON public.action_logs
    FOR EACH ROW EXECUTE FUNCTION public.action_logs_guard();

DROP TRIGGER IF EXISTS action_logs_no_recent_delete ON public.action_logs;
CREATE TRIGGER action_logs_no_recent_delete
    BEFORE DELETE ON public.action_logs
    FOR EACH ROW EXECUTE FUNCTION public.action_logs_guard();

DROP TRIGGER IF EXISTS action_logs_no_truncate ON public.action_logs;
CREATE TRIGGER action_logs_no_truncate
    BEFORE TRUNCATE ON public.action_logs
    FOR EACH STATEMENT EXECUTE FUNCTION public.action_logs_guard();

-- ── 4. RLS · 권한 ────────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.action_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS action_logs_insert_any ON public.action_logs;
CREATE POLICY action_logs_insert_any ON public.action_logs
    FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS action_logs_service_select ON public.action_logs;
CREATE POLICY action_logs_service_select ON public.action_logs
    FOR SELECT TO service_role USING (true);
DROP POLICY IF EXISTS action_logs_service_insert ON public.action_logs;
CREATE POLICY action_logs_service_insert ON public.action_logs
    FOR INSERT TO service_role WITH CHECK (true);

-- 2026-10-30부터 새 public 표는 Data API 권한을 자동으로 받지 않지만, 옛 기본 권한(ALL — UPDATE·DELETE·TRUNCATE 포함)이
-- 남은 DB 에서도 같은 결과가 되도록 service_role 까지 먼저 회수하고 필요한 것만 준다.
-- 브라우저: 고른 9칼럼 INSERT 만(읽기 없음 — supabase-js insert 는 return=minimal 이라 SELECT 가 필요 없다).
REVOKE ALL ON TABLE public.action_logs FROM anon, authenticated;
REVOKE ALL ON TABLE public.action_logs FROM PUBLIC, service_role;
GRANT INSERT (occurred_at, device_id, session_id, seq, event, page, host, locale, props)
    ON TABLE public.action_logs TO anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.action_logs TO service_role;

-- id 는 IDENTITY 라 INSERT 에 시퀀스 권한이 필요 없다(Postgres 가 권한 검사 없이 nextval 한다 — usage_events 도 같다).
-- 옛 기본 권한이 시퀀스에 준 것이 있으면 회수한다(setval 로 번호를 되돌리지 못하게).
DO $$
BEGIN
    EXECUTE format('REVOKE ALL ON SEQUENCE %s FROM anon, authenticated',
                   pg_get_serial_sequence('public.action_logs', 'id'));
END;
$$;

-- ── 5. 인덱스 ────────────────────────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_action_logs_received_at
    ON public.action_logs (received_at DESC);
CREATE INDEX IF NOT EXISTS idx_action_logs_device_received_at
    ON public.action_logs (device_id, received_at);
CREATE INDEX IF NOT EXISTS idx_action_logs_user_received_at
    ON public.action_logs (user_id, received_at)
    WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_action_logs_event_received_at
    ON public.action_logs (event, received_at DESC);
-- 브라우저 전송은 '적어도 한 번'이다(재시도·탭 복제). 같은 (session_id, seq) 가 두 번 오면 409 — 웹은 그 줄만 버린다
-- (lib/actionLog.ts 의 묶음 반 나누기). 기록이 두 번 세지지 않게 한다.
CREATE INDEX IF NOT EXISTS idx_action_logs_ip_received_at
    ON public.action_logs (ip, received_at)
    WHERE ip IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_action_logs_session_seq
    ON public.action_logs (session_id, seq)
    WHERE seq IS NOT NULL;

COMMENT ON TABLE public.action_logs IS
    '사용자 행동 기록(20261112090000) — 방문자(심사위원 포함)가 서비스를 실제로 썼는지 행 단위로 확인하는 용도. '
    '저장: 기기·세션 번호(브라우저가 만든 무작위 값), 이벤트·순번·브라우저 시각, 화면 경로·호스트·언어, 작은 속성(props 4 KB 이하 — '
    '입력 내용은 검색·음성 문장만, 브라우저가 가린 뒤), 서버가 찍는 수신 시각 · 로그인 상태일 때 계정(user_id·게스트 여부·역할) · '
    '원본 IP · x-forwarded-for 원문 · User-Agent. '
    '저장 안 함: 비밀번호, 검색·음성 밖의 입력 내용, 인증 토큰·apikey·쿠키 등 나머지 요청 헤더. '
    '추가만 가능(UPDATE · 365일 안 DELETE · TRUNCATE 는 트리거가 거절). 읽기는 service_role 과 developer 전용 RPC. 1년 보관(pg_cron).';
COMMENT ON COLUMN public.action_logs.ip IS
    '서버가 찍는 손님 IP — 요청 헤더 cf-connecting-ip → x-real-ip → x-forwarded-for 첫 값 순서로 처음 있는 값.';
COMMENT ON COLUMN public.action_logs.ip_chain IS
    '서버가 찍는 x-forwarded-for 원문(300자까지) — ip 가 어느 홉에서 왔는지 사람이 대조하는 용도.';

-- ── 6. 1년 보관 — 매일 03:37 KST(18:37 UTC) ──────────────────────────────────────────────────────────
-- 재적용해도 같은 이름 예약이 겹치지 않게 먼저 지운다. cron 은 소유자(postgres)로 돌아 칼럼 권한이 필요 없고,
-- 지우는 행은 모두 365일이 지나 DELETE 가드를 통과한다.
CREATE EXTENSION IF NOT EXISTS pg_cron;
DO $$
DECLARE
    v_job_id BIGINT;
BEGIN
    FOR v_job_id IN
        SELECT jobid FROM cron.job WHERE jobname = 'nextspot-action-logs-retention'
    LOOP
        PERFORM cron.unschedule(v_job_id);
    END LOOP;
END;
$$;

SELECT cron.schedule(
    'nextspot-action-logs-retention',
    '37 18 * * *',
    $command$DELETE FROM public.action_logs WHERE received_at < now() - interval '365 days';$command$
);

-- ── 7. 개발자 전용 읽기 RPC ───────────────────────────────────────────────────────────────────────
-- users.role = 'developer' 만 통과한다(get_auth_user_role — 20250523120001). is_admin_or_dev 를 쓰지 않는다:
-- 심사위원이 admin 계정을 쓰므로 admin 이 자기 기록을 볼 수 있으면 안 된다.
-- 기간은 received_at(서버 시각) 기준 [p_from, p_to). NULL 이면 그쪽 끝을 열어 둔다.

-- 기기별 요약 — 마지막 활동이 최근인 기기부터. limit 1..1000(기본 300).
--   accounts  게스트가 아닌 계정 행의 {user_id, email, role} 중복 없이(role 은 그 행을 찍을 때의 역할)
--   ips       서로 다른 IP 최대 10개(최근에 쓴 것부터)
--   user_agent 가장 최근 값 · landing/referrer 기간 안 첫 session_start 의 page 와 props.referrer
DROP FUNCTION IF EXISTS public.action_log_devices(TIMESTAMPTZ, TIMESTAMPTZ, BOOLEAN, INTEGER);
CREATE OR REPLACE FUNCTION public.action_log_devices(
    p_from TIMESTAMPTZ,
    p_to TIMESTAMPTZ,
    p_accounts_only BOOLEAN DEFAULT false,
    p_limit INTEGER DEFAULT 300
)
RETURNS TABLE (
    device_id TEXT,
    first_at TIMESTAMPTZ,
    last_at TIMESTAMPTZ,
    sessions INTEGER,
    events INTEGER,
    page_views INTEGER,
    clicks INTEGER,
    heartbeats INTEGER,
    accounts JSONB,
    ips TEXT[],
    user_agent TEXT,
    landing TEXT,
    referrer TEXT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
    v_from TIMESTAMPTZ;
    v_to TIMESTAMPTZ;
    v_accounts_only BOOLEAN;
    v_limit INTEGER;
BEGIN
    IF public.get_auth_user_role() IS DISTINCT FROM 'developer' THEN
        RAISE EXCEPTION 'developer_only' USING ERRCODE = '42501';
    END IF;
    v_from := COALESCE(p_from, '-infinity'::timestamptz);
    v_to := COALESCE(p_to, 'infinity'::timestamptz);
    v_accounts_only := COALESCE(p_accounts_only, false);
    v_limit := LEAST(GREATEST(COALESCE(p_limit, 300), 1), 1000);

    RETURN QUERY
    WITH per_device AS (
        SELECT l.device_id AS dev,
               min(l.received_at) AS first_seen,
               max(l.received_at) AS last_seen,
               count(DISTINCT l.session_id)::integer AS n_sessions,
               count(*)::integer AS n_events,
               (count(*) FILTER (WHERE l.event = 'page_view'))::integer AS n_page_views,
               (count(*) FILTER (WHERE l.event = 'click'))::integer AS n_clicks,
               (count(*) FILTER (WHERE l.event = 'heartbeat'))::integer AS n_heartbeats,
               COALESCE(bool_or(l.is_anonymous = false), false) AS has_account
          FROM public.action_logs AS l
         WHERE l.received_at >= v_from AND l.received_at < v_to
         GROUP BY l.device_id
    ),
    picked AS (
        SELECT pd.*
          FROM per_device AS pd
         WHERE NOT v_accounts_only OR pd.has_account
         ORDER BY pd.last_seen DESC, pd.dev
         LIMIT v_limit
    )
    SELECT p.dev,
           p.first_seen,
           p.last_seen,
           p.n_sessions,
           p.n_events,
           p.n_page_views,
           p.n_clicks,
           p.n_heartbeats,
           COALESCE(acc.accounts_json, '[]'::jsonb),
           COALESCE(ipl.ip_list, ARRAY[]::text[]),
           ua.last_ua,
           land.landing_page,
           land.landing_referrer
      FROM picked AS p
      LEFT JOIN LATERAL (
          SELECT jsonb_agg(
                     jsonb_build_object('user_id', a.user_id, 'email', au.email, 'role', a.account_role)
                     ORDER BY a.first_seen, a.user_id
                 ) AS accounts_json
            FROM (
                SELECT l.user_id, l.account_role, min(l.received_at) AS first_seen
                  FROM public.action_logs AS l
                 WHERE l.device_id = p.dev
                   AND l.received_at >= v_from AND l.received_at < v_to
                   AND l.is_anonymous = false
                 GROUP BY l.user_id, l.account_role
            ) AS a
            LEFT JOIN auth.users AS au ON au.id = a.user_id
      ) AS acc ON true
      LEFT JOIN LATERAL (
          SELECT (array_agg(i.ip ORDER BY i.last_used DESC, i.ip))[1:10] AS ip_list
            FROM (
                SELECT l.ip, max(l.received_at) AS last_used
                  FROM public.action_logs AS l
                 WHERE l.device_id = p.dev
                   AND l.received_at >= v_from AND l.received_at < v_to
                   AND l.ip IS NOT NULL
                 GROUP BY l.ip
            ) AS i
      ) AS ipl ON true
      LEFT JOIN LATERAL (
          SELECT l.user_agent AS last_ua
            FROM public.action_logs AS l
           WHERE l.device_id = p.dev
             AND l.received_at >= v_from AND l.received_at < v_to
             AND l.user_agent IS NOT NULL
           ORDER BY l.received_at DESC, l.id DESC
           LIMIT 1
      ) AS ua ON true
      LEFT JOIN LATERAL (
          SELECT l.page AS landing_page, l.props ->> 'referrer' AS landing_referrer
            FROM public.action_logs AS l
           WHERE l.device_id = p.dev
             AND l.received_at >= v_from AND l.received_at < v_to
             AND l.event = 'session_start'
           ORDER BY l.received_at, l.id
           LIMIT 1
      ) AS land ON true
     ORDER BY p.last_seen DESC, p.dev;
END;
$$;
REVOKE ALL ON FUNCTION public.action_log_devices(TIMESTAMPTZ, TIMESTAMPTZ, BOOLEAN, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.action_log_devices(TIMESTAMPTZ, TIMESTAMPTZ, BOOLEAN, INTEGER) TO authenticated;

-- 행 그대로 — id 오름차순 키셋(p_after_id 다음부터). 기기 하나로 좁힐 수 있다. limit 1..5000(기본 2000).
-- email 은 게스트가 아닌 계정 행에만 채운다.
DROP FUNCTION IF EXISTS public.action_log_rows(TIMESTAMPTZ, TIMESTAMPTZ, TEXT, BIGINT, INTEGER);
CREATE OR REPLACE FUNCTION public.action_log_rows(
    p_from TIMESTAMPTZ,
    p_to TIMESTAMPTZ,
    p_device_id TEXT DEFAULT NULL,
    p_after_id BIGINT DEFAULT 0,
    p_limit INTEGER DEFAULT 2000
)
RETURNS TABLE (
    id BIGINT,
    received_at TIMESTAMPTZ,
    occurred_at TIMESTAMPTZ,
    device_id TEXT,
    session_id TEXT,
    seq INTEGER,
    event TEXT,
    page TEXT,
    host TEXT,
    locale TEXT,
    props JSONB,
    user_id UUID,
    email TEXT,
    is_anonymous BOOLEAN,
    account_role TEXT,
    ip TEXT,
    ip_chain TEXT,
    user_agent TEXT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
    v_device TEXT;
    v_limit INTEGER;
BEGIN
    IF public.get_auth_user_role() IS DISTINCT FROM 'developer' THEN
        RAISE EXCEPTION 'developer_only' USING ERRCODE = '42501';
    END IF;
    v_device := NULLIF(p_device_id, '');
    v_limit := LEAST(GREATEST(COALESCE(p_limit, 2000), 1), 5000);

    RETURN QUERY
    SELECT l.id,
           l.received_at,
           l.occurred_at,
           l.device_id,
           l.session_id,
           l.seq,
           l.event,
           l.page,
           l.host,
           l.locale,
           l.props,
           l.user_id,
           CASE WHEN l.is_anonymous = false THEN au.email::text END,
           l.is_anonymous,
           l.account_role,
           l.ip,
           l.ip_chain,
           l.user_agent
      FROM public.action_logs AS l
      LEFT JOIN auth.users AS au ON l.is_anonymous = false AND au.id = l.user_id
     WHERE l.received_at >= COALESCE(p_from, '-infinity'::timestamptz)
       AND l.received_at < COALESCE(p_to, 'infinity'::timestamptz)
       AND (v_device IS NULL OR l.device_id = v_device)
       AND l.id > COALESCE(p_after_id, 0)
     ORDER BY l.id
     LIMIT v_limit;
END;
$$;
REVOKE ALL ON FUNCTION public.action_log_rows(TIMESTAMPTZ, TIMESTAMPTZ, TEXT, BIGINT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.action_log_rows(TIMESTAMPTZ, TIMESTAMPTZ, TEXT, BIGINT, INTEGER) TO authenticated;

-- ── 적용 후(사람 작업) ────────────────────────────────────────────────────────────────────────────
-- 1) SQL Editor 에서 이 파일 전체를 실행한 뒤 `NOTIFY pgrst, 'reload schema';` 를 따로 실행한다(DEPLOY_AND_ENV §1-1).
--    빼먹으면 브라우저 INSERT 와 개발자 RPC 가 한동안 404(표·함수 없음)로 실패한다.
-- 2) 운영 주소에서 한두 번 눌러 본 뒤 확인(읽기 전용 — SQL Editor):
--    -- 최근 행과 IP 헤더 대조. ip 는 cf-connecting-ip → x-real-ip → x-forwarded-for 첫 값 순서로 고른 값이고
--    -- ip_chain 은 x-forwarded-for 원문이다. 그 시각 내 공인 IP(브라우저로 '내 IP' 확인)와 ip 가 같아야 한다.
--    -- ip_is_first_forwarded 가 false 면 x-forwarded-for 첫 값이 손님 IP 가 아니다(cf-connecting-ip·x-real-ip 쪽이 맞다).
--    select id, received_at, event, page, user_id, is_anonymous, account_role, ip, ip_chain,
--           ip = btrim(split_part(ip_chain, ',', 1)) as ip_is_first_forwarded, left(user_agent, 60) as ua
--      from public.action_logs order by id desc limit 20;
--    -- 1년 보관 예약이 하나 있는가:
--    select jobid, jobname, schedule, command from cron.job where jobname = 'nextspot-action-logs-retention';
--    -- 가드 트리거 넷(action_logs_stamp · action_logs_no_update · action_logs_no_recent_delete · action_logs_no_truncate):
--    select tgname from pg_trigger where tgrelid = 'public.action_logs'::regclass and not tgisinternal order by 1;  -- 5개
--
-- 스팸이 쌓였을 때(사람 판단 뒤, 표 소유자 postgres 로 SQL Editor 에서):
--    ALTER TABLE public.action_logs DISABLE TRIGGER action_logs_no_recent_delete;
--    DELETE FROM public.action_logs WHERE <범위 — ip·device_id·received_at>;
--    ALTER TABLE public.action_logs ENABLE TRIGGER action_logs_no_recent_delete;
--    지운 범위·이유는 HANDOVER 에 남긴다(증빙 표라 지운 사실 자체가 기록이어야 한다).

-- ============================= migrations/20261228090000_recommendation_lookup_indexes.sql =============================
-- 추천·반응·혼잡 기록을 자주 찾는 조건에 맞춘 인덱스 4개. 동작은 바뀌지 않는다.
--
-- 왜(2026-12-28): 아래 조건에 맞는 인덱스가 없어 표 전체를 훑는다. 추천과 혼잡 기록은 지우지 않고 쌓이므로 갈수록 느려진다.
-- 멱등: 모두 IF NOT EXISTS. 만드는 동안 그 표의 쓰기가 잠깐 멈춘다(SQL Editor 는 트랜잭션이라 CONCURRENTLY 를 쓸 수 없다).

-- 사장님 실적: recommended_facility_id = ? AND created_at >= ? (시설 삭제 때 FK 확인도 쓴다)
CREATE INDEX IF NOT EXISTS idx_recommendations_recommended_created
    ON public.recommendations (recommended_facility_id, created_at DESC);

-- 관제·효과 지표: created_at >= ? ORDER BY created_at DESC, id DESC
CREATE INDEX IF NOT EXISTS idx_recommendations_created
    ON public.recommendations (created_at DESC, id DESC);

-- 추천 행에 붙는 반응 조회와 추천 삭제 연쇄. 기존 유니크 인덱스는 조건부(action IN …)라 여기에 쓰이지 못한다.
CREATE INDEX IF NOT EXISTS idx_user_feedback_recommendation
    ON public.user_feedback (recommendation_id);

-- 게스트 계정 병합(UPDATE … WHERE reporter_user_id = ?)과 계정 삭제(ON DELETE SET NULL). 대부분의 행은 NULL 이라 뺀다.
CREATE INDEX IF NOT EXISTS idx_congestion_logs_reporter
    ON public.congestion_logs (reporter_user_id)
    WHERE reporter_user_id IS NOT NULL;

-- ============================= migrations/20261230090000_server_only_report_count_and_withdraw.sql =============================
-- 제보 횟수와 신청 철회는 서버(service_role)만 바꾼다.
--
-- 1) users.report_count — 제보 3번마다 제휴 쿠폰이 나가는 기준값이다. role 과 같은 트리거로 막는다.
--    본문은 20260827140000 의 함수에 report_count 검사만 더했다. SECURITY INVOKER(기본값)를 유지한다.
CREATE OR REPLACE FUNCTION public.guard_users_privileged_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF current_user NOT IN ('authenticated', 'anon') THEN
        RETURN NEW;
    END IF;
    IF NEW.role IS DISTINCT FROM OLD.role THEN
        RAISE EXCEPTION 'role 은 직접 변경할 수 없습니다(백엔드 전용)';
    END IF;
    IF NEW.report_count IS DISTINCT FROM OLD.report_count THEN
        RAISE EXCEPTION 'report_count 는 직접 변경할 수 없습니다(백엔드 전용)';
    END IF;
    RETURN NEW;
END $$;

-- 2) 역할 신청 철회 — 웹·앱은 API(POST /account/verification-requests/{id}/withdraw)로만 철회한다.
--    직접 철회는 심사자가 신청을 잡았는지 보지 않고 증빙 파일도 지우지 않는다.
DROP POLICY IF EXISTS bvr_withdraw_own ON public.business_verification_requests;
