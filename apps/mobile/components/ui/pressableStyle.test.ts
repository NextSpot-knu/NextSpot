// RN Pressable 의 style 함수는 네이티브에서 NativeWind 가 버린다 — 확인 토스트의 검은 바탕이 사라져 흰 글자만 남았다(12-31).
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const found = ['app', 'components', 'features'].flatMap((dir) => readdirSync(dir, { recursive: true, encoding: 'utf8' })
  .filter((name) => name.endsWith('.tsx'))
  .map((name) => join(dir, name))
  .filter((file) => /\bstyle=\{\s*(\([^)]*\)|\w+)\s*=>/.test(readFileSync(file, 'utf8'))));

assert.deepEqual(found, [], 'style 에 함수를 주지 말고 ~/components/ui 의 Pressable 이나 active: 클래스를 쓴다');
console.log('pressableStyle ok');
