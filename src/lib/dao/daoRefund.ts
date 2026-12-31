// 手数料を「DAO 管理者が負担」にした DAO の返金。サーバーが無いので、会員がいったん手数料を払い、管理者が後から同じ額の XYM を返す。
//  ・対象: 設定した時点のブロックより後の、会員（ガバナンストークンの保有者。管理者は除く）の
//    ミッションの完了申請・ポイント交換の申請・投票・SNS ID とテーマの保存。
//  ・二重払いを防ぐため、返した取引のハッシュを、返金と同じアグリゲートに DAO の署名で記録する。
import type { SymbolFacade } from 'symbol-sdk/symbol';
import { nodeRequest } from '../symbol/api';
import { addressBytesToString, hexToBytes, normalizeAddress } from '../symbol/crypto';
import { getNetworkConfig } from '../symbol/network';
import type { AggregateSigner } from '../../lib/symbol/aggregate';
import { daoAddressOf, fetchMembers } from './daoApi';
import type { DaoInfo } from './daoApi';
import { THEME_META_KEY, hex16 } from './daoCore';
import { parseMissionMessage } from './daoMissions';
import { SNS_META_KEY } from './daoSns';
import { embTransfer } from './daoTx';
import type { Embedded } from './daoTx';
import type { Actor, DaoPlan } from './daoActions';

const TRANSFER = 16724;
const ACCOUNT_METADATA = 16708;
const REVOKE = 17229;
const HASH_LOCK = 16712;
const AGGREGATES = [16705, 16961];
const PAGE = 100;
const MAX_PAGES = 50;
/** 記録 1 件（1023 バイト）に入れるハッシュの数。 */
const HASHES_PER_RECORD = 14;
/** 1 回の返金で送る相手と件数の上限（送金と記録の合計が 100 件に収まる数）。 */
export const REFUND_MAX_MEMBERS = 60;
export const REFUND_MAX_ITEMS = 500;

export type RefundKind = 'claim' | 'exchange' | 'vote' | 'profile';
export interface Refund {
  hash: string; // 会員のアグリゲート
  member: string;
  kind: RefundKind;
  missionId?: string;
  fee: bigint;
}

export interface InnerTx {
  type: number;
  signerPublicKey: string;
  recipientAddress?: string;
  targetAddress?: string;
  scopedMetadataKey?: string;
  message?: string;
}

const address = (hex: string | undefined): string => (hex ? addressBytesToString(hexToBytes(hex)) : '');

/** 会員のアグリゲートの中身が、返金の対象の操作かを調べる。対象でなければ null。 */
export function classifyMemberTx(dao: Pick<DaoInfo, 'id' | 'address' | 'voteBoxKeys'>, memberPublicKey: string, inner: InnerTx[]): { kind: RefundKind; missionId?: string } | null {
  const by = (tx: InnerTx, key: string) => tx.signerPublicKey.toUpperCase() === key.toUpperCase();
  const member = normalizeAddress(daoAddressOf(memberPublicKey));
  if (inner.length === 2) {
    const [revoke, send] = inner;
    const exchange = revoke.type === REVOKE && send.type === TRANSFER && by(revoke, dao.id) && by(send, dao.id) && address(send.recipientAddress) === member;
    return exchange ? { kind: 'exchange' } : null;
  }
  if (inner.length !== 1 || !by(inner[0], memberPublicKey)) return null;
  const tx = inner[0];
  if (tx.type === ACCOUNT_METADATA) {
    const key = tx.scopedMetadataKey?.toUpperCase();
    return address(tx.targetAddress) === member && (key === hex16(SNS_META_KEY) || key === hex16(THEME_META_KEY)) ? { kind: 'profile' } : null;
  }
  if (tx.type !== TRANSFER) return null;
  const to = address(tx.recipientAddress);
  if (to === normalizeAddress(dao.address)) {
    const m = parseMissionMessage(tx.message);
    return m?.dao_mission === 'claim' ? { kind: 'claim', missionId: m.id } : null;
  }
  return dao.voteBoxKeys.some((k) => k !== '' && normalizeAddress(daoAddressOf(k)) === to) ? { kind: 'vote' } : null;
}

/** 返金の記録（平文メッセージ）に書いたハッシュを読む。記録でなければ空。 */
export function parseRefundRecord(hex: string | undefined): string[] {
  if (!hex || !hex.startsWith('00')) return [];
  try {
    const j = JSON.parse(new TextDecoder().decode(hexToBytes(hex.slice(2)))) as { dao_refund?: unknown };
    return Array.isArray(j.dao_refund) ? j.dao_refund.filter((h): h is string => typeof h === 'string' && /^[0-9A-F]{64}$/.test(h)) : [];
  } catch {
    return [];
  }
}

interface Row {
  id?: string;
  meta: { height: string; hash?: string; feeMultiplier?: number };
  transaction: { type: number; size: number; signerPublicKey: string; hash?: string; message?: string; transactions?: { transaction: InnerTx }[] };
}

/** 全ページを読む。読み切れないときは失敗にする（返金済みを見落とすと二重に払うため）。 */
async function allRows(path: string): Promise<Row[]> {
  const rows: Row[] = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const res = await nodeRequest<{ data: Row[] }>(`${path}&pageSize=${PAGE}&pageNumber=${page}`);
    rows.push(...res.data);
    if (res.data.length < PAGE) return rows;
  }
  throw new Error('too_many_items');
}

/** 返金済み（署名待ち・未承認のものを含む）のハッシュ。DAO が署名した記録だけを読む。 */
async function fetchRefunded(dao: DaoInfo, fromHeight: bigint): Promise<Set<string>> {
  const done = new Set<string>();
  const read = (signer: string, message: string | undefined) => {
    if (signer.toUpperCase() === dao.id) for (const h of parseRefundRecord(message)) done.add(h);
  };
  const confirmed = await allRows(`/transactions/confirmed?signerPublicKey=${dao.id}&type=${TRANSFER}&embedded=true&order=desc&fromHeight=${fromHeight}`);
  for (const r of confirmed) read(r.transaction.signerPublicKey, r.transaction.message);
  for (const group of ['partial', 'unconfirmed']) {
    const list = await allRows(`/transactions/${group}?address=${normalizeAddress(dao.address)}&order=desc`);
    for (const r of list) {
      const detail = await nodeRequest<Row>(`/transactions/${group}/${r.meta.hash}`);
      for (const t of detail.transaction.transactions ?? []) read(t.transaction.signerPublicKey, t.transaction.message);
    }
  }
  return done;
}

async function paidFee(row: Row): Promise<bigint> {
  const multiplier = row.meta.feeMultiplier ?? (await nodeRequest<{ block: { feeMultiplier: number } }>(`/blocks/${row.meta.height}`)).block.feeMultiplier;
  return BigInt(row.transaction.size) * BigInt(multiplier);
}

async function memberRefunds(dao: DaoInfo, member: string, fromHeight: bigint, done: Set<string>): Promise<Refund[]> {
  const types = [...AGGREGATES, HASH_LOCK].map((t) => `type=${t}`).join('&');
  const rows = await allRows(`/transactions/confirmed?address=${member}&${types}&order=desc&fromHeight=${fromHeight}`);
  const mine = rows.filter((r) => normalizeAddress(daoAddressOf(r.transaction.signerPublicKey)) === member);
  // bonded で出した交換の申請は、ハッシュロックの手数料も返す。
  const locks = new Map(mine.filter((r) => r.transaction.type === HASH_LOCK).map((r) => [r.transaction.hash?.toUpperCase(), r]));
  const out: Refund[] = [];
  for (const r of mine) {
    const hash = r.meta.hash?.toUpperCase();
    if (!hash || !AGGREGATES.includes(r.transaction.type) || done.has(hash)) continue;
    const detail = await nodeRequest<Row>(`/transactions/confirmed/${hash}`);
    const kind = classifyMemberTx(dao, detail.transaction.signerPublicKey, (detail.transaction.transactions ?? []).map((t) => t.transaction));
    if (!kind) continue;
    const lock = locks.get(hash);
    out.push({ hash, member, ...kind, fee: (await paidFee(detail)) + (lock ? await paidFee(lock) : 0n) });
  }
  return out;
}

/** まだ返していない手数料。only を渡すと、その会員の分だけ調べる。 */
export async function fetchRefunds(dao: DaoInfo, only?: string[]): Promise<Refund[]> {
  if (dao.feePayer !== 'admin') return [];
  const admins = new Set(dao.admins.map(normalizeAddress));
  const wanted = only && new Set(only.map(normalizeAddress));
  const members = (await fetchMembers(dao)).map((h) => normalizeAddress(h.address)).filter((a) => !admins.has(a) && (!wanted || wanted.has(a)));
  if (members.length === 0) return [];
  const done = await fetchRefunded(dao, dao.feeFromHeight);
  const out: Refund[] = [];
  // ノードに負担をかけないよう、5 人ずつ調べる。
  for (let i = 0; i < members.length; i += 5) {
    const part = await Promise.all(members.slice(i, i + 5).map((m) => memberRefunds(dao, m, dao.feeFromHeight, done)));
    out.push(...part.flat());
  }
  return out;
}

/** 1 回で返せる分だけに絞る。 */
export function limitRefunds(refunds: Refund[]): Refund[] {
  const members = new Set<string>();
  return refunds.filter((r) => {
    if (!members.has(r.member) && members.size >= REFUND_MAX_MEMBERS) return false;
    members.add(r.member);
    return true;
  }).slice(0, REFUND_MAX_ITEMS);
}

export const refundTotal = (refunds: Refund[]): bigint => refunds.reduce((s, r) => s + r.fee, 0n);

/** 返金の内側のトランザクション: 会員ごとに管理者のウォレットから XYM を送り、返した取引を DAO の署名で記録する。 */
export function refundInner(f: SymbolFacade, actor: Actor, dao: Pick<DaoInfo, 'id' | 'address'>, refunds: Refund[], currencyMosaicId: string): Embedded[] {
  if (refunds.length === 0) return [];
  const sums = new Map<string, bigint>();
  for (const r of refunds) sums.set(r.member, (sums.get(r.member) ?? 0n) + r.fee);
  const records: Embedded[] = [];
  for (let i = 0; i < refunds.length; i += HASHES_PER_RECORD) {
    records.push(embTransfer(f, dao.id, dao.address, null, 0n, JSON.stringify({ dao_refund: refunds.slice(i, i + HASHES_PER_RECORD).map((r) => r.hash) })));
  }
  return [...[...sums].map(([member, fee]) => embTransfer(f, actor.publicKey, member, currencyMosaicId, fee)), ...records];
}

/** plan に返金を足す（返すものが無ければ、そのまま）。plan を省くと、返金だけを送る。 */
export function withRefunds(actor: Actor, dao: DaoInfo, signer: AggregateSigner, refunds: Refund[], plan?: DaoPlan): DaoPlan {
  if (plan && refunds.length === 0) return plan;
  const currency = getNetworkConfig().currencyMosaicId;
  const build = (f: SymbolFacade): Embedded[] => [...(plan?.input.build(f) ?? []), ...refundInner(f, actor, dao, refunds, currency)];
  return { input: { publicKey: actor.publicKey, build, dao: signer }, spend: (plan?.spend ?? 0n) + refundTotal(refunds) };
}
