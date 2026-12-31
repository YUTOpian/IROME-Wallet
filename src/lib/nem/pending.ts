// NEM の署名待ちマルチシグ: 一覧の取得と内容の読み取り。
import { nodeRequest } from './api';
import { NEM_EPOCH_SECONDS, NEM_TX_TYPE_IMPORTANCE_TRANSFER, NEM_TX_TYPE_MULTISIG, NEM_TX_TYPE_TRANSFER } from './constants';
import { nemAddressFromPublicKey, normalizeNemAddress } from './crypto';
import { getNemNetworkConfig } from './network';
import { nemInnerHash } from './pendingHash';
import type { NemRawInner } from './pendingHash';

const NEM_TX_TYPE_NAMESPACE_PROVISION_PENDING = 0x2001;
const NEM_TX_TYPE_MOSAIC_DEFINITION_PENDING = 0x4001;
const NEM_TX_TYPE_MOSAIC_SUPPLY_PENDING = 0x4002;
export const NEM_TX_TYPE_MULTISIG_MODIFICATION = 0x1001;

const upper = (s: string) => s.toUpperCase();

export interface NemPendingTransaction {
  innerHash: string;
  multisigAddress: string;
  initiator: string; // address of the cosigner who started it
  deadlineMs: number;
  signedCount: number; // signatures so far, the initiator's included
  signedByMe: boolean;
  /** true: ノードが見せた内容から innerHash を再現できた。false のものには連署しない。 */
  verified: boolean;
  summary:
    | { kind: 'transfer'; recipient: string; amount: string; message: string }
    // A transfer that carries mosaics (version 2): `mosaics` are "id × quantity" lines; the XEM amount is a multiplier there, so it is not shown.
    | { kind: 'mosaic_transfer'; recipient: string; mosaics: string[]; message: string }
    // A namespace registration (`name` is the full name, "root.sub" for a sub-namespace) / a mosaic definition (`mosaicId`, with whether it is transferable).
    | { kind: 'namespace'; name: string }
    | { kind: 'mosaic_definition'; mosaicId: string; transferable: boolean; initialSupply: string }
    | { kind: 'mosaic_supply'; mosaicId: string; increase: boolean; delta: string }
    | { kind: 'modification'; additions: string[]; deletions: string[]; delta: number }
    // Delegated harvesting: activate (mode 1) / deactivate (mode 2) the remote account of the multisig account.
    | { kind: 'importance'; activate: boolean; remoteAddress: string }
    | { kind: 'other' };
}

interface RawPending {
  meta?: { innerHash?: { data?: string }; data?: string };
  transaction: {
    type: number; signer: string; deadline: number; version?: number;
    signatures?: Array<{ signer: string }>;
    otherTrans?: NemRawInner & {
      type: number; signer: string; amount?: number; recipient?: string;
      message?: { payload?: string; type?: number };
      mosaics?: Array<{ quantity?: number | string; mosaicId?: { namespaceId?: string; name?: string } }>;
      parent?: string | null; newPart?: string; // namespace provision
      mosaicId?: { namespaceId?: string; name?: string }; supplyType?: number; delta?: number | string; // supply change (1 = increase, 2 = decrease)
      mosaicDefinition?: { id?: { namespaceId?: string; name?: string }; properties?: Array<{ name: string; value: string }> };
      modifications?: Array<{ modificationType: number; cosignatoryAccount: string }>;
      minCosignatories?: { relativeChange?: number };
      mode?: number; // importance transfer: 1 = activate, 2 = deactivate
      remoteAccount?: string; // importance transfer: the remote account's public key
    };
  };
}

function hexText(hex: string): string {
  try {
    return new TextDecoder().decode(new Uint8Array((hex.match(/.{1,2}/g) ?? []).map((h) => parseInt(h, 16))));
  } catch {
    return '';
  }
}

function effectiveQuantity(quantity: number | string | undefined, multiplier: number | undefined): string {
  const scaled = BigInt(quantity ?? 0) * BigInt(multiplier ?? 0);
  const frac = (scaled % 1_000_000n).toString().padStart(6, '0').replace(/0+$/, '');
  return `${scaled / 1_000_000n}${frac ? `.${frac}` : ''}`;
}

type RawInnerTx = NonNullable<RawPending['transaction']['otherTrans']>;

/** 画面に出す内容（署名待ちの内側のトランザクション）。 */
function summarize(inner: RawInnerTx, networkByte: number): NemPendingTransaction['summary'] {
    let summary: NemPendingTransaction['summary'] = { kind: 'other' };
    if (inner.type === NEM_TX_TYPE_TRANSFER && (inner.mosaics ?? []).length > 0) {
      summary = {
        kind: 'mosaic_transfer',
        recipient: normalizeNemAddress(inner.recipient ?? ''),
        // Version 2 の `amount` は、添付した全モザイクの数量に掛かる倍率（1,000,000 = 1倍）。実際に送られる量を出す。
        mosaics: (inner.mosaics ?? []).map((m) => `${m.mosaicId?.namespaceId ?? '?'}:${m.mosaicId?.name ?? '?'} × ${effectiveQuantity(m.quantity, inner.amount)}`),
        message: inner.message?.type === 1 && inner.message.payload ? hexText(inner.message.payload) : '',
      };
    } else if (inner.type === NEM_TX_TYPE_NAMESPACE_PROVISION_PENDING && inner.newPart) {
      summary = { kind: 'namespace', name: inner.parent ? `${inner.parent}.${inner.newPart}` : inner.newPart };
    } else if (inner.type === NEM_TX_TYPE_MOSAIC_DEFINITION_PENDING && inner.mosaicDefinition?.id) {
      const prop = (n: string) => inner.mosaicDefinition?.properties?.find((q) => q.name === n)?.value;
      summary = {
        kind: 'mosaic_definition',
        mosaicId: `${inner.mosaicDefinition.id.namespaceId}:${inner.mosaicDefinition.id.name}`,
        transferable: prop('transferable') !== 'false',
        initialSupply: prop('initialSupply') ?? '0',
      };
    } else if (inner.type === NEM_TX_TYPE_MOSAIC_SUPPLY_PENDING && inner.mosaicId) {
      summary = { kind: 'mosaic_supply', mosaicId: `${inner.mosaicId.namespaceId}:${inner.mosaicId.name}`, increase: inner.supplyType !== 2, delta: String(inner.delta ?? 0) };
    } else if (inner.type === NEM_TX_TYPE_TRANSFER) {
      const micro = BigInt(inner.amount ?? 0);
      const whole = micro / 1_000_000n;
      const frac = (micro % 1_000_000n).toString().padStart(6, '0').replace(/0+$/, '');
      summary = {
        kind: 'transfer',
        recipient: normalizeNemAddress(inner.recipient ?? ''),
        amount: `${whole}${frac ? `.${frac}` : ''} XEM`,
        message: inner.message?.type === 1 && inner.message.payload ? hexText(inner.message.payload) : '',
      };
    } else if (inner.type === NEM_TX_TYPE_MULTISIG_MODIFICATION) {
      const mods = inner.modifications ?? [];
      summary = {
        kind: 'modification',
        additions: mods.filter((m) => m.modificationType === 1).map((m) => nemAddressFromPublicKey(m.cosignatoryAccount, networkByte)),
        deletions: mods.filter((m) => m.modificationType === 2).map((m) => nemAddressFromPublicKey(m.cosignatoryAccount, networkByte)),
        delta: inner.minCosignatories?.relativeChange ?? 0,
      };
    } else if (inner.type === NEM_TX_TYPE_IMPORTANCE_TRANSFER) {
      summary = {
        kind: 'importance',
        activate: inner.mode === 1,
        remoteAddress: inner.remoteAccount ? nemAddressFromPublicKey(inner.remoteAccount, networkByte) : '',
      };
    }
  return summary;
}

/** Multisig transactions waiting for signatures that involve this wallet or the accounts it cosigns for. */
export async function fetchNemPending(walletAddress: string, walletPublicKey: string, multisigAddresses: string[]): Promise<NemPendingTransaction[]> {
  const networkByte = getNemNetworkConfig().networkByte;
  const found = new Map<string, NemPendingTransaction>();
  for (const address of [walletAddress, ...multisigAddresses]) {
    let data: RawPending[] = [];
    try {
      data = (await nodeRequest<{ data?: RawPending[] }>(`/account/unconfirmedTransactions?address=${normalizeNemAddress(address)}`)).data ?? [];
    } catch {
      continue;
    }
    for (const entry of data) {
      const outer = entry.transaction;
      const inner = outer.otherTrans;
      const innerHash = entry.meta?.innerHash?.data;
      if (outer.type !== NEM_TX_TYPE_MULTISIG || !inner || !innerHash || found.has(innerHash)) continue;
      const me = upper(walletPublicKey);
      const signedByMe = upper(outer.signer) === me || (outer.signatures ?? []).some((s) => upper(s.signer) === me);
      found.set(innerHash, {
        innerHash,
        multisigAddress: nemAddressFromPublicKey(inner.signer, networkByte),
        initiator: nemAddressFromPublicKey(outer.signer, networkByte),
        deadlineMs: (outer.deadline + NEM_EPOCH_SECONDS) * 1000,
        signedCount: 1 + (outer.signatures?.length ?? 0),
        signedByMe,
        verified: nemInnerHash(inner as NemRawInner, networkByte) === upper(innerHash),
        summary: summarize(inner, networkByte),
      });
    }
  }
  return Array.from(found.values());
}

