import assert from 'node:assert/strict';
import { createPublicClient } from './supabase';
import { clearSavedAll, mergeSaved, removeBookmark, syncSaved, type SavedRecord } from './savedFacilities';

// 저장 목록 병합 규칙. 실제로 났던 버그는 '지운 북마크가 되살아난다' 였다:
// 병합이 union 이라, 원격 삭제가 실패해 행이 남아 있으면 다음 동기화가 그대로 되돌려 놓는다.
// supabase-js 가 RLS·HTTP 오류에 예외를 던지지 않고 { error } 로 돌려주는 탓에 그 실패는
// try/catch 로는 보이지도 않았다.

const b = (id: string, name = id): SavedRecord => ({ id, name });

// 기본: id 기준 union.
assert.deepEqual(
  mergeSaved([b('a')], [b('c')]).map((x) => x.id),
  ['a', 'c'],
);

// 공유 id 는 원격 스냅샷이 이긴다(서버가 진실).
assert.equal(mergeSaved([b('a', '옛이름')], [b('a', '새이름')])[0].name, '새이름');

// 순서는 로컬 먼저 — 동기화 한 번에 화면이 재정렬되면 사용자는 목록이 바뀐 줄 안다.
assert.deepEqual(mergeSaved([b('a'), b('b')], [b('c'), b('a')]).map((x) => x.id), ['a', 'b', 'c']);

// ── 되살아남 방지 ──────────────────────────────────────────────────────────
// 원격에 남아 있어도 보류 삭제 id 는 빠진다. 이 줄이 그 버그를 잠근다.
assert.deepEqual(
  mergeSaved([], [b('a'), b('z')], ['a']).map((x) => x.id),
  ['z'],
  '지운 북마크가 원격에서 되살아났다',
);

// 로컬에 아직 남아 있는 경우에도(쓰기 실패 등) 보류 삭제가 이긴다.
assert.deepEqual(mergeSaved([b('a')], [b('a')], ['a']), []);

// 보류 삭제가 비면 아무것도 걸러내지 않는다.
assert.equal(mergeSaved([b('a')], [b('a')], []).length, 1);

// 빈 입력에도 안전해야 한다(첫 실행·오프라인).
assert.deepEqual(mergeSaved([], []), []);
assert.deepEqual(mergeSaved([], [], ['a']), []);

// ── 세션 확인 실패 · 계정 전환 — 실제 모듈에 가짜 클라이언트 메서드를 끼운다 ──────────
const store = new Map<string, string>();
(globalThis as Record<string, unknown>).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => { store.set(k, v); },
  removeItem: (k: string) => { store.delete(k); },
};
const KEY = 'nextspot_saved_facilities';
const pending = () => JSON.parse(store.get('nextspot_saved_pending_deletes') ?? '[]') as string[];

let uid: string | null = 'a';
let lookupFails = false;
let onSelect = () => {};
const remote = new Set<string>();
const client = createPublicClient() as unknown as { auth: { getSession: unknown }; from: unknown };
client.auth.getSession = async () => lookupFails
  ? { data: { session: null }, error: new Error('503') }
  : { data: { session: uid ? { user: { id: uid } } : null }, error: null };
client.from = () => ({
  select: () => ({ eq: async () => { onSelect(); return { data: [...remote].map((id) => ({ data: { id } })), error: null }; } }),
  upsert: async () => ({ error: null }),
  delete: () => ({ eq: () => ({ eq: async (_c: string, id: string) => { remote.delete(id); return { error: null }; } }) }),
});

async function run() {
  // 세션을 확인하지 못한 채 지우면 보류로 남고, 확인되면 다음 동기화가 원격에서도 지운다.
  for (const remove of [() => removeBookmark('x'), () => clearSavedAll()]) {
    remote.add('x');
    store.set(KEY, JSON.stringify([b('x')]));
    lookupFails = true;
    await remove();
    assert.deepEqual(pending(), ['x']);
    lookupFails = false;
    assert.deepEqual(await syncSaved(), []);
    assert.deepEqual([...remote], []);
    assert.deepEqual(pending(), []);
  }

  // 세션이 정말 없으면 보류를 남기지 않는다.
  uid = null;
  store.set(KEY, JSON.stringify([b('x')]));
  await removeBookmark('x');
  assert.deepEqual(pending(), []);
  store.set(KEY, JSON.stringify([b('x')]));
  await clearSavedAll();
  assert.deepEqual(pending(), []);

  // 전체 삭제가 끝나기 전에 끼어든 동기화가 목록을 되살리지 않는다.
  uid = 'a';
  remote.add('x');
  store.set(KEY, JSON.stringify([b('x')]));
  const clearing = clearSavedAll();
  assert.deepEqual(await syncSaved(), []);
  await clearing;
  remote.clear();
  store.clear();

  // 목록을 받는 사이 지운 장소는 원격 삭제까지 끝났어도 옛 응답으로 되살아나지 않는다.
  uid = 'a';
  remote.add('x');
  remote.add('y');
  store.set(KEY, JSON.stringify([b('x'), b('y')]));
  let removing: Promise<void> | null = null;
  const select = client.from;
  client.from = () => {
    const table = (select as () => { select: () => { eq: () => Promise<unknown> } })();
    return { ...table, select: () => ({ eq: async () => { const rows = await table.select().eq(); removing = removeBookmark('x'); await removing; return rows; } }) };
  };
  assert.deepEqual((await syncSaved()).map((x) => x.id), ['y']);
  assert.deepEqual([...remote], ['y']);
  client.from = select;
  remote.clear();
  store.clear();

  // 동기화 왕복 사이에 계정이 바뀌면 앞 사용자의 목록을 쓰지 않는다.
  uid = 'a';
  remote.add('x');
  onSelect = () => { uid = 'b'; store.delete(KEY); };
  assert.deepEqual(await syncSaved(), []);
  assert.equal(store.has(KEY), false);

  remote.clear();
  store.clear();

  // 동시에 두 번 불러도 원격 조회는 한 번. 다른 사용자는 새로 돌고, 실패한 동기화는 붙들지 않는다.
  uid = 'a';
  let selects = 0;
  onSelect = () => { selects += 1; };
  await Promise.all([syncSaved(), syncSaved()]);
  assert.equal(selects, 1, '겹친 동기화가 두 번 돈다');
  const first = syncSaved();
  await Promise.resolve();
  uid = 'b';
  await Promise.all([first, syncSaved()]);
  assert.equal(selects, 3, '다른 사용자의 동기화를 함께 기다린다');
  onSelect = () => { selects += 1; throw new Error('boom'); };
  await syncSaved();
  onSelect = () => { selects += 1; };
  await syncSaved();
  assert.equal(selects, 5, '실패한 동기화가 남아 있다');

  console.log('savedFacilities tests passed');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
