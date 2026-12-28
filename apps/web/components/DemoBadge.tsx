'use client';

// 데모 모드 공통 UI — '저장되지 않음' 토스트.

import { toast } from 'sonner';
import { useT } from '@/lib/i18n/I18nProvider';

/** 쓰기 동작 자리에 붙이는 안내 — 데모에서는 어떤 버튼도 서버를 부르지 않는다. */
export function useDemoToast() {
  const t = useT();
  return () => {
    toast(t('demo.noSave'));
  };
}
