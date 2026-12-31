// DAO のミッションの状態の組み立て。 実行: npx tsx dev-tests/dao-mission.test.ts
const { buildMissionState, missionStatus, parseMissionMessage } = await import('../src/lib/dao/daoMissions');

let pass = 0, fail = 0;
const ok = (cond: boolean, name: string) => { if (cond) pass += 1; else { fail += 1; console.error('NG:', name); } };
const hex = (o: object) => '00' + Buffer.from(JSON.stringify(o)).toString('hex');

const id = 'AB'.repeat(8);
const create = hex({ dao_mission: 'create', id, title: 'ミッション', body: '内容', points: '100', mosaic: 'CD'.repeat(8) });
const claim = hex({ dao_mission: 'claim', id });
const done = hex({ dao_mission: 'done', id });

ok(parseMissionMessage(create)?.dao_mission === 'create', '作成を読める');
const parsed = parseMissionMessage(create);
ok(parsed?.dao_mission === 'create' && parsed.body === '内容', '内容を読める');
ok(parseMissionMessage(hex({ dao_mission: 'create', id, title: 'x', points: '-1', mosaic: 'CD'.repeat(8) })) === null, '不正なポイントは読まない');

const forged = buildMissionState([{ signerIsDao: false, member: 'A', message: create }], []);
ok(forged.missions.length === 0, 'DAO が署名していないミッションは出さない');

const review = buildMissionState([{ signerIsDao: true, member: 'DAO', message: create }, { signerIsDao: false, member: 'A', message: claim }], []);
ok(missionStatus(review, review.missions[0], 'A') === 'review', '申請すると承認待ち');
ok(missionStatus(review, review.missions[0], 'B') === 'open', '他の会員には影響しない');

const completed = buildMissionState([{ signerIsDao: true, member: 'DAO', message: create }, { signerIsDao: false, member: 'A', message: claim }], [{ recipient: 'A', message: done }]);
ok(missionStatus(completed, completed.missions[0], 'A') === 'done' && completed.pending.length === 0, '承認すると完了');

const close = hex({ dao_mission: 'close', id });
const del = hex({ dao_mission: 'delete', id });
const byDao = (message: string) => ({ signerIsDao: true, member: 'DAO', message });
const by = (member: string) => ({ signerIsDao: false, member, message: claim });

const closed = buildMissionState([byDao(create), by('A'), byDao(close), by('B')], []);
ok(missionStatus(closed, closed.missions[0], 'C') === 'ended', '締め切ると終了');
ok(closed.pending.length === 1 && closed.pending[0].member === 'A', '締め切り前の申請だけが残る');

const removed = buildMissionState([byDao(create), by('A'), byDao(del)], []);
ok(removed.missions.length === 0 && removed.pending.length === 0, '削除すると一覧と承認待ちから消える');

const fake = buildMissionState([byDao(create), { signerIsDao: false, member: 'A', message: close }, { signerIsDao: false, member: 'A', message: del }], []);
ok(fake.missions.length === 1 && missionStatus(fake, fake.missions[0], 'A') === 'open', '会員は締め切り・削除できない');

console.log(`dao-mission: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
