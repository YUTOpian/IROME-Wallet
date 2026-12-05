// 「この鍵はすでに端末にある」と断るとき、どのプロファイルに残っているのかを添えた文言を作る。
// 削除したつもりのプロファイルが原因とは限らない（別のプロファイルの、非表示のアカウントに同じ鍵があることもある）ので、
// 場所が分かれば「どこを見ればよいか」まで伝える。見つからなければ、これまでの文言（fallbackKey）のまま。
import type { TFunction } from 'i18next';
import type { ChainKey } from './chain';
import { WalletsHelper } from './storage';

export async function keyHolderMessage(t: TFunction, chain: ChainKey, publicKey: string, fallbackKey: string): Promise<string> {
  try {
    const info = await WalletsHelper.findKeyHolderInfo(chain, publicKey);
    if (info) return t(info.hidden ? 'wallet.key_holder_hidden' : 'wallet.key_holder_in', { profile: info.profileName });
  } catch {
    // 場所を調べられなくても、断る本体は変えない。
  }
  return t(fallbackKey);
}
