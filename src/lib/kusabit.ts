// Kusabit Wallet（KeyStone）の内蔵ブラウザが入れる `window.catapult` を、SSS Extension と同じ形にそろえる。
// 接続と取引への署名は、公式の @kusabist/catapult-client を使う（https://wallet.kusabist.one/developers）。
// 秘密鍵はウォレット側にあり、このアプリは公開鍵の読み取りと、署名の依頼だけをする。連署の API は無い。
//
// 文章への署名（`kusabitSignMessage`）は、公式資料の公開前の調査をもとにした形のまま。公式の signData
// （Kusabit 0.0.2 以降）は署名するバイト列が違い、この関数では扱えない。
import { getWallet } from '@kusabist/catapult-client';

interface KusabitAccount { name?: string; publicKey?: string; networkType?: number }

interface KusabitApi {
  isKusabistWallet?: boolean;
  getActiveAccount: () => KusabitAccount | undefined;
  requestSignTransaction: (payload: string) => Promise<string>;
  requestSignData?: (data: string, options: { description: string }) => Promise<KusabitSignedData>;
}

export interface KusabitSignedData { originalData: string; signature: string; signerPublicKey: string; prefix?: string }

declare global {
  interface Window { catapult?: KusabitApi }
}

export function kusabitApi(): KusabitApi | null {
  const api = typeof window === 'undefined' ? undefined : window.catapult;
  return api?.isKusabistWallet === true ? api : null;
}

/** 返事が来ないまま画面が固まらないように、ウォレットを待つ時間に付ける上限。 */
const REPLY_TIMEOUT_MS = 180_000;

async function officialWallet() {
  const wallet = await getWallet();
  if (!wallet) throw new Error('Kusabit Wallet is not available');
  return wallet;
}

/**
 * 接続の許可を求める（これが済むまで、アカウントは読めない）。接続済みなら確認画面は出ない。
 * ボタンが押されたときに呼ぶこと。失敗は CatapultError、時間切れは name が TimeoutError の例外。
 */
export async function connectKusabit(): Promise<void> {
  const wallet = await officialWallet();
  await wallet.connect({ signal: AbortSignal.timeout(REPLY_TIMEOUT_MS) });
}

/** `window.SSS` と同じ形の窓口。値は読むたびに取り直す（アカウントの切り替えに追いつく）。 */
export function kusabitAsSss(api: KusabitApi) {
  let payload = '';
  const account = (): KusabitAccount => {
    try { return api.getActiveAccount() ?? {}; } catch { return {}; }
  };
  return {
    get activePublicKey() { return account().publicKey; },
    get activeNetworkType() { return account().networkType; },
    get activeName() { return account().name; },
    setTransactionByPayload: (next: string) => { payload = next; },
    requestSign: async () => ({
      payload: await (await officialWallet()).signTransaction(payload, { signal: AbortSignal.timeout(REPLY_TIMEOUT_MS) }),
    }),
    requestSignCosignatureTransaction: undefined,
  };
}

/**
 * 文章への署名を Kusabit Wallet に頼む。Kusabit は文章の前に `prefix` を付けて署名するので、
 * 返す `message` は実際に署名された全文（prefix＋本文）にする。こうすると既存の検証でそのまま確かめられる。
 */
export async function kusabitSignMessage(message: string, description: string, expectedPublicKey: string): Promise<{ message: string; signature: string }> {
  const api = kusabitApi();
  if (!api?.requestSignData) throw new Error('requestSignData is not available');
  const res = await api.requestSignData(message, { description });
  if (res.originalData !== message || res.signerPublicKey?.toUpperCase() !== expectedPublicKey.toUpperCase() || !/^[0-9a-fA-F]{128}$/.test(res.signature)) {
    throw new Error('unexpected response from Kusabit Wallet');
  }
  return { message: (res.prefix ?? '') + message, signature: res.signature.toUpperCase() };
}
