// Aggregate CSV (CSVでまとめて送信), checking side: turns the rows of an uploaded file (see ./aggregateCsvText.ts) into
// items for the aggregate draft (transfers, and also mosaic definitions, supply changes and namespace registrations,
// told apart by the "type" column), or into a list of what is wrong, row by row. Nothing is added unless the
// whole file is fine: an aggregate is all-or-nothing on the chain, so a half-imported file would only hide a mistake.
//
// Everything that needs the network (alias lookup, mosaic lookup, account restrictions) comes in through
// `CsvResolveDeps`, so the screen passes the real node calls and the tests pass fakes.
import { formatAtomic, parseDecimal } from './amount';
import { MAX_AGGREGATE_INNER, aggregateMosaicId, aggregateNamespaceId, namespaceFullName, validateItem } from './aggregate';
import type { AggregateItem } from './aggregate';
import type { CsvRow } from './aggregateCsvText';
import type { RecipientResolution } from './api';
import { isValidAddress, normalizeAddress } from './crypto';
import { classifyRecipientInput } from './recipientInput';
import type { RecipientInput } from './recipientInput';
import type { RestrictionList } from './restrictions';
import {
  BLOCKS_PER_DAY, MAX_MESSAGE_BYTES, MAX_MOSAIC_DIVISIBILITY, MAX_MOSAIC_SUPPLY, MAX_NAMESPACE_DAYS, MAX_NAMESPACE_DEPTH, MIN_NAMESPACE_DAYS,
  MOSAIC_FLAG_RESTRICTABLE, MOSAIC_FLAG_REVOKABLE, MOSAIC_FLAG_SUPPLY_MUTABLE, MOSAIC_FLAG_TRANSFERABLE, isValidNamespaceName, messageByteLength, newMosaicNonce,
} from './tx';

type TransferItem = Extract<AggregateItem, { kind: 'transfer' }>;

/** The kinds of transaction a row of the file can be. */
export type CsvKind = 'transfer' | 'mosaic_definition' | 'mosaic_supply' | 'namespace';

const MAX_MOSAIC_DAYS = 3650;

const KIND_WORDS: Record<string, CsvKind> = {
  '': 'transfer', transfer: 'transfer', send: 'transfer', 送金: 'transfer', 転送: 'transfer',
  mosaic: 'mosaic_definition', mosaicdefinition: 'mosaic_definition', モザイク: 'mosaic_definition', モザイク作成: 'mosaic_definition', モザイクの作成: 'mosaic_definition', モザイク定義: 'mosaic_definition',
  supply: 'mosaic_supply', mosaicsupply: 'mosaic_supply', supplychange: 'mosaic_supply', 供給量: 'mosaic_supply', 供給量変更: 'mosaic_supply', モザイク供給量変更: 'mosaic_supply',
  namespace: 'namespace', ネームスペース: 'namespace', ネームスペース登録: 'namespace', ネームスペースの登録: 'namespace',
};

/** What a "type" cell stands for (empty = a transfer), or null when it is not one of the known words. */
export function csvRowKind(cell: string): CsvKind | null {
  return KIND_WORDS[cell.trim().toLowerCase().replace(/[\s_-]/g, '')] ?? null;
}

const FLAG_WORDS: Record<string, number> = {
  supplymutable: MOSAIC_FLAG_SUPPLY_MUTABLE, transferable: MOSAIC_FLAG_TRANSFERABLE, restrictable: MOSAIC_FLAG_RESTRICTABLE, revokable: MOSAIC_FLAG_REVOKABLE, none: 0,
};

/** The flags of a mosaic definition: names joined by | + , / or spaces, or a number 0-15. Empty = transferable (the form's default). null = not understood. */
export function parseCsvFlags(cell: string): number | null {
  const text = cell.trim();
  if (text === '') return MOSAIC_FLAG_TRANSFERABLE;
  if (/^\d+$/.test(text)) { const n = Number(text); return n <= 15 ? n : null; }
  let flags = 0;
  for (const word of text.toLowerCase().split(/[|+,/;\s]+/).filter((w) => w !== '')) {
    const bit = FLAG_WORDS[word.replace(/[_-]/g, '')];
    if (bit === undefined) return null;
    flags |= bit;
  }
  return flags;
}

const flagText = (flags: number) => [
  ...(flags & MOSAIC_FLAG_SUPPLY_MUTABLE ? ['supplyMutable'] : []), ...(flags & MOSAIC_FLAG_TRANSFERABLE ? ['transferable'] : []),
  ...(flags & MOSAIC_FLAG_RESTRICTABLE ? ['restrictable'] : []), ...(flags & MOSAIC_FLAG_REVOKABLE ? ['revokable'] : []),
].join('/') || '-';

/** What the checks need to know about a mosaic. */
export interface CsvMosaic {
  id: string; // 16 upper-case hex chars
  symbol: string;
  divisibility: number;
  transferable: boolean;
}

/** A message for the person: `key` is an i18n key, `params` its values. */
export interface CsvProblem {
  /** Rows behind a problem of the whole file (e.g. the transfers that add up to more than the balance). */
  lines?: number[];
  key: string;
  params?: Record<string, string | number>;
}

export interface CsvPreviewRow {
  row: CsvRow;
  kind: CsvKind | null;
  /** The transaction this row becomes; null when the row has an error. */
  item: AggregateItem | null;
  /** What a row other than a transfer does, in words (an i18n key + values). */
  summary?: CsvProblem;
  toAddress: string; // '' when the recipient could not be worked out
  alias?: string; // the namespace the recipient was written as
  mosaicSymbol: string;
  errors: CsvProblem[];
  warnings: CsvProblem[];
}

export interface CsvPreview {
  rows: CsvPreviewRow[];
  /** Problems of the file as a whole (too many rows, the total exceeds the balance, ...). */
  errors: CsvProblem[];
  warnings: CsvProblem[];
  /** What would be added to the draft; empty unless nothing at all is wrong. */
  items: AggregateItem[];
  errorCount: number;
  warningCount: number;
}

export interface CsvResolveDeps {
  networkByte: number;
  ownAddress: string; // base32 address of the wallet (the sender)
  currencyMosaicId: string; // 16 hex chars: what an empty mosaic cell means
  /** What the wallet holds (zero balances included, as the send forms list them). */
  held: Array<CsvMosaic & { amount: bigint }>;
  /** What is in the draft already: the mosaics it creates can be used, and what it sends counts against the balance. */
  existingItems: AggregateItem[];
  resolveRecipient: (input: RecipientInput) => Promise<RecipientResolution>;
  /** Info of a mosaic the wallet does not hold; null = no such mosaic. A rejected promise = the node could not be asked. */
  lookupMosaic: (id: string) => Promise<CsvMosaic | null>;
  /** Left out = the recipients' account restrictions are not checked. */
  getRestrictions?: (address: string) => Promise<RestrictionList[]>;
  /** The mosaics the wallet created (a supply change needs one of them) and the namespaces it owns (the parents of sub-namespaces). Left out = none. */
  ownedMosaics?: Array<{ id: string; symbol: string; divisibility: number; flags: number }>;
  ownedNamespaces?: Array<{ id: string; name: string; depth: number; expired: boolean }>;
  /** A fresh mosaic nonce for a definition row that leaves the nonce empty. */
  newNonce?: () => number;
  newUid: () => string;
  concurrency?: number;
}

export type RestrictionProblem = 'sender_blocked' | 'sender_not_allowed' | 'mosaic_blocked' | 'mosaic_not_allowed';

/**
 * Whether the recipient's own account restrictions (incoming direction) would refuse a transfer from `senderAddress`
 * (and, when `mosaicId` is given, of that mosaic). Values written as namespace aliases cannot be compared, so they
 * never produce a problem on their own.
 */
export function recipientRestrictionProblem(lists: RestrictionList[], senderAddress: string, mosaicId: string | null): RestrictionProblem | null {
  const sender = normalizeAddress(senderAddress);
  for (const list of lists) {
    if (list.rule.direction !== 'incoming' || list.values.length === 0) continue;
    const hasAlias = list.values.some((v) => v.startsWith('@'));
    if (list.rule.kind === 'address') {
      const has = list.values.some((v) => normalizeAddress(v) === sender);
      if (list.mode === 'block' && has) return 'sender_blocked';
      if (list.mode === 'allow' && !has && !hasAlias) return 'sender_not_allowed';
    } else if (list.rule.kind === 'mosaic' && mosaicId !== null) {
      const has = list.values.some((v) => v.toUpperCase() === mosaicId.toUpperCase());
      if (list.mode === 'block' && has) return 'mosaic_blocked';
      if (list.mode === 'allow' && !has) return 'mosaic_not_allowed';
    }
  }
  return null;
}

async function mapLimit<T, R>(list: T[], limit: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = Array.from({ length: list.length });
  let next = 0;
  const worker = async () => {
    while (next < list.length) {
      const i = next;
      next += 1;
      out[i] = await fn(list[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(Math.max(1, limit), list.length) }, () => worker()));
  return out;
}

const HEX16 = /^(?:0x)?([0-9a-f]{16})$/i;

/**
 * The mosaic id a mosaic cell stands for (empty / "XYM" = the network currency), or null when it is not one.
 * With `ownerAddress`, "nonce:123" stands for the mosaic that the wallet's definition with that nonce creates (a mosaic made in the same file).
 */
export function csvMosaicId(cell: string, currencyMosaicId: string, ownerAddress?: string): string | null {
  const text = cell.trim();
  if (text === '' || /^(?:symbol\.)?(?:xym|mijin)$/i.test(text)) return currencyMosaicId.toUpperCase();
  const byNonce = /^nonce:(\d{1,10})$/i.exec(text);
  if (byNonce) {
    const nonce = Number(byNonce[1]);
    return ownerAddress !== undefined && nonce <= 0xFFFFFFFF ? aggregateMosaicId(ownerAddress, nonce) : null;
  }
  const match = HEX16.exec(text);
  return match ? match[1].toUpperCase() : null;
}

/** A mosaic the draft or the file creates. `row` is the index of the file row that defines it (-1 = already in the draft). */
interface DraftMosaic { divisibility: number; flags: number; row: number; own: boolean }

type DefinitionParse =
  | { ok: true; nonce: number; id: string; divisibility: number; flags: number; durationBlocks: bigint; days: number }
  | { ok: false; errors: CsvProblem[] };

/** Reads the columns of a mosaic definition row. */
function parseDefinitionRow(row: CsvRow, ownAddress: string, newNonce: () => number): DefinitionParse {
  const errors: CsvProblem[] = [];
  let nonce = 0;
  if (row.nonce === '') nonce = newNonce();
  else if (/^\d{1,10}$/.test(row.nonce) && Number(row.nonce) <= 0xFFFFFFFF) nonce = Number(row.nonce);
  else errors.push({ key: 'aggregate.csv_err_nonce' });
  let divisibility = 0;
  if (row.divisibility !== '') {
    if (/^\d+$/.test(row.divisibility) && Number(row.divisibility) <= MAX_MOSAIC_DIVISIBILITY) divisibility = Number(row.divisibility);
    else errors.push({ key: 'aggregate.csv_err_divisibility', params: { max: MAX_MOSAIC_DIVISIBILITY } });
  }
  const flags = parseCsvFlags(row.flags);
  if (flags === null) errors.push({ key: 'aggregate.csv_err_flags' });
  let days = 0; // 0 = never expires
  if (row.days !== '' && row.days !== '0') {
    if (/^\d+$/.test(row.days) && Number(row.days) >= 1 && Number(row.days) <= MAX_MOSAIC_DAYS) days = Number(row.days);
    else errors.push({ key: 'aggregate.csv_err_mosaic_days', params: { max: MAX_MOSAIC_DAYS } });
  }
  if (errors.length > 0 || flags === null) return { ok: false, errors };
  return { ok: true, nonce, id: aggregateMosaicId(ownAddress, nonce), divisibility, flags, durationBlocks: BigInt(days) * BigInt(BLOCKS_PER_DAY), days };
}

type MosaicState = { ok: true; info: CsvMosaic; balance: bigint | null } | { ok: false; problem: CsvProblem };

export async function resolveCsvRows(rows: CsvRow[], deps: CsvResolveDeps): Promise<CsvPreview> {
  const limit = deps.concurrency ?? 4;
  const own = normalizeAddress(deps.ownAddress);
  const errors: CsvProblem[] = [];
  const warnings: CsvProblem[] = [];
  const kinds = rows.map((r) => csvRowKind(r.type));
  const newNonce = deps.newNonce ?? newMosaicNonce;

  if (rows.length === 0) errors.push({ key: 'aggregate.csv_err_no_rows' });
  if (deps.existingItems.length + rows.length > MAX_AGGREGATE_INNER) {
    errors.push({ key: 'aggregate.csv_err_too_many', params: { count: rows.length, draft: deps.existingItems.length, max: MAX_AGGREGATE_INNER } });
  }

  // ---- what the draft already holds ----
  const draftMosaics = new Map<string, DraftMosaic>();
  const alreadySent = new Map<string, bigint>();
  for (const i of deps.existingItems) {
    if (i.kind === 'mosaic_definition') {
      draftMosaics.set(aggregateMosaicId(i.signer?.address ?? deps.ownAddress, i.nonce), { divisibility: i.divisibility, flags: i.flags, row: -1, own: i.signer === undefined });
    } else if (i.kind === 'transfer' && !i.signer) {
      const id = i.mosaicId.toUpperCase();
      alreadySent.set(id, (alreadySent.get(id) ?? 0n) + i.amount);
    }
  }

  // ---- mosaic definitions of the file (a transfer or supply change further down the file may use them) ----
  const definitions = new Map<number, DefinitionParse>();
  const usedNonces = new Set<number>();
  for (const i of deps.existingItems) if (i.kind === 'mosaic_definition' && !i.signer) usedNonces.add(i.nonce);
  rows.forEach((row, index) => {
    if (kinds[index] !== 'mosaic_definition') return;
    const parsed = parseDefinitionRow(row, deps.ownAddress, newNonce);
    if (parsed.ok) {
      if (usedNonces.has(parsed.nonce)) {
        definitions.set(index, { ok: false, errors: [{ key: 'aggregate.csv_err_nonce_used', params: { nonce: parsed.nonce } }] });
        return;
      }
      usedNonces.add(parsed.nonce);
      draftMosaics.set(parsed.id, { divisibility: parsed.divisibility, flags: parsed.flags, row: index, own: true });
    }
    definitions.set(index, parsed);
  });

  // ---- mosaics of the transfers: one lookup per distinct id ----
  const mosaicKeys = [...new Set(rows
    .filter((_, index) => kinds[index] === 'transfer')
    .map((r) => csvMosaicId(r.mosaic, deps.currencyMosaicId, deps.ownAddress))
    .filter((k): k is string => k !== null))];
  const mosaicStates = new Map<string, MosaicState>();
  await mapLimit(mosaicKeys, limit, async (id) => {
    const held = deps.held.find((h) => h.id.toUpperCase() === id);
    let state: MosaicState;
    if (held) {
      state = { ok: true, info: held, balance: held.amount };
    } else if (draftMosaics.has(id)) {
      const d = draftMosaics.get(id)!;
      state = { ok: true, info: { id, symbol: id, divisibility: d.divisibility, transferable: (d.flags & MOSAIC_FLAG_TRANSFERABLE) !== 0 }, balance: null };
    } else {
      try {
        const info = await deps.lookupMosaic(id);
        state = info ? { ok: true, info, balance: 0n } : { ok: false, problem: { key: 'aggregate.csv_err_mosaic_unknown', params: { mosaic: id } } };
      } catch {
        state = { ok: false, problem: { key: 'aggregate.csv_err_lookup_failed' } };
      }
    }
    if (state.ok && !state.info.transferable) {
      state = { ok: false, problem: { key: 'aggregate.csv_err_mosaic_not_transferable', params: { mosaic: state.info.symbol } } };
    }
    mosaicStates.set(id, state);
  });

  // ---- recipients: addresses are used as they are, aliases and public keys are looked up once each ----
  const lookups = new Map<string, RecipientResolution | 'failed'>();
  const toLookup = [...new Set(rows
    .filter((r, index) => kinds[index] === 'transfer' && r.recipient !== '' && !isValidAddress(normalizeAddress(r.recipient)) && classifyRecipientInput(r.recipient).kind !== 'other')
    .map((r) => r.recipient))];
  await mapLimit(toLookup, limit, async (text) => {
    try {
      lookups.set(text, await deps.resolveRecipient(classifyRecipientInput(text)));
    } catch {
      lookups.set(text, 'failed');
    }
  });

  // ---- namespaces known so far (owned, in the draft, then the ones the file registers row by row) ----
  const knownNamespaces = new Map<string, { id: string; depth: number }>();
  const claimedNamespaces = new Set<string>(); // registered by the draft or the file: the same name cannot be registered twice
  for (const n of deps.ownedNamespaces ?? []) if (!n.expired) knownNamespaces.set(n.name, { id: n.id, depth: n.depth });
  for (const i of deps.existingItems) {
    if (i.kind !== 'namespace' || i.signer) continue;
    const full = namespaceFullName(i);
    knownNamespaces.set(full, { id: aggregateNamespaceId(i.name, i.parent?.id), depth: full.split('.').length });
    claimedNamespaces.add(full);
  }

  // ---- row by row ----
  const preview: CsvPreviewRow[] = rows.map((row, index) => {
    const kind = kinds[index];
    const rowErrors: CsvProblem[] = [];
    const rowWarnings: CsvProblem[] = [];
    const fail = (): CsvPreviewRow => ({ row, kind, item: null, toAddress: '', mosaicSymbol: row.mosaic, errors: rowErrors, warnings: rowWarnings });

    if (kind === null) {
      rowErrors.push({ key: 'aggregate.csv_err_type', params: { type: row.type } });
      return fail();
    }

    // ---------- モザイク作成 ----------
    if (kind === 'mosaic_definition') {
      const def = definitions.get(index);
      if (!def || !def.ok) {
        rowErrors.push(...(def && !def.ok ? def.errors : []));
        return fail();
      }
      const item: AggregateItem = { uid: deps.newUid(), kind: 'mosaic_definition', nonce: def.nonce, divisibility: def.divisibility, flags: def.flags, durationBlocks: def.durationBlocks };
      return {
        row, kind, item, toAddress: '', mosaicSymbol: def.id, errors: rowErrors, warnings: rowWarnings,
        summary: { key: 'aggregate.csv_sum_mosaic', params: { id: def.id, nonce: def.nonce, divisibility: def.divisibility, flags: flagText(def.flags), days: def.days > 0 ? String(def.days) : '∞' } },
      };
    }

    // ---------- 供給量変更 ----------
    if (kind === 'mosaic_supply') {
      if (row.mosaic === '') {
        rowErrors.push({ key: 'aggregate.csv_err_supply_mosaic_empty' });
        return fail();
      }
      const id = csvMosaicId(row.mosaic, deps.currencyMosaicId, deps.ownAddress);
      if (id === null) {
        rowErrors.push({ key: 'aggregate.csv_err_mosaic_format' });
        return fail();
      }
      const ownedInfo = (deps.ownedMosaics ?? []).find((m) => m.id.toUpperCase() === id);
      const inDraft = draftMosaics.get(id);
      const info = ownedInfo
        ? { symbol: ownedInfo.symbol, divisibility: ownedInfo.divisibility, flags: ownedInfo.flags }
        : inDraft && inDraft.own ? { symbol: id, divisibility: inDraft.divisibility, flags: inDraft.flags } : null;
      if (!info) {
        rowErrors.push({ key: 'aggregate.csv_err_supply_not_owned', params: { mosaic: id } });
        return fail();
      }
      if (!ownedInfo && inDraft && inDraft.row > index) rowErrors.push({ key: 'aggregate.csv_err_defined_later', params: { line: rows[inDraft.row].line } });
      if ((info.flags & MOSAIC_FLAG_SUPPLY_MUTABLE) === 0) rowErrors.push({ key: 'aggregate.csv_err_supply_not_mutable', params: { mosaic: info.symbol } });
      let action: 'increase' | 'decrease' = 'increase';
      const word = row.action.trim().toLowerCase();
      if (['decrease', 'reduce', 'down', '減少', '減らす'].includes(word)) action = 'decrease';
      else if (!['', 'increase', 'add', 'up', '増加', '増やす'].includes(word)) rowErrors.push({ key: 'aggregate.csv_err_action' });
      let delta = 0n;
      if (row.amount === '') {
        rowErrors.push({ key: 'aggregate.item_supply_zero' });
      } else {
        const parsed = parseDecimal(row.amount, info.divisibility);
        if (parsed !== null) {
          delta = parsed;
          if (delta <= 0n) rowErrors.push({ key: 'aggregate.item_supply_zero' });
          else if (delta > MAX_MOSAIC_SUPPLY) rowErrors.push({ key: 'mosaic.invalid_supply' });
        } else if (/^\d*\.\d*$/.test(row.amount) && row.amount.split('.')[1].length > info.divisibility) {
          rowErrors.push({ key: 'aggregate.csv_err_decimals', params: { max: info.divisibility } });
        } else {
          rowErrors.push({ key: 'aggregate.invalid_amount' });
        }
      }
      if (rowErrors.length > 0) return { ...fail(), mosaicSymbol: info.symbol };
      const item: AggregateItem = { uid: deps.newUid(), kind: 'mosaic_supply', mosaicId: id, mosaicSymbol: info.symbol, divisibility: info.divisibility, action, delta };
      return {
        row, kind, item, toAddress: '', mosaicSymbol: info.symbol, errors: rowErrors, warnings: rowWarnings,
        summary: { key: action === 'increase' ? 'aggregate.csv_sum_supply_increase' : 'aggregate.csv_sum_supply_decrease', params: { symbol: info.symbol, amount: formatAtomic(delta, info.divisibility) } },
      };
    }

    // ---------- ネームスペース ----------
    if (kind === 'namespace') {
      const full = row.name.toLowerCase();
      const parts = full.split('.');
      if (full === '') {
        rowErrors.push({ key: 'aggregate.csv_err_namespace_empty' });
        return fail();
      }
      if (parts.length > MAX_NAMESPACE_DEPTH) rowErrors.push({ key: 'aggregate.csv_err_namespace_depth', params: { max: MAX_NAMESPACE_DEPTH } });
      else if (!parts.every(isValidNamespaceName)) rowErrors.push({ key: 'namespace.invalid_name' });
      if (rowErrors.length > 0) return fail();
      const name = parts[parts.length - 1];
      let item: AggregateItem;
      let summary: CsvProblem;
      if (parts.length === 1) {
        const days = /^\d+$/.test(row.days) ? Number(row.days) : NaN;
        if (!(days >= MIN_NAMESPACE_DAYS && days <= MAX_NAMESPACE_DAYS)) {
          rowErrors.push({ key: 'namespace.invalid_days', params: { min: MIN_NAMESPACE_DAYS, max: MAX_NAMESPACE_DAYS } });
          return fail();
        }
        if (claimedNamespaces.has(full)) {
          rowErrors.push({ key: 'aggregate.csv_err_namespace_dup', params: { name: full } });
          return fail();
        }
        item = { uid: deps.newUid(), kind: 'namespace', name, durationBlocks: BigInt(days) * BigInt(BLOCKS_PER_DAY) };
        summary = { key: 'aggregate.csv_sum_ns_root', params: { name: full, days } };
        claimedNamespaces.add(full);
        knownNamespaces.set(full, { id: aggregateNamespaceId(name), depth: 1 });
      } else {
        const parentName = parts.slice(0, -1).join('.');
        const parent = knownNamespaces.get(parentName);
        if (!parent) {
          rowErrors.push({ key: 'aggregate.csv_err_namespace_parent', params: { name: parentName } });
          return fail();
        }
        if (parent.depth >= MAX_NAMESPACE_DEPTH) {
          rowErrors.push({ key: 'aggregate.csv_err_namespace_depth', params: { max: MAX_NAMESPACE_DEPTH } });
          return fail();
        }
        if (knownNamespaces.has(full) || claimedNamespaces.has(full)) {
          rowErrors.push({ key: 'aggregate.csv_err_namespace_dup', params: { name: full } });
          return fail();
        }
        item = { uid: deps.newUid(), kind: 'namespace', name, parent: { id: parent.id, name: parentName }, durationBlocks: 0n };
        summary = { key: 'aggregate.csv_sum_ns_child', params: { name: full } };
        claimedNamespaces.add(full);
        knownNamespaces.set(full, { id: aggregateNamespaceId(name, parent.id), depth: parts.length });
      }
      const why = validateItem(item);
      if (why) { rowErrors.push({ key: `aggregate.${why}` }); return fail(); }
      return { row, kind, item, toAddress: '', mosaicSymbol: '', errors: rowErrors, warnings: rowWarnings, summary };
    }

    // ---------- 送金 ----------
    let toAddress = '';
    let alias: string | undefined;

    if (row.recipient === '') {
      rowErrors.push({ key: 'aggregate.csv_err_recipient_empty' });
    } else {
      const typed = normalizeAddress(row.recipient);
      if (isValidAddress(typed, deps.networkByte)) {
        toAddress = typed;
      } else if (isValidAddress(typed)) {
        rowErrors.push({ key: 'aggregate.csv_err_address_network' });
      } else {
        const input = classifyRecipientInput(row.recipient);
        if (input.kind === 'other') {
          rowErrors.push({ key: 'common.invalid_address' });
        } else {
          const found = lookups.get(row.recipient);
          if (found === undefined || found === 'failed') rowErrors.push({ key: 'send.alias_lookup_failed' });
          else if (!found.ok) rowErrors.push({ key: `send.alias_${found.reason}` });
          else {
            toAddress = normalizeAddress(found.address);
            alias = found.via === 'alias' && input.kind === 'alias' ? input.name : undefined;
          }
        }
      }
    }

    const mosaicId = csvMosaicId(row.mosaic, deps.currencyMosaicId, deps.ownAddress);
    let state: MosaicState | undefined;
    if (mosaicId === null) rowErrors.push({ key: 'aggregate.csv_err_mosaic_format' });
    else {
      state = mosaicStates.get(mosaicId);
      if (state && !state.ok) rowErrors.push(state.problem);
      const made = draftMosaics.get(mosaicId);
      if (made && made.row > index) rowErrors.push({ key: 'aggregate.csv_err_defined_later', params: { line: rows[made.row].line } });
    }

    let amount = 0n;
    if (state?.ok && row.amount !== '') {
      const parsed = parseDecimal(row.amount, state.info.divisibility);
      if (parsed !== null) amount = parsed;
      else if (/^\d*\.\d*$/.test(row.amount) && row.amount.split('.')[1].length > state.info.divisibility) {
        rowErrors.push({ key: 'aggregate.csv_err_decimals', params: { max: state.info.divisibility } });
      } else {
        rowErrors.push({ key: 'aggregate.invalid_amount' });
      }
    }

    if (messageByteLength(row.message) > MAX_MESSAGE_BYTES) rowErrors.push({ key: 'aggregate.item_message_too_long' });

    let item: AggregateItem | null = null;
    if (rowErrors.length === 0 && state?.ok && mosaicId !== null) {
      const candidate: TransferItem = {
        uid: deps.newUid(),
        kind: 'transfer',
        recipient: toAddress,
        recipientAlias: alias,
        mosaicId,
        mosaicSymbol: state.info.symbol,
        divisibility: state.info.divisibility,
        amount,
        message: row.message,
        label: row.label !== '' ? row.label : undefined,
      };
      const why = validateItem(candidate);
      if (why) rowErrors.push({ key: `aggregate.${why}` });
      else item = candidate;
    }

    if (toAddress !== '' && toAddress === own) rowWarnings.push({ key: 'aggregate.csv_warn_self' });
    return { row, kind, item, toAddress, alias, mosaicSymbol: state?.ok ? state.info.symbol : row.mosaic, errors: rowErrors, warnings: rowWarnings };
  });

  // The transfers (the other kinds have nothing to compare or total), as the rest of the checks see them.
  const transfers = preview.flatMap((p) => (p.item?.kind === 'transfer' ? [{ p, item: p.item }] : []));

  // ---- the same transfer twice (a line pasted two times) ----
  const seen = new Map<string, number>();
  for (const { p, item } of transfers) {
    const key = [p.toAddress, item.mosaicId, item.amount, item.message].join('|');
    const first = seen.get(key);
    if (first === undefined) seen.set(key, p.row.line);
    else p.warnings.push({ key: 'aggregate.csv_warn_duplicate', params: { line: first } });
  }

  // ---- the totals against what the wallet holds (the fee is checked on the page, with the rest of the cost) ----
  const totals = new Map<string, bigint>();
  for (const { item } of transfers) totals.set(item.mosaicId, (totals.get(item.mosaicId) ?? 0n) + item.amount);
  for (const [id, sum] of totals) {
    const state = mosaicStates.get(id);
    if (!state?.ok || state.balance === null) continue;
    const total = sum + (alreadySent.get(id) ?? 0n);
    if (total > state.balance) {
      errors.push({
        lines: transfers.filter((x) => x.item.mosaicId === id).map((x) => x.p.row.line),
        key: 'aggregate.csv_err_total_exceeds',
        params: { symbol: state.info.symbol, total: formatAtomic(total, state.info.divisibility), balance: formatAtomic(state.balance, state.info.divisibility) },
      });
    }
  }

  // ---- the recipients' own account restrictions: such a transfer would fail on the chain, and with it the whole aggregate ----
  if (deps.getRestrictions) {
    const getRestrictions = deps.getRestrictions;
    const addresses = [...new Set(transfers.filter(({ p }) => p.toAddress !== own).map(({ p }) => p.toAddress))];
    const lists = new Map<string, RestrictionList[] | null>();
    await mapLimit(addresses, limit, async (address) => {
      try {
        lists.set(address, await getRestrictions(address));
      } catch {
        lists.set(address, null);
      }
    });
    for (const { p, item } of transfers) {
      if (p.toAddress === own) continue;
      const found = lists.get(p.toAddress);
      if (!found) continue;
      const problem = recipientRestrictionProblem(found, own, item.amount > 0n ? item.mosaicId : null);
      if (problem) {
        p.errors.push({ key: `aggregate.csv_err_restriction_${problem}` });
        p.item = null;
      }
    }
    const unchecked = [...lists.values()].filter((v) => v === null).length;
    if (unchecked > 0) warnings.push({ key: 'aggregate.csv_warn_restriction_unchecked', params: { count: unchecked } });
  }

  const errorCount = errors.length + preview.filter((p) => p.errors.length > 0).length;
  const warningCount = warnings.length + preview.filter((p) => p.warnings.length > 0).length;
  const items = errorCount === 0 ? preview.flatMap((p) => (p.item ? [p.item] : [])) : [];
  return { rows: preview, errors, warnings, items, errorCount, warningCount };
}
