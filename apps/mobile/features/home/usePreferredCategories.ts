// 핀 점수에 쓰는 선호 분류 — 로그인했으면 Supabase users.preferred_categories(웹 page.tsx 1165-1172), 없으면 빈 목록(전체 균등).
// 실패는 조용히 빈 목록 — 핀 순서가 조금 달라질 뿐 화면을 막지 않는다.
import { useEffect, useState } from 'react';

import { createPublicClient } from '~/lib/core/supabase';

const NONE: readonly string[] = [];

export function usePreferredCategories(): readonly string[] {
  const [categories, setCategories] = useState<readonly string[]>(NONE);
  useEffect(() => {
    const supabase = createPublicClient();
    let userId: string | null = null;
    const load = async (id: string) => {
      try {
        const { data } = await supabase.from('users').select('preferred_categories').eq('id', id).single();
        const list = data?.preferred_categories;
        if (userId === id) setCategories(Array.isArray(list) && list.length > 0 ? list.map(String) : NONE);
      } catch {
        /* 선호를 모르면 균등 */
      }
    };
    // 구독하면 지금 세션이 INITIAL_SESSION 으로 먼저 온다 — 첫 실행(세션이 늦게 생김)과 로그인은 SIGNED_IN 으로.
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      const id = session?.user?.id ?? null;
      if (id === userId) return;
      userId = id;
      // 콜백 안에서 바로 요청하지 않는다(supabase-js 인증 잠금).
      if (id) setTimeout(() => void load(id), 0);
      else setCategories(NONE);
    });
    return () => {
      userId = null;
      data.subscription.unsubscribe();
    };
  }, []);
  return categories;
}
