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
