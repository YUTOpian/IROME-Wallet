// DAO メンバーの SNS の ID。会員が自分のアカウントのメタデータに書く（本人の署名だけで、何度でも書き換えられる）。
// 本人の自己申告で、その SNS アカウントの持ち主だという証明ではない。
import type { SymbolFacade } from 'symbol-sdk/symbol';
import { generateMetadataKey } from '../symbol/metadata';
import { fetchDaoMetadataValue } from './daoApi';
import { embAccountMetadata, encodeText } from './daoTx';
import type { Embedded } from './daoTx';
import type { Actor, DaoPlan } from './daoActions';

export const SNS_META_KEY = generateMetadataKey('daoSns');

export interface SnsIds { x: string; instagram: string }

const PATTERN = { x: /^[A-Za-z0-9_]{1,15}$/, instagram: /^[A-Za-z0-9._]{1,30}$/ } as const;

/** 前後の空白と先頭の @ を外す。 */
export const cleanSnsId = (text: string): string => text.trim().replace(/^@/, '');
/** 空（登録しない）か、その SNS で使える形の ID か。 */
export const isSnsId = (kind: keyof SnsIds, id: string): boolean => id === '' || PATTERN[kind].test(id);
/** リンク先は、検査済みの ID からだけ作る。 */
export const snsUrl = (kind: keyof SnsIds, id: string): string => (kind === 'x' ? `https://x.com/${id}` : `https://www.instagram.com/${id}/`);

/** メタデータの値を読む。形の合わない ID は空にする（ほかのツールで何でも書けるため）。 */
export function parseSnsIds(value: Uint8Array | null): SnsIds {
  const empty = { x: '', instagram: '' };
  if (!value) return empty;
  try {
    const j = JSON.parse(new TextDecoder().decode(value)) as Record<string, unknown>;
    const pick = (kind: keyof SnsIds) => { const v = j[kind]; return typeof v === 'string' && isSnsId(kind, v) ? v : ''; };
    return { x: pick('x'), instagram: pick('instagram') };
  } catch {
    return empty;
  }
}

const read = (address: string) => fetchDaoMetadataValue({ sourceAddress: address, targetAddress: address, key: SNS_META_KEY });

export const fetchSnsIds = async (address: string): Promise<SnsIds> => parseSnsIds(await read(address));

export async function planSaveSns(actor: Actor, ids: SnsIds): Promise<DaoPlan> {
  const previous = await read(actor.address);
  const value = encodeText(JSON.stringify(ids));
  const build = (f: SymbolFacade): Embedded[] => [embAccountMetadata(f, actor.publicKey, actor.address, SNS_META_KEY, value, previous)];
  return { input: { publicKey: actor.publicKey, build }, spend: 0n };
}
