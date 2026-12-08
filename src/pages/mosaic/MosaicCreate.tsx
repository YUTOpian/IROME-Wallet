import { useEffect, useState } from 'react';
import { Alert, Box, Button, Checkbox, Divider, FormControlLabel, MenuItem, Typography } from '@mui/material';
import TextField from '../../components/TextField';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import type { SxProps, Theme } from '@mui/material/styles';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import BackButton from '../../components/BackButton';
import ErrorSnackbar from '../../components/ErrorSnackbar';
import MessageDialog from '../../components/MessageDialog';
import MetadataEntriesEditor from '../../components/MetadataEntriesEditor';
import PasswordDialog from '../../components/PasswordDialog';
import { withFormReset, type SentProps } from '../../lib/withFormReset';
import CosignAccountPicker from '../../components/CosignAccountPicker';
import { useCosignAccounts } from '../../hooks/useCosignAccounts';
import { quoteAggregate, sendAggregate } from '../../lib/symbol/aggregateApi';
import type { AggregateQuote } from '../../lib/symbol/aggregateApi';
import type { AggregateItem } from '../../lib/symbol/aggregate';
import { aggregateMosaicId } from '../../lib/symbol/aggregate';
import type { FeeSpeed } from '../../lib/symbol/feeSpeed';
import FeeSpeedSelect from '../../components/FeeSpeedSelect';
import { showTxNotice } from '../../store/txNoticeStore';
import { WalletsHelper } from '../../lib/storage';
import {
  SymbolSendError, createMosaic, explorerTxUrl, fetchBalances, fetchMosaicRentalFee, quoteMosaicCreationFee,
} from '../../lib/symbol/api';
import { formatAtomic, parseDecimal } from '../../lib/symbol/amount';
import { CURRENCY_DIVISIBILITY, CURRENCY_SYMBOL } from '../../lib/symbol/constants';
import { activeDrafts, draftValueLengths, draftsToItems, draftsValid } from '../../lib/symbol/metadata';
import type { MetadataDraft } from '../../lib/symbol/metadata';
import { getNetworkConfig } from '../../lib/symbol/network';
import {
  BLOCKS_PER_DAY, MAX_MOSAIC_DIVISIBILITY, MAX_MOSAIC_SUPPLY, MOSAIC_FLAG_REVOKABLE, MOSAIC_FLAG_RESTRICTABLE,
  MOSAIC_FLAG_SUPPLY_MUTABLE, MOSAIC_FLAG_TRANSFERABLE, newMosaicNonce,
} from '../../lib/symbol/tx';
import { useAppStore } from '../../store/appStore';
import { MOSAIC_FLAG_LABELS, groupDigits } from './mosaicFlags';
import { fieldBoxSx } from '../../components/fieldBox';
import { cardRadius } from '../../theme/cardRadius';

const MAX_DAYS = 3650; // the network's longest mosaic duration

// Keep only what a decimal amount can contain: digits and a single '.', limited to `decimals`
// places. A comma (some keyboards) is accepted as the decimal point.
function sanitizeAmount(raw: string, decimals: number): string {
  let s = raw.replace(/,/g, '.').replace(/[^0-9.]/g, '');
  const dot = s.indexOf('.');
  if (dot !== -1) s = s.slice(0, dot + 1) + s.slice(dot + 1).replace(/\./g, '');
  const [whole, frac] = s.split('.');
  if (frac !== undefined) s = decimals > 0 ? `${whole}.${frac.slice(0, decimals)}` : whole;
  return s;
}

// Maps the node's transaction-status codes (and local failures) to a message key + detail.
function classifyError(error: unknown): { kind: string; detail: string } {
  const code = error instanceof SymbolSendError ? error.code : '';
  const detail = error instanceof Error ? error.message : String(error);
  if (code === 'Failure_Core_Insufficient_Balance') return { kind: 'insufficient_balance', detail };
  if (code === 'Failure_Core_Future_Deadline' || code === 'Failure_Core_Past_Deadline') return { kind: 'deadline', detail };
  if (code === 'Failure_Core_Wrong_Network') return { kind: 'wrong_network', detail };
  return { kind: 'unknown', detail: code && code !== detail ? `${code}: ${detail}` : detail };
}

type Step = 'form' | 'confirm';
type Cost = { rental: bigint; fee: bigint } | null | 'loading';
type Loadable = bigint | null | 'loading';

interface MosaicCreateProps {
  /** Shown under the mosaic screen's tabs (only this lower part changes) instead of as a screen of its own. */
  embedded?: boolean;
  /** Embedded: back to the held-mosaics tab. */
  onShowList?: () => void;
  /** Embedded: open the metadata dialog (for the mosaic that was just created). */
  onSetMetadata?: (mosaicId?: string) => void;
}

// モザイクの作成: 入力 → 確認（パスワード）→ 送信。
function MosaicCreate({ embedded = false, onShowList, onSent }: MosaicCreateProps & SentProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const network = useAppStore((s) => s.network);
  const netCfg = getNetworkConfig(network);

  const [step, setStep] = useState<Step>('form');

  // The account that issues the mosaic: this wallet's own, or a multisig account it cosigns for (sent inside an aggregate).
  const accounts = useCosignAccounts();
  const { accountAddr, signer } = accounts;
  const [aggQuote, setAggQuote] = useState<AggregateQuote | null>(null);

  // form
  const [supplyText, setSupplyText] = useState('');
  const [divisibility, setDivisibility] = useState(0);
  const [supplyMutable, setSupplyMutable] = useState(false);
  const [transferable, setTransferable] = useState(true);
  const [restrictable, setRestrictable] = useState(false);
  const [revokable, setRevokable] = useState(false);
  const [unlimited, setUnlimited] = useState(true);
  const [daysText, setDaysText] = useState('');

  const [metadataDrafts, setMetadataDrafts] = useState<MetadataDraft[]>([]);

  // cost / balance
  const [rental, setRental] = useState<Loadable>('loading');
  const [txFee, setTxFee] = useState<Loadable>('loading');
  const [feeSpeed, setFeeSpeed] = useState<FeeSpeed>(() => useAppStore.getState().defaultFeeSpeed);
  const [xymBalance, setXymBalance] = useState<bigint | null>(null);

  // confirm / done
  const [showCaution, setShowCaution] = useState(false);
  const [showPasswordDialog, setShowPasswordDialog] = useState(false);
  const [creating, setCreating] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [sendError, setSendError] = useState<{ kind: string; detail: string } | null>(null);

  // Rental fee and the XYM balance (to warn when it will not cover the cost).
  useEffect(() => {
    let cancelled = false;
    setRental('loading');
    setXymBalance(null);
    (async () => {
      try {
        const fee = await fetchMosaicRentalFee();
        if (!cancelled) setRental(fee);
      } catch {
        if (!cancelled) setRental(null);
      }
      try {
        const wallet = await WalletsHelper.getActive();
        if (!wallet) return;
        const balances = await fetchBalances(accountAddr || wallet.address);
        const xym = balances.find((b) => b.id === getNetworkConfig(network).currencyMosaicId);
        if (!cancelled) setXymBalance(xym?.amount ?? 0n);
      } catch { /* the warning is optional */ }
    })();
    return () => { cancelled = true; };
  }, [network, accountAddr]);

  const daysNumber = /^\d+$/.test(daysText) ? Number(daysText) : NaN;
  const daysValid = unlimited || (daysNumber >= 1 && daysNumber <= MAX_DAYS);
  const flags =
    (supplyMutable ? MOSAIC_FLAG_SUPPLY_MUTABLE : 0) |
    (transferable ? MOSAIC_FLAG_TRANSFERABLE : 0) |
    (restrictable ? MOSAIC_FLAG_RESTRICTABLE : 0) |
    (revokable ? MOSAIC_FLAG_REVOKABLE : 0);
  const durationBlocks = unlimited || !daysValid ? 0n : BigInt(daysNumber) * BigInt(BLOCKS_PER_DAY);

  // The definition and the first supply, both signed by the multisig account (the nonce is chosen when sending; the size does not depend on it).
  // Metadata entries are set on the new mosaic in the same aggregate (the definition runs first), with the multisig account as their source.
  const multisigItems = (nonce: number, supply: bigint): AggregateItem[] => {
    if (!signer) return [];
    const mosaicId = aggregateMosaicId(signer.address, nonce);
    const entries = draftsValid(metadataDrafts) ? draftsToItems(metadataDrafts) : [];
    return [
      { uid: 'definition', kind: 'mosaic_definition', nonce, divisibility, flags, durationBlocks, signer },
      { uid: 'supply', kind: 'mosaic_supply', mosaicId, mosaicSymbol: '', divisibility, action: 'increase', delta: supply, signer },
      ...entries.map((e, i): AggregateItem => ({ uid: `meta${i}`, kind: 'metadata', signer, target: { type: 'mosaic', mosaicId }, key: e.key, oldValue: new Uint8Array(0), newValue: e.value })),
    ];
  };

  // The transaction fee grows with the metadata rows, so it is quoted again when their sizes change.
  const metadataLengths = draftValueLengths(metadataDrafts);
  const metadataLengthsKey = metadataLengths.join(',');
  useEffect(() => {
    let cancelled = false;
    setTxFee('loading');
    setAggQuote(null);
    if (signer) {
      WalletsHelper.getActive().then((wallet) => (wallet ? quoteAggregate(wallet.publicKey, wallet.address, multisigItems(0, 1n)) : null))
        .then((q) => {
          if (cancelled || !q) return;
          setAggQuote(q);
          setTxFee(q.fees[feeSpeed].fee + q.lockFees[feeSpeed]);
        })
        .catch(() => { if (!cancelled) setTxFee(null); });
    } else {
      quoteMosaicCreationFee(metadataLengthsKey === '' ? [] : metadataLengthsKey.split(',').map(Number), feeSpeed)
        .then((q) => { if (!cancelled) setTxFee(q.fee); })
        .catch(() => { if (!cancelled) setTxFee(null); });
    }
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [metadataLengthsKey, network, signer, divisibility, flags, feeSpeed]);

  const cost: Cost = rental === 'loading' || txFee === 'loading' ? 'loading' : rental === null || txFee === null ? null : { rental, fee: txFee };

  // --- validation -------------------------------------------------------------------------
  const supplyAtomic = supplyText === '' ? null : parseDecimal(supplyText, divisibility);
  const supplyTooLarge = supplyAtomic !== null && supplyAtomic > MAX_MOSAIC_SUPPLY;
  const supplyValid = supplyAtomic !== null && supplyAtomic > 0n && !supplyTooLarge;
  const supplyError = supplyText === '' ? '' : supplyTooLarge
    ? t('mosaic.supply_too_large', { max: groupDigits(formatAtomic(MAX_MOSAIC_SUPPLY, divisibility)) })
    : supplyValid ? '' : t('mosaic.invalid_supply');

  const daysError = unlimited || daysText === '' || daysValid ? '' : t('mosaic.invalid_days');

  const metadataValid = draftsValid(metadataDrafts);
  const canContinue = supplyValid && daysValid && metadataValid && !accounts.blocked;


  const xym = (amount: bigint) => `${formatAtomic(amount, CURRENCY_DIVISIBILITY)} ${CURRENCY_SYMBOL}`;
  const total = cost !== null && cost !== 'loading' ? cost.rental + cost.fee : null;
  // For a multisig account the account itself pays the rental; the fee (and hash lock) come from this wallet.
  const balanceShort = signer
    ? cost !== null && cost !== 'loading' && xymBalance !== null && xymBalance < cost.rental
    : total !== null && xymBalance !== null && xymBalance < total;

  const onChangeDivisibility = (value: number) => {
    setDivisibility(value);
    setSupplyText((text) => sanitizeAmount(text, value));
  };

  // --- creating ---------------------------------------------------------------------------
  const onPassed = async (password: string) => {
    if (supplyAtomic === null || !supplyValid) {
      setErrorMessage(t('mosaic.invalid_supply'));
      return;
    }
    setCreating(true);
    try {
      const wallet = await WalletsHelper.getActive();
      if (!wallet) return;
      const privateKey = wallet.sss && signer ? '' : await WalletsHelper.decryptKey(wallet.id, password);
      if (privateKey == null) {
        setErrorMessage(t('wallet.invalid_key'));
        return;
      }
      if (signer) {
        const nonce = newMosaicNonce();
        const sentAgg = await sendAggregate({
          privateKey, keyless: wallet.sss ? { kind: 'sss' } : undefined, publicKey: wallet.publicKey, address: wallet.address,
          items: multisigItems(nonce, supplyAtomic), feeSpeed,
        });
        showTxNotice({ lines: t('mosaic.done_message', { returnObjects: true }) as string[], explorerUrl: explorerTxUrl(sentAgg.hash), explorerLabel: t('mosaic.view_explorer') });
        onSent();
        return;
      }
      const created = await createMosaic({
        privateKey,
        publicKey: wallet.publicKey,
        address: wallet.address,
        supply: supplyAtomic,
        divisibility,
        flags,
        durationBlocks,
        metadata: draftsToItems(metadataDrafts),
        feeSpeed,
      });
      showTxNotice({ lines: t('mosaic.done_message', { returnObjects: true }) as string[], explorerUrl: explorerTxUrl(created.hash), explorerLabel: t('mosaic.view_explorer') });
      onSent();
    } catch (error) {
      setSendError(classifyError(error));
    } finally {
      setCreating(false);
    }
  };

  const onBack = () => {
    if (step === 'confirm') setStep('form');
    else if (embedded) onShowList?.();
    else navigate('/mosaic');
  };

  // A screen fills the window; the embedded form grows to fill what is left under the tabs.
  const rootSx: SxProps<Theme> = embedded
    ? { flexGrow: 1, display: 'flex', flexDirection: 'column' }
    : { minHeight: '100vh', display: 'flex', flexDirection: 'column' };

  const errorTitle = sendError ? t(`mosaic.error_${sendError.kind}_title`) : '';
  const errorTexts = sendError
    ? (t(`mosaic.error_${sendError.kind}_message`, { returnObjects: true, detail: sendError.detail }) as string[])
    : [];

  const optionRows = [
    { checked: supplyMutable, set: setSupplyMutable, label: 'mosaic.supply_mutable_label', desc: 'mosaic.supply_mutable_desc' },
    { checked: transferable, set: setTransferable, label: 'mosaic.transferable_label', desc: 'mosaic.transferable_desc' },
    { checked: restrictable, set: setRestrictable, label: 'mosaic.restrictable_label', desc: 'mosaic.restrictable_desc' },
    { checked: revokable, set: setRevokable, label: 'mosaic.revokable_label', desc: 'mosaic.revokable_desc' },
  ];

  const costText = (pick: (c: { rental: bigint; fee: bigint }) => bigint) =>
    cost === 'loading' ? t('mosaic.cost_loading') : cost === null ? t('mosaic.cost_unavailable') : xym(pick(cost));

  // ============================ confirm ============================
  if (step === 'confirm') {
    const enabled = MOSAIC_FLAG_LABELS.filter((f) => (flags & f.mask) !== 0).map((f) => t(f.labelKey));
    // 内容（左）と費用・確定ボタン（右）に分ける。広い画面では2列、狭い画面では縦に積む。
    const detailRows: { label: string; value: string; wide?: boolean }[] = [
      { label: t('send.network'), value: `Symbol ${netCfg.label}` },
      { label: t('mosaic.divisibility_label'), value: String(divisibility) },
      { label: t('mosaic.duration_label'), value: unlimited ? t('mosaic.duration_unlimited') : t('mosaic.duration_days', { days: daysNumber }) },
      { label: t('mosaic.options_title'), value: enabled.length > 0 ? enabled.join('・') : t('mosaic.off') },
      ...(signer ? [{ label: t('cosign_account.label'), value: signer.address, wide: true }] : []),
      ...(activeDrafts(metadataDrafts).length > 0
        ? [{ label: t('metadata.optional_title'), value: activeDrafts(metadataDrafts).map((d) => `${d.key.trim()}: ${d.value}`).join('\n'), wide: true }]
        : []),
    ];
    const costLines: { label: string; value: string; total?: boolean }[] = [
      { label: t('mosaic.rental_fee'), value: costText((c) => c.rental) },
      { label: t('mosaic.tx_fee'), value: costText((c) => c.fee) },
      { label: t('mosaic.total'), value: total !== null ? xym(total) : costText((c) => c.rental + c.fee), total: true },
    ];
    const cardSx = { bgcolor: (th: Theme) => th.irome.cardBg, border: 1, borderColor: 'divider', borderRadius: cardRadius, boxSizing: 'border-box' } as const;
    return (
      <Box sx={rootSx}>
        <BackButton onBack={onBack} back="/mosaic/create" />
        <Box sx={{ flexGrow: 1, width: '100%', px: { xs: 2, md: 4 }, py: 3, boxSizing: 'border-box', textAlign: 'left' }}>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 3fr) minmax(0, 2fr)' }, gap: { xs: 2, md: 3 }, alignItems: 'start' }}>
            {/* 左: 作成する内容 */}
            <Box sx={{ ...cardSx, px: { xs: 2.5, md: 4 }, py: { xs: 2.5, md: 3.5 } }}>
              <Typography sx={{ color: 'primary.main', fontSize: '0.85rem', mb: 0.5 }}>{t('mosaic.initial_supply')}</Typography>
              <Typography sx={{ fontSize: { xs: '1.6rem', md: '2rem' }, fontWeight: 'bold', lineHeight: 1.3, wordBreak: 'break-all', mb: 2.5 }}>{groupDigits(supplyText)}</Typography>
              <Divider />
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))' }, columnGap: 4, rowGap: 2.5, mt: 2.5 }}>
                {detailRows.map((row) => (
                  <Box key={row.label} sx={{ gridColumn: row.wide ? { sm: '1 / -1' } : undefined, minWidth: 0 }}>
                    <Typography sx={{ color: 'primary.main', fontSize: '0.85rem', mb: 0.5 }}>{row.label}</Typography>
                    <Typography sx={{ lineHeight: 1.5, wordBreak: 'break-all', whiteSpace: 'pre-wrap' }}>{row.value}</Typography>
                  </Box>
                ))}
              </Box>
              <Typography variant="body2" sx={{ color: 'text.secondary', mt: 3 }}>{t('mosaic.caution_immutable')}</Typography>
            </Box>

            {/* 右: 費用と確定ボタン */}
            <Box sx={{ ...cardSx, px: { xs: 2.5, md: 3.5 }, py: { xs: 2.5, md: 3.5 }, position: { md: 'sticky' }, top: { md: 16 } }}>
              <Typography sx={{ fontWeight: 'bold', mb: 1.5 }}>{t('mosaic.cost_title')}</Typography>
              {costLines.map((c) => (
                <Box
                  key={c.label}
                  sx={{
                    display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 2, py: 1,
                    ...(c.total ? { borderTop: 1, borderColor: 'divider', mt: 1, pt: 1.5 } : {}),
                  }}
                >
                  <Typography sx={{ color: c.total ? 'text.primary' : 'text.secondary', fontWeight: c.total ? 'bold' : 'normal' }}>{c.label}</Typography>
                  <Typography sx={{ fontWeight: c.total ? 'bold' : 'normal', fontSize: c.total ? '1.15rem' : '1rem', textAlign: 'right', wordBreak: 'break-all' }}>{c.value}</Typography>
                </Box>
              ))}
              <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1.5, mt: 3 }}>
                <Typography variant="body2" sx={{ color: 'text.secondary' }}>{creating ? t('mosaic.creating') : t('mosaic.confirm_ready')}</Typography>
                <Button
                  variant="contained"
                  color="primary"
                  size="large"
                  disabled={creating}
                  onClick={() => setShowPasswordDialog(true)}
                  startIcon={<LockOutlinedIcon />}
                  sx={{ py: 1.25, px: 4, minWidth: 240, maxWidth: '100%' }}
                >
                  {t('mosaic.confirm_password')}
                </Button>
              </Box>
            </Box>
          </Box>
        </Box>

        <MessageDialog
          open={showCaution}
          title={t('mosaic.confirm_title')}
          texts={t('mosaic.confirm_dialog_message', { returnObjects: true }) as string[]}
          onClose={() => setShowCaution(false)}
        />

        <PasswordDialog open={showPasswordDialog} mode="check" popup onClose={() => setShowPasswordDialog(false)} onPass={onPassed} />
        <ErrorSnackbar message={errorMessage} onClose={() => setErrorMessage('')} />
        <MessageDialog open={sendError != null} title={errorTitle} texts={errorTexts} onClose={() => setSendError(null)} />
      </Box>
    );
  }

  // ============================ form ============================
  return (
    <Box sx={rootSx}>
      {!embedded && <BackButton onBack={onBack} back="/mosaic" />}
      <Box sx={{ flexGrow: 1, width: '100%', px: { xs: 2, md: 4 }, py: 2, boxSizing: 'border-box', textAlign: 'left' }}>
        <CosignAccountPicker accounts={accounts} lockText={aggQuote ? xym(aggQuote.lockAmount) : null} />

        {/* 広い画面では(タブの中に埋め込んだときも) 2 列: 左に「数量・設定・有効期限」、右に「メタデータ・手数料・確認へ進む」。狭い画面では 1 列のまま。 */}
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))' }, columnGap: 6, alignItems: 'start' }}>
        <Box sx={{ minWidth: 0 }}>
        {/* initial supply on the left, the divisibility it is counted in on the right (one column on a phone) */}
        <Box sx={{ display: 'grid', maxWidth: 508, gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))' }, columnGap: 2, rowGap: 2, alignItems: 'start', mb: 3 }}>
          <TextField
            label={t('mosaic.initial_supply')}
            placeholder={t('mosaic.initial_supply_placeholder')}
            value={supplyText}
            onChange={(e) => setSupplyText(sanitizeAmount(e.target.value, divisibility))}
            error={supplyError !== ''}
            helperText={supplyError || undefined}
            fullWidth
            slotProps={{ htmlInput: { inputMode: 'decimal', style: { fontSize: '1.4rem' } } }}
          />
          <TextField
            select
            label={t('mosaic.divisibility')}
            value={divisibility}
            onChange={(e) => onChangeDivisibility(Number(e.target.value))}
            helperText={t('mosaic.divisibility_hint')}
            fullWidth
          >
            {Array.from({ length: MAX_MOSAIC_DIVISIBILITY + 1 }, (_, d) => (
              <MenuItem key={d} value={d}>{d}</MenuItem>
            ))}
          </TextField>
        </Box>

        <Typography sx={{ fontWeight: 'bold', mb: 0.5 }}>{t('mosaic.options_title')}</Typography>
        {optionRows.map((o) => (
          <Box key={o.label} sx={{ mb: 1 }}>
            <FormControlLabel
              control={<Checkbox size="small" checked={o.checked} onChange={(e) => o.set(e.target.checked)} />}
              label={t(o.label)}
            />
            <Typography variant="caption" sx={{ display: 'block', color: 'text.secondary', ml: '27px', mt: -0.5 }}>{t(o.desc)}</Typography>
          </Box>
        ))}

        <Typography sx={{ fontWeight: 'bold', mt: 3, mb: 0.5 }}>{t('mosaic.duration_title')}</Typography>
        <FormControlLabel
          control={<Checkbox size="small" checked={unlimited} onChange={(e) => setUnlimited(e.target.checked)} />}
          label={t('mosaic.unlimited_label')}
        />
        {!unlimited && (
          // the validity in days on the left, the same period in blocks (worked out as it is typed) on the right
          <Box sx={{ display: 'grid', maxWidth: 508, gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))' }, columnGap: 2, rowGap: 2, alignItems: 'start', mt: 1 }}>
            <TextField
              label={t('mosaic.days_label')}
              value={daysText}
              onChange={(e) => setDaysText(e.target.value.replace(/[^0-9]/g, ''))}
              error={daysError !== ''}
              helperText={daysError || t('mosaic.days_hint')}
              fullWidth
              slotProps={{ htmlInput: { inputMode: 'numeric' } }}
            />
            <TextField
              label={t('mosaic.blocks_label')}
              value={/^\d+$/.test(daysText) ? t('mosaic.blocks_value', { blocks: (Number(daysText) * BLOCKS_PER_DAY).toLocaleString() }) : '-'}
              fullWidth
              slotProps={{ input: { readOnly: true } }}
            />
          </Box>
        )}

        </Box>

        <Box sx={{ minWidth: 0, mt: { xs: 3, md: 0 } }}>
        <MetadataEntriesEditor drafts={metadataDrafts} onChange={setMetadataDrafts} />

        <Box sx={{ mt: 3, ...fieldBoxSx }}>
          <Typography sx={{ fontWeight: 'bold', mb: 1 }}>{t('mosaic.cost_title')}</Typography>
          <FeeSpeedSelect value={feeSpeed} onChange={setFeeSpeed} label={t('mosaic.tx_fee')} />
          {[
            { label: t('mosaic.rental_fee'), value: costText((c) => c.rental) },
            { label: t('mosaic.tx_fee'), value: costText((c) => c.fee) },
            { label: t('mosaic.total'), value: costText((c) => c.rental + c.fee), bold: true },
          ].map((r) => (
            <Typography key={r.label} variant="body2" sx={{ py: 0.25, fontWeight: r.bold ? 'bold' : 'normal', wordBreak: 'break-all' }}>{r.label}: {r.value}</Typography>
          ))}
          <Typography variant="caption" sx={{ display: 'block', color: 'text.secondary', mt: 1 }}>{t('mosaic.cost_hint')}</Typography>
          {balanceShort && <Alert severity="warning" sx={{ mt: 1.5 }}>{t('mosaic.xym_short_warning')}</Alert>}
        </Box>
          <Box sx={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', flexWrap: 'wrap', columnGap: 2, rowGap: 1, mt: 2 }}>
            <Typography variant="body2" sx={{ color: 'text.secondary', flex: '1 1 200px', minWidth: 0, textAlign: 'right' }}>{t('mosaic.caution_immutable')}</Typography>
            <Button variant="contained" color="primary" size="large" disabled={!canContinue} onClick={() => { setStep('confirm'); setShowCaution(true); }} sx={{ py: 1.5, minWidth: 220 }}>
              {t('mosaic.go_confirm')}
            </Button>
          </Box>
        </Box>
        </Box>
      </Box>
    </Box>
  );
}

export default withFormReset<MosaicCreateProps>(MosaicCreate);
