"""features 부분 쓰기 — 읽고 쓰는 사이에 들어온 다른 값을 덮지 않는다."""

import pytest

from app.services.facility_features_service import merge_facility_features
from tests.scripts.test_ingest_tourapi_seoul import FakeDB


def _db(region="gyeongju"):
    return FakeDB({"facilities": [
        {"id": "f-1", "region": region, "features": {"cuisine": "한식"}, "is_active": True, "updated_at": "t1"},
    ]})


def test_a_photo_saved_in_between_survives():
    db = _db()
    row = db.tables["facilities"][0]
    calls = []

    def change(features):
        calls.append(dict(features))
        if len(calls) == 1:  # 읽은 직후 다른 기기가 사진을 올렸다
            row.update(features={**row["features"], "merchant_photo": {"path": "p.jpg"}}, updated_at="t2")
        features["seat_status"] = {"level": "low"}

    saved = merge_facility_features(db, "f-1", change, is_active=False)
    assert len(calls) == 2
    assert saved["features"] == {"cuisine": "한식", "merchant_photo": {"path": "p.jpg"}, "seat_status": {"level": "low"}}
    assert db.tables["facilities"][0]["is_active"] is False


def test_a_row_that_never_settles_is_an_error_not_a_silent_loss():
    db = _db()
    row = db.tables["facilities"][0]
    ticks = iter(range(100))

    def change(features):
        row["updated_at"] = f"busy-{next(ticks)}"
        features["seat_status"] = {"level": "low"}

    with pytest.raises(RuntimeError):
        merge_facility_features(db, "f-1", change)
    assert "seat_status" not in db.tables["facilities"][0]["features"]


def test_missing_and_seoul_places_are_none():
    assert merge_facility_features(_db(), "ghost", lambda f: None) is None
    assert merge_facility_features(_db(region="seoul"), "f-1", lambda f: None) is None
