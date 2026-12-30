"""20261230090000 — 제보 횟수와 신청 철회는 서버만 바꾼다."""
from pathlib import Path

SQL = (
    Path(__file__).resolve().parents[4] / "supabase" / "migrations"
    / "20261230090000_server_only_report_count_and_withdraw.sql"
).read_text(encoding="utf-8")
CODE = "\n".join(line for line in SQL.splitlines() if not line.strip().startswith("--"))


def test_role_and_report_count_are_both_guarded():
    assert "NEW.role IS DISTINCT FROM OLD.role" in CODE, "함수를 다시 정의하면서 역할 검사를 잃었다"
    assert "NEW.report_count IS DISTINCT FROM OLD.report_count" in CODE


def test_guard_still_sees_the_caller_role():
    """SECURITY DEFINER 면 current_user 가 함수 소유자로 바뀌어 아무도 막지 못한다."""
    assert "SECURITY DEFINER" not in CODE.upper()


def test_direct_withdraw_policy_is_gone():
    assert "DROP POLICY IF EXISTS bvr_withdraw_own" in CODE
    assert "CREATE POLICY" not in CODE.upper()
