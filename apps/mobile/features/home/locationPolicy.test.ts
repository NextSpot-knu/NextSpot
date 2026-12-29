import assert from 'node:assert/strict';

import {
  LAST_KNOWN_REFRESH_MS,
  hasMoved,
  locationSettled,
  READ_COOLDOWN_MS,
  shouldRecheckOnForeground,
  shouldRefreshLastKnown,
  showsUserDot,
  withinCooldown,
} from './locationPolicy';

const base = { notice: null, readFailed: false, lastReadAttemptAt: null, now: 1_000_000 } as const;

// 거부 · 사전 안내 · 동의 없음 — 설정에서 바꾸고 왔을 수 있으니 다시 본다
assert.equal(shouldRecheckOnForeground({ ...base, status: 'denied' }), true);
assert.equal(shouldRecheckOnForeground({ ...base, status: 'needs-primer' }), true);
assert.equal(shouldRecheckOnForeground({ ...base, status: 'no-consent' }), true);
// 보는 중이면 겹쳐 보지 않는다
assert.equal(shouldRecheckOnForeground({ ...base, status: 'checking' }), false);

// 허용 + 정상 위치 — 돌아올 때마다 다시 읽지 않는다(정확도 창 고리 방지)
assert.equal(shouldRecheckOnForeground({ ...base, status: 'granted', lastReadAttemptAt: base.now - 10 * 60_000 }), false);
// 허용 + 읽기 실패 — 자동으로 다시 읽지 않는다
assert.equal(shouldRecheckOnForeground({ ...base, status: 'granted', readFailed: true, notice: 'coarse' }), false);
// 허용 + 대략적 위치 — 쿨다운 안이면 다시 읽지 않는다(창이 닫힌 직후의 active)
assert.equal(shouldRecheckOnForeground({ ...base, status: 'granted', notice: 'coarse', lastReadAttemptAt: base.now - 2_000 }), false);
// 쿨다운이 지났으면 한 번 다시 본다(설정에서 정확한 위치를 켜고 왔을 수 있다)
assert.equal(
  shouldRecheckOnForeground({ ...base, status: 'granted', notice: 'coarse', lastReadAttemptAt: base.now - READ_COOLDOWN_MS }),
  true,
);
// 경주 밖은 권한 문제가 아니다 — 다시 읽지 않는다
assert.equal(shouldRecheckOnForeground({ ...base, status: 'granted', notice: 'outOfRegion' }), false);

// 마지막으로 알려진 위치만 다시 보기 — 허용 상태에서 마지막 읽기가 10분을 넘었을 때만
{
  const readAgo = (ms: number) => ({ now: base.now, lastReadAttemptAt: base.now - ms });
  assert.equal(shouldRefreshLastKnown({ status: 'granted', ...readAgo(LAST_KNOWN_REFRESH_MS + 1) }), true);
  assert.equal(shouldRefreshLastKnown({ status: 'granted', ...readAgo(LAST_KNOWN_REFRESH_MS) }), false);
  assert.equal(shouldRefreshLastKnown({ status: 'granted', ...readAgo(2_000) }), false, '창이 닫힌 직후의 active');
  assert.equal(shouldRefreshLastKnown({ status: 'granted', now: base.now, lastReadAttemptAt: null }), false);
  for (const status of ['checking', 'denied', 'needs-primer', 'no-consent'] as const) {
    assert.equal(shouldRefreshLastKnown({ status, ...readAgo(LAST_KNOWN_REFRESH_MS * 2) }), false, status);
  }
  // 오래됐어도 시스템 창이 뜰 수 있는 다시 읽기는 여전히 하지 않는다
  assert.equal(shouldRecheckOnForeground({ ...base, status: 'granted', ...readAgo(LAST_KNOWN_REFRESH_MS * 2) }), false);
}

// 첫 추천이 기다릴 것인가 — 거부·동의 없음·사전 안내는 기다리지 않고, 허용은 읽기 결과가 올 때까지
{
  const none = { known: false, notice: null, readFailed: false } as const;
  assert.equal(locationSettled({ ...none, status: 'checking' }), false);
  assert.equal(locationSettled({ ...none, status: 'denied' }), true);
  assert.equal(locationSettled({ ...none, status: 'no-consent' }), true);
  assert.equal(locationSettled({ ...none, status: 'needs-primer' }), true);
  assert.equal(locationSettled({ ...none, status: 'granted' }), false, '권한만 확인되고 아직 읽는 중');
  assert.equal(locationSettled({ ...none, status: 'granted', known: true }), true);
  assert.equal(locationSettled({ ...none, status: 'granted', notice: 'outOfRegion' }), true);
  assert.equal(locationSettled({ ...none, status: 'granted', readFailed: true }), true, '위치 꺼짐');
}

// 흔들림(몇 m)은 이동이 아니다 — 위도 0.0001도 ≈ 11m, 0.001도 ≈ 111m
assert.equal(hasMoved({ lat: 35.835, lng: 129.21 }, { lat: 35.8351, lng: 129.21 }), false);
assert.equal(hasMoved({ lat: 35.835, lng: 129.21 }, { lat: 35.836, lng: 129.21 }), true);

// 쿨다운 판정
assert.equal(withinCooldown(null, 100), false);
assert.equal(withinCooldown(100, 100 + READ_COOLDOWN_MS - 1), true);
assert.equal(withinCooldown(100, 100 + READ_COOLDOWN_MS), false);
assert.equal(withinCooldown(200, 100), false, '시계가 뒤로 가면 막지 않는다');

console.log('locationPolicy.test OK');

// ── 내 위치 점 ──
{
  // 점: 동의 + 허용 + 실제 위치일 때만
  assert.equal(showsUserDot({ status: 'granted', known: true }), true);
  assert.equal(showsUserDot({ status: 'granted', known: false }), false);
  assert.equal(showsUserDot({ status: 'no-consent', known: false }), false);
  assert.equal(showsUserDot({ status: 'denied', known: true }), false);
}
