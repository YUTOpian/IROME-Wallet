// NIS1 が JSON で返す「マルチシグの内側のトランザクション」を組み立て直し、そのハッシュ（連署が指すもの）を計算する。
// 連署は innerHash への署名なので、ノードが見せた内容と innerHash が一致するかを確かめないと、
// 悪意のあるノードが「無害な内容」を見せたまま、別のトランザクションに連署させられる。
// 読めない形・知らない種類は null（= 検算できないので連署しない）。
import { keccak_256 } from '@noble/hashes/sha3.js';
import { PublicKey, utils } from 'symbol-sdk';
import { Address, models } from 'symbol-sdk/nem';
import { nemFacadeFor } from './crypto';

export interface NemRawMosaicId { namespaceId?: string; name?: string }

export interface NemRawInner {
  type: number;
  version?: number;
  signer: string;
  timeStamp?: number;
  deadline?: number;
  fee?: number;
  amount?: number;
  recipient?: string;
  message?: { payload?: string; type?: number };
  mosaics?: Array<{ quantity?: number | string; mosaicId?: NemRawMosaicId }>;
  mode?: number;
  remoteAccount?: string;
  modifications?: Array<{ modificationType: number; cosignatoryAccount: string }>;
  minCosignatories?: { relativeChange?: number };
  rentalFeeSink?: string;
  rentalFee?: number;
  newPart?: string;
  parent?: string | null;
  creationFeeSink?: string;
  creationFee?: number;
  mosaicDefinition?: {
    creator?: string;
    id?: NemRawMosaicId;
    description?: string;
    properties?: Array<{ name: string; value: string }>;
    levy?: { type?: number; recipient?: string; mosaicId?: NemRawMosaicId; fee?: number };
  };
  supplyType?: number;
  mosaicId?: NemRawMosaicId;
  delta?: number | string;
}

const need = <T>(v: T | undefined | null): T => {
  if (v === undefined || v === null) throw new Error('missing field');
  return v;
};
/** NIS1 の数値は JSON の number。丸められた値で「一致した」ことにならないよう、安全な整数だけを通す。 */
const big = (v: number | string | undefined): bigint => {
  if (typeof v === 'number' && !Number.isSafeInteger(v)) throw new Error('unsafe integer');
  return BigInt(need(v));
};
const hex = (s: string): Uint8Array => {
  if (!/^([0-9a-fA-F]{2})*$/.test(s)) throw new Error('not hex');
  return Uint8Array.from(s.match(/../g) ?? [], (h) => parseInt(h, 16));
};
const mosaicId = (id: NemRawMosaicId | undefined) => ({
  namespaceId: { name: new TextEncoder().encode(need(id?.namespaceId)) },
  name: new TextEncoder().encode(need(id?.name)),
});
const text = (s: string) => new TextEncoder().encode(s);

function fieldsOf(t: NemRawInner, version: number): Record<string, unknown> {
  switch (t.type) {
    case 0x101: {
      const payload = t.message?.payload;
      return {
        type: `transfer_transaction_v${version}`,
        recipientAddress: new Address(need(t.recipient)),
        amount: big(t.amount),
        ...(payload ? { message: { messageType: need(t.message?.type), message: hex(payload) } } : {}),
        ...(version === 2 ? { mosaics: (t.mosaics ?? []).map((m) => ({ mosaic: { mosaicId: mosaicId(m.mosaicId), amount: big(m.quantity) } })) } : {}),
      };
    }
    case 0x801:
      return { type: 'account_key_link_transaction_v1', linkAction: need(t.mode), remotePublicKey: new PublicKey(need(t.remoteAccount)) };
    case 0x1001:
      return {
        type: `multisig_account_modification_transaction_v${version}`,
        modifications: (t.modifications ?? []).map((m) => ({
          modification: { modificationType: m.modificationType, cosignatoryPublicKey: new PublicKey(m.cosignatoryAccount) },
        })),
        ...(version === 2 ? { minApprovalDelta: t.minCosignatories?.relativeChange ?? 0 } : {}),
      };
    case 0x2001:
      return {
        type: 'namespace_registration_transaction_v1',
        rentalFeeSink: new Address(need(t.rentalFeeSink)),
        rentalFee: big(t.rentalFee),
        name: text(need(t.newPart)),
        ...(t.parent ? { parentName: text(t.parent) } : {}),
      };
    case 0x4001: {
      const d = need(t.mosaicDefinition);
      const levy = d.levy?.recipient ? d.levy : undefined;
      return {
        type: 'mosaic_definition_transaction_v1',
        mosaicDefinition: {
          ownerPublicKey: new PublicKey(need(d.creator)),
          id: mosaicId(d.id),
          description: text(d.description ?? ''),
          properties: (d.properties ?? []).map((p) => ({ property: { name: text(p.name), value: text(p.value) } })),
          ...(levy ? { levy: { transferFeeType: need(levy.type), recipientAddress: new Address(need(levy.recipient)), mosaicId: mosaicId(levy.mosaicId), fee: big(levy.fee) } } : {}),
        },
        rentalFeeSink: new Address(need(t.creationFeeSink)),
        rentalFee: big(t.creationFee),
      };
    }
    case 0x4002:
      return { type: 'mosaic_supply_change_transaction_v1', mosaicId: mosaicId(t.mosaicId), action: need(t.supplyType), delta: big(t.delta) };
    default:
      throw new Error('unsupported type');
  }
}

/** 内側のトランザクションのハッシュ（大文字の16進）。組み立てられないときは null。 */
export function nemInnerHash(inner: NemRawInner, networkByte: number): string | null {
  try {
    const versionField = need(inner.version);
    if (((versionField >>> 24) & 0xff) !== networkByte) return null;
    const factory = nemFacadeFor(networkByte).transactionFactory;
    // autosort = false: ノードにある並び順のまま直列化する（並べ替えるとハッシュが変わる）。
    const tx = factory.create({
      ...fieldsOf(inner, versionField & 0xffff),
      signerPublicKey: new PublicKey(inner.signer),
      fee: big(inner.fee),
      timestamp: new models.Timestamp(need(inner.timeStamp)),
      deadline: new models.Timestamp(need(inner.deadline)),
    }, false);
    return utils.uint8ToHex(keccak_256(factory.static.toNonVerifiableTransaction(tx).serialize())).toUpperCase();
  } catch {
    return null;
  }
}
