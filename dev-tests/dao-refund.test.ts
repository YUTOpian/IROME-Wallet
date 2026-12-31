// 手数料の返金の判定。 実行: npx tsx dev-tests/dao-refund.test.ts
import { SymbolFacade } from 'symbol-sdk/symbol';
const { classifyMemberTx, parseRefundRecord, limitRefunds, refundInner, REFUND_MAX_MEMBERS } = await import('../src/lib/dao/daoRefund');
const { parseDaoFee, hex16, THEME_META_KEY } = await import('../src/lib/dao/daoCore');
const { daoAddressOf } = await import('../src/lib/dao/daoApi');
const { Address } = await import('symbol-sdk/symbol');
const addressToHex = (a: string) => Buffer.from(new Address(a).bytes).toString('hex').toUpperCase();

let pass = 0, fail = 0;
const ok = (cond: boolean, name: string) => { if (cond) pass += 1; else { fail += 1; console.error('NG:', name); } };
const msg = (o: object) => '00' + Buffer.from(JSON.stringify(o)).toString('hex');

const daoKey = 'A'.repeat(64), memberKey = 'B'.repeat(64), boxKey = 'C'.repeat(64);
const dao = { id: daoKey, address: daoAddressOf(daoKey), voteBoxKeys: [boxKey] };
const transfer = (to: string, message?: string, signer = memberKey) => ({ type: 16724, signerPublicKey: signer, recipientAddress: addressToHex(to), message });
const claim = msg({ dao_mission: 'claim', id: 'AB'.repeat(8) });

ok(classifyMemberTx(dao, memberKey, [transfer(dao.address, claim)])?.kind === 'claim', '完了申請');
ok(classifyMemberTx(dao, memberKey, [transfer(daoAddressOf(boxKey))])?.kind === 'vote', '投票');
ok(classifyMemberTx(dao, memberKey, [{ type: 16708, signerPublicKey: memberKey, targetAddress: addressToHex(daoAddressOf(memberKey)), scopedMetadataKey: hex16(THEME_META_KEY) }])?.kind === 'profile', 'テーマの保存');
ok(classifyMemberTx(dao, memberKey, [{ type: 17229, signerPublicKey: daoKey }, transfer(daoAddressOf(memberKey), undefined, daoKey)])?.kind === 'exchange', '交換の申請');
ok(classifyMemberTx(dao, memberKey, [transfer(dao.address, msg({ hello: 1 }))]) === null, '関係ない送金は対象外');
ok(classifyMemberTx(dao, memberKey, [transfer(daoAddressOf('D'.repeat(64)))]) === null, '他の宛先は対象外');

ok(parseDaoFee('admin:100').feeFromHeight === 100n && parseDaoFee('admin:100').feePayer === 'admin', '管理者の負担');
ok(parseDaoFee('member').feePayer === 'member' && parseDaoFee(undefined).feePayer === 'member', '既定は本人');
ok(parseRefundRecord(msg({ dao_refund: ['E'.repeat(64), 'x'] })).length === 1, '返金の記録');

const many = Array.from({ length: REFUND_MAX_MEMBERS + 5 }, (_, i) => ({ hash: i.toString(16).toUpperCase().padStart(64, '0'), member: daoAddressOf((i + 1).toString(16).toUpperCase().padStart(64, '0')), kind: 'vote' as const, fee: 10n }));
ok(limitRefunds(many).length === REFUND_MAX_MEMBERS, '1 回で返す人数を絞る');
const inner = refundInner(new SymbolFacade('testnet'), { publicKey: memberKey, address: '' }, dao, limitRefunds(many), '72C0212E67A08BCE');
ok(inner.length <= 100, '100 件に収まる');

const { planFundMembers } = await import('../src/lib/dao/daoActions');
const people = Array.from({ length: 150 }, () => daoAddressOf(memberKey));
const fromWallet = planFundMembers({ publicKey: memberKey, address: '' }, dao as never, null, people, 2n);
ok(fromWallet.length === 2 && fromWallet[0].spend === 200n && fromWallet[1].spend === 100n, '自分のウォレットから 100 件ずつ');
const fromDao = planFundMembers({ publicKey: memberKey, address: '' }, dao as never, { publicKey: daoKey } as never, people, 2n);
ok(fromDao[0].spend === 0n && !!fromDao[0].input.dao, 'DAO アカウントから');

console.log(`dao-refund: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
