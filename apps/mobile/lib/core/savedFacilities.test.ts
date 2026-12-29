// 저장 목록 동기화 — 세션 확인 실패, 동시 동기화, 동기화 중 저장·삭제·계정 전환. 실제 모듈에 가짜 Supabase 클라이언트를 끼운다.
import assert from 'node:assert/strict';
import Module from 'node:module';

const KEY = 'nextspot_saved_facilities';
const PENDING = 'nextspot_saved_pending_deletes';
const store = new Map<string, string>();
(globalThis as Record<string, unknown>).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => { store.set(k, v); },
  removeItem: (k: string) => { store.delete(k); },
};

let uid: string | null = 'a';
let lookupFails = false;
let deleteFails = false;
const remote = new Map<string, Set<string>>();
let selects = 0;
/** select 가 행을 읽은 뒤 응답을 붙잡아 둔다. */
let gate: Promise<void> | null = null;

const rows = (id: string) => remote.get(id) ?? remote.set(id, new Set()).get(id)!;
const client = {
  auth: {
    getSession: async () => lookupFails
      ? { data: { session: null }, error: new Error('503') }
      : { data: { session: uid ? { user: { id: uid } } : null }, error: null },
  },
  from: () => ({
    select: () => ({
      eq: async (_c: string, owner: string) => {
        selects += 1;
        const data = [...rows(owner)].map((id) => ({ data: { id } }));
        if (gate) await gate;
        return { data, error: null };
      },
    }),
    upsert: async (value: { user_id: string; facility_id: string } | { user_id: string; facility_id: string }[]) => {
      for (const r of [value].flat()) rows(r.user_id).add(r.facility_id);
      return { error: null };
    },
    delete: () => ({
      eq: (_c: string, owner: string) => {
        const run = async (id?: string) => {
          if (deleteFails) return { error: { message: 'net' } };
          if (id) rows(owner).delete(id);
          else rows(owner).clear();
          return { error: null };
        };
        return { eq: (_c2: string, id: string) => run(id), then: (ok: never, no: never) => run().then(ok, no) };
      },
    }),
  }),
};

type Loader = { _load: (request: string, ...rest: unknown[]) => unknown };
const loader = Module as unknown as Loader;
const load = loader._load;
loader._load = function (request, ...rest) {
  return request === './supabase' ? { createPublicClient: () => client } : load.call(this, request, ...rest);
};

const local = () => (JSON.parse(store.get(KEY) ?? '[]') as { id: string }[]).map((b) => b.id);
const pending = () => JSON.parse(store.get(PENDING) ?? '[]') as string[];
const ids = (list: { id: string }[]) => list.map((b) => b.id);
const tick = () => new Promise((r) => setTimeout(r, 0));
function reset(remoteIds: string[], localIds: string[]) {
  store.clear();
  remote.clear();
  uid = 'a';
  lookupFails = false;
  deleteFails = false;
  gate = null;
  selects = 0;
  for (const id of remoteIds) rows('a').add(id);
  store.set(KEY, JSON.stringify(localIds.map((id) => ({ id }))));
}
function hold(): () => void {
  let release = () => {};
  gate = new Promise<void>((r) => { release = r; });
  return () => { gate = null; release(); };
}

async function main() {
  const { clearSavedAll, removeBookmark, saveBookmark, syncSaved } = await import('./savedFacilities');

  // 세션을 확인하지 못한 채 지우면 보류로 남고, 확인되면 다음 동기화가 원격에서도 지운다.
  reset(['x', 'y'], ['x', 'y']);
  lookupFails = true;
  await removeBookmark('x');
  assert.deepEqual(pending(), ['x']);
  assert.deepEqual(ids(await syncSaved()), ['y'], '확인 실패면 로컬 그대로');
  lookupFails = false;
  assert.deepEqual(ids(await syncSaved()), ['y'], '지운 장소가 돌아오지 않는다');
  assert.deepEqual([...rows('a')], ['y']);
  assert.deepEqual(pending(), []);

  // 전체 초기화도 같다.
  reset(['x', 'y'], ['x', 'y']);
  lookupFails = true;
  await clearSavedAll();
  assert.deepEqual(pending(), ['x', 'y']);
  lookupFails = false;
  assert.deepEqual(await syncSaved(), []);
  assert.deepEqual([...rows('a')], []);

  // 세션이 정말 없으면 보류를 남기지 않는다.
  reset([], ['x', 'y']);
  uid = null;
  await removeBookmark('x');
  assert.deepEqual(pending(), []);
  await clearSavedAll();
  assert.deepEqual(pending(), []);

  // 동시에 부르면 조회 한 번을 나누고, 끝나면 새로 돈다.
  reset(['x'], []);
  const [a, b, c] = await Promise.all([syncSaved(), syncSaved(), syncSaved()]);
  assert.equal(selects, 1);
  assert.deepEqual([ids(a), ids(b), ids(c)], [['x'], ['x'], ['x']]);
  await syncSaved();
  assert.equal(selects, 2);

  // 동기화가 도는 사이의 저장·삭제가 결과에도, 원격에도 남는다.
  reset(['x', 'y'], ['x', 'y']);
  let release = hold();
  const running = syncSaved();
  await tick();
  await removeBookmark('x');
  await saveBookmark({ id: 'z' });
  const joined = syncSaved();
  await tick();
  release();
  assert.deepEqual(ids(await running).sort(), ['y', 'z']);
  assert.deepEqual(ids(await joined).sort(), ['y', 'z']);
  assert.equal(selects, 1);
  assert.deepEqual([...rows('a')].sort(), ['y', 'z']);

  // 동기화가 도는 사이 계정이 바뀌면 앞 사용자의 목록을 쓰지 않고, 새 사용자는 자기 동기화를 돈다.
  reset(['a1'], ['a1']);
  rows('b').add('b1');
  release = hold();
  const first = syncSaved();
  await tick();
  uid = 'b';
  store.delete(KEY); // reconcileUserData 가 비운다
  const second = syncSaved();
  await tick();
  release();
  await first;
  assert.deepEqual(ids(await second), ['b1']);
  assert.deepEqual(local(), ['b1']);
  assert.deepEqual([...rows('b')], ['b1']);
  assert.equal(selects, 2);

  console.log('savedFacilities.test OK');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
