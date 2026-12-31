// Kusabit Wallet（window.catapult）で署名する流れの確認。 実行: npx tsx dev-tests/kusabit-sign.test.ts
const win: any = {};
(globalThis as any).window = win;

const { signMosaicSupplyChange, symbolSigningPayload } = await import('../src/lib/symbol/tx');
const { signMaybeSss } = await import('../src/lib/symbol/sssSign');
const { keyPairFromPrivateKey, signData } = await import('../src/lib/symbol/crypto');
const { getNetworkConfig } = await import('../src/lib/symbol/network');
const { SssError, cosignWithSss, externalSigner, readSssAccount, sssState } = await import('../src/lib/sss');

let pass = 0, fail = 0;
const ok = (cond: boolean, name: string) => { if (cond) pass += 1; else { fail += 1; console.error('NG:', name); } };

const cfg = getNetworkConfig('testnet');
const PRIV = '22'.repeat(32);
const pubKey = keyPairFromPrivateKey(PRIV).publicKey.toUpperCase();
const params = {
  signerPublicKey: pubKey, networkByte: cfg.networkByte, mosaicId: '0123456789ABCDEF',
  action: 'increase' as const, delta: 1000n, feeMultiplier: 100, deadline: 1_000_000n,
};
const toBytes = (hex: string) => Uint8Array.from(hex.match(/../g) ?? [], (h) => parseInt(h, 16));
const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('').toUpperCase();

let received = '';
win.catapult = {
  isKusabistWallet: true,
  getActiveAccount: () => ({ name: 'test', publicKey: pubKey, networkType: cfg.networkByte }),
  requestSignTransaction: async (p: string) => {
    received = p;
    const tx = toBytes(p);
    tx.set(Uint8Array.from(signData(PRIV, symbolSigningPayload(cfg.generationHash, tx))), 8);
    return toHex(tx);
  },
};

const direct = signMosaicSupplyChange(PRIV, cfg.generationHash, params);
const viaSss = await signMaybeSss('', pubKey, cfg.networkByte, () => signMosaicSupplyChange('', cfg.generationHash, params));
ok(viaSss.payload === direct.payload && viaSss.hash === direct.hash, 'Kusabit 経由の署名が、秘密鍵で直接署名した結果と完全に同じ');
ok(received.slice(16, 16 + 128) === '0'.repeat(128), 'Kusabit には署名前（署名がゼロ）のトランザクションを渡す');

ok(externalSigner() === 'kusabit' && sssState() === 'ready' && readSssAccount()?.publicKey === pubKey, 'catapult を署名の相手として読める');
try { await cosignWithSss({ expectedPublicKey: pubKey, networkByte: cfg.networkByte, payload: '00', aggregateHash: '00'.repeat(32) }); ok(false, '連署は止まる'); }
catch (e) { ok(e instanceof SssError && e.kind === 'cosign_unsupported', '連署は止まる'); }
win.catapult.requestSignTransaction = async () => { throw new Error('cancel'); };
try { await signMaybeSss('', pubKey, cfg.networkByte, () => signMosaicSupplyChange('', cfg.generationHash, params)); ok(false, '拒否は止まる'); }
catch (e) { ok(e instanceof SssError && e.kind === 'rejected', '拒否は止まる'); }
// 公式の window.catapult: 接続を許可するまで、アカウントの読み取りは Unauthorized を投げる。
const { connectKusabit } = await import('../src/lib/kusabit');
const read = win.catapult.getActiveAccount;
let connected = false, refuse = true;
win.catapult.getActiveAccount = () => { if (!connected) throw Object.assign(new Error('Unauthorized'), { code: 'Unauthorized' }); return read(); };
win.catapult.requestPermissions = async () => { if (refuse) throw Object.assign(new Error('UserRejected'), { code: 'UserRejected' }); connected = true; };
ok(readSssAccount() === null, '接続前はアカウントが読めない');
ok((await connectKusabit().then(() => '', (e) => e.code)) === 'UserRejected', '接続を断られたら、そのコードが返る');
refuse = false;
await connectKusabit();
ok(readSssAccount()?.publicKey === pubKey, '接続を許可すると、アカウントが読める');
for (const [code, kind] of [['Unauthorized', 'unauthorized'], ['Busy', 'busy']] as const) {
  win.catapult.requestSignTransaction = async () => { throw Object.assign(new Error(code), { code }); };
  try { await signMaybeSss('', pubKey, cfg.networkByte, () => signMosaicSupplyChange('', cfg.generationHash, params)); ok(false, code); }
  catch (e) { ok(e instanceof SssError && e.kind === kind, `${code} は ${kind} になる`); }
}
win.SSS = { activePublicKey: pubKey };
ok(externalSigner() === 'sss', 'SSS があれば SSS を使う');

console.log(`kusabit-sign: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
