// 秘密鍵でインポートしたプロファイル（ニーモニックなし）：インデックスのアカウントは追加できず、秘密鍵のインポートはできること。
// ニーモニックのあるプロファイル・閲覧用プロファイルとの区別も確かめる。
// 実行: npx tsx dev-tests/key-profile.test.ts（メモリ上のストレージ、通信なし）
const mem = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => { mem.set(k, String(v)); },
  removeItem: (k: string) => { mem.delete(k); },
  clear: () => mem.clear(),
  key: (i: number) => Array.from(mem.keys())[i] ?? null,
  get length() { return mem.size; },
};
const { Storage, WalletsHelper, Wallet } = await import('../src/lib/storage');
const { setChain } = await import('../src/lib/chain');
const { accountFromPrivateKey } = await import('../src/lib/accounts');

let failed = 0;
function check(name: string, ok: boolean, detail = '') {
  if (!ok) failed += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` ${detail}`}`);
}

Storage.setup();
setChain('symbol');

// --- 1. 秘密鍵だけのプロファイル（インポート画面の「秘密鍵」、キーストア） -----------------------------
const keyAccount = accountFromPrivateKey('11'.repeat(32), 'symbol');
const built = await WalletsHelper.buildProfileFromKey('from key', { chain: 'symbol', publicKey: keyAccount.publicKey, privateKey: keyAccount.privateKey }, 'password1');
check('a profile can be built from a private key', built !== 'exists');
if (built === 'exists') process.exit(1);
await WalletsHelper.addProfile([built], built.id, 'password1');

check('it is a key profile', await WalletsHelper.isKeyProfile(built.id));
check('it has no recovery phrase', !built.hasMnemonic() && built.accountIndex === null);
check('its key can be read back with the password', (await WalletsHelper.decryptKey(built.id, 'password1'))?.toUpperCase() === keyAccount.privateKey.toUpperCase());

const other = accountFromPrivateKey('22'.repeat(32), 'symbol');
const before = (await WalletsHelper.gets()).length;
check('another private key can be imported into it', (await WalletsHelper.addImportedKeyToProfile(built.id, other.publicKey, other.privateKey, 'password1', 'symbol')) === 'added');
check('one account was added', (await WalletsHelper.gets()).length === before + 1);
check('it is still a key profile', await WalletsHelper.isKeyProfile(built.id));
const derived = await WalletsHelper.addNextDerivedAccount(built.id, 'password1');
check('a next index cannot be derived (no phrase)', derived.status === 'no-mnemonic');
check('importing the same key again as a new profile is refused', (await WalletsHelper.buildProfileFromKey('again', { chain: 'symbol', publicKey: keyAccount.publicKey, privateKey: keyAccount.privateKey }, 'password1')) === 'exists');

// --- 2. ニーモニックのプロファイルは、これまでどおり追加できる -----------------------------------------
const accounts = [0, 1].map((i) => ({ index: i, publicKey: `${i}`.repeat(64), privateKey: `${i + 3}`.repeat(64) }));
const seed = await WalletsHelper.createProfileWithMnemonic('seed', 'word '.repeat(24).trim(), 'pw', accounts);
await WalletsHelper.addProfile(seed, seed[0].id, 'pw');
check('a mnemonic profile is not a key profile', !(await WalletsHelper.isKeyProfile(seed[0].id)));
const third = accountFromPrivateKey('33'.repeat(32), 'symbol');
check('a key can still be imported into a mnemonic profile', (await WalletsHelper.addImportedKeyToProfile(seed[0].id, third.publicKey, third.privateKey, 'pw', 'symbol')) === 'added');
check('and it stays a mnemonic profile', !(await WalletsHelper.isKeyProfile(seed[0].id)));

// --- 3. 閲覧用プロファイルは、秘密鍵のプロファイルではない ---------------------------------------------
const watch = await WalletsHelper.addWatchProfile('watch', 'symbol', 'NAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA');
check('a view-only profile is not a key profile', !(await WalletsHelper.isKeyProfile(watch.id)));

if (failed > 0) {
  console.log(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log('\nall checks passed');
