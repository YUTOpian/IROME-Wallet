// ミッションの合言葉。 実行: npx tsx dev-tests/dao-mission-password.test.ts
const { passwordProof, passwordPublicKey, verifyProof } = await import('../src/lib/dao/daoPassword');
const { buildMissionState } = await import('../src/lib/dao/daoMissions');

let pass = 0, fail = 0;
const ok = (cond: boolean, name: string) => { if (cond) pass += 1; else { fail += 1; console.error('NG:', name); } };
const hex = (o: object) => '00' + Buffer.from(JSON.stringify(o)).toString('hex');

const id = 'AB'.repeat(8);
const key = await passwordPublicKey('ひらけごま', id);
const proof = await passwordProof(' ひらけごま ', id, 'A');
ok(verifyProof(key, id, 'A', proof), '合言葉が合えば通る');
ok(!verifyProof(key, id, 'B', proof), '他の人が写しても通らない');
ok(!verifyProof(key, id, 'A', await passwordProof('ちがう', id, 'A')), '違う合言葉は通らない');

const create = { signerIsDao: true, member: 'DAO', message: hex({ dao_mission: 'create', id, title: 't', points: '1', mosaic: 'CD'.repeat(8), key }) };
const claim = (member: string, p?: string) => ({ signerIsDao: false, member, message: hex({ dao_mission: 'claim', id, proof: p }) });
const state = buildMissionState([create, claim('A', proof), claim('B', proof), claim('C')], []);
ok(state.pending.length === 1 && state.pending[0].member === 'A', '署名の合う申請だけが承認待ち');

console.log(`dao-mission-password: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
