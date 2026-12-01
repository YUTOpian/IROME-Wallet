// 旧形式（CryptoJS）の暗号文が残るアカウントを、鍵を開いたときの移行で、すべて現在の形式（v3）にそろえることの確認（メモリ上のストレージで実行）。
// 以前は、秘密鍵・預かっている鍵・ニーモニックだけが保存し直され、テストネット鍵とハーベスト鍵は旧形式のまま残っていた
// （そのため毎回移行が走り、旧形式の検証器 bcrypt も捨てられなかった）。
// 実行: npx tsx dev-tests/legacy-migration-complete.test.ts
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
const { isLegacyCipher } = await import('../src/lib/secretCrypto');
const CryptoJS = ((await import('crypto-js')) as any).default;

let failed = 0;
function check(name: string, ok: boolean, detail = '') {
  if (!ok) failed += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` ${detail}`}`);
}

const PW = 'correct-horse-battery';
const SECRET = 'BB'.repeat(32);
const TESTNET_SECRET = 'CC'.repeat(32);

Storage.setup();
setChain('symbol');
const w = await Wallet.createWithKeys('legacy', 'AA'.repeat(32), SECRET, PW, 'symbol');
// 秘密鍵とテストネット鍵を、旧形式（CryptoJS のパスフレーズ方式）に差し替えてから保存する。
w.encryptedSecret = CryptoJS.AES.encrypt(SECRET, PW).toString();
w.testnetPublicKey = 'DD'.repeat(32);
w.encryptedTestnetSecret = CryptoJS.AES.encrypt(TESTNET_SECRET, PW).toString();
await WalletsHelper.addProfile([w], w.id, PW);

check('legacy ciphers are present before', (await WalletsHelper.get(w.id))!.hasLegacyCipher());

// 間違ったパスワードでは、何も変わらない（null のまま、旧形式のまま）。
check('wrong password does not open the key', (await WalletsHelper.decryptKey(w.id, 'nope-nope-nope')) === null);
check('wrong password leaves the legacy ciphers', (await WalletsHelper.get(w.id))!.hasLegacyCipher());

// 正しいパスワードで開くと、移行が走る。
check('right password opens the key', (await WalletsHelper.decryptKey(w.id, PW)) === SECRET);
const after = (await WalletsHelper.get(w.id))!;
check('secret is migrated', !isLegacyCipher(after.encryptedSecret));
check('testnet secret is migrated too', !isLegacyCipher(after.encryptedTestnetSecret), after.encryptedTestnetSecret.slice(0, 12));
check('nothing is left in the legacy form', !after.hasLegacyCipher());

// 移行しても、同じパスワードで同じ中身が開く。
check('the key still opens after migration', (await WalletsHelper.decryptKey(w.id, PW)) === SECRET);
check('the testnet secret still opens after migration', (await after.decryptSecret(PW)) === SECRET && (await (await import('../src/lib/secretCrypto')).decryptString(after.encryptedTestnetSecret, PW)) === TESTNET_SECRET);

process.exit(failed === 0 ? 0 : 1);
