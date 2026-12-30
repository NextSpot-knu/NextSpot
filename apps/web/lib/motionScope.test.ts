// framer-motion(47KB gzip)은 쓰는 경로에서만 받는다 — 공용 껍데기(app/layout.tsx)가 끌어오면 모든 화면이 무거워지고,
// framer 를 쓰는 경로에 MotionProvider 가 없으면 그 화면만 OS 의 '동작 줄이기' 를 무시한다. 둘 다 눈에 띄지 않아 여기서 잠근다.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB = join(dirname(fileURLToPath(import.meta.url)), '..');
const FRAMER = 'framer-motion';

function resolve(from: string, spec: string): string | null {
  if (spec === FRAMER || spec.startsWith(`${FRAMER}/`)) return FRAMER;
  const base = spec.startsWith('@/') ? join(WEB, spec.slice(2)) : spec.startsWith('.') ? join(dirname(from), spec) : null;
  if (!base) return null;
  return [base, `${base}.ts`, `${base}.tsx`, join(base, 'index.ts'), join(base, 'index.tsx')]
    .find((f) => existsSync(f) && statSync(f).isFile()) ?? null;
}

/** entry 에서 import·export from·import() 를 따라가면 framer-motion 에 닿는가(타입만 가져오는 import 는 뺀다). */
function reachesFramer(entry: string): boolean {
  const seen = new Set<string>();
  const queue = [entry];
  for (let file = queue.pop(); file; file = queue.pop()) {
    if (file === FRAMER) return true;
    if (seen.has(file) || !/\.tsx?$/.test(file)) continue;
    seen.add(file);
    for (const [, spec] of readFileSync(file, 'utf8').matchAll(/^(?!\s*(?:import|export)\s+type\b).*(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/gm)) {
      const next = resolve(file, spec);
      if (next) queue.push(next);
    }
  }
  return false;
}

const app = join(WEB, 'app');
assert.equal(reachesFramer(join(app, 'layout.tsx')), false, '공용 껍데기가 framer-motion 을 다시 끌어온다');

const routes = (readdirSync(app, { recursive: true }) as string[])
  .filter((f) => /(^|[\\/])page\.tsx$/.test(f))
  .map((f) => join(app, f))
  .filter(reachesFramer);
assert.ok(routes.length >= 4, `framer 를 쓰는 경로를 찾지 못했다: ${routes.length}`);
for (const page of routes) {
  let covered = false;
  for (let dir = dirname(page); dir !== app; dir = dirname(dir)) {
    const layout = join(dir, 'layout.tsx');
    covered ||= existsSync(layout) && /from ['"]@\/components\/shell\/MotionProvider['"]/.test(readFileSync(layout, 'utf8'));
  }
  assert.ok(covered, `${page} 는 framer-motion 을 쓰는데 MotionProvider 로 감싸는 layout.tsx 가 없다`);
}

console.log(`motion scope tests passed (${routes.length} routes)`);
