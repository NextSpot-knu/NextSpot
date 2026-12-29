// 저장 장소(북마크) — localStorage 캐시 + Supabase saved_facilities 영속화.
//
// 웹 원본: apps/web/lib/savedFacilities.ts (기준 커밋 e07ea61)
// 바꾼 것: Supabase 클라이언트를 앱 것(lib/core/supabase)으로. 저장소는 전역 localStorage(expo-sqlite).
//          규칙(원격 우선 union · 보류 삭제로 되살아남 막기 · 왕복 뒤 로컬 다시 읽기)은 같다.
//          보류 삭제는 원격 삭제 **전에** 적고 성공하면 뺀다(savedPendingCore) — 삭제가 날아가는 동안 돈 syncSaved 가
//          원격에 아직 남은 행으로 그 장소를 되살리지 않게.
import { deleteWithPending } from './savedPendingCore';
import { createPublicClient } from './supabase';

const KEY = 'nextspot_saved_facilities';
const PENDING_DELETE_KEY = 'nextspot_saved_pending_deletes';

export type SavedRecord = { id: string } & Record<string, unknown>;

export function loadSavedLocal(): SavedRecord[] {
  try {
    const raw = localStorage.getItem(KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? (arr as SavedRecord[]) : [];
  } catch {
    return [];
  }
}

function writeLocal(list: SavedRecord[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch { /* 무시 */ }
}

/** 지금 세션의 uid(없으면 null). 확인하지 못했으면 던진다 — '비로그인'과 섞으면 보류 삭제가 사라져 지운 장소가 되살아난다. */
async function currentUserId(): Promise<string | null> {
  const { data: { session }, error } = await createPublicClient().auth.getSession();
  if (error) throw error;
  return session?.user?.id ?? null;
}

function loadPendingDeletes(): string[] {
  try {
    const raw = localStorage.getItem(PENDING_DELETE_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

function writePendingDeletes(ids: string[]): void {
  try {
    if (ids.length) localStorage.setItem(PENDING_DELETE_KEY, JSON.stringify(ids));
    else localStorage.removeItem(PENDING_DELETE_KEY);
  } catch { /* 무시 */ }
}

/** 로컬·원격·보류삭제 병합(순수): id 기준 union, 공유 id 는 원격 우선, 보류 삭제는 뺀다, 순서는 로컬 먼저. */
export function mergeSaved(
  local: SavedRecord[],
  remote: SavedRecord[],
  pendingDeletes: readonly string[] = [],
): SavedRecord[] {
  const deleted = new Set(pendingDeletes);
  const byId = new Map<string, SavedRecord>();
  for (const b of local) if (!deleted.has(b.id)) byId.set(b.id, b);
  for (const b of remote) if (!deleted.has(b.id)) byId.set(b.id, b);
  return [...byId.values()];
}

/** 원격 삭제 1건. supabase-js 는 오류를 던지지 않고 { error } 로 주므로 반환값을 본다. */
async function deleteRemote(uid: string, id: string): Promise<boolean> {
  try {
    const { error } = await createPublicClient()
      .from('saved_facilities')
      .delete()
      .eq('user_id', uid)
      .eq('facility_id', id);
    return !error;
  } catch {
    return false;
  }
}

let syncing: { uid: string; done: Promise<void> } | null = null;

/** 로컬 ↔ 원격 병합. 세션이 없거나 실패하면 로컬 그대로. 같은 사용자의 동기화가 진행 중이면 그것을 함께 기다린다. */
export async function syncSaved(): Promise<SavedRecord[]> {
  try {
    const uid = await currentUserId();
    if (uid) {
      if (syncing?.uid !== uid) {
        const done = syncForUser(uid).finally(() => {
          if (syncing?.done === done) syncing = null;
        });
        syncing = { uid, done };
      }
      await syncing.done;
    }
  } catch { /* 로컬 유지 */ }
  // 기다리는 동안 저장·삭제한 것까지 담기게 병합 결과가 아니라 지금 로컬을 돌려준다.
  return loadSavedLocal();
}

async function syncForUser(uid: string): Promise<void> {
  const before = loadSavedLocal();
  const pendingBefore = loadPendingDeletes();
  const { data, error } = await createPublicClient()
    .from('saved_facilities')
    .select('data')
    .eq('user_id', uid);
  if (error) return;
  const remote = (data ?? [])
    .map((r) => (r as { data: SavedRecord }).data)
    .filter((b): b is SavedRecord => !!b && typeof b.id === 'string');

  // 왕복 사이에 계정이 바뀌었으면 앞 사용자의 목록을 쓰지 않는다. 여기부터 writeLocal 까지는 끊기지 않는다(await 없음).
  if ((await currentUserId()) !== uid) return;
  // 왕복 사이에 사용자가 저장·삭제했을 수 있다 — 로컬을 다시 읽는다.
  const fresh = loadSavedLocal();
  const pending = loadPendingDeletes();
  // 그 사이 지운 것은 원격 삭제까지 끝나 보류 목록에 없을 수 있다 — 지우기 전에 받은 원격 행으로 되살리지 않는다.
  const freshIds = new Set(fresh.map((b) => b.id));
  const removed = [...before.map((b) => b.id), ...pendingBefore].filter((id) => !freshIds.has(id));
  writeLocal(mergeSaved(fresh, remote, [...pending, ...removed]));

  if (pending.length) {
    const deleted = new Set<string>();
    for (const id of pending) {
      if (await deleteRemote(uid, id)) deleted.add(id);
    }
    // 왕복 사이에 새로 보류된 삭제가 있을 수 있다 — 다시 읽고 지운 것만 뺀다.
    writePendingDeletes(loadPendingDeletes().filter((id) => !deleted.has(id)));
  }

  // 삭제 왕복 사이에 지운 장소를 다시 올리지 않게 지금 로컬에서 고른다. 실패하면 다음 동기화에서 재시도한다.
  const skip = new Set([...remote.map((b) => b.id), ...loadPendingDeletes()]);
  const localOnly = loadSavedLocal().filter((b) => !skip.has(b.id));
  if (localOnly.length && (await currentUserId()) === uid) {
    await createPublicClient()
      .from('saved_facilities')
      .upsert(
        localOnly.map((b) => ({ user_id: uid, facility_id: b.id, data: b })),
        { onConflict: 'user_id,facility_id' },
      );
  }
}

export async function saveBookmark(bookmark: SavedRecord): Promise<void> {
  const list = loadSavedLocal();
  if (!list.some((b) => b.id === bookmark.id)) {
    list.push(bookmark);
    writeLocal(list);
  }
  const pending = loadPendingDeletes();
  if (pending.includes(bookmark.id)) writePendingDeletes(pending.filter((v) => v !== bookmark.id));

  try {
    const uid = await currentUserId();
    if (!uid) return;
    await createPublicClient()
      .from('saved_facilities')
      .upsert({ user_id: uid, facility_id: bookmark.id, data: bookmark }, { onConflict: 'user_id,facility_id' });
  } catch { /* 로컬엔 남아 다음 syncSaved 에서 업로드 */ }
}

export async function removeBookmark(id: string): Promise<void> {
  writeLocal(loadSavedLocal().filter((b) => b.id !== id));
  // currentUserId 의 await 보다 먼저 — deleteWithPending 은 첫 await 전에 보류 목록을 동기로 쓴다.
  // 로그인 확인을 기다리는 사이 syncSaved 가 끼어들어도 삭제 중인 장소를 되살리지 않는다.
  await deleteWithPending(id, {
    loadPending: loadPendingDeletes,
    writePending: writePendingDeletes,
    deleteRemote: async (target) => {
      const uid = await currentUserId(); // 확인 실패는 던져 보류로 남긴다
      if (!uid) return true; // 비로그인 — 지울 원격이 없으니 보류에서 뺀다
      return deleteRemote(uid, target);
    },
  });
}

export async function clearSavedAll(): Promise<void> {
  const ids = loadSavedLocal().map((b) => b.id);
  writeLocal([]);
  // removeBookmark 와 같은 순서 — 첫 await 전에 보류 목록에 먼저 넣고, 전체 삭제가 성공하면 뺀다.
  writePendingDeletes([...new Set([...loadPendingDeletes(), ...ids])]);
  const cleared = new Set(ids);
  const dropPending = () => writePendingDeletes(loadPendingDeletes().filter((id) => !cleared.has(id)));
  try {
    const uid = await currentUserId();
    if (!uid) {
      dropPending(); // 비로그인 — 지울 원격이 없다
      return;
    }
    const { error } = await createPublicClient()
      .from('saved_facilities')
      .delete()
      .eq('user_id', uid);
    if (!error) dropPending();
  } catch { /* 보류 목록에 남아 다음 syncSaved 가 지운다 */ }
}
