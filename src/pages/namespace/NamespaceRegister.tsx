import { useEffect, useState } from 'react';
import { LabelWithHint } from '../../components/HintIcon';
import { Alert, Box, Button, Divider, MenuItem, Typography } from '@mui/material';
import TextField from '../../components/TextField';
import OptionSelect, { OptionItem } from '../../components/OptionSelect';
import type { SxProps, Theme } from '@mui/material/styles';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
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
import { aggregateNamespaceId } from '../../lib/symbol/aggregate';
import type { AggregateItem } from '../../lib/symbol/aggregate';
import type { FeeSpeed } from '../../lib/symbol/feeSpeed';
import FeeSpeedSelect from '../../components/FeeSpeedSelect';
import { showTxNotice } from '../../store/txNoticeStore';
import { WalletsHelper } from '../../lib/storage';
import {
  SymbolSendError, explorerTxUrl, fetchBalances, fetchNamespaceRentalFees, fetchOwnedNamespaces,
  quoteNamespaceRegistrationFee, registerNamespace,
} from '../../lib/symbol/api';
import type { NamespaceRentalFees, OwnedNamespace } from '../../lib/symbol/api';
import { formatAtomic } from '../../lib/symbol/amount';
import { CURRENCY_DIVISIBILITY, CURRENCY_SYMBOL } from '../../lib/symbol/constants';
import { activeDrafts, draftValueLengths, draftsToItems, draftsValid } from '../../lib/symbol/metadata';
import type { MetadataDraft } from '../../lib/symbol/metadata';
import { getNetworkConfig } from '../../lib/symbol/network';
import {
  BLOCKS_PER_DAY, MAX_NAMESPACE_DAYS, MAX_NAMESPACE_DEPTH, MAX_NAMESPACE_NAME_LENGTH, MIN_NAMESPACE_DAYS,
  isValidNamespaceName,
} from '../../lib/symbol/tx';
import { useAppStore } from '../../store/appStore';
import { fieldBoxSx } from '../../components/fieldBox';
import { cardRadius } from '../../theme/cardRadius';

// Maps the node's transaction-status codes (and local failures) to a message key + detail.
function classifyError(error: unknown): { kind: string; detail: string } {
  const detail = error instanceof Error ? error.message : String(error);
  // The node's status code travels in `code`; when the error lost its class on the way, the code is still in the message.
  const code = error instanceof SymbolSendError ? error.code : (/Failure_[A-Za-z_]+/.exec(detail)?.[0] ?? '');
  if (code === 'Failure_Core_Insufficient_Balance') return { kind: 'insufficient_balance', detail };
  if (code === 'Failure_Core_Future_Deadline' || code === 'Failure_Core_Past_Deadline') return { kind: 'deadline', detail };
  if (code === 'Failure_Core_Wrong_Network') return { kind: 'wrong_network', detail };
  if (code === 'Failure_Multisig_Operation_Prohibited_By_Account') return { kind: 'prohibited', detail: code };
  if (code === 'Failure_Namespace_Owner_Conflict' || code === 'Failure_Namespace_Root_Name_Reserved') return { kind: 'conflict', detail };
  return { kind: 'unknown', detail: code && code !== detail ? `${code}: ${detail}` : detail };
}

type Step = 'form' | 'confirm';
type Kind = 'root' | 'child';

interface NamespaceRegisterProps {
  /** Shown under the tabs of the namespace screen instead of as a screen of its own. */
  embedded?: boolean;
  /** Embedded: the kind comes from the tab (root / child), so its selector is hidden. */
  fixedKind?: Kind;
  /** Embedded: back to the list of owned namespaces. */
  onShowList?: () => void;
  /** Embedded: opens the metadata dialog for the namespace just registered. */
  onSetMetadata?: (namespaceId?: string) => void;
}

// ネームスペースの登録: 入力 → 確認（パスワード）→ 送信。ルートはレンタル期間つき、サブは親の下に作る。
function NamespaceRegister({ embedded = false, fixedKind, onShowList, onSent }: NamespaceRegisterProps & SentProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const network = useAppStore((s) => s.network);
  const netCfg = getNetworkConfig(network);

  const [step, setStep] = useState<Step>('form');

  // The account that registers the namespace: this wallet's own, or a multisig account it cosigns for (sent inside an aggregate).
  const accounts = useCosignAccounts();
  const { accountAddr, signer } = accounts;
  const [aggQuote, setAggQuote] = useState<AggregateQuote | null>(null);

  // form
  const [kindState, setKind] = useState<Kind>('root');
  const kind: Kind = fixedKind ?? kindState;
  const [name, setName] = useState('');
  const [daysText, setDaysText] = useState('365');
  const [parents, setParents] = useState<OwnedNamespace[]>([]);
  const [parentId, setParentId] = useState('');
  const [metadataDrafts, setMetadataDrafts] = useState<MetadataDraft[]>([]);

  // cost / balance
  const [fees, setFees] = useState<NamespaceRentalFees | null | 'loading'>('loading');
  const [txFee, setTxFee] = useState<bigint | null>(null);
  const [feeSpeed, setFeeSpeed] = useState<FeeSpeed>(() => useAppStore.getState().defaultFeeSpeed);
  const [xymBalance, setXymBalance] = useState<bigint | null>(null);

  // confirm / done
  const [showCaution, setShowCaution] = useState(false);
  const [showPasswordDialog, setShowPasswordDialog] = useState(false);
  const [registering, setRegistering] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [sendError, setSendError] = useState<{ kind: string; detail: string } | null>(null);

  // Rental prices and the XYM balance (to warn when it will not cover them), plus the namespaces
  // the wallet already owns (the candidates for a sub-namespace's parent).
  useEffect(() => {
    let cancelled = false;
    setFees('loading');
    setXymBalance(null);
    setParents([]);
    setParentId('');
    (async () => {
      const rental = await fetchNamespaceRentalFees();
      if (!cancelled) setFees(rental);
      try {
        const wallet = await WalletsHelper.getActive();
        if (!wallet) return;
        const ownerAddress = accountAddr || wallet.address;
        const [balances, owned] = await Promise.all([
          fetchBalances(ownerAddress),
          fetchOwnedNamespaces(ownerAddress).catch(() => [] as OwnedNamespace[]),
        ]);
        if (cancelled) return;
        const xym = balances.find((b) => b.id === getNetworkConfig(network).currencyMosaicId);
        setXymBalance(xym?.amount ?? 0n);
        const usable = owned.filter((n) => n.depth < MAX_NAMESPACE_DEPTH && !n.expired);
        setParents(usable);
        setParentId(usable[0]?.id ?? '');
      } catch { /* the warning and the parent list are optional */ }
    })();
    return () => { cancelled = true; };
  }, [network, accountAddr]);

  // --- validation -------------------------------------------------------------------------
  const nameValid = isValidNamespaceName(name);
  const nameError = name === '' || nameValid ? '' : t('namespace.invalid_name');
  const daysNumber = /^\d+$/.test(daysText) ? Number(daysText) : NaN;
  const daysValid = daysNumber >= MIN_NAMESPACE_DAYS && daysNumber <= MAX_NAMESPACE_DAYS;
  const daysError = daysText === '' || daysValid ? '' : t('namespace.invalid_days', { min: MIN_NAMESPACE_DAYS, max: MAX_NAMESPACE_DAYS });
  const parent = parents.find((p) => p.id === parentId);
  const metadataValid = draftsValid(metadataDrafts);
  const canContinue = nameValid && (kind === 'root' ? daysValid : parent !== undefined) && metadataValid && !accounts.blocked;

  const fullName = kind === 'child' && parent ? `${parent.name}.${name}` : name;
  const durationBlocks = kind === 'root' && daysValid ? BigInt(daysNumber) * BigInt(BLOCKS_PER_DAY) : 0n;

  // The registration and its metadata entries (set on the new namespace in the same aggregate), all signed by the multisig account.
  const multisigItems = (): AggregateItem[] => {
    if (!signer) return [];
    const nsName = nameValid ? name : 'a';
    const parentRef = kind === 'child' && parent ? { id: parent.id, name: parent.name } : undefined;
    const namespaceId = aggregateNamespaceId(nsName, parentRef?.id);
    const entries = draftsValid(metadataDrafts) ? draftsToItems(metadataDrafts) : [];
    return [
      { uid: 'ns', kind: 'namespace', name: nsName, parent: parentRef, durationBlocks, signer },
      ...entries.map((e, i): AggregateItem => ({ uid: `meta${i}`, kind: 'metadata', signer, target: { type: 'namespace', namespaceId }, key: e.key, oldValue: new Uint8Array(0), newValue: e.value })),
    ];
  };
  // Transaction fee depends on the name's length and on the metadata rows (sent in the same aggregate).
  const metadataLengthsKey = draftValueLengths(metadataDrafts).join(',');
  useEffect(() => {
    let cancelled = false;
    setTxFee(null);
    setAggQuote(null);
    if (signer) {
      WalletsHelper.getActive().then((wallet) => (wallet ? quoteAggregate(wallet.publicKey, wallet.address, multisigItems()) : null))
        .then((q) => {
          if (cancelled || !q) return;
          setAggQuote(q);
          setTxFee(q.fees[feeSpeed].fee + q.lockFees[feeSpeed]);
        })
        .catch(() => { /* shown as unavailable */ });
    } else {
      quoteNamespaceRegistrationFee(nameValid ? name : 'a', metadataLengthsKey === '' ? [] : metadataLengthsKey.split(',').map(Number), feeSpeed)
        .then((q) => { if (!cancelled) setTxFee(q.fee); })
        .catch(() => { /* shown as unavailable */ });
    }
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, nameValid, metadataLengthsKey, network, signer, kind, parentId, feeSpeed]);

  const rentalFee: bigint | null = fees === 'loading' || fees === null
    ? null
    : kind === 'root' ? fees.rootFeePerBlock * durationBlocks : fees.childFee;
  const total = rentalFee !== null && txFee !== null ? rentalFee + txFee : null;
  // For a multisig account the account itself pays the rental; the fee (and hash lock) come from this wallet.
  const balanceShort = signer
    ? rentalFee !== null && xymBalance !== null && xymBalance < rentalFee
    : total !== null && xymBalance !== null && xymBalance < total;

  const xym = (amount: bigint) => `${formatAtomic(amount, CURRENCY_DIVISIBILITY)} ${CURRENCY_SYMBOL}`;
  const costText = (value: bigint | null) =>
    fees === 'loading' ? t('namespace.cost_loading') : value === null ? t('namespace.cost_unavailable') : xym(value);
  const rentalText = kind === 'root' && !daysValid ? '-' : costText(rentalFee);
  const totalText = kind === 'root' && !daysValid ? '-' : costText(total);

  // --- registering ------------------------------------------------------------------------
  const onPassed = async (password: string) => {
    setRegistering(true);
    try {
      const wallet = await WalletsHelper.getActive();
      if (!wallet) return;
      const privateKey = wallet.sss && signer ? '' : await WalletsHelper.decryptKey(wallet.id, password);
      if (privateKey == null) {
        setErrorMessage(t('wallet.invalid_key'));
        return;
      }
      if (signer) {
        const sentAgg = await sendAggregate({
          privateKey, keyless: wallet.sss ? { kind: 'sss' } : undefined, publicKey: wallet.publicKey, address: wallet.address,
          items: multisigItems(), feeSpeed,
        });
        showTxNotice({ lines: t('namespace.done_message', { returnObjects: true }) as string[], explorerUrl: explorerTxUrl(sentAgg.hash), explorerLabel: t('namespace.view_explorer') });
        onSent();
        return;
      }
      const registered = await registerNamespace({
        privateKey,
        publicKey: wallet.publicKey,
        address: wallet.address,
        name,
        parentId: kind === 'child' ? parentId : undefined,
        durationBlocks: kind === 'root' ? durationBlocks : undefined,
        metadata: draftsToItems(metadataDrafts),
        feeSpeed,
      });
      showTxNotice({ lines: t('namespace.done_message', { returnObjects: true }) as string[], explorerUrl: explorerTxUrl(registered.hash), explorerLabel: t('namespace.view_explorer') });
      onSent();
    } catch (error) {
      setSendError(classifyError(error));
    } finally {
      setRegistering(false);
    }
  };

  const onBack = () => {
    if (step === 'confirm') setStep('form');
    else if (embedded) onShowList?.();
    else navigate('/namespace');
  };

  // A screen fills the window; the embedded form grows to fill what is left under the tabs.
  const rootSx: SxProps<Theme> = embedded
    ? { flexGrow: 1, display: 'flex', flexDirection: 'column' }
    : { minHeight: '100vh', display: 'flex', flexDirection: 'column' };

  const errorTitle = sendError ? (sendError.kind === 'prohibited' ? t('cosign_account.prohibited_title') : t(`namespace.error_${sendError.kind}_title`)) : '';
  const errorTexts = sendError
    ? (sendError.kind === 'prohibited' ? [t('cosign_account.self_is_multisig')] : t(`namespace.error_${sendError.kind}_message`, { returnObjects: true, detail: sendError.detail }) as string[])
    : [];

  // ============================ confirm ============================
  if (step === 'confirm') {
    // 内容（左）と費用・確定ボタン（右）に分ける。広い画面では2列、狭い画面では縦に積む。
    const detailRows: { label: string; value: string; wide?: boolean }[] = [
      { label: t('send.network'), value: `Symbol ${netCfg.label}` },
      { label: t('namespace.type_label'), value: kind === 'root' ? t('namespace.type_root') : t('namespace.type_child') },
      ...(kind === 'root' ? [{ label: t('namespace.duration_label'), value: t('namespace.days_value', { days: daysNumber }) }] : []),
      ...(signer ? [{ label: t('cosign_account.label'), value: signer.address, wide: true }] : []),
      ...(activeDrafts(metadataDrafts).length > 0
        ? [{ label: t('metadata.optional_title'), value: activeDrafts(metadataDrafts).map((d) => `${d.key.trim()}: ${d.value}`).join('\n'), wide: true }]
        : []),
    ];
    const costLines: { label: string; value: string; total?: boolean }[] = [
      { label: t('namespace.rental_fee'), value: rentalText },
      { label: t('namespace.tx_fee'), value: txFee === null ? t('namespace.cost_unavailable') : xym(txFee) },
      { label: t('namespace.total'), value: totalText, total: true },
    ];
    const cardSx = { bgcolor: (th: Theme) => th.irome.cardBg, border: 1, borderColor: 'divider', borderRadius: cardRadius, boxSizing: 'border-box' } as const;
    return (
      <Box sx={rootSx}>
        <BackButton onBack={onBack} back="/namespace/register" />
        <Box sx={{ flexGrow: 1, width: '100%', px: { xs: 2, md: 4 }, py: 3, boxSizing: 'border-box', textAlign: 'left' }}>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 3fr) minmax(0, 2fr)' }, gap: { xs: 2, md: 3 }, alignItems: 'start' }}>
            {/* 左: 登録する内容 */}
            <Box sx={{ ...cardSx, px: { xs: 2.5, md: 4 }, py: { xs: 2.5, md: 3.5 } }}>
              <Typography sx={{ color: 'primary.main', fontSize: '0.85rem', mb: 0.5 }}>{t('namespace.full_name')}</Typography>
              <Typography sx={{ fontSize: { xs: '1.6rem', md: '2rem' }, fontWeight: 'bold', lineHeight: 1.3, wordBreak: 'break-all', mb: 2.5 }}>{fullName}</Typography>
              <Divider />
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))' }, columnGap: 4, rowGap: 2.5, mt: 2.5 }}>
                {detailRows.map((row) => (
                  <Box key={row.label} sx={{ gridColumn: row.wide ? { sm: '1 / -1' } : undefined, minWidth: 0 }}>
                    <Typography sx={{ color: 'primary.main', fontSize: '0.85rem', mb: 0.5 }}>{row.label}</Typography>
                    <Typography sx={{ lineHeight: 1.5, wordBreak: 'break-all', whiteSpace: 'pre-wrap' }}>{row.value}</Typography>
                  </Box>
                ))}
              </Box>
            </Box>

            {/* 右: 費用と確定ボタン */}
            <Box sx={{ ...cardSx, px: { xs: 2.5, md: 3.5 }, py: { xs: 2.5, md: 3.5 }, position: { md: 'sticky' }, top: { md: 16 } }}>
              <Typography sx={{ fontWeight: 'bold', mb: 1.5 }}>{t('namespace.cost_title')}</Typography>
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
                <Typography variant="body2" sx={{ color: 'text.secondary' }}>{registering ? t('namespace.registering') : t('namespace.confirm_ready')}</Typography>
                <Button
                  variant="contained"
                  color="primary"
                  size="large"
                  disabled={registering}
                  onClick={() => setShowPasswordDialog(true)}
                  startIcon={<LockOutlinedIcon />}
                  sx={{ py: 1.25, px: 4, minWidth: 240, maxWidth: '100%' }}
                >
                  {t('namespace.confirm_password')}
                </Button>
              </Box>
            </Box>
          </Box>
        </Box>

        <MessageDialog
          open={showCaution}
          title={t('namespace.confirm_title')}
          texts={t('namespace.confirm_dialog_message', { returnObjects: true }) as string[]}
          onClose={() => setShowCaution(false)}
        />

        <PasswordDialog open={showPasswordDialog} mode="check" popup onClose={() => setShowPasswordDialog(false)} onPass={onPassed} />
        <ErrorSnackbar message={errorMessage} onClose={() => setErrorMessage('')} />
        <MessageDialog open={sendError != null} title={errorTitle} texts={errorTexts} onClose={() => setSendError(null)} />
      </Box>
    );
  }

  // ============================ form ============================
  const costRows = [
    { label: t('namespace.rental_fee'), value: rentalText },
    { label: t('namespace.tx_fee'), value: txFee === null ? t('namespace.cost_loading') : xym(txFee) },
    { label: t('namespace.total'), value: totalText, bold: true },
  ];
  return (
    <Box sx={rootSx}>
      {!embedded && <BackButton onBack={onBack} back="/namespace" />}
      <Box sx={{ flexGrow: 1, width: '100%', px: { xs: 2, md: 4 }, py: 2, boxSizing: 'border-box', textAlign: 'left' }}>
        <CosignAccountPicker accounts={accounts} lockText={aggQuote ? xym(aggQuote.lockAmount) : null} />

        {/* wide screens: the inputs on the left, the fee box and the confirm button below it on the right; narrow screens: one column in the same order */}
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 1fr) minmax(0, 1fr)' }, columnGap: 4, rowGap: 0, alignItems: 'start' }}>
        <Box sx={{ minWidth: 0 }}>
        {fixedKind === undefined && (
          <>
            <Typography sx={{ fontWeight: 'bold', mb: 0.5 }}>{t('namespace.type_label')}</Typography>
            <OptionSelect
              exclusive
              fullWidth
              color="primary"
              value={kind}
              onChange={(_, v: Kind | null) => { if (v) setKind(v); }}
              sx={{ mb: 2 }}
            >
              <OptionItem value="root">{t('namespace.type_root')}</OptionItem>
              <OptionItem value="child">{t('namespace.type_child')}</OptionItem>
            </OptionSelect>
          </>
        )}

        {kind === 'child' && (parents.length === 0 ? (
          <Alert severity="warning" sx={{ mb: 2 }}>{t('namespace.no_parent')}</Alert>
        ) : (
          <TextField
            select
            label={t('namespace.parent_label')}
            value={parentId}
            onChange={(e) => setParentId(e.target.value)}
            fullWidth
            sx={{ mb: 2 }}
          >
            {parents.map((p) => <MenuItem key={p.id} value={p.id}>{p.name}</MenuItem>)}
          </TextField>
        ))}

        <TextField
          label={<LabelWithHint label={t('namespace.name_label')} hint={t('namespace.caution_taken')} />}
          placeholder={t('namespace.name_placeholder')}
          value={name}
          onChange={(e) => setName(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, MAX_NAMESPACE_NAME_LENGTH))}
          error={nameError !== ''}
          helperText={nameError || t('namespace.name_hint')}
          fullWidth
          slotProps={{ htmlInput: { autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false } }}
          sx={{ mb: 2 }}
        />
        {name !== '' && nameValid && (
          <Typography variant="body2" sx={{ mb: 2, wordBreak: 'break-all' }}>
            {t('namespace.full_name')}: <b>{fullName}</b>
          </Typography>
        )}

        {kind === 'root' && (
          // the rental period in days on the left, the same period in blocks (worked out as it is typed) on the right
          <Box sx={{ display: 'grid', maxWidth: 508, gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))' }, columnGap: 2, rowGap: 2, alignItems: 'start', mb: 2 }}>
            <TextField
              label={t('namespace.days_label')}
              value={daysText}
              onChange={(e) => setDaysText(e.target.value.replace(/[^0-9]/g, ''))}
              error={daysError !== ''}
              helperText={daysError || t('namespace.days_hint', { min: MIN_NAMESPACE_DAYS, max: MAX_NAMESPACE_DAYS })}
              fullWidth
              slotProps={{ htmlInput: { inputMode: 'numeric' } }}
            />
            <TextField
              label={t('namespace.blocks_label')}
              value={/^\d+$/.test(daysText) ? t('namespace.blocks_value', { blocks: (Number(daysText) * BLOCKS_PER_DAY).toLocaleString() }) : '-'}
              fullWidth
              slotProps={{ input: { readOnly: true } }}
            />
          </Box>
        )}

        <MetadataEntriesEditor drafts={metadataDrafts} onChange={setMetadataDrafts} />
        </Box>

        <Box sx={{ minWidth: 0, mt: { xs: 3, md: 0 }, position: { md: 'sticky' }, top: { md: 16 } }}>
        <Box sx={fieldBoxSx}>
          <Typography sx={{ fontWeight: 'bold', mb: 1 }}>{t('namespace.cost_title')}</Typography>
          <FeeSpeedSelect value={feeSpeed} onChange={setFeeSpeed} label={t('namespace.tx_fee')} />
          {costRows.map((r) => (
            <Typography key={r.label} variant="body2" sx={{ py: 0.25, fontWeight: r.bold ? 'bold' : 'normal', wordBreak: 'break-all' }}>{r.label}: {r.value}</Typography>
          ))}
          <Typography variant="caption" sx={{ display: 'block', color: 'text.secondary', mt: 1 }}>{t('namespace.cost_hint')}</Typography>
          {balanceShort && <Alert severity="warning" sx={{ mt: 1.5 }}>{t('namespace.xym_short_warning')}</Alert>}
        </Box>
          <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 2 }}>
            <Button variant="contained" color="primary" size="large" disabled={!canContinue} onClick={() => { setStep('confirm'); setShowCaution(true); }} sx={{ py: 1.5, minWidth: 220 }}>
              {t('namespace.go_confirm')}
            </Button>
          </Box>
        </Box>
        </Box>
      </Box>
    </Box>
  );
}

export default withFormReset<NamespaceRegisterProps>(NamespaceRegister);
