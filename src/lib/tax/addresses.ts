// 税計算の画面で入力したアドレス（改行・カンマ・空白区切り）を確かめる。メインネットの、同じチェーンのアドレスだけ。
import type { ChainKey } from '../chain';
import { parseWatchAddress } from '../watchAddress';

export interface TaxAddresses { chain: ChainKey | null; addresses: string[]; error: string }

export function parseTaxAddresses(input: string): TaxAddresses {
  const fail = (error: string): TaxAddresses => ({ chain: null, addresses: [], error });
  const found = new Set<string>();
  let chain: ChainKey | null = null;
  for (const text of input.split(/[\s,、]+/).filter(Boolean)) {
    const parsed = parseWatchAddress(text);
    if (!parsed) return fail(`アドレスが正しくありません: ${text}`);
    if (parsed.network !== 'mainnet') return fail('メインネットのアドレス（N で始まるもの）を入力してください。');
    if (chain && chain !== parsed.chain) return fail('NEM と Symbol のアドレスは、分けて計算してください。');
    chain = parsed.chain;
    found.add(parsed.address);
  }
  return { chain, addresses: [...found], error: '' };
}
