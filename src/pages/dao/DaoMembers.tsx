import { useEffect, useState } from 'react';
import { Alert, Box, Button, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { fetchHolders } from '../../lib/dao/daoApi';
import { cleanSnsId, fetchSnsIds, isSnsId, planSaveSns } from '../../lib/dao/daoSns';
import type { SnsIds } from '../../lib/dao/daoSns';
import { normalizeAddress } from '../../lib/symbol/crypto';
import { Field, FormRow, SectionCard } from '../multisig/parts';
import { DaoAction, LoadingBox, useDao } from './daoUi';
import SnsLinks from './SnsLinks';

const STEP = 20;

// 「メンバー」: ガバナンストークンを持っている人の一覧と、自分の SNS の ID の登録。
export default function DaoMembers() {
  const { t } = useTranslation();
  const { dao, actor } = useDao();
  const [mine, setMine] = useState<SnsIds | null>(null);
  const [members, setMembers] = useState<string[] | null>(null);
  const [ids, setIds] = useState<Record<string, SnsIds>>({});
  const [shown, setShown] = useState(STEP);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  const me = normalizeAddress(actor.address);

  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    (async () => {
      const [own, holders] = await Promise.all([fetchSnsIds(actor.address), fetchHolders(dao.governanceTokenId, dao.address)]);
      if (cancelled) return;
      setMine(own);
      setMembers(holders.map((h) => normalizeAddress(h.address)));
    })().catch((e) => { console.error('Failed to load members', e); if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [dao, actor.address, version]);

  // 表示している人の分だけ読む。
  useEffect(() => {
    if (!members) return undefined;
    let cancelled = false;
    Promise.all(members.slice(0, shown).map(async (a) => [a, await fetchSnsIds(a)] as const))
      .then((rows) => { if (!cancelled) setIds(Object.fromEntries(rows)); })
      .catch((e) => { console.error('Failed to load SNS IDs', e); if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [members, shown, version]);

  return (
    <>
      {mine && <SnsForm key={`${mine.x}/${mine.instagram}`} current={mine} onDone={() => setVersion((v) => v + 1)} />}
      <SectionCard title={t('dao.member_list')} action={<Button size="small" onClick={() => setVersion((v) => v + 1)}>{t('dao.mission_reload')}</Button>}>
        {failed && <Alert severity="error" sx={{ mb: 1 }}>{t('dao.member_load_failed')}</Alert>}
        {!members ? !failed && <LoadingBox /> : members.slice(0, shown).map((address) => (
          <Box key={address} sx={{ py: 1.25, borderBottom: 1, borderColor: 'divider' }}>
            <Typography variant="body2" sx={{ wordBreak: 'break-all', fontWeight: address === me ? 'bold' : undefined }}>{address}</Typography>
            <SnsLinks ids={ids[address]} />
          </Box>
        ))}
        {members && members.length > shown && <Button onClick={() => setShown((n) => n + STEP)}>{t('dao.member_more')}</Button>}
        <Typography variant="caption" sx={{ display: 'block', color: 'text.secondary', mt: 1 }}>{t('dao.member_note')}</Typography>
      </SectionCard>
    </>
  );
}

function SnsForm({ current, onDone }: { current: SnsIds; onDone: () => void }) {
  const { t } = useTranslation();
  const { actor } = useDao();
  const [x, setX] = useState(current.x);
  const [instagram, setInstagram] = useState(current.instagram);
  const next = { x: cleanSnsId(x), instagram: cleanSnsId(instagram) };
  const changed = next.x !== current.x || next.instagram !== current.instagram;
  const ok = changed && isSnsId('x', next.x) && isSnsId('instagram', next.instagram);
  return (
    <SectionCard title={t('dao.sns_mine')}>
      <DaoAction
        label={t('dao.mission_create_do')}
        disabled={!ok}
        prepare={async () => ({
          plans: [await planSaveSns(actor, next)],
          rows: [
            { label: t('dao.sns_x'), value: next.x ? `@${next.x}` : '-' },
            { label: t('dao.sns_instagram'), value: next.instagram ? `@${next.instagram}` : '-' },
          ],
        })}
        onSent={onDone}
      >
        <FormRow label={t('dao.sns_x')}>
          <Field ariaLabel={t('dao.sns_x')} value={x} onChange={(e) => setX(e.target.value)} error={!isSnsId('x', next.x)} htmlInput={{ autoCapitalize: 'none', spellCheck: false }} />
        </FormRow>
        <FormRow label={t('dao.sns_instagram')}>
          <Field ariaLabel={t('dao.sns_instagram')} value={instagram} onChange={(e) => setInstagram(e.target.value)} error={!isSnsId('instagram', next.instagram)} htmlInput={{ autoCapitalize: 'none', spellCheck: false }} />
        </FormRow>
      </DaoAction>
    </SectionCard>
  );
}
