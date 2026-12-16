// インポートで、メモリ上のプロファイルを組み立てる（端末には保存しない）。
// 「安全な保管の知識」画面で2つのチェックをして「完了」を押したときに保存する。
import { WalletsHelper } from './storage';
import { profileAccounts } from './accounts';
import { setPendingProfile } from './pendingProfile';
import type { ImportDraft, ShownIndexes } from './pendingImport';
import type { KeystoreAccount } from './keystore';
import type { ChainKey } from './chain';
import type { SymbolNetwork } from './symbol/constants';

/** 秘密鍵 / キーストアから、アカウント1つだけのプロファイルを作る。重複していたら 'exists'。 */
export async function buildKeyProfile(draft: ImportDraft, account: KeystoreAccount): Promise<'exists' | 'ok'> {
  const wallet = await WalletsHelper.buildProfileFromKey(draft.name, account, draft.password);
  if (wallet === 'exists') return 'exists';
  // mijin v2 is only accepted while mijin is already selected, so only mainnet / testnet switch at that point.
  setPendingProfile({
    wallets: [wallet], activeId: wallet.id, password: draft.password, chain: account.chain,
    network: account.network !== 'mijin' ? account.network : undefined,
  });
  return 'ok';
}

/** ニーモニックから、選んだインデックスのアカウントを表示するプロファイルを作る。 */
export async function buildMnemonicProfile(draft: ImportDraft, phrase: string, chain: ChainKey, network: SymbolNetwork | null, shownIndexes: ShownIndexes): Promise<void> {
  const accounts = profileAccounts(phrase); // Symbol and NEM accounts of the same phrase
  const wallets = await WalletsHelper.createProfileWithMnemonic(draft.name, phrase, draft.password, accounts, draft.indexZeroName.trim());
  // 選んだインデックスだけを最初から表示する（残りは、あとからウォレット切り替え画面で表示できる）。
  for (const wallet of wallets) {
    if (wallet.accountIndex !== null) wallet.hidden = !shownIndexes[wallet.chain].includes(wallet.accountIndex);
  }
  // 最初に開くのは、選んだチェーンの、表示されている中でいちばん小さいインデックス。
  const active = wallets
    .filter((w) => w.chain === chain && !w.hidden)
    .sort((a, b) => (a.accountIndex ?? 0) - (b.accountIndex ?? 0))[0] ?? wallets[0];
  setPendingProfile({ wallets, activeId: active.id, password: draft.password, chain, network: network && network !== 'mijin' ? network : undefined });
}
