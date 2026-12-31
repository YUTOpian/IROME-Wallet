// DAO メンバーの SNS の ID の検査。 実行: npx tsx dev-tests/dao-sns.test.ts
const { cleanSnsId, isSnsId, parseSnsIds } = await import('../src/lib/dao/daoSns');

let pass = 0, fail = 0;
const ok = (cond: boolean, name: string) => { if (cond) pass += 1; else { fail += 1; console.error('NG:', name); } };
const bytes = (o: object) => new TextEncoder().encode(JSON.stringify(o));

ok(cleanSnsId(' @irome ') === 'irome', '@ と空白を外す');
ok(isSnsId('x', 'a_1') && !isSnsId('x', 'a.b') && !isSnsId('x', 'a'.repeat(16)), 'X の形');
ok(isSnsId('instagram', 'a.b_c') && !isSnsId('instagram', 'a/b'), 'Instagram の形');
ok(parseSnsIds(bytes({ x: 'irome', instagram: '../evil' })).instagram === '', '形の合わない ID は出さない');
ok(parseSnsIds(null).x === '', '未登録');

console.log(`dao-sns: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
