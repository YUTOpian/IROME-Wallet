// The recovery phrase typed on the import screen, handed to the next screen (profile name +
// password) in memory only. It is deliberately not put in the URL, the router state or the
// persisted store, so it never lands in browser history or storage; a page reload clears it
// (the next screen then sends the person back to the import screen).
// The same goes for the account read from a keystore file (a private key): see setPendingKeyImport.
import type { ChainKey } from './chain';
import type { SymbolNetwork } from './symbol/constants';
import type { KeystoreAccount } from './keystore';

/** チェーンごとに、プロファイル作成後すぐ表示するアカウントのインデックス。 */
export type ShownIndexes = Record<ChainKey, number[]>;

let pendingKey: KeystoreAccount | null = null;
// 秘密鍵の取り込み元：キーストアファイル、または画面に入力（読み取り）した秘密鍵。次の画面の案内文を分けるのに使う。
export type KeyImportSource = 'keystore' | 'privatekey';
let pendingKeySource: KeyImportSource = 'keystore';
type PendingImport = { phrase: string; chain: ChainKey; network: SymbolNetwork | null; shownIndexes: Record<ChainKey, number[]> };
let pending: PendingImport | null = null;

/** network: 画面で選んだネットワーク（省略すると、いまのネットワークのまま）。 */
export function setPendingImport(phrase: string, chain: ChainKey, network: SymbolNetwork | null = null): void {
  pendingKey = null;
  pending = { phrase, chain, network, shownIndexes: { symbol: [0], nem: [0] } };
}

/** アカウント選択画面で選んだインデックス（プロファイル作成後に最初から表示するもの。何も選ばなければ 0）。 */
export function setPendingShownIndexes(indexes: Record<ChainKey, number[]>): void {
  if (!pending) return;
  const clean = (list: number[]) => (list.length > 0 ? [...new Set(list)].sort((a, b) => a - b) : [0]);
  pending = { ...pending, shownIndexes: { symbol: clean(indexes.symbol), nem: clean(indexes.nem) } };
}

export function getPendingImport(): PendingImport | null {
  return pending;
}

/** キーストアファイルから読み込んだアカウント（秘密鍵つき）。次の画面（プロファイル名とパスワード）に、メモリ上だけで渡す。 */
export function setPendingKeyImport(account: KeystoreAccount, source: KeyImportSource = 'keystore'): void {
  pending = null;
  pendingKey = account;
  pendingKeySource = source;
}

export function getPendingKeySource(): KeyImportSource {
  return pendingKeySource;
}

export function getPendingKeyImport(): KeystoreAccount | null {
  return pendingKey;
}

/** インポートの最初の画面（チェーン・プロファイル名・パスワード）で入力した内容。次のインポート画面に、メモリ上だけで渡す。 */
export interface ImportDraft {
  chain: ChainKey;
  network: SymbolNetwork;
  name: string;
  indexZeroName: string;
  password: string;
}
let draft: ImportDraft | null = null;

export function setImportDraft(next: ImportDraft): void {
  draft = next;
}

export function getImportDraft(): ImportDraft | null {
  return draft;
}

export function clearPendingImport(): void {
  draft = null;
  pending = null;
  pendingKey = null;
  pendingKeySource = 'keystore';
}
