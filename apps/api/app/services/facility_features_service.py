"""facilities.features 의 일부만 바꾸는 쓰기 — 좌석 상태(merchant)와 숨김 표시(admin)가 같이 쓴다."""

from __future__ import annotations

from collections.abc import Callable

from app.core.region import PUBLIC_REGION, apply_region, run_region_scoped

_ATTEMPTS = 3


def merge_facility_features(client, facility_id: str, change: Callable[[dict], None], **columns) -> dict | None:
    """공개 지역(경주) 시설의 features 를 ``change`` 로 고쳐 저장하고 저장된 행을 돌려준다. 없는 시설이면 None.

    features 는 통째로 쓰는 jsonb 라, 읽고 쓰는 사이에 들어온 다른 값(사장님 사진·숨김 표시·좌석 상태)을 덮을 수 있다.
    그래서 읽은 뒤 행이 그대로일 때만 쓰고(updated_at 은 DB 트리거가 매번 올린다), 바뀌었으면 다시 읽어 합친다.
    ``columns`` 는 같은 쓰기에 함께 넣을 다른 칸이다.
    """

    def _run(with_region: bool) -> dict | None:
        def _this(query):
            query = query.eq("id", facility_id)
            return apply_region(query, PUBLIC_REGION) if with_region else query  # 서울 시설은 없는 시설과 같다

        for _ in range(_ATTEMPTS):
            rows = _this(client.table("facilities").select("features, updated_at")).limit(1).execute().data
            if not rows:
                return None
            current = rows[0].get("features")
            features = dict(current) if isinstance(current, dict) else {}
            change(features)
            update = _this(client.table("facilities").update({**columns, "features": features}))
            saved = update.eq("updated_at", rows[0].get("updated_at")).execute().data
            if saved:
                return saved[0]
        raise RuntimeError("facility_features_conflict")

    return run_region_scoped(_run, region=PUBLIC_REGION)
