// プロファイルの用途（ウォレット / DAO / アポスティーユ / 投票 / コンソール / NEMonster）。「新規プロファイル」で選び、ウォレット以外は
// プロファイルを選ぶと、作ったときのチェーン・ネットワークでその画面を開く。秘密の情報は持たない。
import type { ChainKey } from './chain';
import type { SymbolNetwork } from './symbol/constants';

export type Purpose = 'wallet' | 'dao' | 'apostille' | 'voting' | 'console' | 'nemonster';
export interface ProfilePurpose { purpose: Exclude<Purpose, 'wallet'>; chain: ChainKey; network: SymbolNetwork }

export const PURPOSE_KEY_PREFIX = 'kasane_profile_purpose_';
export const PURPOSE_PATHS = { wallet: '/top', dao: '/dao', apostille: '/apostille', voting: '/voting', console: '/console', nemonster: '/nemonster' } as const;

// 作成・インポートの途中で選んでいる用途（メモリだけ。作りかけの内容と同じく、再読み込みで消える）。
let newPurpose: Purpose = 'wallet';
export const setNewPurpose = (p: Purpose): void => { newPurpose = p; };
export const getNewPurpose = (): Purpose => newPurpose;

/** 用途で選べないチェーン・ネットワーク（前の画面の値の引き継ぎ）は、選べるものに直す。 */
export function fitChoice<T extends { chain: ChainKey; network: SymbolNetwork }>(choice: T): T {
  if (newPurpose === 'wallet') return choice;
  return {
    ...choice,
    chain: newPurpose === 'dao' ? 'symbol' : choice.chain,
    network: choice.network === 'mijin' ? 'mainnet' : choice.network,
  };
}

export function getProfilePurpose(profileKey: string): ProfilePurpose | null {
  try {
    const v = JSON.parse(localStorage.getItem(PURPOSE_KEY_PREFIX + profileKey) ?? 'null') as ProfilePurpose | null;
    return v && v.purpose !== ('wallet' as string) && Object.hasOwn(PURPOSE_PATHS, v.purpose) ? v : null;
  } catch {
    return null;
  }
}

/** 上のバーでネットワークを切り替えたときに呼ぶ。次にプロファイルを開いたときも、選んだチェーン・ネットワークになる。 */
export function setPurposeNetwork(profileKey: string, chain: ChainKey, network: SymbolNetwork): void {
  const info = getProfilePurpose(profileKey);
  if (!info) return;
  try { localStorage.setItem(PURPOSE_KEY_PREFIX + profileKey, JSON.stringify({ ...info, chain, network })); } catch { /* 保存できない環境 */ }
}

/** 作成・インポートの完了時に呼ぶ。用途を保存して、最初に開く画面を返す。 */
export function finishNewPurpose(profileKey: string, chain: ChainKey, network: SymbolNetwork): string {
  const purpose = newPurpose;
  newPurpose = 'wallet';
  if (purpose !== 'wallet' && profileKey) {
    try { localStorage.setItem(PURPOSE_KEY_PREFIX + profileKey, JSON.stringify({ purpose, chain, network })); } catch { /* 保存できない環境 */ }
  }
  return PURPOSE_PATHS[purpose];
}
