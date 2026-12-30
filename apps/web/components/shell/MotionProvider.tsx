'use client';

import { MotionConfig } from 'framer-motion';

/**
 * Framer Motion 전환이 OS의 '동작 줄이기' 설정을 일관되게 따르게 한다. 모든 화면이 framer 를 내려받지 않도록 공용 껍데기가 아니라
 * framer 를 쓰는 경로의 layout.tsx(main · course · saved · explore)가 감싼다 — 새 화면에서 framer 를 쓰면 거기에도 둔다.
 */
export default function MotionProvider({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
