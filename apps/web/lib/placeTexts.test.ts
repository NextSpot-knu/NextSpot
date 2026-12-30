import assert from 'node:assert/strict';
import { createPlaceTextsStore, fillPlaceTexts, overviewI18nOf, placeTextsMissing } from './placeTexts';

const i18n = { en: 'Old tomb park' };

// ── 누구에게 묻나 — 소개는 관광공사 장소에만 있다(운영 763곳 중 99곳, 2026-12-29: contentid 있는 곳과 정확히 같다) ──
const listed = { id: 'a', contentid: '126207', overview: null, features: { source: 'tourapi' } };
assert.equal(placeTextsMissing(listed, 'ko'), true);
assert.equal(placeTextsMissing({ ...listed, contentid: null, features: { source: 'kakao_discovery' } }, 'en'), false, '소개가 없는 장소는 묻지도, 자리를 비우지도 않는다');
assert.equal(placeTextsMissing({ ...listed, overview: '첨성대 옆' }, 'ko'), false, '추천 응답 · 옛 캐시처럼 이미 실려 온 글');
assert.equal(placeTextsMissing({ ...listed, features: { overview_i18n: i18n } }, 'en'), false);
assert.equal(placeTextsMissing(null, 'ko'), false);
// 저장 상세는 overview 를 넘기지 않는다 — 번역만 보여 주므로 한국어에서는 묻지 않는다.
const saved = { id: 'a', features: { source: 'tourapi' } };
assert.equal(placeTextsMissing(saved, 'en'), true);
assert.equal(placeTextsMissing(saved, 'ko'), false);

// ── 채우기 ──
const texts = { overview: '첨성대 옆', overviewI18n: i18n };
const filled = fillPlaceTexts(listed, texts);
assert.equal(filled.overview, '첨성대 옆');
assert.deepEqual(overviewI18nOf(filled.features), i18n);
assert.equal((filled.features as Record<string, unknown>).source, 'tourapi', '다른 특징은 그대로');
assert.equal(listed.overview, null, '받은 객체는 바꾸지 않는다');
assert.equal('overview' in fillPlaceTexts(saved, texts), false, '저장 상세에 한국어 원문이 새로 생기지 않는다');
assert.deepEqual(overviewI18nOf(fillPlaceTexts(saved, texts).features), i18n);
assert.equal(fillPlaceTexts({ ...listed, overview: '서버 글' }, texts).overview, '서버 글', '있는 글은 덮지 않는다');
assert.equal(fillPlaceTexts(listed, null), listed);

async function main() {
  // ── 한 번만 읽는다 · 실패는 조용하고 다음에 다시 묻는다 ──
  const asked: string[] = [];
  let mode: 'ok' | 'error' | 'throw' | 'none' = 'ok';
  const store = createPlaceTextsStore((id) => {
    asked.push(id);
    if (mode === 'throw') throw new Error('offline');
    return Promise.resolve(mode === 'ok'
      ? { data: { overview: `글 ${id}`, overview_i18n: i18n }, error: null }
      : { data: null, error: mode === 'error' ? { message: 'x' } : null });
  });
  const [one, two] = await Promise.all([store.load('a'), store.load('a')]);
  assert.deepEqual(one, { overview: '글 a', overviewI18n: i18n });
  assert.equal(two, one);
  await store.load('a');
  assert.deepEqual(asked, ['a']);
  assert.equal(store.get('a'), one);

  mode = 'throw';
  assert.equal(await store.load('b'), null);
  mode = 'error';
  assert.equal(await store.load('b'), null);
  assert.equal(store.get('b'), null);
  mode = 'ok';
  assert.equal((await store.load('b'))?.overview, '글 b');
  assert.deepEqual(asked, ['a', 'b', 'b', 'b']);

  mode = 'none'; // 글이 없는 장소 — 없다는 것도 한 번만 묻는다
  assert.deepEqual(await store.load('c'), { overview: null, overviewI18n: null });
  await store.load('c');
  assert.deepEqual(asked.filter((id) => id === 'c'), ['c']);
  console.log('placeTexts: all assertions passed');
}
void main();
