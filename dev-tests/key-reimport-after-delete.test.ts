// 秘密鍵のプロファイルを削除したあと、同じ秘密鍵をもう一度インポートできること。
// 同じ鍵が別のプロファイルに残っているときは、断るだけでなく、どのプロファイルにあるかが分かること。
// 実行: npx tsx dev-tests/key-reimport-after-delete.test.ts（メモリ上のストレージ、通信なし）
const mem = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => { mem.set(k, String(v)); },
  removeItem: (k: string) => { mem.delete(k); },
  clear: () => mem.clear(),
  key: (i: number) => Array.from(mem.keys())[i] ?? null,
  get length() { return mem.size; },
};
const { Storage, WalletsHelper } = await import('../src/lib/storage');
const { setChain } = await import('../src/lib/chain');
const { accountFromPrivateKey } = await import('../src/lib/accounts');

let failed = 0;
function check(name: string, ok: boolean, detail = '') {
  if (!ok) failed += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` ${detail}`}`);
}

Storage.setup();
setChain('symbol');

const key = accountFromPrivateKey('11'.repeat(32), 'symbol');
const input = { chain: 'symbol' as const, publicKey: key.publicKey, privateKey: key.privateKey };

// --- 1. 作る → 削除 → 同じ鍵でもう一度作れる ------------------------------------------------------
const first = await WalletsHelper.buildProfileFromKey('first', input, 'password1');
if (first === 'exists') { console.log('FAIL first build'); process.exit(1); }
await WalletsHelper.addProfile([first], first.id, 'password1');
check('while it is saved, the same key is refused', (await WalletsHelper.buildProfileFromKey('again', input, 'password1')) === 'exists');
const holder = await WalletsHelper.findKeyHolderInfo('symbol', key.publicKey.toLowerCase());
check('the holder is found (case-insensitive) and named', holder?.profileName === 'first' && holder.hidden === false);

// 鍵を1本足したプロファイルも、まるごと消える
const extra = accountFromPrivateKey('22'.repeat(32), 'symbol');
await WalletsHelper.addImportedKeyToProfile(first.id, extra.publicKey, extra.privateKey, 'password1', 'symbol');
const extraId = (await WalletsHelper.gets()).find((w) => w.publicKey.toUpperCase() === extra.publicKey.toUpperCase())!.id;
await WalletsHelper.delete(extraId); // どのアカウントから消しても、プロファイル全体が消える
check('nothing is left after deleting the profile', (await WalletsHelper.gets()).length === 0);
check('no holder is reported any more', (await WalletsHelper.findKeyHolderInfo('symbol', key.publicKey)) === null);
const again = await WalletsHelper.buildProfileFromKey('second', input, 'password1');
check('the same key can be imported again', again !== 'exists');
if (again !== 'exists') await WalletsHelper.addProfile([again], again.id, 'password1');

// 公開鍵が空の閲覧用アカウントは、鍵の重複には数えない
await WalletsHelper.addWatchProfile('watch', 'symbol', 'NAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA');
check('a view-only account never counts as a holder of an empty key', (await WalletsHelper.findKeyHolderInfo('symbol', '')) === null);

// --- 2. 別のプロファイルに、非表示のアカウントとして同じ鍵があるとき --------------------------------
const other = accountFromPrivateKey('33'.repeat(32), 'symbol');
const seed = await WalletsHelper.createProfileWithMnemonic('seed', 'word '.repeat(24).trim(), 'pw', [{ index: 0, publicKey: other.publicKey, privateKey: other.privateKey }]);
seed[0].hidden = true;
await WalletsHelper.addProfile(seed, seed[0].id, 'pw');
const hiddenHolder = await WalletsHelper.findKeyHolderInfo('symbol', other.publicKey);
check('a hidden account of another profile is reported as hidden', hiddenHolder?.profileName === 'seed' && hiddenHolder.hidden === true);
check('and it still blocks a duplicate profile', (await WalletsHelper.buildProfileFromKey('dup', { chain: 'symbol', publicKey: other.publicKey, privateKey: other.privateKey }, 'password1')) === 'exists');

if (failed > 0) {
  console.log(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log('\nall checks passed');
