// 税計算のための取引の集め方。アカウント（プロファイルの同じチェーンのアカウントすべて）の履歴と、ハーベストの報酬を読んで、
// 「いつ・どれだけ・どの区分で」増えた／減ったかの一覧（TaxSourceEvent）にする。価格は、ここでは付けない（画面で付ける）。
import { fetchHistoryPage, recipientToString } from '../symbol/history';
import type { HistoryItem, RawEntry } from '../symbol/history';
import { nodeRequest as symbolNodeRequest, resolveMosaicId } from '../symbol/api';
import { addressBytesToString, addressFromPublicKey, hexToBytes, normalizeAddress } from '../symbol/crypto';
import { getNetworkConfig } from '../symbol/network';
import { parseDecimal } from '../symbol/amount';
import { fetchNemHistoryPage } from '../nem/history';
import type { NemHistoryCursors } from '../nem/history';
import { nodeRequest as nemNodeRequest } from '../nem/api';
import { normalizeNemAddress } from '../nem/crypto';
import { NEM_EPOCH_SECONDS, NEM_NATIVE_ID } from '../nem/constants';
import { jstDateKey } from './taxCalc';
import type { TaxEvent, TaxKind } from './taxCalc';

export type TaxSource = 'harvest' | 'in' | 'out' | 'fee';

/** 集めた 1 件。区分（kind）は初期値で、画面で直せる。単価は画面で付ける。 */
export interface TaxSourceEvent extends TaxEvent {
  source: TaxSource;
  /** 相手のアドレス（分からなければ ''）。 */
  counterparty: string;
  hash: string;
}

export interface CollectResult {
  events: TaxSourceEvent[];
  /** 画面に出す注意（取りきれなかった、など）。 */
  notes: string[];
}

export type Progress = (message: string) => void;

const MAX_PAGES = 300;

function incoming(id: string, timeMs: number, atomic: bigint, counterparty: string, hash: string, own: ReadonlySet<string>): TaxSourceEvent {
  const kind: TaxKind = counterparty !== '' && own.has(counterparty) ? 'self' : 'buy';
  return { id, timeMs, kind, qty: atomic, unitPrice: null, source: 'in', counterparty, hash };
}
function outgoing(id: string, timeMs: number, atomic: bigint, counterparty: string, hash: string, own: ReadonlySet<string>): TaxSourceEvent {
  const kind: TaxKind = counterparty !== '' && own.has(counterparty) ? 'self' : 'sell';
  return { id, timeMs, kind, qty: atomic, unitPrice: null, source: 'out', counterparty, hash };
}
function feeEvent(hash: string, timeMs: number, atomic: bigint): TaxSourceEvent {
  return { id: `${hash}:fee`, timeMs, kind: 'fee', qty: atomic, unitPrice: null, source: 'fee', counterparty: '', hash };
}

/** 同じ日のハーベスト報酬を 1 件にまとめる（価格が日足なので、日ごとで十分。件数も減る）。 */
function groupHarvests(rewards: Array<{ timeMs: number; atomic: bigint }>, me: string): TaxSourceEvent[] {
  const days = new Map<string, { timeMs: number; atomic: bigint }>();
  for (const r of rewards) {
    const key = jstDateKey(r.timeMs);
    const cur = days.get(key);
    days.set(key, cur ? { timeMs: Math.min(cur.timeMs, r.timeMs), atomic: cur.atomic + r.atomic } : { timeMs: r.timeMs, atomic: r.atomic });
  }
  return [...days].map(([key, v]) => ({
    id: `harvest:${me}:${key}`, timeMs: v.timeMs, kind: 'income' as const, qty: v.atomic, unitPrice: null,
    source: 'harvest' as const, counterparty: '', hash: '',
  }));
}

// --- Symbol -------------------------------------------------------------------------------------------

const RECEIPT_TYPE_HARVEST_FEE = 8515; // 0x2143

async function symbolHarvests(address: string, progress: Progress): Promise<Array<{ timeMs: number; atomic: bigint }>> {
  const cfg = getNetworkConfig();
  const addr = normalizeAddress(address);
  const out: Array<{ timeMs: number; atomic: bigint }> = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    progress(`ハーベスト報酬を読み込み中…（${page} ページ目）`);
    const res = await symbolNodeRequest<{
      data: Array<{ meta?: { timestamp?: string }; statement: { receipts: Array<{ type: number; targetAddress?: string; amount: string }> } }>;
    }>(`/statements/transaction?targetAddress=${addr}&receiptType=${RECEIPT_TYPE_HARVEST_FEE}&order=asc&pageSize=100&pageNumber=${page}`);
    for (const entry of res.data) {
      let atomic = 0n;
      for (const r of entry.statement.receipts) {
        if (r.type !== RECEIPT_TYPE_HARVEST_FEE) continue;
        if (r.targetAddress && addressBytesToString(hexToBytes(r.targetAddress)) !== addr) continue;
        atomic += BigInt(r.amount);
      }
      if (atomic > 0n && entry.meta?.timestamp !== undefined) out.push({ timeMs: Number(entry.meta.timestamp) + cfg.epochAdjustment * 1000, atomic });
    }
    if (res.data.length < 100) break;
  }
  return out;
}

/** 自分が署名したアグリゲートの中の、他のアカウントへの XYM の送金（相手ごとに合計）。 */
async function sentInAggregate(hash: string, me: string, xymId: string): Promise<Array<{ to: string; atomic: bigint }>> {
  const full = await symbolNodeRequest<RawEntry>(`/transactions/confirmed/${hash.toUpperCase()}`);
  const totals = new Map<string, bigint>();
  for (const entry of full.transaction.transactions ?? []) {
    const tx = entry.transaction;
    if (tx.type !== 0x4154 || !tx.recipientAddress || !tx.mosaics) continue;
    try {
      if (addressFromPublicKey(tx.signerPublicKey, tx.network) !== me) continue;
      const to = recipientToString(tx.recipientAddress);
      if (to === me) continue;
      for (const m of tx.mosaics) {
        if ((await resolveMosaicId(m.id)).toUpperCase() !== xymId) continue;
        totals.set(to, (totals.get(to) ?? 0n) + BigInt(m.amount));
      }
    } catch {
      // 読めない 1 件は飛ばす
    }
  }
  return [...totals].map(([to, atomic]) => ({ to, atomic }));
}

export async function collectSymbol(addresses: string[], progress: Progress): Promise<CollectResult> {
  const xymId = getNetworkConfig().currencyMosaicId.toUpperCase();
  const own = new Set(addresses.map(normalizeAddress));
  const events: TaxSourceEvent[] = [];
  const notes: string[] = [];
  const atomicOf = (text: string): bigint => parseDecimal(text, 6) ?? 0n;
  for (const [index, me] of [...own].entries()) {
    const label = own.size > 1 ? `（アカウント ${index + 1} / ${own.size}）` : '';
    let items: HistoryItem[] = [];
    for (let page = 1; page <= MAX_PAGES; page += 1) {
      progress(`トランザクションを読み込み中…${label} ${items.length} 件`);
      const res = await fetchHistoryPage(me, 'confirmed', page, 100);
      items = items.concat(res.items);
      if (!res.hasMore) break;
      if (page === MAX_PAGES) notes.push('トランザクションが多く、古いものを読みきれていません。');
    }
    for (const item of items) {
      if (item.timestampMs === null) continue;
      if (item.isOutgoing) {
        const fee = atomicOf(item.fee);
        if (fee > 0n) events.push(feeEvent(item.hash, item.timestampMs, fee));
        if (item.category === 'transfer') {
          const m = item.mosaics.find((x) => x.id.toUpperCase() === xymId);
          if (m && atomicOf(m.amount) > 0n) events.push(outgoing(`${item.hash}:out`, item.timestampMs, atomicOf(m.amount), item.recipient, item.hash, own));
        } else if (item.category === 'aggregate') {
          try {
            for (const s of await sentInAggregate(item.hash, me, xymId)) {
              events.push(outgoing(`${item.hash}:out:${s.to}`, item.timestampMs, s.atomic, s.to, item.hash, own));
            }
          } catch (e) {
            console.warn('Could not read the transfers inside an aggregate', e);
            notes.push(`アグリゲート ${item.hash.slice(0, 8)}… の中の送金を読めませんでした（手数料だけ数えています）。`);
          }
        }
      } else if (item.isReception) {
        const m = item.mosaics.find((x) => x.id.toUpperCase() === xymId);
        if (m && atomicOf(m.amount) > 0n) events.push(incoming(`${item.hash}:in:${me}`, item.timestampMs, atomicOf(m.amount), item.signerAddress, item.hash, own));
      } else if (item.received.length > 0) {
        const m = item.received.find((x) => x.id.toUpperCase() === xymId);
        if (m && atomicOf(m.amount) > 0n) events.push(incoming(`${item.hash}:in:${me}`, item.timestampMs, atomicOf(m.amount), '', item.hash, own));
      }
    }
    events.push(...groupHarvests(await symbolHarvests(me, progress), me));
  }
  return { events: dedupe(events), notes };
}

// --- NEM -------------------------------------------------------------------------------------------------

interface NemHarvestRaw { timeStamp: number; height: number; totalFee: number }
const NEM_HARVEST_PAGE = 25;

/** NIS1 の /account/harvests は 1 回で 25 ブロックまで。古い分は、いちばん古いブロックの 1 つ上のブロックが持つ「前のブロックのハッシュ」を hash に渡して取る。 */
async function nemHarvests(address: string, progress: Progress): Promise<{ rewards: Array<{ timeMs: number; atomic: bigint }>; complete: boolean }> {
  const addr = normalizeNemAddress(address);
  const seen = new Map<number, NemHarvestRaw>();
  let query = `/account/harvests?address=${addr}`;
  let complete = true;
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    progress(`ハーベスト報酬を読み込み中…（${page} ページ目）`);
    let data: NemHarvestRaw[];
    try {
      data = (await nemNodeRequest<{ data?: NemHarvestRaw[] }>(query)).data ?? [];
    } catch (e) {
      console.warn('NEM harvests page failed', e);
      complete = false;
      break;
    }
    const before = seen.size;
    for (const h of data) seen.set(h.height, h);
    if (data.length < NEM_HARVEST_PAGE) break;
    if (seen.size === before) { complete = false; break; } // 先へ進めなかった
    const oldest = Math.min(...data.map((h) => h.height));
    try {
      const next = await nemNodeRequest<{ prevBlockHash?: { data?: string } }>('/block/at/public', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ height: oldest + 1 }),
      });
      const hash = next.prevBlockHash?.data;
      if (!hash) { complete = false; break; }
      query = `/account/harvests?address=${addr}&hash=${hash}`;
    } catch (e) {
      console.warn('NEM harvests: could not read the block hash', e);
      complete = false;
      break;
    }
  }
  return {
    rewards: [...seen.values()].filter((h) => h.totalFee > 0).map((h) => ({ timeMs: (h.timeStamp + NEM_EPOCH_SECONDS) * 1000, atomic: BigInt(h.totalFee) })),
    complete,
  };
}

export async function collectNem(addresses: string[], progress: Progress): Promise<CollectResult> {
  const own = new Set(addresses.map(normalizeNemAddress));
  const events: TaxSourceEvent[] = [];
  const notes: string[] = [];
  const atomicOf = (text: string): bigint => parseDecimal(text, 6) ?? 0n;
  for (const [index, me] of [...own].entries()) {
    const label = own.size > 1 ? `（アカウント ${index + 1} / ${own.size}）` : '';
    let cursors: NemHistoryCursors = {};
    let count = 0;
    for (let page = 1; page <= MAX_PAGES; page += 1) {
      progress(`トランザクションを読み込み中…${label} ${count} 件`);
      const res = await fetchNemHistoryPage({ address: me, publicKey: '', multisigAccounts: [], status: 'confirmed', cursors });
      cursors = res.cursors;
      count += res.items.length;
      for (const item of res.items) {
        if (item.timestampMs === null) continue;
        if (item.isOutgoing) {
          const fee = atomicOf(item.fee);
          if (fee > 0n) events.push(feeEvent(item.hash, item.timestampMs, fee));
          const m = item.category === 'transfer' ? item.mosaics.find((x) => x.id === NEM_NATIVE_ID) : undefined;
          if (m && atomicOf(m.amount) > 0n) events.push(outgoing(`${item.hash}:out`, item.timestampMs, atomicOf(m.amount), item.recipient, item.hash, own));
        } else if (item.isReception) {
          const m = item.mosaics.find((x) => x.id === NEM_NATIVE_ID);
          if (m && atomicOf(m.amount) > 0n) events.push(incoming(`${item.hash}:in:${me}`, item.timestampMs, atomicOf(m.amount), normalizeNemAddress(item.signerAddress), item.hash, own));
        }
      }
      if (!res.hasMore) break;
      if (page === MAX_PAGES) notes.push('トランザクションが多く、古いものを読みきれていません。');
    }
    const harvest = await nemHarvests(me, progress);
    if (!harvest.complete) notes.push('ハーベストの報酬を、古いものまで読みきれていません（NEM のノードの仕様で、新しい順に 25 件ずつしか取れず、途中で止まりました）。足りない分は、報酬の履歴を別に確かめてください。');
    events.push(...groupHarvests(harvest.rewards, me));
  }
  return { events: dedupe(events), notes };
}

/** 同じ id は 1 件にする（アカウントをまたいで同じ取引を読んだとき）。 */
function dedupe(events: TaxSourceEvent[]): TaxSourceEvent[] {
  const seen = new Set<string>();
  return events.filter((e) => (seen.has(e.id) ? false : (seen.add(e.id), true)));
}
