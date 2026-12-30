'use client';

import { useEffect, useState } from 'react';
import { createPlaceTextsStore, placeTextsMissing, PLACE_TEXTS_SELECT, type PlaceLike, type PlaceTexts } from './placeTexts';
import { createPublicClient } from './supabase';

/** 이 세션에서 읽은 소개글 — 카드와 저장(/main handlePutOff)이 나눠 쓴다. */
export const placeTexts = createPlaceTextsStore((id) =>
  createPublicClient().from('facilities').select(PLACE_TEXTS_SELECT).eq('id', id).maybeSingle()
    .retry(false)); // 기본 재시도(1·2·4초)를 기다리면 오프라인에서 빈 소개 자리가 7초 남는다 — 다시 열 때 묻는다

/**
 * 카드가 열릴 때 소개글이 실려 오지 않았으면 그 장소 한 행을 읽는다. 실패는 조용하고, 상세를 열고 닫거나 카드를 다시 열면
 * 다시 묻는다. waiting 은 '올 글이 아직 안 왔다' — 상세가 이미 열려 있으면 그 자리를 비워 두는 데 쓴다.
 * canRead=false — 브라우저가 못 읽는 지역(내부 검증 지역은 서버가 글을 실어 준다).
 */
export function usePlaceTexts(
  place: PlaceLike | null | undefined,
  { locale, canRead, detailsOpen }: { locale: string; canRead: boolean; detailsOpen: boolean },
): { texts: PlaceTexts | null; waiting: boolean } {
  const id = canRead && place?.id && placeTextsMissing(place, locale) ? String(place.id) : null;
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
