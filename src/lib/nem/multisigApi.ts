// NEM (NIS1) multisig: account state, pending transactions, and announcing multisig transactions.

import { announceNemPayload,nodeRequest } from './api';
import { isValidNemAddress,nemAddressFromPublicKey,normalizeNemAddress } from './crypto';
import { getNemNetworkConfig } from './network';
import {
signNemCosignature,signNemMultisigConversion,signNemMultisigWrapped,
} from './tx';
import type { NemMultisigChange,NemMultisigInner } from './tx';
import type { NemPendingTransaction } from './pending';


export interface NemCosigner { address: string; publicKey: string }

export interface NemMultisigInfo {
  address: string;
  publicKey: string | null; // null until the account has made a transaction
  isMultisig: boolean;
  minCosignatories: number; // 0 = every cosigner must sign
  cosignatories: NemCosigner[];
  multisigOf: NemCosigner[]; // the multisig accounts this account cosigns for
}

interface RawAccount { address?: string; publicKey?: string; multisigInfo?: { cosignatoriesCount?: number; minCosignatories?: number } }
const upper = (v: string | undefined) => (v ?? '').toUpperCase();
const toCosigner = (a: RawAccount): NemCosigner => ({ address: normalizeNemAddress(a.address ?? ''), publicKey: upper(a.publicKey) });

export async function fetchNemMultisigInfo(address: string): Promise<NemMultisigInfo> {
  const addr = normalizeNemAddress(address);
  const res = await nodeRequest<{ account?: RawAccount; meta?: { cosignatories?: RawAccount[]; cosignatoryOf?: RawAccount[] } }>(`/account/get?address=${addr}`);
  const cosignatories = (res.meta?.cosignatories ?? []).map(toCosigner);
  return {
    address: addr,
    publicKey: res.account?.publicKey ? upper(res.account.publicKey) : null,
    isMultisig: cosignatories.length > 0,
    minCosignatories: res.account?.multisigInfo?.minCosignatories ?? 0,
    cosignatories,
    multisigOf: (res.meta?.cosignatoryOf ?? []).map(toCosigner),
  };
}

/** The public key of an address, or null when the network has not seen it yet. */
export async function fetchNemPublicKey(address: string): Promise<string | null> {
  const res = await nodeRequest<{ account?: RawAccount }>(`/account/get?address=${normalizeNemAddress(address)}`);
  return res.account?.publicKey ? upper(res.account.publicKey) : null;
}

/** A cosigner typed as a 64-hex public key or as an address (whose public key is looked up). */
export async function resolveNemCosigner(input: string, networkByte: number): Promise<NemCosigner | 'invalid' | 'no_public_key'> {
  const text = input.trim();
  if (/^[0-9a-fA-F]{64}$/.test(text)) {
    return { publicKey: text.toUpperCase(), address: nemAddressFromPublicKey(text, networkByte) };
  }
  if (!isValidNemAddress(text, networkByte)) return 'invalid';
  try {
    const key = await fetchNemPublicKey(text);
    return key ? { publicKey: key, address: normalizeNemAddress(text) } : 'no_public_key';
  } catch {
    return 'no_public_key';
  }
}

export * from './pending';

// --- announcing -----------------------------------------------------------------------------
const networkByte = () => getNemNetworkConfig().networkByte;

export function sendNemMultisigConversion(privateKey: string, publicKey: string, change: NemMultisigChange) {
  return announceNemPayload(signNemMultisigConversion(privateKey, publicKey, networkByte(), change));
}

export function sendNemMultisigWrapped(privateKey: string, publicKey: string, multisigPublicKey: string, inner: NemMultisigInner) {
  return announceNemPayload(signNemMultisigWrapped(privateKey, publicKey, networkByte(), multisigPublicKey, inner));
}

/** 連署して送る。内容と innerHash の一致を確かめられていないもの（`verified` が false）には署名しない。 */
export function sendNemCosignature(privateKey: string, publicKey: string, target: Pick<NemPendingTransaction, 'multisigAddress' | 'innerHash' | 'verified'>) {
  if (!target.verified) throw new Error('nem multisig: the contents do not match the hash');
  return announceNemPayload(signNemCosignature(privateKey, publicKey, networkByte(), target.multisigAddress, target.innerHash));
}
