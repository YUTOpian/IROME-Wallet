import { useState } from 'react';
import { Alert, Box, Button, CircularProgress, FormControl, FormControlLabel, Radio, RadioGroup, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { planSetFeePayer } from '../../lib/dao/daoActions';
import type { DaoFeePayer } from '../../lib/dao/daoCore';
import { fetchRefunds, limitRefunds, refundTotal, withRefunds } from '../../lib/dao/daoRefund';
import type { Refund } from '../../lib/dao/daoRefund';
import { SectionCard, mono, xymText } from '../multisig/parts';
import { DaoAction, useDao } from './daoUi';

// 「DAO 設定」（管理者）: 会員の手数料を本人が負担するか、管理者が負担（後から返金）するか。
export default function DaoFeeSettings() {
  const { t } = useTranslation();
  const { dao, actor, isAdmin, signer, reload } = useDao();
  const [payer, setPayer] = useState<DaoFeePayer>(dao.feePayer);
  const [refunds, setRefunds] = useState<Refund[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const check = async () => {
    setBusy(true);
    setFailed(false);
    try {
      setRefunds(limitRefunds(await fetchRefunds(dao)));
    } catch (e) {
      console.error('Failed to load refunds', e);
      setFailed(true);
      setRefunds(null);
    } finally {
      setBusy(false);
    }
  };

  const byMember = new Map<string, Refund[]>();
  for (const r of refunds ?? []) byMember.set(r.member, [...(byMember.get(r.member) ?? []), r]);
  const detail = (list: Refund[]) => `${t('dao.fee_count', { count: list.length })} / ${xymText(refundTotal(list))}`;

  return (
    <>
      <SectionCard title={t('dao.fee_title')}>
        <Typography variant="body2" sx={{ color: 'text.secondary', mb: 1 }}>{t('dao.fee_lead')}</Typography>
        <FormControl>
          <RadioGroup value={payer} onChange={(e) => setPayer(e.target.value as DaoFeePayer)}>
            <FormControlLabel value="member" control={<Radio />} disabled={!isAdmin} label={t('dao.fee_member')} />
            <FormControlLabel value="admin" control={<Radio />} disabled={!isAdmin} label={t('dao.fee_admin')} />
          </RadioGroup>
        </FormControl>
        <Typography variant="caption" sx={{ display: 'block', mt: 1, mb: 1, color: 'text.secondary' }}>{t('dao.fee_note')}</Typography>
        <DaoAction
          label={t('dao.fee_save')}
          disabled={!isAdmin || !signer || payer === dao.feePayer}
          prepare={async () => {
            if (!signer) throw new Error('invalid_signer');
            return {
              plans: [await planSetFeePayer(actor, dao, signer, payer)],
              rows: [{ label: t('dao.fee_title'), value: t(payer === 'admin' ? 'dao.fee_admin' : 'dao.fee_member'), big: true }],
            };
          }}
          onSent={reload}
        />
      </SectionCard>
      {isAdmin && signer && dao.feePayer === 'admin' && (
        <SectionCard title={t('dao.fee_refund_title')}>
          <Box sx={{ display: 'flex', justifyContent: 'center', mb: 1 }}>
            <Button variant="outlined" onClick={check} disabled={busy}>{busy ? <CircularProgress size={22} /> : t('dao.fee_check')}</Button>
          </Box>
          {failed && <Alert severity="error">{t('dao.fee_load_failed')}</Alert>}
          {refunds?.length === 0 && <Typography variant="body2" sx={{ color: 'text.secondary' }}>{t('dao.fee_none')}</Typography>}
          {[...byMember].map(([member, list]) => (
            <Box key={member} sx={{ py: 1, borderBottom: 1, borderColor: 'divider' }}>
              <Typography variant="body2" sx={mono}>{member}</Typography>
              <Typography variant="body2" sx={{ color: 'text.secondary' }}>{detail(list)}</Typography>
            </Box>
          ))}
          {refunds && refunds.length > 0 && (
            <DaoAction
              label={t('dao.fee_refund_do')}
              prepare={async () => {
                // 表示した後に、ほかの管理者が返しているかもしれないので、送る直前に調べ直す。
                const shown = new Set(refunds.map((r) => r.hash));
                const now = (await fetchRefunds(dao, [...byMember.keys()])).filter((r) => shown.has(r.hash));
                if (now.length === 0) { setRefunds([]); throw new Error('no_items'); }
                return {
                  plans: [withRefunds(actor, dao, signer, now)],
                  spendLabel: t('dao.fee_refund_total'),
                  rows: [{ label: t('dao.fee_refund_title'), value: detail(now), big: true }],
                };
              }}
              onSent={() => setRefunds(null)}
            />
          )}
        </SectionCard>
      )}
    </>
  );
}
