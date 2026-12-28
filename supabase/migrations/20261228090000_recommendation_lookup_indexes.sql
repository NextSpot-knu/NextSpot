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
