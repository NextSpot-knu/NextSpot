// 소개글이 없는 채로 열린 카드(핀 · 검색 · 저장)만 그 장소 한 행을 Supabase 에서 읽는다. 판정·한 번만 읽기는 웹과 같은 순수 모듈.
//
// 웹 원본: apps/web/lib/usePlaceTexts.ts — Supabase 클라이언트가 사슬에 있어 check:shared 에 걸려 다시 씀(앱은 경주만이라 지역 판정이 없다).
import { useEffect, useState } from 'react';

import { createPlaceTextsStore, placeTextsMissing, PLACE_TEXTS_SELECT, type PlaceLike, type PlaceTexts } from '@/lib/placeTexts';
import { createPublicClient } from '~/lib/core/supabase';

const placeTexts = createPlaceTextsStore((id) =>
  createPublicClient().from('facilities').select(PLACE_TEXTS_SELECT).eq('id', id).maybeSingle()
    .retry(false)); // 기본 재시도(1·2·4초)를 기다리면 오프라인에서 빈 소개 자리가 7초 남는다 — 다시 열 때 묻는다

/** waiting = 올 글이 아직 안 왔다 — 상세가 이미 열려 있으면 그 자리를 비워 둔다. 실패는 조용하고, 상세를 여닫거나 다시 열면 다시 묻는다. */
export function usePlaceTexts(place: PlaceLike, locale: string, detailsOpen: boolean): { texts: PlaceTexts | null; waiting: boolean } {
  const id = place.id && placeTextsMissing(place, locale) ? String(place.id) : null;
  const askKey = `${id}|${detailsOpen}`;
  const [answer, setAnswer] = useState<{ id: string; askKey: string; texts: PlaceTexts | null } | null>(null);
  useEffect(() => {
    if (!id || placeTexts.get(id)) return;
    let active = true; // 다른 장소로 넘어간 뒤 온 답은 버린다(다시 열면 이미 읽은 글을 쓴다)
    void placeTexts.load(id).then((texts) => { if (active) setAnswer({ id, askKey, texts }); });
    return () => { active = false; };
  }, [id, askKey]);
  const texts = id ? (answer?.id === id ? answer.texts : null) ?? placeTexts.get(id) : null;
  return { texts, waiting: !!id && !texts && answer?.askKey !== askKey };
}
