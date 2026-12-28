"""추천·반응·혼잡 기록 조회 인덱스(20261228090000)의 계약 — 열·순서가 실제 쿼리와 같아야 쓰인다."""

from __future__ import annotations

from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[4]
MIGRATION = ROOT / "supabase/migrations/20261228090000_recommendation_lookup_indexes.sql"


def _body(path: Path) -> str:
    """주석을 걷어낸 소문자 본문(공백 하나로)."""
    lines = [line for line in path.read_text(encoding="utf-8").splitlines() if not line.lstrip().startswith("--")]
    return " ".join("\n".join(lines).lower().split())


@pytest.mark.parametrize("definition", [
    "idx_recommendations_recommended_created on public.recommendations (recommended_facility_id, created_at desc);",
    "idx_recommendations_created on public.recommendations (created_at desc, id desc);",
    "idx_user_feedback_recommendation on public.user_feedback (recommendation_id);",
    "idx_congestion_logs_reporter on public.congestion_logs (reporter_user_id) where reporter_user_id is not null;",
])
def test_index_is_idempotent_and_reaches_the_reset_script(definition):
    statement = f"create index if not exists {definition}"
    assert statement in _body(MIGRATION)
    assert statement in _body(ROOT / "supabase/RESET_AND_SETUP.sql")


def test_migration_only_adds_these_indexes():
    statements = [s.strip() for s in _body(MIGRATION).split(";") if s.strip()]
    assert len(statements) == 4
    assert all(s.startswith("create index if not exists ") for s in statements)


def test_migration_sorts_after_the_previous_one():
    names = sorted(p.name for p in (ROOT / "supabase/migrations").glob("*.sql"))
    assert names.index(MIGRATION.name) > names.index("20261112090000_action_logs.sql")
