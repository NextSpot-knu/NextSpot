export interface SearchablePlace {
  name?: unknown;
  address?: unknown;
  features?: Record<string, unknown> | null;
}

const PLACE_SEARCH_ALIASES: Record<string, string[]> = {
  '아메리카노': ['커피', '에스프레소'],
  '라떼': ['카페라떼'],
  '돼지고기': ['삼겹살', '목살', '돼지갈비', '고깃집', '육류'],
  '돼지 고기': ['삼겹살', '목살', '돼지갈비', '고깃집', '육류'],
  '구이': ['고깃집', '숯불', '갈비', '삼겹살', '목살'],
  '고기': ['고깃집', '육류', '삼겹살', '목살', '갈비'],
};

const EXACT_TOKEN_ALIASES = new Set(['고기', '구이']);

// 글자마다 장소 전부에 불린다. 장소 객체는 만든 뒤 고치지 않고 새로 받는다.
const searchTexts = new WeakMap<SearchablePlace, string>();

function facilitySearchText(place: SearchablePlace): string {
  const cached = searchTexts.get(place);
  if (cached !== undefined) return cached;
  const features = place.features ?? {};
  const facts = [
    place.name,
    place.address,
    features.category,
    // snake 와 camel 을 **둘 다** 본다. 이 목록의 출처는 두 갈래다: Supabase 직조회는
    // 원형(snake)을, apiClient 경유는 keysToCamel 을 통과한 camel 을 준다. first_menu/
    // firstMenu 처럼 이미 짝이 있는 항목이 있는 반면 아래 둘은 snake 만 있어서, 실제
    // 프로덕션 경로(apiClient)에서는 업종·요리 태그가 검색에 걸리지 않았다.
    features.category_name,
    features.categoryName,
    features.cuisine_tags,
    features.cuisineTags,
    features.cuisine,
    features.first_menu,
    features.firstMenu,
    features.treat_menu,
    features.treatMenu,
    features.overview,
    features.description,
  ];
  const text = facts
    .flatMap((value) => Array.isArray(value) ? value : [value])
    .filter((value): value is string => typeof value === 'string')
    .join(' ')
    .toLowerCase()
    .replace(/\s+/g, '');
  searchTexts.set(place, text);
  return text;
}

/** 상호·주소와 저장된 실제 메뉴/업종/소개만 검색한다. 동의어는 매칭용이며 메뉴로 저장하지 않는다. */
export function facilityMatchesSearch(place: SearchablePlace, rawQuery: string): boolean {
  const query = rawQuery.trim().toLowerCase();
  if (!query) return true;
  const compactQuery = query.replace(/\s+/g, '');
  const tokens = new Set(query.match(/[0-9a-z가-힣]+/g) ?? []);
  const aliases = Object.entries(PLACE_SEARCH_ALIASES)
    .find(([key]) => EXACT_TOKEN_ALIASES.has(key) ? tokens.has(key) : query.includes(key))?.[1] ?? [];
  const terms = [compactQuery, ...aliases.map((term) => term.replace(/\s+/g, ''))];
  const haystack = facilitySearchText(place);
  return terms.some((term) => term && haystack.includes(term));
}
