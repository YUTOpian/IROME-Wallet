import { useEffect, useState } from 'react';
import { Alert, Box, Button, ButtonBase, Chip, MenuItem, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { buildMissionState, fetchTransferRows, missionStatus, newMissionId, planApproveMission, planApproveMissions, planClaimMission, planCreateMission, planEndMission, isMissionEnded, missionFits, MISSION_BODY_MAX_BYTES, MISSION_NOTE_MAX_BYTES, MISSION_TITLE_MAX_BYTES } from '../../lib/dao/daoMissions';
import type { Mission, MissionState, MissionStatus } from '../../lib/dao/daoMissions';
import { fetchRefunds, refundTotal, withRefunds } from '../../lib/dao/daoRefund';
import { daoAddressOf } from '../../lib/dao/daoApi';
import { byteLength } from '../../lib/dao/daoCore';
import { addressBytesToString, hexToBytes, normalizeAddress } from '../../lib/symbol/crypto';
import { cardRadius } from '../../theme/cardRadius';
import { Field, FormRow, SectionCard, xymText } from '../multisig/parts';
import { DaoAction, LoadingBox, parseAmount, useDao } from './daoUi';
import { fetchSnsIds } from '../../lib/dao/daoSns';
import type { SnsIds } from '../../lib/dao/daoSns';
import SnsLinks from './SnsLinks';
import { passwordProof, passwordPublicKey } from '../../lib/dao/daoPassword';

const HEX_PILL = 'polygon(12% 0, 88% 0, 100% 50%, 88% 100%, 12% 100%, 0 50%)';
const STATUS_COLOR = { done: 'success', review: 'warning', ended: 'default' } as const;

// 「ミッション」: 管理者がミッションを立て、会員が完了を申請し、管理者が承認するとポイントが届く。
export default function DaoMissions() {
  const { t } = useTranslation();
  const { dao, actor, isAdmin, signer, mosaics } = useDao();
  const [state, setState] = useState<MissionState | null>(null);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  const [picked, setPicked] = useState('');
  const reload = () => setVersion((v) => v + 1);
  const me = normalizeAddress(actor.address);
  const points = mosaics.filter((m) => m.kind === 'point');
  const pointName = (id: string) => mosaics.find((m) => m.id === id)?.name || id;

  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    Promise.all([fetchTransferRows(`recipientAddress=${normalizeAddress(dao.address)}`), fetchTransferRows(`signerPublicKey=${dao.id}`)])
      .then(([toDao, fromDao]) => {
        if (cancelled) return;
        setState(buildMissionState(
          toDao.map((r) => ({ signerIsDao: r.transaction.signerPublicKey.toUpperCase() === dao.id, member: normalizeAddress(daoAddressOf(r.transaction.signerPublicKey)), message: r.transaction.message })),
          fromDao.map((r) => ({ recipient: addressBytesToString(hexToBytes(r.transaction.recipientAddress)), message: r.transaction.message })),
        ));
      })
      .catch((e) => { console.error('Failed to load missions', e); if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [dao, version]);

  const [sns, setSns] = useState<Record<string, SnsIds>>({});
  useEffect(() => {
    if (!isAdmin || !state) return undefined;
    let cancelled = false;
    // 読めなくても、承認はできる（アドレスは出ている）。
    Promise.all([...new Set(state.pending.map((c) => c.member))].map(async (a) => [a, await fetchSnsIds(a)] as const))
      .then((rows) => { if (!cancelled) setSns(Object.fromEntries(rows)); })
      .catch((e) => console.error('Failed to load SNS IDs', e));
    return () => { cancelled = true; };
  }, [isAdmin, state]);

  const mission = state?.missions.find((m) => m.id === picked);
  const chip = (status: MissionStatus) => status !== 'open' && <Chip variant="outlined" color={STATUS_COLOR[status]} label={t(`dao.mission_status_${status}`)} sx={{ fontWeight: 'bold', bgcolor: 'background.paper' }} />;
  const verified = (state?.pending ?? []).flatMap((c) => {
    const m = state?.missions.find((x) => x.id === c.missionId);
    return m?.key ? [{ mission: m, member: c.member }] : [];
  // 手数料を返すときは、返金の送金と記録の分を空けて、一度に承認する数を減らす（合計 100 件まで）。
  }).slice(0, dao.feePayer === 'admin' ? 45 : 100);
  // 承認する申請の手数料を、同じアグリゲートで返す。
  const approval = async (plan: ReturnType<typeof planApproveMission>, items: { mission: Mission; member: string }[]) => {
    const wanted = new Set(items.map((i) => `${i.mission.id}:${i.member}`));
    const refunds = (await fetchRefunds(dao, items.map((i) => i.member))).filter((r) => r.kind === 'claim' && wanted.has(`${r.missionId}:${r.member}`));
    // 100 件のうち、記録に使える分まで（残りは「DAO 設定」の返金一覧に出る）。
    const sent = refunds.slice(0, 140);
    return {
      plans: [withRefunds(actor, dao, signer!, sent, plan)],
      spendLabel: t('dao.fee_refund_total'),
      extra: sent.length > 0 ? [{ label: t('dao.fee_refund_title'), value: xymText(refundTotal(sent)) }] : [],
    };
  };
  const endText = (m: Mission) => (m.closed ? t('dao.mission_closed') : m.end > 0 ? t('dao.mission_ends', { date: new Date(m.end).toLocaleString() }) : t('dao.mission_no_end'));

  return (
    <>
      <SectionCard title={t('dao.mission_list')} action={<Button size="small" onClick={reload}>{t('dao.mission_reload')}</Button>}>
        {failed && <Alert severity="error" sx={{ mb: 1 }}>{t('dao.mission_load_failed')}</Alert>}
        {!state ? !failed && <LoadingBox /> : state.missions.length === 0 ? <Typography variant="body2" sx={{ color: 'text.secondary' }}>{t('dao.mission_none')}</Typography> : (
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))' }, columnGap: 2, rowGap: 3, pb: 1.5 }}>
            {state.missions.map((m) => {
              const status = missionStatus(state, m, me);
              return (
                <ButtonBase key={m.id} aria-pressed={picked === m.id} onClick={() => setPicked(picked === m.id ? '' : m.id)} sx={{ position: 'relative', display: 'block', textAlign: 'left', border: 1, borderColor: picked === m.id ? 'primary.main' : 'divider', borderRadius: cardRadius, p: 2, pb: 3 }}>
                  <Box sx={{ opacity: status === 'open' ? 1 : 0.4 }}>
                    <Typography sx={{ fontWeight: 'bold', wordBreak: 'break-word' }}>{m.title}</Typography>
                    {m.body && <Typography variant="body2" sx={{ mt: 1, whiteSpace: 'pre-wrap', wordBreak: 'break-word', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{m.body}</Typography>}
                    <Typography variant="body2" sx={{ color: 'text.secondary', mt: 1 }}>{endText(m)}</Typography>
                  </Box>
                  <Box sx={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{chip(status)}</Box>
                  <Box sx={{ position: 'absolute', bottom: -14, left: '50%', transform: 'translateX(-50%)', px: 3, py: 0.5, whiteSpace: 'nowrap', clipPath: HEX_PILL, bgcolor: 'primary.main', color: 'primary.contrastText', opacity: status === 'open' ? 1 : 0.5 }}>
                    <Typography variant="body2" sx={{ fontWeight: 'bold' }}>{m.points.toLocaleString()} {pointName(m.mosaicId)}</Typography>
                  </Box>
                </ButtonBase>
              );
            })}
          </Box>
        )}
      </SectionCard>


      {state && mission && <Claim key={mission.id} mission={mission} status={missionStatus(state, mission, me)} onDone={reload} />}

      {isAdmin && signer && state && mission && (
        <ManageMission
          key={`manage:${mission.id}`}
          mission={mission}
          pending={state.pending.filter((c) => c.missionId === mission.id).length}
          onDone={() => { setPicked(''); reload(); }}
        />
      )}

      {isAdmin && signer && state && state.pending.length > 0 && (
        <SectionCard title={t('dao.mission_pending')}>
          {verified.length > 1 && (
            <DaoAction
              label={t('dao.mission_approve_all', { count: verified.length })}
              prepare={async () => {
                const { extra, ...sending } = await approval(planApproveMissions(actor, dao, signer, verified), verified);
                return { ...sending, rows: [...verified.map((v) => ({ label: v.mission.title, value: `${v.member}\n${v.mission.points.toLocaleString()} ${pointName(v.mission.mosaicId)}` })), ...extra] };
              }}
              onSent={reload}
            />
          )}
          {state.pending.map((c) => {
            const target = state.missions.find((m) => m.id === c.missionId)!;
            return (
              <Box key={`${c.missionId}:${c.member}`} sx={{ py: 1.5, borderBottom: 1, borderColor: 'divider' }}>
                <Typography sx={{ fontWeight: 'bold', wordBreak: 'break-word' }}>{target.title}</Typography>
                {target.body && <Typography variant="body2" sx={{ mb: 1, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{target.body}</Typography>}
                <Typography variant="body2" sx={{ wordBreak: 'break-all' }}>{c.member}</Typography>
                <SnsLinks ids={sns[c.member]} />
                {c.note && <Typography variant="body2" sx={{ color: 'text.secondary', wordBreak: 'break-all' }}>{c.note}</Typography>}
                {target.key && <Alert severity="success" sx={{ my: 1 }}>{t('dao.mission_password_ok')}</Alert>}
                <DaoAction
                  label={t('dao.mission_approve')}
                  prepare={async () => {
                    const { extra, ...sending } = await approval(planApproveMission(actor, dao, signer, target, c.member), [{ mission: target, member: c.member }]);
                    return {
                      ...sending,
                      rows: [
                        { label: t('dao.mission_title'), value: target.title, big: true },
                        { label: t('dao.mission_member'), value: c.member },
                        { label: t('dao.mission_points'), value: `${target.points.toLocaleString()} ${pointName(target.mosaicId)}` },
                        ...extra,
                      ],
                    };
                  }}
                  onSent={reload}
                />
              </Box>
            );
          })}
        </SectionCard>
      )}

      {isAdmin && signer && (points.length === 0
        ? <Alert severity="info">{t('dao.mission_need_point')}</Alert>
        : <CreateMission onDone={reload} />)}
    </>
  );
}

function Claim({ mission, status, onDone }: { mission: Mission; status: MissionStatus; onDone: () => void }) {
  const { t } = useTranslation();
  const { dao, actor } = useDao();
  const [note, setNote] = useState('');
  const [password, setPassword] = useState('');
  const [wrong, setWrong] = useState(false);
  return (
    <SectionCard title={mission.title}>
      {mission.body && <Typography variant="body2" sx={{ mb: 2, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{mission.body}</Typography>}
      {status !== 'open' ? <Alert severity="info">{t(`dao.mission_status_${status}`)}</Alert> : (
        <DaoAction
          label={t('dao.mission_claim')}
          disabled={byteLength(note) > MISSION_NOTE_MAX_BYTES || (!!mission.key && password.trim() === '')}
          prepare={async () => {
            let proof: string | undefined;
            if (mission.key) {
              if (await passwordPublicKey(password, mission.id) !== mission.key) {
                setWrong(true);
                throw new Error(t('dao.mission_password_wrong'));
              }
              proof = await passwordProof(password, mission.id, normalizeAddress(actor.address));
            }
            return {
              plans: [planClaimMission(actor, dao, mission.id, note.trim(), proof)],
              rows: [{ label: t('dao.mission_title'), value: mission.title, big: true }, { label: t('dao.mission_note'), value: note.trim() || '-' }],
            };
          }}
          onSent={() => { setNote(''); setPassword(''); onDone(); }}
        >
          {mission.key && (
            <FormRow label={t('dao.mission_password')}>
              <Field ariaLabel={t('dao.mission_password')} value={password} error={wrong} onChange={(e) => { setPassword(e.target.value); setWrong(false); }} />
            </FormRow>
          )}
          <FormRow label={t('dao.mission_note')} hint={`${byteLength(note)} / ${MISSION_NOTE_MAX_BYTES} bytes`}>
            <Field ariaLabel={t('dao.mission_note')} value={note} onChange={(e) => setNote(e.target.value)} />
          </FormRow>
        </DaoAction>
      )}
    </SectionCard>
  );
}

// 管理者が、選んだミッションを早く締め切る・削除する。
function ManageMission({ mission, pending, onDone }: { mission: Mission; pending: number; onDone: () => void }) {
  const { t } = useTranslation();
  const { dao, actor, signer } = useDao();
  const action = (k: 'close' | 'delete') => (
    <DaoAction
      label={t(`dao.mission_${k}`)}
      prepare={async () => ({
        plans: [planEndMission(actor, dao, signer!, mission.id, k)],
        rows: [
          { label: t('dao.mission_operation'), value: t(`dao.mission_${k}`), big: true },
          { label: t('dao.mission_title'), value: mission.title },
          { label: t('dao.mission_effect'), value: t(`dao.mission_${k}_effect`) },
          ...(pending > 0 ? [{ label: t('dao.mission_pending'), value: t(`dao.mission_${k}_pending`, { count: pending }) }] : []),
        ],
      })}
      onSent={onDone}
    />
  );
  return (
    <SectionCard title={t('dao.mission_manage')}>
      {!isMissionEnded(mission) && action('close')}
      {action('delete')}
    </SectionCard>
  );
}

function CreateMission({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation();
  const { dao, actor, signer, mosaics } = useDao();
  const points = mosaics.filter((m) => m.kind === 'point');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [amount, setAmount] = useState('');
  const [mosaicId, setMosaicId] = useState(points[0]?.id ?? '');
  const [deadline, setDeadline] = useState('');
  const [password, setPassword] = useState('');
  const value = parseAmount(amount);
  const end = deadline === '' ? 0 : new Date(deadline).getTime();
  const draft = { id: '0'.repeat(16), title: title.trim(), body: body.trim(), points: value ?? 1n, mosaicId, end: Number.isFinite(end) ? end : 0, key: password.trim() ? '0'.repeat(64) : undefined };
  const bodyOk = draft.body !== '' && byteLength(draft.body) <= MISSION_BODY_MAX_BYTES && missionFits(draft);
  const ok = bodyOk && title.trim() !== '' && byteLength(title.trim()) <= MISSION_TITLE_MAX_BYTES && value !== null && mosaicId !== '' && (deadline === '' || end > Date.now());
  return (
    <SectionCard title={t('dao.mission_create')}>
      <DaoAction
        label={t('dao.mission_create_do')}
        disabled={!ok}
        prepare={async () => {
          const id = newMissionId();
          const key = password.trim() ? await passwordPublicKey(password, id) : undefined;
          return {
          plans: [planCreateMission(actor, dao, signer!, { id, title: title.trim(), body: body.trim(), points: value!, mosaicId, end, key })],
          rows: [
            { label: t('dao.mission_title'), value: title.trim(), big: true },
            { label: t('dao.mission_body'), value: body.trim() },
            { label: t('dao.mission_points'), value: `${value!.toLocaleString()} ${points.find((m) => m.id === mosaicId)?.name ?? mosaicId}` },
            { label: t('dao.mission_deadline'), value: end > 0 ? new Date(end).toLocaleString() : t('dao.mission_no_end') },
            ...(key ? [{ label: t('dao.mission_password'), value: password.trim() }] : []),
          ],
          };
        }}
        onSent={() => { setTitle(''); setBody(''); setAmount(''); setDeadline(''); setPassword(''); onDone(); }}
      >
        <FormRow label={t('dao.mission_title')}>
          <Field ariaLabel={t('dao.mission_title')} value={title} onChange={(e) => setTitle(e.target.value)} />
        </FormRow>
        <FormRow label={t('dao.mission_body')} top hint={`${byteLength(body.trim())} / ${MISSION_BODY_MAX_BYTES} bytes`}>
          <Field multiline minRows={4} ariaLabel={t('dao.mission_body')} value={body} onChange={(e) => setBody(e.target.value)} error={byteLength(body.trim()) > MISSION_BODY_MAX_BYTES} />
        </FormRow>
        <FormRow label={t('dao.mission_password')} hint={t('dao.mission_password_hint')}>
          <Field ariaLabel={t('dao.mission_password')} value={password} onChange={(e) => setPassword(e.target.value)} />
        </FormRow>
        <FormRow label={t('dao.mission_points')}>
          <Field ariaLabel={t('dao.mission_points')} value={amount} onChange={(e) => setAmount(e.target.value)} htmlInput={{ inputMode: 'numeric' }} />
        </FormRow>
        <FormRow label={t('dao.mission_point_kind')}>
          <Field select ariaLabel={t('dao.mission_point_kind')} value={mosaicId} onChange={(e) => setMosaicId(e.target.value)}>
            {points.map((m) => <MenuItem key={m.id} value={m.id}>{m.name || m.id} ({m.held.toLocaleString()})</MenuItem>)}
          </Field>
        </FormRow>
        <FormRow label={t('dao.mission_deadline')}>
          <Field type="datetime-local" ariaLabel={t('dao.mission_deadline')} value={deadline} onChange={(e) => setDeadline(e.target.value)} />
        </FormRow>
      </DaoAction>
    </SectionCard>
  );
}
