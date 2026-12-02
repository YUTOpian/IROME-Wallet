// The profile being created on the "ウォレットの作成" screen: name, password and the freshly generated recovery
// phrase live in memory only. Nothing is written to the device until the person passes the recovery phrase test
// (WalletCreationMnemonic); going back to the name screen keeps what was typed, and a reload throws it all away.
import type { ChainKey } from './chain';
import type { SymbolNetwork } from './symbol/constants';
import type { ShownIndexes } from './pendingImport';
import type { MnemonicKind } from './symbol/hd';

export interface PendingCreation {
  chain: ChainKey;
  /** 画面で選んだネットワーク（メインネット / テストネット）。 */
  network: SymbolNetwork;
  name: string;
  indexZeroName: string;
  password: string;
  phrase: string;
  /** フレーズの方式（既定 BIP-39。SIP-3939 は日本語表示のときだけ選べる）。省略は 'bip39'。 */
  mnemonicKind?: MnemonicKind;
  /** アカウント選択画面で選んだ、最初から表示するインデックス（未選択なら 0 のみ）。 */
  shownIndexes?: ShownIndexes;
}

let pending: PendingCreation | null = null;

export function setPendingCreation(next: PendingCreation): void {
  pending = next;
}

export function getPendingCreation(): PendingCreation | null {
  return pending;
}

export function clearPendingCreation(): void {
  pending = null;
}
