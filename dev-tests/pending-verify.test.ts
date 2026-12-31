// 連署の検算: ノードが見せた内容と、連署するハッシュが一致しないものには署名しない（NEM の内側ハッシュ / Symbol の全種類の組み立て直し）。
// Run: npx tsx dev-tests/pending-verify.test.ts
import { Hash256, PrivateKey, PublicKey } from 'symbol-sdk';
import { KeyPair as SymbolKeyPair, SymbolFacade, models } from 'symbol-sdk/symbol';
import { rebuildPartialPayload } from '../src/lib/symbol/partialPayload';
import type { RestPartialAggregate } from '../src/lib/symbol/partialPayload';
import { KeyPair } from 'symbol-sdk/nem';
import { nemAddressFromPublicKey } from '../src/lib/nem/crypto';
import { readNemMultisigRequest } from '../src/lib/nem/offline';
import { nemInnerHash } from '../src/lib/nem/pendingHash';
import type { NemRawInner } from '../src/lib/nem/pendingHash';
import { signNemMultisigWrapped } from '../src/lib/nem/tx';
import type { NemMultisigInner } from '../src/lib/nem/tx';

let fails = 0, checks = 0;
function ok(cond: boolean, what: string, extra?: unknown) { checks++; if (!cond) { fails++; console.log('FAIL:', what, extra ?? ''); } }
const keyOf = (n: string) => new KeyPair(new PrivateKey(n.padStart(64, '0')));
const pubOf = (n: string) => keyOf(n).publicKey.toString().toUpperCase();
const hex = (s: string) => Buffer.from(s, 'utf8').toString('hex');

const NET = 0x98;
const multisig = pubOf('AB');
const other = pubOf('CD');
const recipient = nemAddressFromPublicKey(pubOf('AA'), NET);
const mosaic = (name: string) => ({ namespaceId: 'ns', name });

/** アプリ自身が署名したものから、時刻・期限・手数料・innerHash を取り出し、NIS1 の JSON の形を作って比べる。 */
function check(label: string, inner: NemMultisigInner, version: number, json: Record<string, unknown>, tamper: Record<string, unknown>) {
  const body = JSON.parse(signNemMultisigWrapped('1'.padStart(64, '0'), pubOf('1'), NET, multisig, inner)) as { data: string };
  const read = readNemMultisigRequest(body.data);
  const start = (16 + 32 + 8 + 4 + 4) * 2;
  const view = Buffer.from(body.data.slice(start), 'hex');
  const raw = {
    type: view.readUInt32LE(0),
    version: view.readInt32LE(4),
    timeStamp: view.readUInt32LE(8),
    signer: multisig.toLowerCase(),
    fee: Number(view.readBigUInt64LE(48)),
    deadline: view.readUInt32LE(56),
    ...json,
  } as NemRawInner;
  ok((raw.version! & 0xffff) === version, `${label}: version`, raw.version);
  ok(nemInnerHash(raw, NET) === read.innerHash, `${label}: rebuilt hash matches`, nemInnerHash(raw, NET));
  ok(nemInnerHash({ ...raw, ...tamper } as NemRawInner, NET) !== read.innerHash, `${label}: a changed field does not match`);
}

check('transfer', { kind: 'transfer', recipient, amount: 5_000_000n, message: 'hi' }, 1,
  { recipient, amount: 5_000_000, message: { type: 1, payload: hex('hi') } }, { amount: 5_000_001 });
check('transfer without message', { kind: 'transfer', recipient, amount: 1n }, 1, { recipient, amount: 1, message: {} }, { message: { type: 1, payload: '00' } });
check('mosaic transfer', { kind: 'mosaicTransfer', recipient, mosaics: [{ id: 'ns:zzz', quantity: 3n }, { id: 'ns:aaa', quantity: 4n }], fee: 100_000n }, 2,
  { recipient, amount: 1_000_000, message: {}, mosaics: [{ mosaicId: mosaic('zzz'), quantity: 3 }, { mosaicId: mosaic('aaa'), quantity: 4 }] }, { amount: 1_000_000_000_000 });
check('modification', { kind: 'modification', change: { minCosignatoriesDelta: 1, additions: [other], deletions: [] } }, 2,
  { modifications: [{ modificationType: 1, cosignatoryAccount: other }], minCosignatories: { relativeChange: 1 } }, { minCosignatories: { relativeChange: -1 } });
check('importance', { kind: 'importance', remotePublicKey: other, activate: true }, 1, { mode: 1, remoteAccount: other }, { mode: 2 });
const sinkNs = 'TAMESPACEWH4MKFMBCVFERDPOOP4FK7MTDJEYP35';
check('namespace', { kind: 'namespace', name: 'sub', parentName: 'root' }, 1,
  { rentalFeeSink: sinkNs, rentalFee: 10_000_000, newPart: 'sub', parent: 'root' }, { newPart: 'sux' });
check('mosaic definition', { kind: 'mosaic', params: { namespace: 'ns', name: 'coin', description: 'd', divisibility: 2, initialSupply: 100n, supplyMutable: true, transferable: false } }, 1,
  {
    creationFeeSink: 'TBMOSAICOD4F54EE5CDMR23CCBGOAM2XSJBR5OLC', creationFee: 10_000_000,
    mosaicDefinition: {
      creator: multisig, id: mosaic('coin'), description: 'd', levy: {},
      properties: [['divisibility', '2'], ['initialSupply', '100'], ['supplyMutable', 'true'], ['transferable', 'false']].map(([name, value]) => ({ name, value })),
    },
  }, { creationFee: 1 });
check('mosaic supply', { kind: 'mosaicSupply', mosaicId: 'ns:coin', action: 'increase', delta: 5n }, 1, { mosaicId: mosaic('coin'), supplyType: 1, delta: 5 }, { delta: 6 });

ok(nemInnerHash({ type: 0x9999, version: (0x98 << 24) | 1, signer: multisig }, NET) === null, 'unknown type cannot be verified');


// --- Symbol: 組み立て直しに足した種類（15 種類） ---------------------------------------------------------------
{
  const facade = new SymbolFacade('testnet');
  const me = new SymbolKeyPair(new PrivateKey('1'.padStart(64, '0'))).publicKey.toString();
  const h = (c: string) => c.repeat(32);
  const id = '72C0212E67A08BCE';
  const address = Buffer.from(facade.network.publicKeyToAddress(new PublicKey(me)).bytes).toString('hex').toUpperCase();
  const ns = new models.NamespaceId(BigInt(`0x${id}`));
  const uid = new models.UnresolvedMosaicId(BigInt(`0x${id}`));
  const mosaic = { mosaicId: BigInt(`0x${id}`), amount: 5n };
  const bytesOf = (a: string) => Uint8Array.from(Buffer.from(a, 'hex'));
  const link = { linkedPublicKey: h('AB'), linkAction: 1 };
  // [type, SDK に渡す形, ノードの JSON の形]
  const cases: Array<[number, Record<string, unknown>, Record<string, unknown>]> = [
    [0x414e, { type: 'namespace_registration_transaction_v1', duration: new models.BlockDuration(100n), name: 'abc' }, { registrationType: 0, duration: '100', name: hex('abc') }],
    [0x414e, { type: 'namespace_registration_transaction_v1', registrationType: models.NamespaceRegistrationType.CHILD, parentId: ns, name: 'abc' }, { registrationType: 1, parentId: id, name: hex('abc') }],
    [0x424e, { type: 'address_alias_transaction_v1', namespaceId: ns, address: bytesOf(address), aliasAction: 1 }, { namespaceId: id, address, aliasAction: 1 }],
    [0x434e, { type: 'mosaic_alias_transaction_v1', namespaceId: ns, mosaicId: new models.MosaicId(BigInt(`0x${id}`)), aliasAction: 1 }, { namespaceId: id, mosaicId: id, aliasAction: 1 }],
    [0x414c, { type: 'account_key_link_transaction_v1', ...link }, link],
    [0x424c, { type: 'node_key_link_transaction_v1', ...link }, link],
    [0x4243, { type: 'vrf_key_link_transaction_v1', ...link }, link],
    [0x4143, { type: 'voting_key_link_transaction_v1', ...link, startEpoch: new models.FinalizationEpoch(1), endEpoch: new models.FinalizationEpoch(9) }, { ...link, startEpoch: 1, endEpoch: 9 }],
    [0x4148, { type: 'hash_lock_transaction_v1', mosaic, duration: new models.BlockDuration(100n), hash: new Hash256(h('CD')) }, { mosaicId: id, amount: '5', duration: '100', hash: h('CD') }],
    [0x4152, { type: 'secret_lock_transaction_v1', recipientAddress: bytesOf(address), secret: new Hash256(h('CD')), mosaic, duration: new models.BlockDuration(100n), hashAlgorithm: 0 }, { recipientAddress: address, secret: h('CD'), mosaicId: id, amount: '5', duration: '100', hashAlgorithm: 0 }],
    [0x4252, { type: 'secret_proof_transaction_v1', recipientAddress: bytesOf(address), secret: new Hash256(h('CD')), hashAlgorithm: 0, proof: bytesOf('BEEF') }, { recipientAddress: address, secret: h('CD'), hashAlgorithm: 0, proof: 'BEEF' }],
    [0x4151, { type: 'mosaic_global_restriction_transaction_v1', mosaicId: uid, referenceMosaicId: uid, restrictionKey: 1n, previousRestrictionValue: 0n, newRestrictionValue: 2n, previousRestrictionType: 0, newRestrictionType: 1 }, { mosaicId: id, referenceMosaicId: id, restrictionKey: '1', previousRestrictionValue: '0', newRestrictionValue: '2', previousRestrictionType: 0, newRestrictionType: 1 }],
    [0x4251, { type: 'mosaic_address_restriction_transaction_v1', mosaicId: uid, restrictionKey: 1n, previousRestrictionValue: 0n, newRestrictionValue: 2n, targetAddress: bytesOf(address) }, { mosaicId: id, restrictionKey: '1', previousRestrictionValue: '0', newRestrictionValue: '2', targetAddress: address }],
    [0x4150, { type: 'account_address_restriction_transaction_v1', restrictionFlags: new models.AccountRestrictionFlags(1), restrictionAdditions: [bytesOf(address)], restrictionDeletions: [] }, { restrictionFlags: 1, restrictionAdditions: [address], restrictionDeletions: [] }],
    [0x4250, { type: 'account_mosaic_restriction_transaction_v1', restrictionFlags: new models.AccountRestrictionFlags(2), restrictionAdditions: [uid], restrictionDeletions: [] }, { restrictionFlags: 2, restrictionAdditions: [id], restrictionDeletions: [] }],
    [0x4350, { type: 'account_operation_restriction_transaction_v1', restrictionFlags: new models.AccountRestrictionFlags(0x4004), restrictionAdditions: [0x4154], restrictionDeletions: [] }, { restrictionFlags: 0x4004, restrictionAdditions: [0x4154], restrictionDeletions: [] }],
  ];
  for (const [type, descriptor, json] of cases) {
    const embedded = [facade.transactionFactory.createEmbedded({ ...descriptor, signerPublicKey: me } as { type: string })];
    const transactionsHash = SymbolFacade.hashEmbeddedTransactions(embedded);
    const agg = facade.transactionFactory.create({ type: 'aggregate_bonded_transaction_v3', signerPublicKey: me, fee: 1n, deadline: 2n, transactionsHash, transactions: embedded });
    (agg as unknown as { signature: models.Signature }).signature = new models.Signature(bytesOf('11'.repeat(64)));
    const raw = {
      transaction: {
        signature: '11'.repeat(64), signerPublicKey: me, network: 0x98, maxFee: '1', deadline: '2',
        transactions: [{ transaction: { type, signerPublicKey: me, network: 0x98, ...json } }],
      },
    } as unknown as RestPartialAggregate;
    let result = '';
    try { result = rebuildPartialPayload(raw, 0x98, facade.hashTransaction(agg).toString()).hash; } catch (e) { result = (e as Error).message; }
    ok(result === facade.hashTransaction(agg).toString().toUpperCase(), `symbol 0x${type.toString(16)}: rebuilt hash matches`, result);
  }
}

console.log(fails === 0 ? `ALL OK (${checks} checks)` : `${fails} FAILED of ${checks}`);
process.exit(fails === 0 ? 0 : 1);
