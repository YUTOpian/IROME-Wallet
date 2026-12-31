// Kusabit Wallet のアカウントごとに、プロファイルが切り替わることの確認。 実行: npx tsx dev-tests/kusabit-accounts.test.ts
const win: any = {};
(globalThis as any).window = win;
const mem = new Map<string, string>();
(globalThis as any).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); }, removeItem: (k: string) => { mem.delete(k); } };

const { Storage, WalletsHelper } = await import('../src/lib/storage');
const { followKusabitAccount } = await import('../src/lib/kusabitFollow');
const { keyPairFromPrivateKey } = await import('../src/lib/symbol/crypto');

let pass = 0, fail = 0;
const ok = (cond: boolean, name: string) => { if (cond) pass += 1; else { fail += 1; console.error('NG:', name); } };

// 保存先は、テストの中だけのメモリにする。
let saved: any = null;
Storage.loadWallets = async () => saved ?? (saved = new (await import('../src/lib/wallet')).Wallets());
Storage.saveWallets = async (w: any) => { saved = w; };

const a = keyPairFromPrivateKey('22'.repeat(32)).publicKey.toUpperCase();
const b = keyPairFromPrivateKey('33'.repeat(32)).publicKey.toUpperCase();

ok((await followKusabitAccount('A', a)) === null, 'まだ何も使っていないときは、作らない');
await WalletsHelper.addSssProfile('A', a, true);
ok((await followKusabitAccount('A', a)) === null, '同じアカウントなら何もしない');
ok((await followKusabitAccount('B', b))?.publicKey === b, 'B に切り替えると、B のプロファイルになる');
ok((await followKusabitAccount('A', a))?.publicKey === a, 'A に戻すと、A のプロファイルに戻る');

console.log(`kusabit-accounts: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
