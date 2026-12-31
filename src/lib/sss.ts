// SSS Extension（Symbol の署名用ブラウザ拡張）との橋渡し。
// SSS は秘密鍵を拡張の中に持ち、ページには `window.SSS`（いま選んでいるアカウントの公開鍵など）と、
// 署名を頼む関数だけを見せる。このアプリは公開鍵だけを持ち、署名のたびに拡張へ頼む。
// ページごとの許可（SSS の画面で「このサイトと連携」）が済んでいないと、`window.SSS` は使えない。
import { addressFromPublicKey, hexToBytes, verifySignature } from './symbol/crypto';
import { kusabitApi, kusabitAsSss } from './kusabit';

interface SssObject {
  activePublicKey?: string;
  activeAddress?: string;
  activeNetworkType?: number;
  activeName?: string;
  setTransactionByPayload?: (payload: string) => void;
  requestSign?: () => Promise<{ payload: string; hash?: string }>;
  requestSignCosignatureTransaction?: () => Promise<unknown>;
}

declare global {
  interface Window {
    SSS?: SssObject;
    isAllowedSSS?: () => boolean;
  }
}

/** いまの署名の相手。SSS Extension が無く、`window.catapult` があれば Kusabit Wallet。 */
export function externalSigner(): 'sss' | 'kusabit' {
  if (typeof window === 'undefined') return 'sss';
  return window.SSS === undefined && typeof window.isAllowedSSS !== 'function' && kusabitApi() ? 'kusabit' : 'sss';
}

function signerObject(): SssObject | undefined {
  const api = externalSigner() === 'kusabit' ? kusabitApi() : null;
  return api ? kusabitAsSss(api) : window.SSS;
}

export type SssState = 'missing' | 'not_allowed' | 'ready';

export interface SssAccount {
  publicKey: string; // 大文字16進（64文字）
  name: string;
  networkType: number; // 104 = メインネット、152 = テストネット
  network: 'mainnet' | 'testnet';
  /** 公開鍵から作り直したアドレス（拡張が返す値は使わない）。 */
  address: string;
}

export type SssErrorKind = 'not_ready' | 'account_mismatch' | 'network_mismatch' | 'rejected' | 'bad_response' | 'signature_mismatch' | 'cosign_unsupported' | 'unauthorized' | 'busy' | 'timeout';

export class SssError extends Error {
  kind: SssErrorKind;
  constructor(kind: SssErrorKind, message?: string) {
    super(message ?? kind);
    this.kind = kind;
  }
}

/** 再読み込みを促す知らせを出す。'network' = ネットワークの違いが分かった、'signature' = 署名が合わなかった（古い表示のせいかもしれない）。 */
function notifyNetworkMismatch(reason: 'network' | 'signature'): void {
  try { window.dispatchEvent?.(new CustomEvent(SSS_NETWORK_MISMATCH_EVENT, { detail: reason })); } catch { /* 知らせられない環境 */ }
}

/** 署名のとき、SSS とアプリのネットワークが違っていたことを知らせるイベント名（SssLinkWatcher が受けて、再読み込みを促す）。 */
export const SSS_NETWORK_MISMATCH_EVENT = 'kasane:sss-network-mismatch';

export const SSS_NETWORK_TYPE = { mainnet: 0x68, testnet: 0x98 } as const;

/** SSS が入っているか・このページが許可されているか。 */
export function sssState(): SssState {
  if (typeof window === 'undefined') return 'missing';
  if (externalSigner() === 'kusabit') return 'ready';
  const hasAllowFn = typeof window.isAllowedSSS === 'function';
  if (!hasAllowFn && window.SSS === undefined) return 'missing';
  let allowed = true;
  if (hasAllowFn) {
    try { allowed = Boolean(window.isAllowedSSS?.()); } catch { allowed = false; }
  }
  return allowed && window.SSS !== undefined ? 'ready' : 'not_allowed';
}

/** SSS でいま選ばれているアカウント。使えない・値が揃っていないときは null。 */
export function readSssAccount(): SssAccount | null {
  if (sssState() !== 'ready') return null;
  const sss = signerObject();
  const publicKey = typeof sss?.activePublicKey === 'string' ? sss.activePublicKey.toUpperCase() : '';
  const networkType = sss?.activeNetworkType;
  if (!/^[0-9A-F]{64}$/.test(publicKey)) return null;
  if (networkType !== SSS_NETWORK_TYPE.mainnet && networkType !== SSS_NETWORK_TYPE.testnet) return null;
  return {
    publicKey,
    name: typeof sss?.activeName === 'string' ? sss.activeName.trim() : '',
    networkType,
    network: networkType === SSS_NETWORK_TYPE.mainnet ? 'mainnet' : 'testnet',
    address: addressFromPublicKey(publicKey, networkType),
  };
}

/** 署名の依頼が失敗した理由。Kusabit Wallet のエラーコードと時間切れは分けて、ほかは「拒否」にする。 */
export function requestErrorKind(e: unknown): SssErrorKind {
  const { code, name } = (e ?? {}) as { code?: unknown; name?: unknown };
  if (code === 'Unauthorized') return 'unauthorized';
  if (code === 'Busy') return 'busy';
  if (name === 'TimeoutError') return 'timeout';
  return 'rejected';
}

/**
 * SSS に署名を頼み、署名（64バイト）だけを取り出す。
 * 署名のあとで、こちらが作ったトランザクションに対する署名かを検算する（拡張が別の内容に署名していたら止める）。
 * `signingPayload` は署名の対象（ジェネレーションハッシュ＋本体）、`serializedTx` は署名前のトランザクション全体。
 */
export async function signWithSss(input: {
  expectedPublicKey: string;
  networkByte: number;
  serializedTx: Uint8Array;
  signingPayload: Uint8Array;
}): Promise<Uint8Array> {
  const sss = signerObject();
  const account = readSssAccount();
  if (account === null || typeof sss?.setTransactionByPayload !== 'function' || typeof sss?.requestSign !== 'function') {
    throw new SssError('not_ready');
  }
  if (account.publicKey !== input.expectedPublicKey.toUpperCase()) throw new SssError('account_mismatch');
  if (account.networkType !== input.networkByte) {
    // 画面のエラー表示に加えて、再読み込みを促す知らせを出す（SSS のネットワークを切り替えたあとの食い違いは、再読み込みでそろう）。
    notifyNetworkMismatch('network');
    throw new SssError('network_mismatch');
  }
  let signedPayload: string;
  try {
    sss.setTransactionByPayload(Array.from(input.serializedTx, (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase());
    const signed = await sss.requestSign();
    signedPayload = String(signed?.payload ?? '');
  } catch (e) {
    throw new SssError(requestErrorKind(e), (e as Error)?.message);
  }
  // Symbol のトランザクション: サイズ(4) + 予約(4) + 署名(64) + 署名者の公開鍵(32) …
  if (!/^[0-9a-fA-F]+$/.test(signedPayload) || signedPayload.length < 2 * 104) throw new SssError('bad_response');
  // 返ってきた署名つきトランザクションの中のネットワーク（先頭から 110 バイト目＝バージョンの次の1バイト）を見る。
  // `window.SSS` の値が古いと、アプリ側の確認はすり抜けるが、SSS は実際のネットワークで署名してくる。
  // メインネット／テストネットのどちらかで、こちらの想定と違えば、ネットワークの食い違いとして止める。
  if (signedPayload.length >= 2 * 110) {
    const returnedNetwork = parseInt(signedPayload.slice(2 * 109, 2 * 110), 16);
    if ((returnedNetwork === SSS_NETWORK_TYPE.mainnet || returnedNetwork === SSS_NETWORK_TYPE.testnet) && returnedNetwork !== input.networkByte) {
      notifyNetworkMismatch('network');
      throw new SssError('network_mismatch');
    }
  }
  const signature = Uint8Array.from(signedPayload.slice(16, 16 + 128).match(/../g) ?? [], (h) => parseInt(h, 16));
  if (signature.length !== 64 || !verifySignature(input.expectedPublicKey, input.signingPayload, signature)) {
    // 原因が分からない食い違いは、SSS とこのページの状態がずれているせいのこともあるので、再読み込みも案内する。
    notifyNetworkMismatch('signature');
    throw new SssError('signature_mismatch');
  }
  return signature;
}

/**
 * SSS に、署名待ちのアグリゲートへの連署を頼む。`payload` はアグリゲート全体（署名前でも、発行者の署名つきでもよい）の 16 進、
 * `aggregateHash` は連署する対象のハッシュ。返ってきた連署は、このハッシュに対する本人の署名かを検算してから受け取る。
 */
export async function cosignWithSss(input: {
  expectedPublicKey: string;
  networkByte: number;
  payload: string;
  aggregateHash: string;
}): Promise<{ parentHash: string; signature: string; signerPublicKey: string; version: string }> {
  const sss = signerObject();
  const account = readSssAccount();
  if (externalSigner() === 'kusabit') throw new SssError('cosign_unsupported');
  if (account === null || typeof sss?.setTransactionByPayload !== 'function' || typeof sss?.requestSignCosignatureTransaction !== 'function') {
    throw new SssError('not_ready');
  }
  const expected = input.expectedPublicKey.toUpperCase();
  if (account.publicKey !== expected) throw new SssError('account_mismatch');
  if (account.networkType !== input.networkByte) {
    notifyNetworkMismatch('network');
    throw new SssError('network_mismatch');
  }
  const hash = input.aggregateHash.toUpperCase();
  let res: { signature?: unknown; signerPublicKey?: unknown; parentHash?: unknown } | null;
  try {
    sss.setTransactionByPayload(input.payload.toUpperCase());
    res = (await sss.requestSignCosignatureTransaction()) as typeof res;
  } catch (e) {
    throw new SssError('rejected', (e as Error)?.message);
  }
  const signature = typeof res?.signature === 'string' ? res.signature.toUpperCase() : '';
  if (!/^[0-9A-F]{128}$/.test(signature)) throw new SssError('bad_response');
  // 拡張が返した署名者・対象のハッシュは、あれば、こちらの想定と同じでなければ受け取らない。
  if (typeof res?.signerPublicKey === 'string' && res.signerPublicKey.toUpperCase() !== expected) throw new SssError('account_mismatch');
  if (typeof res?.parentHash === 'string' && res.parentHash.toUpperCase() !== hash) throw new SssError('bad_response');
  if (!verifySignature(expected, hexToBytes(hash), hexToBytes(signature))) {
    notifyNetworkMismatch('signature');
    throw new SssError('signature_mismatch');
  }
  return { parentHash: hash, signature, signerPublicKey: expected, version: '0' };
}

/** 画面に出す文言のキー（messages.json の sss.error_*）。 */
export function sssErrorKey(e: unknown): string {
  return e instanceof SssError ? `sss.error_${e.kind}` : 'sss.error_unknown';
}

// --- 「SSS で切り替えたアカウントを、確認せず自動で追加する」設定（この端末のブラウザだけ） ---
const AUTO_ADD_KEY = 'kasane_sss_auto_add';

export function isSssAutoAdd(): boolean {
  try { return localStorage.getItem(AUTO_ADD_KEY) === '1'; } catch { return false; }
}

export function setSssAutoAdd(on: boolean): void {
  try {
    if (on) localStorage.setItem(AUTO_ADD_KEY, '1'); else localStorage.removeItem(AUTO_ADD_KEY);
  } catch { /* 保存できない環境 */ }
}
