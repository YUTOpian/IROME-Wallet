// SSS Extension のプロファイルの「テストXYMを返還」：秘密鍵を使わず、拡張の署名で送れるか（通信はすべて模擬）。
// 実行: npx tsx dev-tests/testnet-return-sss.test.ts
const win: any = {};
(globalThis as any).window = win;

const { setNetwork, setCustomNodeUrl } = await import('../src/lib/symbol/network');
const { NETWORKS } = await import('../src/lib/symbol/constants');
const { hexToBytes, keyPairFromPrivateKey, signData } = await import('../src/lib/symbol/crypto');
const { symbolSigningPayload } = await import('../src/lib/symbol/tx');
const { executeTestnetReturn } = await import('../src/lib/testnetReturn');
const { SssError } = await import('../src/lib/sss');

let pass = 0, fail = 0;
const ok = (cond: boolean, name: string) => { if (cond) pass += 1; else { fail += 1; console.error('NG:', name); } };

const PRIV = '11'.repeat(32);
const PUB: string = keyPairFromPrivateKey(PRIV).publicKey.toUpperCase();
const announced: string[] = [];
(globalThis as any).fetch = async (url: any, init?: any) => {
  const path = new URL(String(url)).pathname;
  const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
  if (init?.method === 'PUT' && path === '/transactions') { announced.push(JSON.parse(init.body).payload); return json({}); }
  if (path.startsWith('/accounts/')) return json({ account: { mosaics: [{ id: NETWORKS.testnet.currencyMosaicId, amount: '5000000' }] } });
  if (path === '/network/fees/transaction') return json({ averageFeeMultiplier: 100, medianFeeMultiplier: 100, highestFeeMultiplier: 100, lowestFeeMultiplier: 100, minFeeMultiplier: 100 });
  if (path === '/node/time') return json({ communicationTimestamps: { receiveTimestamp: '1000000000' } });
  if (path.startsWith('/transactionStatus/')) return json({ group: 'unconfirmed', code: 'Success' });
  if (path.startsWith('/mosaics')) return json({ mosaic: { divisibility: 6 } });
  return new Response('{}', { status: 404 });
};

setNetwork('testnet');
setCustomNodeUrl('testnet', 'https://node.invalid:3001');
let unsigned = '';
let asked = 0;
win.isAllowedSSS = () => true;
win.SSS = {
  activePublicKey: PUB, activeNetworkType: 152, activeName: 'test',
  setTransactionByPayload: (p: string) => { unsigned = p; },
  requestSign: async () => {
    asked += 1;
    const tx = hexToBytes(unsigned);
    const signed = Uint8Array.from(tx);
    signed.set(signData(PRIV, symbolSigningPayload(NETWORKS.testnet.generationHash, tx)), 8);
    return { payload: Array.from(signed, (x) => x.toString(16).padStart(2, '0')).join('').toUpperCase() };
  },
};

const address = 'TCNQVXTIQIDQOGTYW6HLZ5TLJALE2BO6VMIAHUA';
const result = await executeTestnetReturn('symbol', address, { privateKey: '', publicKey: PUB, sss: true });
ok(asked === 1, 'SSS に1回だけ署名を頼む');
ok(announced.length === 1 && announced[0].slice(16, 144) !== '0'.repeat(128), '署名の入ったトランザクションを送る');
ok(result.plan.amount === result.plan.balance - result.plan.fee && result.hash.length === 64, '残高から手数料を引いた全額');

win.SSS.requestSign = async () => { throw new Error('denied'); };
try { await executeTestnetReturn('symbol', address, { privateKey: '', publicKey: PUB, sss: true }); ok(false, '拒否したら送らない'); }
catch (e) { ok(e instanceof SssError && e.kind === 'rejected' && announced.length === 1, '拒否したら送らない'); }

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
