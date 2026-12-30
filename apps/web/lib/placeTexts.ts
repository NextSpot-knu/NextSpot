// 장소 소개글(원문 overview · 번역 features.overview_i18n) — 장소 목록(/infrastructures)은 싣지 않는다(목록의 절반이 넘는 무게였다).
// 추천 응답에는 들어 있다. 글 없이 열린 카드만 Supabase 에서 그 장소 한 행을 읽는다. 읽는 함수는 웹·앱이 각자 넘긴다(여기는 순수).

export interface PlaceTexts {
  overview: string | null;
  overviewI18n: Record<string, string> | null;
}

type Features = Record<string, unknown> | null | undefined;
/** 소개글 판정이 읽는 장소 필드 — 지도 목록 · 추천 응답 · 저장 북마크가 모두 이 모양을 채운다. */
export interface PlaceLike {
  id?: string;
  contentid?: string | null;
  overview?: string | null;
  features?: Features;
}

/** facilities 한 행에서 읽는 두 칸. */
export const PLACE_TEXTS_SELECT = 'overview, overview_i18n:features->overview_i18n';

/** API 응답은 camelCase, Supabase 직접 읽기는 원래 이름 그대로다. */
export function overviewI18nOf(features: Features): Record<string, string> | null {
  return ((features?.overviewI18n ?? features?.overview_i18n) as Record<string, string> | null | undefined) ?? null;
}

/**
 * 소개가 있을 장소인데 글이 실려 오지 않았나. 소개는 관광공사(TourAPI) 장소에만 있다 — 나머지는 묻지 않는다.
 * overview 를 아예 넘기지 않는 화면(저장 상세)은 번역만 보여 준다 → 한국어에서는 물을 것이 없다.
 */
export function placeTextsMissing(place: PlaceLike | null | undefined, locale: string): boolean {
  if (!place || (!place.contentid && place.features?.source !== 'tourapi')) return false;
  if (place.overview || overviewI18nOf(place.features)) return false;
  return place.overview !== undefined || locale !== 'ko';
}

/** 빈 자리만 채운다 — 이미 있는 글은 바꾸지 않고, overview 를 넘기지 않은 화면에는 번역만 넣는다. */
export function fillPlaceTexts<T extends PlaceLike>(place: T, texts: PlaceTexts | null | undefined): T {
  if (!texts) return place;
  const filled = { ...place };
  if (place.overview !== undefined && !place.overview) filled.overview = texts.overview;
  if (texts.overviewI18n && !overviewI18nOf(place.features)) {
    filled.features = { ...place.features, overviewI18n: texts.overviewI18n };
  }
  return filled;
}

/** 장소별로 한 번만 읽는다(진행 중인 것은 나눠 쓴다). 실패는 null 이고 담아 두지 않는다 — 다음에 열 때 다시 묻는다. */
export function createPlaceTextsStore(read: (id: string) => PromiseLike<{ data: unknown; error: unknown }>) {
  const loaded = new Map<string, PlaceTexts>();
  const inflight = new Map<string, Promise<PlaceTexts | null>>();
  return {
    get: (id: string): PlaceTexts | null => loaded.get(id) ?? null,
    load(id: string): Promise<PlaceTexts | null> {
      const known = loaded.get(id);
      if (known) return Promise.resolve(known);
      const running = inflight.get(id);
      if (running) return running;
      const mine = Promise.resolve()
        .then(() => read(id))
        .then(({ data, error }) => {
          if (error) return null;
          const row = data as { overview?: string | null; overview_i18n?: Record<string, string> | null } | null;
          const texts = { overview: row?.overview ?? null, overviewI18n: row?.overview_i18n ?? null };
          loaded.set(id, texts);
          return texts;
        })
        .catch(() => null)
        .finally(() => { inflight.delete(id); });
      inflight.set(id, mine);
      return mine;
    },
  };
}
