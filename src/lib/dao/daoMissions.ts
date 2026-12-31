// DAO のミッション。投票と同じく、サーバーなしで、DAO アカウント宛の 0 コイン送金などに JSON を載せてチェーンに記録する。
//  ・作成: DAO の署名（管理者）で、DAO 自身に送る。
//  ・完了の申請: 会員の署名で、DAO に送る。
//  ・承認: DAO の署名（管理者）で、会員にポイントを送る。そのメッセージが「完了」の記録になる。
//  ・締め切り・削除: DAO の署名（管理者）で、DAO 自身に送る。チェーンの記録は消えないので、削除は「画面に出さない」こと。
// 作成・承認・締め切り・削除は「DAO が署名したもの」だけを読むので、会員がなりすますことはできない。
import type { SymbolFacade } from 'symbol-sdk/symbol';
import { nodeRequest } from '../symbol/api';
import { verifyProof } from './daoPassword';
import { embTransfer } from './daoTx';
import type { Embedded } from './daoTx';
import type { AggregateSigner } from '../../lib/symbol/aggregate';
import type { Actor, DaoPlan } from './daoActions';
import type { DaoInfo } from './daoApi';

export const MISSION_TITLE_MAX_BYTES = 200;
export const MISSION_NOTE_MAX_BYTES = 200;
export const MISSION_BODY_MAX_BYTES = 600;
/** 平文メッセージの上限（先頭の種別 1 バイトを除く）。 */
const MESSAGE_MAX_BYTES = 1023;
const PAGE = 100;
const MAX_PAGES = 10;

type MissionMessage =
  | { dao_mission: 'create'; id: string; title: string; body?: string; points: string; mosaic: string; end?: number; key?: string }
  | { dao_mission: 'claim'; id: string; note?: string; proof?: string }
  | { dao_mission: 'done' | 'close' | 'delete'; id: string };

export interface Mission { id: string; title: string; body: string; points: bigint; mosaicId: string; end: number; key?: string; closed?: boolean }
export interface MissionClaim { missionId: string; member: string; note: string; proof?: string }
export interface MissionState {
  missions: Mission[]; // 新しい順
  pending: MissionClaim[]; // 承認待ち
  done: Set<string>; // `${missionId}:${会員のアドレス}`
}
export type MissionStatus = 'open' | 'review' | 'done' | 'ended';

/** 平文のメッセージ（先頭 0x00）の JSON を読む。ミッションの記録でなければ null。 */
export function parseMissionMessage(hex: string | undefined): MissionMessage | null {
  if (!hex || !hex.startsWith('00')) return null;
  try {
    const bytes = new Uint8Array(hex.slice(2).match(/../g)!.map((h) => parseInt(h, 16)));
    const j = JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
    if (typeof j.id !== 'string' || !/^[0-9A-F]{16}$/.test(j.id)) return null;
    const hexField = (name: 'img' | 'key' | 'proof', length: number) => { const v = j[name]; return typeof v === 'string' && v.length === length && /^[0-9A-F]+$/.test(v) ? { [name]: v } : {}; };
    if (j.dao_mission === 'done' || j.dao_mission === 'close' || j.dao_mission === 'delete') return { dao_mission: j.dao_mission, id: j.id };
    if (j.dao_mission === 'claim') return { dao_mission: 'claim', id: j.id, note: typeof j.note === 'string' ? j.note : '', ...hexField('proof', 128) };
    if (j.dao_mission !== 'create' || typeof j.title !== 'string') return null;
    if (typeof j.points !== 'string' || !/^[1-9]\d{0,15}$/.test(j.points)) return null;
    if (typeof j.mosaic !== 'string' || !/^[0-9A-F]{16}$/.test(j.mosaic)) return null;
    return { dao_mission: 'create', id: j.id, title: j.title, body: typeof j.body === 'string' ? j.body : '', points: j.points, mosaic: j.mosaic, end: typeof j.end === 'number' && j.end > 0 ? j.end : 0, ...hexField('key', 64) };
  } catch {
    return null;
  }
}

/** toDao: DAO 宛の送金、fromDao: DAO が署名した送金（どちらも古い順）。member はアドレス。 */
export function buildMissionState(
  toDao: { signerIsDao: boolean; member: string; message?: string }[],
  fromDao: { recipient: string; message?: string }[],
): MissionState {
  const missions = new Map<string, Mission>();
  const claims = new Map<string, MissionClaim>();
  const done = new Set<string>();
  const deleted = new Set<string>();
  for (const tx of toDao) {
    const m = parseMissionMessage(tx.message);
    if (m?.dao_mission === 'create' && tx.signerIsDao && !missions.has(m.id)) {
      missions.set(m.id, { id: m.id, title: m.title, body: m.body ?? '', points: BigInt(m.points), mosaicId: m.mosaic, end: m.end ?? 0, key: m.key });
    }
    if (tx.signerIsDao && m?.dao_mission === 'delete') deleted.add(m.id);
    const target = m && missions.get(m.id);
    if (tx.signerIsDao && m?.dao_mission === 'close' && target) target.closed = true;
    // 締め切りの後に届いた申請は数えない（先に届いた申請は、承認できるまま残す）。
    if (m?.dao_mission === 'claim' && !target?.closed) claims.set(`${m.id}:${tx.member}`, { missionId: m.id, member: tx.member, note: m.note ?? '', proof: m.proof });
  }
  for (const tx of fromDao) {
    const m = parseMissionMessage(tx.message);
    if (m?.dao_mission === 'done') done.add(`${m.id}:${tx.recipient}`);
  }
  for (const id of deleted) missions.delete(id);
  const pending = [...claims].filter(([key, c]) => {
    const mission = missions.get(c.missionId);
    // 合言葉のあるミッションは、署名が合う申請だけを出す。
    return !done.has(key) && !!mission && (!mission.key || verifyProof(mission.key, c.missionId, c.member, c.proof ?? ''));
  }).map(([, c]) => c);
  return { missions: [...missions.values()].reverse(), pending, done };
}

export function missionStatus(state: MissionState, mission: Mission, member: string, now = Date.now()): MissionStatus {
  if (state.done.has(`${mission.id}:${member}`)) return 'done';
  if (state.pending.some((c) => c.missionId === mission.id && c.member === member)) return 'review';
  return isMissionEnded(mission, now) ? 'ended' : 'open';
}

/** 管理者が締め切ったか、期限を過ぎた。 */
export const isMissionEnded = (mission: Mission, now = Date.now()): boolean => !!mission.closed || (mission.end > 0 && now >= mission.end);

interface TransferRow { transaction: { signerPublicKey: string; recipientAddress: string; message?: string } }

/** DAO 宛の送金と DAO が署名した送金（アグリゲートの中身も含む）を、古い順に読む。 */
export async function fetchTransferRows(filter: string): Promise<TransferRow[]> {
  const rows: TransferRow[] = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const res = await nodeRequest<{ data: TransferRow[] }>(`/transactions/confirmed?${filter}&type=16724&embedded=true&order=desc&pageSize=${PAGE}&pageNumber=${page}`);
    rows.push(...res.data);
    if (res.data.length < PAGE) break;
  }
  return rows.reverse();
}

export function newMissionId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
}

const message = (m: MissionMessage) => JSON.stringify(m);

const createText = (mission: Mission) => message({ dao_mission: 'create', id: mission.id, title: mission.title, body: mission.body, points: mission.points.toString(), mosaic: mission.mosaicId, ...(mission.end > 0 ? { end: mission.end } : {}), ...(mission.key ? { key: mission.key } : {}) });

/** 作成の記録が 1 つのメッセージに収まるか（改行や引用符は JSON で長くなるので、全体で数える）。 */
export const missionFits = (mission: Mission): boolean => new TextEncoder().encode(createText(mission)).length <= MESSAGE_MAX_BYTES;

export function planCreateMission(actor: Actor, dao: DaoInfo, signer: AggregateSigner, mission: Mission): DaoPlan {
  const text = createText(mission);
  const build = (f: SymbolFacade): Embedded[] => [embTransfer(f, dao.id, dao.address, null, 0n, text)];
  return { input: { publicKey: actor.publicKey, build, dao: signer }, spend: 0n };
}

export function planClaimMission(actor: Actor, dao: DaoInfo, missionId: string, note: string, proof?: string): DaoPlan {
  const build = (f: SymbolFacade): Embedded[] => [embTransfer(f, actor.publicKey, dao.address, null, 0n, message({ dao_mission: 'claim', id: missionId, ...(note ? { note } : {}), ...(proof ? { proof } : {}) }))];
  return { input: { publicKey: actor.publicKey, build }, spend: 0n };
}

export function planApproveMission(actor: Actor, dao: DaoInfo, signer: AggregateSigner, mission: Mission, member: string): DaoPlan {
  const build = (f: SymbolFacade): Embedded[] => [embTransfer(f, dao.id, member, mission.mosaicId, mission.points, message({ dao_mission: 'done', id: mission.id }))];
  return { input: { publicKey: actor.publicKey, build, dao: signer }, spend: 0n };
}

/** ミッションを早く締め切る（'close'）か、削除する（'delete'）。 */
export function planEndMission(actor: Actor, dao: DaoInfo, signer: AggregateSigner, missionId: string, kind: 'close' | 'delete'): DaoPlan {
  const build = (f: SymbolFacade): Embedded[] => [embTransfer(f, dao.id, dao.address, null, 0n, message({ dao_mission: kind, id: missionId }))];
  return { input: { publicKey: actor.publicKey, build, dao: signer }, spend: 0n };
}

/** 複数の申請を 1 つのアグリゲートで承認する（100 件まで）。 */
export function planApproveMissions(actor: Actor, dao: DaoInfo, signer: AggregateSigner, items: { mission: Mission; member: string }[]): DaoPlan {
  const build = (f: SymbolFacade): Embedded[] => items.map(({ mission, member }) => embTransfer(f, dao.id, member, mission.mosaicId, mission.points, message({ dao_mission: 'done', id: mission.id })));
  return { input: { publicKey: actor.publicKey, build, dao: signer }, spend: 0n };
}
