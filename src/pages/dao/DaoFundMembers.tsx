import { useEffect, useState } from 'react';
import { Alert, Box, Button, Checkbox, FormControl, FormControlLabel, Radio, RadioGroup, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { planFundMembers } from '../../lib/dao/daoActions';
import { fetchHeld, fetchMemberBalances } from '../../lib/dao/daoApi';
import type { MemberBalance } from '../../lib/dao/daoApi';
import { submitDaoBatches } from '../../lib/dao/daoBatch';
import { MAX_DAO_INNER } from '../../lib/dao/daoTx';
import { formatAtomic, parseDecimal } from '../../lib/symbol/amount';
import { normalizeAddress } from '../../lib/symbol/crypto';
import { getNetworkConfig } from '../../lib/symbol/network';
import { Field, FormRow, SectionCard, mono, xymText } from '../multisig/parts';
import { DaoAction, LoadingBox, useDao } from './daoUi';

const ADDRESS_ROWS_SHOWN = 20;
const STEP = 20;

// 「DAO 設定」（管理者）: ガバナンストークンを持つ会員に、手数料に使う XYM を送る。残高 0 の会員は最初から選んでおく。
export default function DaoFundMembers() {
  const { t } = useTranslation();
  const { dao, actor, isAdmin, signer } = useDao();
  const [members, setMembers] = useState<MemberBalance[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [shown, setShown] = useState(STEP);
  const [source, setSource] = useState<'wallet' | 'dao'>('wallet');
  const [amountText, setAmountText] = useState('');
  const me = normalizeAddress(actor.address);

  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    setMembers(null);
    fetchMemberBalances(dao)
      .then((rows) => {
        if (cancelled) return;
        const others = rows.filter((m) => m.address !== me).sort((a, b) => (a.xym < b.xym ? -1 : a.xym > b.xym ? 1 : 0));
        setMembers(others);
        setPicked(new Set(others.filter((m) => m.xym === 0n).map((m) => m.address)));
      })
      .catch((e) => { console.error('Failed to load member balances', e); if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [dao, me, version]);

  const amount = parseDecimal(amountText, 6);
  const targets = (members ?? []).filter((m) => picked.has(m.address)).map((m) => m.address);
  const ok = isAdmin && targets.length > 0 && amount !== null && amount > 0n && (source === 'wallet' || !!signer);
  const toggle = (address: string) => setPicked((old) => {
    const next = new Set(old);
    if (!next.delete(address)) next.add(address);
    return next;
  });

  return (
    <SectionCard title={t('dao.fund_title')} action={<Button size="small" onClick={() => setVersion((v) => v + 1)}>{t('dao.mission_reload')}</Button>}>
      <DaoAction
        label={t('multisig.go_confirm')}
        disabled={!ok}
        prepare={async () => {
          const total = amount! * BigInt(targets.length);
          const currency = getNetworkConfig().currencyMosaicId.toUpperCase();
          if (source === 'dao' && ((await fetchHeld(dao.address)).get(currency) ?? 0n) < total) throw new Error('dao_short');
          const plans = planFundMembers(actor, dao, source === 'dao' ? signer! : null, targets, amount!);
          const rows = targets.slice(0, ADDRESS_ROWS_SHOWN);
          if (targets.length > rows.length) rows.push(t('dao.row_more', { count: targets.length - rows.length }));
          return {
            plans,
            unit: MAX_DAO_INNER,
            spendLabel: t('dao.fund_total'),
            execute: (privateKey, keyless, onProgress) => submitDaoBatches(privateKey, plans.map((p) => p.input), keyless, onProgress),
            rows: [
              { label: t('dao.fund_each'), value: xymText(amount!), big: true },
              { label: t('dao.fund_source'), value: t(source === 'dao' ? 'dao.fund_from_dao' : 'dao.fund_from_wallet') },
              { label: t('dao.wallet_row_send_to', { count: targets.length }), value: rows.join('\n') },
              { label: t('dao.fund_total'), value: `${formatAtomic(total, 6)} XYM` },
            ],
          };
        }}
        // 反映される前は残高が 0 のままなので、続けて同じ人に送らないよう、選択を外す。
        onSent={() => { setAmountText(''); setPicked(new Set()); }}
      >
        <Typography variant="body2" sx={{ color: 'text.secondary', mb: 1 }}>{t('dao.fund_lead')}</Typography>
        {failed && <Alert severity="error">{t('dao.err_load_failed')}</Alert>}
        {!members ? !failed && <LoadingBox /> : members.length === 0 ? <Alert severity="info">{t('dao.fund_none')}</Alert> : (
          <>
            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mb: 1 }}>
              <Button size="small" variant="outlined" onClick={() => setPicked(new Set(members.filter((m) => m.xym === 0n).map((m) => m.address)))}>{t('dao.fund_pick_zero')}</Button>
              <Button size="small" variant="outlined" onClick={() => setPicked(new Set(members.map((m) => m.address)))}>{t('dao.fund_pick_all')}</Button>
              <Button size="small" onClick={() => setPicked(new Set())}>{t('dao.fund_pick_none')}</Button>
            </Box>
            <Typography variant="body2" sx={{ fontWeight: 'bold' }}>{t('dao.fund_picked', { count: targets.length })}</Typography>
            {members.slice(0, shown).map((m) => (
              <FormControlLabel
                key={m.address}
                sx={{ display: 'flex', borderBottom: 1, borderColor: 'divider', mx: 0, py: 0.5 }}
                control={<Checkbox checked={picked.has(m.address)} onChange={() => toggle(m.address)} />}
                label={(
                  <Box>
                    <Typography variant="body2" sx={mono}>{m.address}</Typography>
                    <Typography variant="caption" sx={{ color: m.xym === 0n ? 'error.main' : 'text.secondary' }}>{formatAtomic(m.xym, 6)} XYM</Typography>
                  </Box>
                )}
              />
            ))}
            {members.length > shown && <Button onClick={() => setShown((n) => n + STEP)}>{t('dao.member_more')}</Button>}
          </>
        )}
        <FormControl sx={{ display: 'block', mt: 1 }}>
          <RadioGroup value={source} onChange={(e) => setSource(e.target.value as 'wallet' | 'dao')}>
            <FormControlLabel value="wallet" control={<Radio />} label={t('dao.fund_from_wallet')} />
            <FormControlLabel value="dao" control={<Radio />} label={t('dao.fund_from_dao')} />
          </RadioGroup>
        </FormControl>
        <FormRow label={t('dao.fund_each')}>
          <Field ariaLabel={t('dao.fund_each')} value={amountText} onChange={(e) => setAmountText(e.target.value)} error={amountText !== '' && (amount === null || amount <= 0n)} htmlInput={{ inputMode: 'decimal' }} />
        </FormRow>
      </DaoAction>
    </SectionCard>
  );
}
