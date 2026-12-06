import { useLiveRefresh } from '../../hooks/useLiveRefresh';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Box, Button, Card, CardActionArea, Chip, CircularProgress, Dialog, DialogTitle, IconButton, Link, MenuItem, Typography } from '@mui/material';
import TextField from '../../components/TextField';
import OptionSelect, { OptionItem } from '../../components/OptionSelect';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import type { SxProps, Theme } from '@mui/material/styles';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import BackButton from '../../components/BackButton';
import TabCard from '../../components/TabCard';
import CloseIcon from '@mui/icons-material/Close';
import { SocialDirectoryView } from '../../components/SocialDirectory';
import { LabelWithHint } from '../../components/HintIcon';
import SocialMetadataEditor from '../social/SocialMetadataEditor';
import { useSssProfile } from '../../hooks/useWatchOnly';
import ErrorSnackbar from '../../components/ErrorSnackbar';
import MessageDialog from '../../components/MessageDialog';
import PasswordDialog from '../../components/PasswordDialog';
import { useAddressBook } from '../../hooks/useAddressBook';
import CosignAccountPicker from '../../components/CosignAccountPicker';
import { useCosignAccounts } from '../../hooks/useCosignAccounts';
import { quoteAggregate, sendAggregate } from '../../lib/symbol/aggregateApi';
import type { FeeSpeed } from '../../lib/symbol/feeSpeed';
import FeeSpeedSelect from '../../components/FeeSpeedSelect';
import { WalletsHelper } from '../../lib/storage';
import type { Wallet } from '../../lib/storage';
import {
  SymbolSendError, explorerAccountUrl, explorerTxUrl, fetchBalances, fetchMetadataEntries, fetchMetadataValue, fetchOwnedMosaics, fetchOwnedNamespaces,
  quoteMetadataFee, setMetadata,
} from '../../lib/symbol/api';
import type { MetadataEntry, MetadataTargetRef, OwnedMosaic, OwnedNamespace } from '../../lib/symbol/api';
import { formatAtomic } from '../../lib/symbol/amount';
import { CURRENCY_DIVISIBILITY, CURRENCY_SYMBOL } from '../../lib/symbol/constants';
import { normalizeAddress } from '../../lib/symbol/crypto';
import { MAX_METADATA_VALUE_BYTES, encodeValue, keyToHex, parseMetadataKey } from '../../lib/symbol/metadata';
import type { MetadataTargetType } from '../../lib/symbol/metadata';
import { getNetworkConfig } from '../../lib/symbol/network';
import type { AggregateSigner } from '../../lib/symbol/aggregate';
import {
  fetchMetadataFromOthers, groupBySource, quoteMetadataForOther, resolveMetadataOwnerInput, setMetadataForOther,
} from '../../lib/symbol/metadataOther';
import type { MetadataOtherQuote, OtherMetadataResult } from '../../lib/symbol/metadataOther';
import type { MetadataTarget } from '../../lib/symbol/tx';
import { useAppStore } from '../../store/appStore';
import { showTxNotice } from '../../store/txNoticeStore';
import { fieldBoxSx } from '../../components/fieldBox';
import ConfirmLayout from '../../components/ConfirmLayout';
import RecipientInfoPanel from '../../components/RecipientInfoPanel';
import type { ConfirmRow } from '../../components/ConfirmLayout';
import { clampToBytes } from '../../lib/textBytes';

// フォームの各欄の幅。広い画面では、行の半分の幅にそろえる（付ける相手・対象アカウントのアドレス・付ける対象・対象の選択、すべて同じ）。
const FIELD_COL = { width: '100%', minWidth: 0, maxWidth: { md: 'calc(50% - 12px)' } } as const;

const TYPES: MetadataTargetType[] = ['account', 'mosaic', 'namespace'];

// Maps the node's transaction-status codes (and local failures) to a message key + detail.
export function classifyError(error: unknown, forOther = false): { kind: string; detail: string } {
  const code = error instanceof SymbolSendError ? error.code : '';
  const detail = error instanceof Error ? error.message : String(error);
  if (code === 'Failure_Core_Insufficient_Balance') return { kind: 'insufficient_balance', detail };
  if (code === 'Failure_Core_Future_Deadline' || code === 'Failure_Core_Past_Deadline') return { kind: 'deadline', detail };
  if (code === 'Failure_Core_Wrong_Network') return { kind: 'wrong_network', detail };
  if (code === 'Failure_Mosaic_Expired' || code === 'Failure_Namespace_Expired') return { kind: 'expired', detail };
  if (forOther && code === 'Failure_Core_Missing_Required_Signature') return { kind: 'missing_signature', detail };
  if (code === 'Failure_Mosaic_Owner_Conflict' || code === 'Failure_Namespace_Owner_Conflict' || code === 'Failure_Core_Missing_Required_Signature') {
    return { kind: 'owner', detail };
  }
  return { kind: 'unknown', detail: code && code !== detail ? `${code}: ${detail}` : detail };
}

const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);

type Step = 'form' | 'confirm';

interface MetadataEditorProps {
  /** Shown inside another screen (a dialog) instead of as a screen of its own: no full-height layout. */
  embedded?: boolean;
  /** The target kind is fixed (its selector is hidden), e.g. the mosaic screen only sets mosaic metadata. */
  lockedType?: MetadataTargetType;
  initialTargetId?: string;
  /** Embedded only: dismisses the host (the dialog). */
  onClose?: () => void;
  /** The account that sets the metadata (and pays for it). Omitted = the active account. */
  account?: Wallet;
  /** Called after the metadata has been sent, so the host can reload what it shows. */
  onSent?: () => void;
}

// 「メタデータ」: attach key/value metadata to the wallet's own address, to a mosaic it created or to a
// namespace it registered. Used as the /metadata screen, and embedded in the mosaic screen's dialog.
export function MetadataEditor({ embedded = false, lockedType, initialTargetId, onClose, account, onSent }: MetadataEditorProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const network = useAppStore((s) => s.network);
  const netCfg = getNetworkConfig(network);

  // 画面として開いたときの上部タブ: 「メタデータの設定」と「ソーシャルメタデータ」。?tab=social で後者を直接開く。
  // SSS Extension のプロファイルは、メタデータを設定する画面（秘密鍵での署名）が使えないので、ソーシャルメタデータだけを出す。
  // ソーシャルメタデータの登録は、自分のアドレスへの1件だけなので、SSS Extension で署名できる（登録ボタンも出す）。
  const sssProfile = useSssProfile();
  const [searchParams, setSearchParams] = useSearchParams();
  const pageTab: 'metadata' | 'social' = sssProfile || searchParams.get('tab') === 'social' ? 'social' : 'metadata';
  const [registerOpen, setRegisterOpen] = useState(false);

  const [step, setStep] = useState<Step>('form');

  // The account that sets the metadata: this wallet's own, or a multisig account it cosigns for. The multisig account is then the
  // entry's source and the target's owner, and the aggregate is signed by this wallet (bonded when others must cosign).
  const accounts = useCosignAccounts(account);
  const msig = accounts.signer;

  // target
  const [type, setType] = useState<MetadataTargetType>(lockedType ?? 'account');
  const [targetId, setTargetId] = useState((initialTargetId ?? '').toUpperCase());
  const [address, setAddress] = useState(''); // the wallet's own address (the source of the entries)
  // Whose address / mosaic / namespace gets the metadata: the wallet's own, or another account's (needs its co-signature).
  const [ownerMode, setOwnerMode] = useState<'self' | 'other'>('self');
  const [otherInput, setOtherInput] = useState('');
  const [otherState, setOtherState] = useState<
    { status: 'idle' | 'loading' } | { status: 'ok'; owner: AggregateSigner; alias?: string } | { status: 'error'; error: string }
  >({ status: 'idle' });
  const { entries: contacts } = useAddressBook();
  const [mosaics, setMosaics] = useState<OwnedMosaic[]>([]);
  const [namespaces, setNamespaces] = useState<OwnedNamespace[]>([]);
  const [fetchingTargets, setFetchingTargets] = useState(true);

  // existing entries of the target
  const [entries, setEntries] = useState<MetadataEntry[] | 'loading' | 'failed'>('loading');
  const [reloadTick, setReloadTick] = useState(0);
  // 自分のアカウントの取引を受け取ったとき（LiveUpdates）に、付いているメタデータと残高を静かに読み直す。
  const [liveRev, setLiveRev] = useState(0);
  useLiveRefresh(() => setLiveRev((n) => n + 1));
  // 同じ対象を読み直すときは「読み込み中」に戻さない（入力欄の下の表示がちらつかない）。
  const lastEntriesKey = useRef('');
  const lastOthersKey = useRef('');
  // entries other accounts have attached to the same target (read-only)
  const [others, setOthers] = useState<OtherMetadataResult | 'loading' | 'failed'>('loading');

  // form
  const [keyText, setKeyText] = useState('');
  const [valueText, setValueText] = useState('');

  // cost / balance
  const [txFee, setTxFee] = useState<bigint | null>(null);
  const [feeSpeed, setFeeSpeed] = useState<FeeSpeed>(() => useAppStore.getState().defaultFeeSpeed);
  const [otherQuote, setOtherQuote] = useState<MetadataOtherQuote | null>(null);
  const [xymBalance, setXymBalance] = useState<bigint | null>(null);

  // confirm / done
  const [showCaution, setShowCaution] = useState(false);
  const [showPasswordDialog, setShowPasswordDialog] = useState(false);
  const [sending, setSending] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [sendError, setSendError] = useState<{ kind: string; detail: string } | null>(null);

  // The wallet's address and its XYM balance (it pays the fee, and the hash lock for another account's metadata).
  useEffect(() => {
    let cancelled = false;
    if (liveRev === 0) setXymBalance(null);
    (async () => {
      const wallet = account ?? await WalletsHelper.getActive();
      if (!wallet || cancelled) return;
      setAddress(wallet.address);
      const balances = await fetchBalances(wallet.address).catch(() => null);
      if (cancelled || !balances) return;
      const xymBalanceEntry = balances.find((b) => b.id === getNetworkConfig(network).currencyMosaicId);
      setXymBalance(xymBalanceEntry?.amount ?? 0n);
    })();
    return () => { cancelled = true; };
  }, [network, account, liveRev]);

  // Another account typed in: an address, a namespace alias or a public key, resolved to the account that must co-sign.
  useEffect(() => {
    if (ownerMode !== 'other') return undefined;
    const raw = otherInput.trim();
    if (raw === '' || address === '') {
      setOtherState({ status: 'idle' });
      return undefined;
    }
    let cancelled = false;
    setOtherState({ status: 'loading' });
    const timer = setTimeout(() => {
      resolveMetadataOwnerInput(raw, address).then((res) => {
        if (cancelled) return;
        setOtherState(res.ok ? { status: 'ok', owner: res.owner, alias: res.alias } : { status: 'error', error: res.error });
      });
    }, 400);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [ownerMode, otherInput, address, network]);

  const other: AggregateSigner | null = ownerMode === 'other' && otherState.status === 'ok' ? otherState.owner : null;
  // The account the metadata is attached to (the owner of the mosaic / namespace).
  const ownerAddress = ownerMode === 'other' ? (other?.address ?? '') : (msig?.address ?? address);
  const msigActive = ownerMode === 'self' && msig !== undefined;

  // The mosaics / namespaces that account owns (the possible targets).
  useEffect(() => {
    let cancelled = false;
    setMosaics([]);
    setNamespaces([]);
    if (ownerAddress === '') {
      setFetchingTargets(false);
      return undefined;
    }
    setFetchingTargets(true);
    (async () => {
      try {
        const [ownedMosaics, ownedNamespaces] = await Promise.all([
          fetchOwnedMosaics(ownerAddress).catch(() => [] as OwnedMosaic[]),
          fetchOwnedNamespaces(ownerAddress).catch(() => [] as OwnedNamespace[]),
        ]);
        if (cancelled) return;
        setMosaics(ownedMosaics);
        setNamespaces(ownedNamespaces);
      } finally {
        if (!cancelled) setFetchingTargets(false);
      }
    })();
    return () => { cancelled = true; };
  }, [ownerAddress, network]);
  const loadingTargets = fetchingTargets || (ownerAddress === '' && (ownerMode === 'self' || otherState.status === 'loading'));

  // Expired namespaces cannot take metadata.
  const usableNamespaces = useMemo(() => namespaces.filter((n) => !n.expired), [namespaces]);

  // Keep the selected id valid for the selected type (the id from the link is kept when it exists).
  useEffect(() => {
    if (type === 'mosaic') setTargetId((cur) => (mosaics.some((m) => m.id === cur) ? cur : (mosaics[0]?.id ?? '')));
    else if (type === 'namespace') setTargetId((cur) => (usableNamespaces.some((n) => n.id === cur) ? cur : (usableNamespaces[0]?.id ?? '')));
    else setTargetId('');
  }, [type, mosaics, usableNamespaces]);

  const target: MetadataTargetRef | null = useMemo(() => {
    if (ownerAddress === '') return null;
    // For another account's target only the entries this wallet set (as the source) are read and replaced.
    const sourceAddress = ownerMode === 'other' ? address : undefined;
    if (type === 'account') return { type, address: ownerAddress, sourceAddress };
    return targetId === '' ? null : { type, address: ownerAddress, sourceAddress, targetId };
  }, [type, ownerAddress, ownerMode, address, targetId]);

  // Entries already set on the selected target.
  useEffect(() => {
    if (target === null) {
      setEntries([]);
      return undefined;
    }
    let cancelled = false;
    const targetKey = JSON.stringify(target);
    const quiet = lastEntriesKey.current === targetKey;
    lastEntriesKey.current = targetKey;
    if (!quiet) setEntries('loading');
    fetchMetadataEntries(target)
      .then((list) => { if (!cancelled) setEntries(list); })
      .catch(() => { if (!cancelled && !quiet) setEntries('failed'); });
    return () => { cancelled = true; };
  }, [target, network, reloadTick, liveRev]);

  // Entries attached by accounts other than this wallet (the wallet's own ones are listed above). Display only.
  useEffect(() => {
    if (target === null || address === '') {
      setOthers({ entries: [], truncated: false });
      return undefined;
    }
    let cancelled = false;
    const targetKey = JSON.stringify([target, address]);
    const quiet = lastOthersKey.current === targetKey;
    lastOthersKey.current = targetKey;
    if (!quiet) setOthers('loading');
    fetchMetadataFromOthers(target, [msigActive ? ownerAddress : address])
      .then((res) => { if (!cancelled) setOthers(res); })
      .catch(() => { if (!cancelled && !quiet) setOthers('failed'); });
    return () => { cancelled = true; };
  }, [target, address, msigActive, ownerAddress, network, reloadTick, liveRev]);
  const othersGroups = useMemo(() => (typeof others === 'string' ? [] : groupBySource(others.entries)), [others]);
  // A source that is in the address book is shown by its name (and flagged when it is on the trust / block list).
  const contactOf = (source: string) => contacts.find((c) => c.chain === 'symbol' && c.network === network && normalizeAddress(c.address) === source);

  // --- validation -------------------------------------------------------------------------
  const key = parseMetadataKey(keyText);
  const keyHex = key === null ? null : keyToHex(key);
  const valueBytes = encodeValue(valueText);
  const valueTooLong = valueBytes.length > MAX_METADATA_VALUE_BYTES;
  const existing = keyHex !== null && typeof entries !== 'string' ? entries.find((e) => e.key === keyHex) : undefined;
  const unchanged = existing !== undefined && sameBytes(existing.value, valueBytes);
  const valueError = valueTooLong ? t('metadata.draft_error_value_too_long') : unchanged ? t('metadata.unchanged') : '';
  const canContinue = target !== null && key !== null && valueText !== '' && !valueTooLong && !unchanged && (ownerMode === 'self' || other !== null);

  // Transaction fee depends on the value's size (the larger of the old and the new one). For another account's
  // metadata the aggregate is bonded: room for the owner's cosignatures, plus a hash lock deposit.
  const valueLength = valueBytes.length;
  const existingLength = existing?.value.length ?? 0;
  useEffect(() => {
    let cancelled = false;
    setTxFee(null);
    setOtherQuote(null);
    const length = Math.max(valueLength, existingLength);
    if (msigActive && msig) {
      // A multisig account's own target: the entry travels inside an aggregate signed by this wallet.
      const zeros = new Uint8Array(length);
      const metaTarget: MetadataTarget = type === 'account' ? { type: 'account' }
        : type === 'mosaic' ? { type: 'mosaic', mosaicId: '0'.repeat(16) } : { type: 'namespace', namespaceId: '0'.repeat(16) };
      WalletsHelper.getActive().then((w) => {
        const wal = account ?? w;
        return wal ? quoteAggregate(wal.publicKey, wal.address, [{ uid: 'meta', kind: 'metadata', signer: msig, target: metaTarget, key: 0n, oldValue: new Uint8Array(0), newValue: zeros }]) : null;
      }).then((q) => {
        if (cancelled || !q) return;
        const quote = q.fees[feeSpeed];
        setOtherQuote({ fee: quote.fee, lockFee: q.lockFees[feeSpeed], lockAmount: q.lockAmount, bonded: q.bonded, multiplier: quote.multiplier });
        setTxFee(quote.fee);
      }).catch(() => { /* shown as unavailable */ });
    } else if (ownerMode === 'other') {
      if (other === null) return undefined;
      quoteMetadataForOther(type, [length], other, feeSpeed)
        .then((q) => { if (!cancelled) { setOtherQuote(q); setTxFee(q.fee); } })
        .catch(() => { /* shown as unavailable */ });
    } else {
      quoteMetadataFee(type, [length], feeSpeed)
        .then((q) => { if (!cancelled) setTxFee(q.fee); })
        .catch(() => { /* shown as unavailable */ });
    }
    return () => { cancelled = true; };
  }, [type, valueLength, existingLength, network, ownerMode, other, msig, msigActive, feeSpeed]);

  // The hash lock deposit and its fee are paid from the wallet too, on top of the aggregate's fee.
  const lockTotal = otherQuote === null ? 0n : otherQuote.lockAmount + otherQuote.lockFee;
  const balanceShort = txFee !== null && xymBalance !== null && xymBalance < txFee + lockTotal;
  const xym = (amount: bigint) => `${formatAtomic(amount, CURRENCY_DIVISIBILITY)} ${CURRENCY_SYMBOL}`;
  const feeText = txFee === null ? t('metadata.cost_unavailable') : xym(txFee);

  const targetName = type === 'account'
    ? ownerAddress
    : type === 'mosaic'
      ? (mosaics.find((m) => m.id === targetId)?.symbol ?? targetId)
      : (usableNamespaces.find((n) => n.id === targetId)?.name ?? targetId);

  // --- sending ----------------------------------------------------------------------------
  const onPassed = async (password: string) => {
    if (target === null || key === null) return;
    setSending(true);
    try {
      const wallet = account ?? await WalletsHelper.getActive();
      if (!wallet) return;
      const privateKey = wallet.sss && msigActive ? '' : await WalletsHelper.decryptKey(wallet.id, password);
      if (privateKey == null) {
        setErrorMessage(t('wallet.invalid_key'));
        return;
      }
      const metadataTarget: MetadataTarget = type === 'account'
        ? { type: 'account' }
        : type === 'mosaic' ? { type: 'mosaic', mosaicId: targetId } : { type: 'namespace', namespaceId: targetId };
      if (msigActive && msig) {
        // A multisig account's own target: the account itself is the source, so its signature is collected through the aggregate.
        const oldValue = await fetchMetadataValue(target, key);
        const sentAgg = await sendAggregate({
          privateKey,
          keyless: wallet.sss ? { kind: 'sss' } : undefined,
          publicKey: wallet.publicKey,
          address: wallet.address,
          items: [{ uid: 'meta', kind: 'metadata', signer: msig, target: metadataTarget, key, oldValue, newValue: valueBytes }],
          feeSpeed,
        });
        notifyDone(sentAgg.hash, sentAgg.bonded);
        onAnother();
        onSent?.();
        return;
      }
      if (ownerMode === 'other') {
        if (wallet.sss) {
          // 他のアカウントのメタデータは、ロックと連署の複数の署名が要る。SSS Extension はまだ未対応。
          setErrorMessage(t('sss.unsupported_other'));
          return;
        }
        // Another account's target: a bonded aggregate (hash lock first); the owner co-signs it afterwards.
        if (other === null) return;
        const sent = await setMetadataForOther({
          privateKey,
          publicKey: wallet.publicKey,
          address: wallet.address,
          owner: other,
          target: metadataTarget,
          items: [{ key, value: valueBytes }],
          feeSpeed,
        });
        notifyDone(sent.hash, sent.bonded);
        onAnother();
        onSent?.();
        return;
      }
      const sent = await setMetadata({
        privateKey,
        publicKey: wallet.publicKey,
        address: wallet.address,
        target: metadataTarget,
        items: [{ key, value: valueBytes }],
        feeSpeed,
      });
      notifyDone(sent.hash, false);
      onAnother();
      onSent?.();
    } catch (error) {
      setSendError(classifyError(error, ownerMode === 'other'));
    } finally {
      setSending(false);
    }
  };

  const onBack = () => {
    if (step === 'confirm') setStep('form');
    else if (embedded) onClose?.();
    else navigate(-1);
  };

  // A screen fills the window; the embedded editor only takes the height of its content.
  const rootSx: SxProps<Theme> = embedded
    ? { display: 'flex', flexDirection: 'column' }
    : { minHeight: '100vh', display: 'flex', flexDirection: 'column' };

  // 送信の結果は完了画面ではなくトーストで知らせ、入力は空に戻す（onAnother）。
  function notifyDone(hash: string, bonded: boolean) {
    const lines = t(bonded ? 'metadata.done_bonded_message' : 'metadata.done_message', { returnObjects: true }) as string[];
    showTxNotice({
      lines: bonded ? [...lines, t('metadata.done_bonded_hint')] : lines,
      explorerUrl: explorerTxUrl(hash),
      explorerLabel: t('metadata.view_explorer'),
    });
  }

  const onAnother = () => {
    setKeyText('');
    setValueText('');
    setReloadTick((n) => n + 1);
    setStep('form');
  };

  const errorTitle = sendError ? t(`metadata.error_${sendError.kind}_title`) : '';
  const errorTexts = sendError
    ? (t(`metadata.error_${sendError.kind}_message`, { returnObjects: true, detail: sendError.detail }) as string[])
    : [];

  // ============================ confirm ============================
  if (step === 'confirm') {
    const rows: ConfirmRow[] = [
      { label: t('metadata.target_label'), value: `${t(`metadata.type_${type}`)}\n${targetName}`, big: true },
      ...(msigActive && msig ? [{ label: t('cosign_account.label'), value: msig.address }] : []),
      ...(ownerMode === 'other' && other !== null ? [{
        label: t('metadata.owner_row'),
        value: `${other.address}${otherState.status === 'ok' && otherState.alias ? `\n@${otherState.alias}` : ''}`,
      }] : []),
      { label: t('send.network'), value: `${netCfg.key === 'mijin' ? '' : 'Symbol '}${netCfg.label}` },
      { label: t('metadata.key_label'), value: keyHex !== null && keyText.trim() !== keyHex ? `${keyText.trim()}\n(${keyHex})` : (keyHex ?? '') },
      { label: t('metadata.value_label'), value: valueText },
      ...(existing !== undefined ? [{ label: t('metadata.overwrite_label'), value: existing.valueText ?? existing.valueHex }] : []),
      { label: t('metadata.tx_fee'), value: feeText, cost: true },
      ...(otherQuote !== null && otherQuote.bonded ? [
        { label: t('metadata.lock_amount'), value: t('metadata.lock_amount_hint', { amount: xym(otherQuote.lockAmount) }), cost: true },
        { label: t('metadata.lock_fee'), value: xym(otherQuote.lockFee), cost: true },
        { label: t('metadata.cosign_row'), value: t('metadata.cosign_row_value') },
      ] : []),
    ];
    return (
      <Box sx={rootSx}>
        <BackButton onBack={onBack} back="/metadata" />
        <ConfirmLayout
          rows={rows}
          costTitle={t('common.fee')}
          below={ownerMode === 'other' && other !== null ? <RecipientInfoPanel address={other.address} title={t('common.address_info_title')} /> : undefined}
          footer={(
            <>
              <Typography>{sending ? t('metadata.sending') : t(otherQuote?.bonded ? 'metadata.confirm_ready_other' : 'metadata.confirm_ready')}</Typography>
              <Button
                variant="contained"
                color="primary"
                size="large"
                fullWidth
                disabled={sending}
                onClick={() => setShowPasswordDialog(true)}
                startIcon={<LockOutlinedIcon />}
                sx={{ py: 1.5 }}
              >
                {t(otherQuote?.bonded ? 'metadata.confirm_password_other' : 'metadata.confirm_password')}
              </Button>

            </>
          )}
        />

        <MessageDialog
          open={showCaution}
          title={t('metadata.confirm_title')}
          texts={t(otherQuote?.bonded ? 'metadata.confirm_dialog_message_other' : 'metadata.confirm_dialog_message', { returnObjects: true }) as string[]}
          onClose={() => setShowCaution(false)}
        />

        <PasswordDialog open={showPasswordDialog} mode="check" popup profileKey={account?.profileKey} onClose={() => setShowPasswordDialog(false)} onPass={onPassed} />
        <ErrorSnackbar message={errorMessage} onClose={() => setErrorMessage('')} />
        <MessageDialog open={sendError != null} title={errorTitle} texts={errorTexts} onClose={() => setSendError(null)} />
      </Box>
    );
  }

  // ============================ form ============================
  // 2 列のときは列の幅いっぱい、1 列のとき（ポップアップの中）は行の半分の幅にそろえる。
  const fieldCol = embedded ? FIELD_COL : { width: '100%', minWidth: 0 };
  const noTarget = !loadingTargets && (ownerMode === 'self' || other !== null) && ((type === 'mosaic' && mosaics.length === 0) || (type === 'namespace' && usableNamespaces.length === 0));
  const formBody = (
    <Box sx={embedded ? rootSx : { display: 'flex', flexDirection: 'column' }}>
      <Box sx={{ flexGrow: 1, width: '100%', px: { xs: 2, md: 4 }, py: 2, boxSizing: 'border-box', textAlign: 'left' }}>
        {ownerMode === 'self' && <CosignAccountPicker accounts={accounts} onPick={() => setTargetId('')} lockText={otherQuote && otherQuote.bonded ? xym(otherQuote.lockAmount) : null} />}

        {/* 画面として開いたときは 2 列: 左に「付ける相手・対象・今のメタデータ」、右に「メタデータを設定」。狭い画面とポップアップの中では 1 列のまま。 */}
        <Box sx={embedded ? undefined : { display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))' }, columnGap: 6, alignItems: 'start' }}>
        <Box sx={{ minWidth: 0 }}>

        {/* 付ける相手: 自分/他のアカウントの選択。「他のアカウント」のときは、その下に対象アカウントの入力を縦に並べる。
            どの欄も同じ幅（広い画面では半分）にそろえる（FIELD_COL）。 */}
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, mb: 2 }}>
          <Box sx={fieldCol}>
            <Typography component="div" sx={{ fontWeight: 'bold', mb: 0.5 }}><LabelWithHint label={t('metadata.who_label')} hint={t(ownerMode === 'other' ? 'metadata.caution_other' : 'metadata.caution_owner')} /></Typography>
            <OptionSelect
              exclusive
              fullWidth
              color="primary"
              value={ownerMode}
              onChange={(_, v: 'self' | 'other' | null) => { if (v) setOwnerMode(v); }}
            >
              <OptionItem value="self">{t('metadata.owner_self')}</OptionItem>
              <OptionItem value="other">{t('metadata.owner_other')}</OptionItem>
            </OptionSelect>
          </Box>
          {ownerMode === 'other' && (
            <Box sx={fieldCol}>
            <Typography sx={{ fontWeight: 'bold', mb: 0.5 }}>{t('metadata.other_address_label')}</Typography>
            <TextField
              slotProps={{ htmlInput: { 'aria-label': t('metadata.other_address_label'), autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false } }}
              value={otherInput}
              onChange={(e) => setOtherInput(e.target.value)}
              error={otherState.status === 'error'}
              helperText={
                otherState.status === 'error' ? t(`metadata.other_error_${otherState.error}`)
                  : otherState.status === 'loading' ? t('metadata.other_resolving')
                    : otherState.status === 'ok'
                      ? [
                        otherState.alias ? `@${otherState.alias}` : '',
                        otherState.owner.selfSufficient ? t('metadata.other_self_sufficient')
                          : t(otherState.owner.multisig ? 'metadata.other_ready_multisig' : 'metadata.other_ready', { count: otherState.owner.cosignatures }),
                      ].filter(Boolean).join(' / ')
                      : t('metadata.other_address_hint')
              }
              fullWidth
              sx={{ mb: 1.5 }}
            />
            {contacts.some((c) => c.chain === 'symbol' && c.network === network) && (
              <TextField
                select
                label={t('metadata.other_pick_contact')}
                value=""
                onChange={(e) => setOtherInput(e.target.value)}
                fullWidth
              >
                {contacts.filter((c) => c.chain === 'symbol' && c.network === network).map((c) => (
                  <MenuItem key={`${c.network}:${c.address}`} value={c.address}>{c.name}</MenuItem>
                ))}
              </TextField>
            )}
            {other !== null && (
              <Typography variant="body2" sx={{ mt: 1.5, wordBreak: 'break-all', fontFamily: 'monospace' }}>{other.address}</Typography>
            )}
            </Box>
          )}
        </Box>

        {/* 付ける対象: 種類の選択。選んだ種類の入力（モザイク／ネームスペースの選択、アカウントならそのアドレス）は、その下に出す。 */}
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, mb: 2 }}>
          {lockedType === undefined && (
            <Box sx={fieldCol}>
              <Typography sx={{ fontWeight: 'bold', mb: 0.5 }}>{t('metadata.target_label')}</Typography>
              <OptionSelect
                exclusive
                fullWidth
                color="primary"
                value={type}
                onChange={(_, v: MetadataTargetType | null) => { if (v) setType(v); }}
              >
                {TYPES.map((x) => <OptionItem key={x} value={x}>{t(`metadata.type_${x}`)}</OptionItem>)}
              </OptionSelect>
            </Box>
          )}
          <Box sx={fieldCol}>
            <Typography sx={{ fontWeight: 'bold', mb: 0.5 }}>{type === 'mosaic' ? t('metadata.mosaic_label') : type === 'namespace' ? t('metadata.namespace_label') : t('metadata.type_account')}</Typography>
            {loadingTargets && (
              <Box sx={{ display: 'flex', justifyContent: 'center', py: 2 }}><CircularProgress size={24} /></Box>
            )}
            {type === 'account' && (ownerMode === 'self' ? address : other?.address ?? '') !== '' && (
              <Typography variant="body2" sx={{ wordBreak: 'break-all', fontFamily: 'monospace', py: 1.5 }}>{ownerMode === 'self' ? address : other?.address}</Typography>
            )}
            {type === 'mosaic' && mosaics.length > 0 && (
              <TextField select slotProps={{ htmlInput: { 'aria-label': t('metadata.mosaic_label') } }} value={targetId} onChange={(e) => setTargetId(e.target.value)} fullWidth>
                {mosaics.map((m) => (
                  <MenuItem key={m.id} value={m.id}>{m.symbol === m.id ? m.id : `${m.symbol} (${m.id})`}</MenuItem>
                ))}
              </TextField>
            )}
            {type === 'namespace' && usableNamespaces.length > 0 && (
              <TextField select slotProps={{ htmlInput: { 'aria-label': t('metadata.namespace_label') } }} value={targetId} onChange={(e) => setTargetId(e.target.value)} fullWidth>
                {usableNamespaces.map((n) => <MenuItem key={n.id} value={n.id}>{n.name}</MenuItem>)}
              </TextField>
            )}
          </Box>
        </Box>
        {noTarget && (
          <Alert severity="warning" sx={{ mb: 2 }}>
            {type === 'mosaic' ? t(ownerMode === 'other' ? 'metadata.no_mosaic_other' : 'metadata.no_mosaic') : t(ownerMode === 'other' ? 'metadata.no_namespace_other' : 'metadata.no_namespace')}
          </Alert>
        )}

        {target !== null && (
          <>
            <Typography sx={{ fontWeight: 'bold', mt: 1, mb: 0.5 }}>{t(ownerMode === 'other' ? 'metadata.existing_title_other' : 'metadata.existing_title')}</Typography>
            {entries === 'loading' ? (
              <Box sx={{ display: 'flex', justifyContent: 'center', py: 1.5 }}><CircularProgress size={22} /></Box>
            ) : entries === 'failed' ? (
              <Typography variant="body2" sx={{ color: 'text.secondary', mb: 1.5 }}>{t('metadata.load_failed')}</Typography>
            ) : entries.length === 0 ? (
              <Typography variant="body2" sx={{ color: 'text.secondary', mb: 1.5 }}>{t('metadata.existing_empty')}</Typography>
            ) : (
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1, mb: 1.5 }}>
                {entries.map((e) => (
                  <Card key={e.key} variant="outlined">
                    <CardActionArea
                      disabled={e.valueText === null}
                      onClick={() => { setKeyText(e.key); setValueText(e.valueText ?? ''); }}
                      sx={{ px: 2, py: 1 }}
                    >
                      <Typography variant="caption" sx={{ display: 'block', color: 'text.secondary', fontFamily: 'monospace' }}>{e.key}</Typography>
                      <Typography sx={{ wordBreak: 'break-all', whiteSpace: 'pre-wrap' }}>{e.valueText ?? `0x${e.valueHex}`}</Typography>
                    </CardActionArea>
                  </Card>
                ))}
                <Typography variant="caption" sx={{ color: 'text.secondary' }}>{t(ownerMode === 'other' ? 'metadata.existing_hint_other' : 'metadata.existing_hint')}</Typography>
              </Box>
            )}
          </>
        )}

        {target !== null && (
          <>
            <Typography sx={{ fontWeight: 'bold', mt: 1, mb: 0.5 }}>{t('metadata.others_title')}</Typography>
            {others === 'loading' ? (
              <Box sx={{ display: 'flex', justifyContent: 'center', py: 1.5 }}><CircularProgress size={22} /></Box>
            ) : others === 'failed' ? (
              <Typography variant="body2" sx={{ color: 'text.secondary', mb: 1.5 }}>{t('metadata.others_load_failed')}</Typography>
            ) : othersGroups.length === 0 ? (
              <Typography variant="body2" sx={{ color: 'text.secondary', mb: 1.5 }}>{t('metadata.others_empty')}</Typography>
            ) : (
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5, mb: 1.5 }}>
                <Alert severity="warning">{t('metadata.others_caution')}</Alert>
                {othersGroups.map((group) => {
                  const contact = contactOf(group.source);
                  const isOwner = ownerMode === 'other' && group.source === normalizeAddress(ownerAddress);
                  return (
                    <Card key={group.source} variant="outlined">
                      <Box sx={{ px: 2, pt: 1.5, pb: 1 }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', mb: 0.5 }}>
                          <Typography variant="caption" sx={{ color: 'text.secondary' }}>{t('metadata.others_source')}</Typography>
                          {contact && <Typography variant="body2" sx={{ fontWeight: 'bold' }}>{contact.name}</Typography>}
                          {contact?.list === 'black' && <Chip size="small" color="error" label={t('metadata.others_black')} />}
                          {contact?.list === 'white' && <Chip size="small" color="success" variant="outlined" label={t('metadata.others_white')} />}
                          {isOwner && <Chip size="small" color="primary" variant="outlined" label={t('metadata.others_owner')} />}
                        </Box>
                        <Link
                          href={explorerAccountUrl(group.source)}
                          target="_blank"
                          rel="noopener"
                          underline="hover"
                          sx={{ display: 'block', fontFamily: 'monospace', fontSize: '0.85rem', wordBreak: 'break-all' }}
                        >
                          {group.source}
                        </Link>
                      </Box>
                      {group.entries.map((e) => (
                        <Box key={e.key} sx={{ px: 2, py: 1, borderTop: 1, borderColor: 'divider' }}>
                          <Typography variant="caption" sx={{ display: 'block', color: 'text.secondary', fontFamily: 'monospace' }}>{e.key}</Typography>
                          <Typography sx={{ wordBreak: 'break-all', whiteSpace: 'pre-wrap', maxHeight: 240, overflowY: 'auto' }}>
                            {e.valueText ?? `0x${e.valueHex}`}
                          </Typography>
                        </Box>
                      ))}
                    </Card>
                  );
                })}
                <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                  {t('metadata.others_hint')}{others.truncated ? ` ${t('metadata.others_truncated')}` : ''}
                </Typography>
              </Box>
            )}
          </>
        )}

        </Box>

        <Box sx={{ minWidth: 0 }}>
        <Typography sx={{ fontWeight: 'bold', mt: embedded ? 2 : 0, mb: 1 }}>{t('metadata.new_title')}</Typography>
        <TextField
          label={t('metadata.key_label')}
          value={keyText}
          onChange={(e) => setKeyText(e.target.value)}
          helperText={keyHex !== null ? t('metadata.key_resolved', { hex: keyHex }) : t('metadata.key_hint')}
          fullWidth
          slotProps={{ htmlInput: { autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false } }}
          sx={{ mb: 2 }}
        />
        <TextField
          label={t('metadata.value_label')}
          value={valueText}
          onChange={(e) => setValueText(clampToBytes(e.target.value, MAX_METADATA_VALUE_BYTES))}
          error={valueError !== ''}
          helperText={valueError || t('metadata.value_bytes', { bytes: valueLength, max: MAX_METADATA_VALUE_BYTES })}
          fullWidth
          multiline
          minRows={3}
          sx={{ mb: 2 }}
        />
        {existing !== undefined && !unchanged && (
          <Alert severity="warning" sx={{ mb: 2 }}>{t('metadata.will_overwrite')}</Alert>
        )}

        <Box sx={{ mt: 1, ...fieldBoxSx }}>
          <FeeSpeedSelect value={feeSpeed} onChange={setFeeSpeed} label={t('metadata.tx_fee')} />
          <Typography variant="body2" sx={{ fontWeight: 'bold', wordBreak: 'break-all' }}>{t('metadata.tx_fee')}: {feeText}</Typography>
          {otherQuote?.bonded && (
            <>
              <Typography variant="body2" sx={{ fontWeight: 'bold', wordBreak: 'break-all', mt: 0.5 }}>{t('metadata.lock_amount')}: {xym(otherQuote.lockAmount)}</Typography>
              <Typography variant="body2" sx={{ fontWeight: 'bold', wordBreak: 'break-all' }}>{t('metadata.lock_fee')}: {xym(otherQuote.lockFee)}</Typography>
            </>
          )}
          <Typography variant="caption" sx={{ display: 'block', color: 'text.secondary', mt: 1 }}>{t(otherQuote?.bonded ? 'metadata.cost_hint_other' : 'metadata.cost_hint')}</Typography>
          {balanceShort && <Alert severity="warning" sx={{ mt: 1.5 }}>{t('metadata.xym_short_warning')}</Alert>}
        </Box>
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 2 }}>
          <Button variant="contained" color="primary" size="large" disabled={!canContinue} onClick={() => { setStep('confirm'); setShowCaution(true); }} sx={{ py: 1.5, minWidth: 220 }}>
            {t('metadata.go_confirm')}
          </Button>
        </Box>
        </Box>
        </Box>
      </Box>
    </Box>
  );
  // 画面として開いたとき（ポップアップの中ではないとき）は、IROME模様と重ならないよう、白いカードの中に入れる。
  if (embedded) return formBody;
  return (
    <Box sx={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <TabCard
        value={pageTab}
        onChange={(v) => setSearchParams(v === 'social' ? { tab: 'social' } : {}, { replace: true })}
        tabs={[
          { value: 'metadata', label: t('metadata.tab_settings'), hidden: sssProfile },
          { value: 'social', label: t('social.title') },
        ]}
      >
        {pageTab === 'social'
          ? <SocialDirectoryView hideTitle onRegister={() => setRegisterOpen(true)} />
          : formBody}
      </TabCard>

      {/* ソーシャルメタデータの登録設定: 一覧の検索窓の右の「登録」から開くポップアップ。 */}
      <Dialog open={registerOpen} onClose={() => setRegisterOpen(false)} maxWidth="sm" fullWidth scroll="paper">
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', pr: 1 }}>
          <LabelWithHint label={t('social.register_title')} hint={t('social.lead')} />
          <IconButton aria-label={t('common.close')} onClick={() => setRegisterOpen(false)}><CloseIcon /></IconButton>
        </DialogTitle>
        <Box sx={{ overflowY: 'auto' }}>
          <SocialMetadataEditor embedded onClose={() => setRegisterOpen(false)} />
        </Box>
      </Dialog>
    </Box>
  );
}

// サイドメニューの「メタデータ」: Symbol のみ。アカウント・モザイク・ネームスペースのどれにメタデータを付けるかをここで選べる。
export default function MetadataPage() {
  return <MetadataEditor />;
}
