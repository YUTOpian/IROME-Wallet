// lib/random.ts（shuffled / newLocalId / newUuid）の確認。
// 実行: npx tsx dev-tests/random-helpers.test.ts
import { shuffled, newLocalId, newUuid } from '../src/lib/random';

let failed = 0;
function check(name: string, ok: boolean, detail = '') {
  if (!ok) failed += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` ${detail}`}`);
}

const src = Array.from({ length: 50 }, (_, i) => i);
const copy = [...src];
const out = shuffled(src);
check('shuffled keeps every element exactly once', [...out].sort((a, b) => a - b).join() === src.join());
check('shuffled does not change the input', src.join() === copy.join());
check('shuffled returns a new array', out !== src);
check('shuffled handles empty and single', shuffled([]).length === 0 && shuffled([7]).join() === '7');
check('shuffled actually reorders (50 items)', out.join() !== src.join());

const ids = new Set(Array.from({ length: 2000 }, () => newLocalId()));
check('newLocalId is unique over 2000 calls', ids.size === 2000, String(ids.size));
check('newLocalId is a plain alphanumeric string', [...ids].every((s) => /^[0-9a-z]{8,}$/.test(s)));

const u = newUuid('c');
check('newUuid gives a UUID when randomUUID exists', /^[0-9a-f-]{36}$/.test(u), u);
const saved = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true });
const fb = newUuid('t');
if (saved) Object.defineProperty(globalThis, 'crypto', saved);
check('newUuid falls back to prefix + time/random', /^t[0-9a-z]{8,}$/.test(fb), fb);

process.exit(failed === 0 ? 0 : 1);
