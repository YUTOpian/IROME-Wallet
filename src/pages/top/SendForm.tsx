import { useEffect, useRef, useState } from 'react';
import { Alert, AppBar, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, IconButton, InputAdornment, MenuItem, Select, Switch, Toolbar, Typography, useMediaQuery } from '@mui/material';
import type { Theme } from '@mui/material/styles';
import TextField from '../../components/TextField';
import { fieldBoxSx } from '../../components/fieldBox';
import CameraAltOutlinedIcon from '@mui/icons-material/CameraAltOutlined';
import LinkIcon from '@mui/icons-material/Link';
import PeopleAltOutlinedIcon from '@mui/icons-material/PeopleAltOutlined';
import CloseIcon from '@mui/icons-material/Close';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutlined';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import TransactionUriCard from './TransactionUriCard';
import ErrorSnackbar from '../../components/ErrorSnackbar';
import { useTrust } from '../../hooks/useAddressBook';
import { displayName } from '../../lib/addressBook';
import QrImageButton from '../../components/QrImageButton';
import Scan from './Scan';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import RecipientInfoSheet from '../../components/RecipientInfoSheet';
import RecipientInfoCard from './RecipientInfoCard';
import { applyScannedText, networkOfAddress, scanFailureMessage } from '../../lib/applyScanned';
import NetworkMismatchDialog from '../../components/NetworkMismatchDialog';
import type { SymbolNetwork } from '../../lib/symbol/constants';
import { WalletsHelper } from '../../lib/storage';
import { isSelectedAsset, loadSendAssets } from '../../lib/sendAssets';
import type { AssetOption } from '../../lib/sendAssets';
import { FEE_SPEEDS, fetchRecipientInfo, fetchTransfersWith, quoteFees, resolveRecipientInput } from '../../lib/symbol/api';
import { fetchNemRecipientInfo, fetchNemTransfersWith } from '../../lib/nem/recipient';
import type { FeeSpeed, RecipientInfo, RecipientResolution, SymbolTransfer } from '../../lib/symbol/api';
import { classifyRecipientInput } from '../../lib/symbol/recipientInput';
import type { RecipientInput } from '../../lib/symbol/recipientInput';
import { formatAtomic, parseDecimal } from '../../lib/symbol/amount';
import { MAX_ENCRYPTED_MESSAGE_BYTES, MAX_MESSAGE_BYTES, messageByteLength } from '../../lib/symbol/tx';
import { nemSendFee } from '../../lib/nem/tx';
import type { NemMosaicAmount, NemMosaicFeeInfo } from '../../lib/nem/tx';
import { chainMeta } from '../../lib/chain';
import { NEM_MAX_MESSAGE_BYTES } from '../../lib/nem/constants';
import { NEM_MAX_ENCRYPTED_MESSAGE_BYTES } from '../../lib/nem/message';
import { activeNetworkByte, activeNetworkLabel, currencyDivisibility, currencySymbol, isValidChainAddress, nativeAssetId, normalizeChainAddress, prettyChainAddress } from '../../lib/chainApi';
import { isDeviceOffline, isNetworkFailure } from '../../lib/offline/detect';
import { useAppStore } from '../../store/appStore';
import { clampToBytes } from '../../lib/textBytes';

// Keep only what a decimal amount can contain: digits and a single '.', limited to `decimals`
// places. A comma (some keyboards) is accepted as the decimal point.
function sanitizeAmount(raw: string, decimals: number): string {
  let s = raw.replace(/,/g, '.').replace(/[^0-9.]/g, '');
  const dot = s.indexOf('.');
  if (dot !== -1) s = s.slice(0, dot + 1) + s.slice(dot + 1).replace(/\./g, '');
  const [whole, frac] = s.split('.');
  if (frac !== undefined) s = `${whole}.${frac.slice(0, decimals)}`;
  return s;
}

// Most mosaics one transfer can carry from this form (the screen gets long, and so does the transaction).
const MAX_MOSAICS_PER_SEND = 10;

interface AssetSelectProps {
  selected: AssetOption | null;
  fallbackSymbol: string;
  options: AssetOption[];
  loading: boolean;
  disabled: boolean;
  onChange: (id: string) => void;
}

// The mosaic picker: the chosen mosaic with its balance, and the list of mosaics to choose from.
// The mosaic select and the amount field share this height, so they sit level side by side.
const AMOUNT_BOX_HEIGHT = 64;
const PAIR_SX = { display: 'grid', maxWidth: 508, gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))' }, columnGap: 2, rowGap: 1, alignItems: 'start' } as const;

function AssetSelect({ selected, fallbackSymbol, options, loading, disabled, onChange }: AssetSelectProps) {
  const { t } = useTranslation();
  const symbol = selected?.symbol ?? fallbackSymbol;
  const available = selected?.balance ?? '0';
  return (
    <Select
      value={selected?.id ?? ''}
      displayEmpty
      fullWidth
      disabled={disabled}
      onChange={(e) => onChange(e.target.value as string)}
      renderValue={() => (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <Box sx={{ minWidth: 0 }}>
            <Typography noWrap sx={{ fontWeight: 'bold' }}>{symbol}</Typography>
            <Typography noWrap sx={{ color: 'text.secondary', fontSize: 15 }}>
              {t('send.available_balance')}: {loading ? t('common.loading') : `${available} ${symbol}`}
            </Typography>
          </Box>
        </Box>
      )}
      sx={{ height: AMOUNT_BOX_HEIGHT, '& .MuiSelect-select': { py: 1.25 } }}
    >
      {options.map((option) => (
        <MenuItem key={option.id} value={option.id} sx={{ gap: 1.5 }}>
          <Box sx={{ minWidth: 0 }}>
            <Typography noWrap sx={{ fontWeight: 'bold' }}>{option.symbol}</Typography>
            <Typography noWrap sx={{ color: 'text.secondary', fontSize: 14 }}>
              {Number(option.balance).toLocaleString(undefined, { maximumFractionDigits: option.divisibility })} {option.symbol}
            </Typography>
            {option.symbol !== option.id && (
              <Typography noWrap sx={{ color: 'text.disabled', fontSize: 13 }}>ID: {option.id}</Typography>
            )}
          </Box>
        </MenuItem>
      ))}
    </Select>
  );
}

// 「送る」: Home の送信リボンを押すと下に展開される入力画面。送るモザイクの選択、送信先アドレス、
// 金額、任意のメッセージ、手数料の表示までをこの1画面で行う。進むと /send/confirmation へ。
// hideContacts: 連絡先の選択（アカウント画面へ移る）を開けない画面で使うとき。
export default function SendForm({ hideContacts = false }: { hideContacts?: boolean }) {
  const navigate = useNavigate();
  const { t } = useTranslation();
  // 広い画面（PC）だけ、フォームの右側に「送信先の情報／連絡先」と「送信内容のまとめ」を並べる。狭い画面は今までどおり1列。
  const wide = useMediaQuery((th: Theme) => th.breakpoints.up('lg'));
  // 広い画面で「送信先の情報」を右の空きに出しているか。
  const [infoOpen, setInfoOpen] = useState(false);
  const network = useAppStore((s) => s.network);
  const chain = useAppStore((s) => s.chain);
  const isNem = chain === 'nem';
  // Symbol: XYM / 6 decimals / 1023-byte messages; NEM: XEM / 6 decimals / 1024-byte messages.
  const CURRENCY_SYMBOL = currencySymbol();
  const CURRENCY_DIVISIBILITY = currencyDivisibility();

  const receiverAddress = useAppStore((s) => s.receiverAddress);
  const setReceiverAddress = useAppStore((s) => s.setReceiverAddress);
  const sendAmount = useAppStore((s) => s.sendAmount);
  const setSendAmount = useAppStore((s) => s.setSendAmount);
  const sendMessage = useAppStore((s) => s.sendMessage);
  const setSendMessage = useAppStore((s) => s.setSendMessage);
  const sendEncrypt = useAppStore((s) => s.sendEncrypt);
  const sendExtraMosaics = useAppStore((s) => s.sendExtraMosaics);
  const setSendExtraMosaics = useAppStore((s) => s.setSendExtraMosaics);
  const sendNoMosaics = useAppStore((s) => s.sendNoMosaics);
  const setSendNoMosaics = useAppStore((s) => s.setSendNoMosaics);
  const setSendEncrypt = useAppStore((s) => s.setSendEncrypt);
  const sendMosaicId = useAppStore((s) => s.sendMosaicId);
  const setSendMosaicId = useAppStore((s) => s.setSendMosaicId);
  const feeSpeed = useAppStore((s) => s.sendFeeSpeed ?? s.defaultFeeSpeed);
  const setFeeSpeed = useAppStore((s) => s.setSendFeeSpeed);

  // Seeded from the store so coming back from the confirmation screen, the address book or a
  // scanned QR shows what was entered before.
  const [address, setAddress] = useState(receiverAddress);
  const [amountText, setAmountText] = useState(sendAmount);
  // 「全額送る」を押した欄（メインか、追加モザイクのID）。手数料などが変わると、その欄の金額を全額に合わせ直す。手で金額を書き換えると解除。
  const [sendAllTarget, setSendAllTarget] = useState<{ kind: 'main' } | { kind: 'extra'; id: string } | null>(null);
  const [assets, setAssets] = useState<AssetOption[]>([]);
  const [loadingAssets, setLoadingAssets] = useState(true);
  // 残高を読めなかった（オフライン、ノードに届かない）。残高が分からないので、「残高不足」の判定はしない（0 とみなさない）。
  const [balanceUnknown, setBalanceUnknown] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  // 「URIから読み込む」: a pasted address / payment URI / transaction URI.
  const [uriOpen, setUriOpen] = useState(false);
  const [uriText, setUriText] = useState('');
  const [uriError, setUriError] = useState('');
  const [uriBusy, setUriBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  // 警告モーダル: a scanned code / typed address that belongs to the other network.
  const [mismatch, setMismatch] = useState<{ other: SymbolNetwork | null } | null>(null);
  const mismatchShownFor = useRef('');
  // Fee in XYM at each speed: 'loading' while quoted, null when it could not be worked out.
  const [fees, setFees] = useState<Record<FeeSpeed, string> | null | 'loading'>('loading');
  const fee = fees === 'loading' || fees === null ? fees : fees[feeSpeed];
  // What the chain knows about the typed recipient: 'loading' while fetched, null when it could not be read.
  const [recipient, setRecipient] = useState<RecipientInfo | null | 'loading'>(null);
  // Past transfers between this wallet and the typed address: 'loading' while fetched, null when it could not be read.
  const [history, setHistory] = useState<SymbolTransfer[] | null | 'loading'>(null);
  // Set when the typed address belongs to one of this device's own wallets (the active one or another account).
  const [ownMatch, setOwnMatch] = useState<{ active: boolean; name: string } | null>(null);

  // Holdings of the active wallet (balance of the chosen mosaic, divisibility).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoadingAssets(true);
      try {
        const wallet = await WalletsHelper.getActive();
        if (!wallet) return;
        const list = await loadSendAssets(wallet.address);
        if (!cancelled) {
          setAssets(list);
          setBalanceUnknown(false);
        }
      } catch (e) {
        console.error('Failed to load balances', e);
        // 回線が無くて読めないときは、残高を 0 として扱わない（そのまま署名してQRにできる）。
        if (!cancelled) {
          setAssets([]);
          setBalanceUnknown(isDeviceOffline() || isNetworkFailure(e));
        }
      } finally {
        if (!cancelled) setLoadingAssets(false);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [network]);

  const selected = assets.find((o) => isSelectedAsset(o, sendMosaicId)) ?? null;
  const isNative = selected ? selected.id === nativeAssetId() : (sendMosaicId === '' || sendMosaicId === nativeAssetId());
  const symbol = selected?.symbol ?? (isNative ? CURRENCY_SYMBOL : sendMosaicId);
  const decimals = selected?.divisibility ?? (isNative ? CURRENCY_DIVISIBILITY : 0);
  const availableAtomic = selected?.amount ?? 0n;
  const xymAtomic = assets[0]?.amount ?? 0n;

  // Further mosaics sent together with the main one (Symbol and NEM). Each line has its own balance and divisibility.
  const extras = sendExtraMosaics;
  // A transfer loaded from a transaction URI that carried no mosaic (Symbol): no mosaic and no amount are asked for or added.
  const noMosaics = !isNem && sendNoMosaics;
  const extraLines = extras.map((line) => {
    const asset = assets.find((o) => o.id.toUpperCase() === line.id.toUpperCase()) ?? null;
    const lineDecimals = asset?.divisibility ?? 0;
    const atomic = parseDecimal(line.amount, lineDecimals);
    const lineAvailable = asset?.amount ?? 0n;
    return { line, asset, decimals: lineDecimals, symbol: asset?.symbol ?? line.id, atomic, over: !balanceUnknown && atomic !== null && atomic > lineAvailable };
  });
  const extrasOk = extraLines.every((l) => l.asset !== null && l.atomic !== null && !l.over);
  const mainId = (selected?.id ?? (sendMosaicId || nativeAssetId())).toUpperCase();
  const usedIds = new Set([mainId, ...extras.map((l) => l.id.toUpperCase())]);
  const unusedHeld = assets.filter((o) => o.amount > 0n && !usedIds.has(o.id.toUpperCase()));
  const canAddMosaic = !loadingAssets && unusedHeld.length > 0 && extras.length + 1 < MAX_MOSAICS_PER_SEND;
  const addExtra = () => {
    const next = unusedHeld[0];
    if (next) setSendExtraMosaics([...extras, { id: isNem ? next.id : next.id.toUpperCase(), amount: '' }]);
  };
  const updateExtra = (index: number, patch: { id?: string; amount?: string }) => {
    setSendExtraMosaics(extras.map((l, i) => (i === index ? { ...l, ...patch } : l)));
  };
  const removeExtra = (index: number) => setSendExtraMosaics(extras.filter((_, i) => i !== index));

  // Symbol: the field also takes a namespace alias ("nem.group") or a 64-hex public key. Those are looked
  // up and turned into the address they stand for, which is shown under the field and is what gets sent.
  const typedAddress = normalizeChainAddress(address);
  const typedAddressValid = isValidChainAddress(typedAddress, activeNetworkByte());
  const recipientInput: RecipientInput = !isNem && !typedAddressValid ? classifyRecipientInput(address) : { kind: 'other' };
  const lookupKey = recipientInput.kind === 'alias' ? `a:${recipientInput.name}` : recipientInput.kind === 'publicKey' ? `k:${recipientInput.publicKey}` : '';
  // 'loading' while looked up; the lookup it belongs to is kept so a stale answer is never used for other text.
  const [resolution, setResolution] = useState<{ key: string; result: RecipientResolution | 'loading' | 'failed' } | null>(null);
  const resolved = lookupKey !== '' && resolution?.key === lookupKey ? resolution.result : null;
  const resolvedAddress = resolved !== null && resolved !== 'loading' && resolved !== 'failed' && resolved.ok ? resolved.address : '';

  const normalizedAddress = typedAddressValid ? typedAddress : resolvedAddress;
  const addressValid = normalizedAddress !== '' && isValidChainAddress(normalizedAddress, activeNetworkByte());
  // マイ連絡先での扱い：連絡先なら名前を出し、ブラックリストの相手なら送る前に警告する。
  const { trust: recipientTrust, entry: recipientContact } = useTrust(addressValid ? normalizedAddress : '');
  const lookupPending = lookupKey !== '' && (resolved === null || resolved === 'loading');
  let addressError = '';
  if (lookupKey !== '' && resolved !== null && resolved !== 'loading') {
    // The alias / key was understood but could not be used.
    addressError = resolved === 'failed' ? t('send.alias_lookup_failed') : resolved.ok ? '' : t(`send.alias_${resolved.reason}`);
  } else if (lookupKey === '' && address.trim().length > 0 && !addressValid) {
    addressError = t(isValidChainAddress(typedAddress) ? 'send.wrong_network_address' : 'common.invalid_address', { chain: chainMeta().name, network: activeNetworkLabel() });
  }
  // A complete address of the other network: tell the person in a modal (once per address), not just under the field.
  const typedWrongNetwork = lookupKey === '' && !addressValid && address.trim().length > 0 && isValidChainAddress(typedAddress);
  useEffect(() => {
    if (!typedWrongNetwork) { mismatchShownFor.current = ''; return; }
    if (mismatchShownFor.current === typedAddress) return;
    mismatchShownFor.current = typedAddress;
    setMismatch({ other: networkOfAddress(typedAddress) });
  }, [typedWrongNetwork, typedAddress]);
  const resolvedNote = resolved !== null && resolved !== 'loading' && resolved !== 'failed' && resolved.ok
    ? t(resolved.via === 'alias' ? 'send.alias_resolved' : 'send.publickey_resolved', { address: prettyChainAddress(resolved.address) })
    : lookupPending ? t('send.alias_resolving') : '';

  useEffect(() => {
    if (lookupKey === '') {
      setResolution(null);
      return;
    }
    let cancelled = false;
    setResolution({ key: lookupKey, result: 'loading' });
    const timer = setTimeout(async () => {
      try {
        const result = await resolveRecipientInput(recipientInput, activeNetworkByte());
        if (!cancelled) setResolution({ key: lookupKey, result });
      } catch (e) {
        console.error('Failed to resolve recipient', e);
        if (!cancelled) setResolution({ key: lookupKey, result: 'failed' });
      }
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lookupKey, network]);

  // Is the typed address one of my own wallets? Checked against every wallet on this device, so sending to
  // another account of the same profile is flagged as well as sending to the active wallet itself.
  useEffect(() => {
    if (!addressValid) {
      setOwnMatch(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const [active, all] = await Promise.all([WalletsHelper.getActive(), WalletsHelper.gets()]);
        const hit = all.find((w) => w.chain === chain && normalizeChainAddress(w.address) === normalizedAddress);
        if (cancelled) return;
        if (!hit) { setOwnMatch(null); return; }
        const name = hit.accountName || (hit.accountIndex !== null ? t('wallet.account_index', { index: hit.accountIndex }) : hit.name);
        setOwnMatch({ active: active?.id === hit.id, name });
      } catch (e) {
        console.error('Failed to check own wallets', e);
        if (!cancelled) setOwnMatch(null);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addressValid, normalizedAddress, network]);

  // Recipient info: looked up (debounced) as soon as the typed address is a valid one for this network.
  // (NEM reads the same facts from NIS1: balance, mosaics, namespaces, latest transfers.)
  useEffect(() => {
    if (!addressValid) {
      setRecipient(null);
      return;
    }
    let cancelled = false;
    setRecipient('loading');
    const timer = setTimeout(async () => {
      try {
        const info = isNem ? await fetchNemRecipientInfo(normalizedAddress) : await fetchRecipientInfo(normalizedAddress);
        if (!cancelled) setRecipient(info);
      } catch (e) {
        console.error('Failed to load recipient info', e);
        if (!cancelled) setRecipient(null);
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [addressValid, normalizedAddress, network]);

  // Past dealings with the typed address ("have I seen / sent to this address before?"). Runs once the
  // recipient lookup has settled so the counterparty's public key (needed to find what it sent us) is known.
  const recipientKey = recipient !== null && recipient !== 'loading' ? recipient.publicKey : null;
  const recipientSettled = recipient !== 'loading';
  useEffect(() => {
    if (!addressValid) {
      setHistory(null);
      return;
    }
    if (!recipientSettled) return;
    let cancelled = false;
    setHistory('loading');
    (async () => {
      try {
        const wallet = await WalletsHelper.getActive();
        if (!wallet) { if (!cancelled) setHistory(null); return; }
        const list = isNem
          ? await fetchNemTransfersWith(wallet.address, normalizedAddress)
          : await fetchTransfersWith(wallet.address, wallet.publicKey, normalizedAddress, recipientKey);
        if (!cancelled) setHistory(list);
      } catch (e) {
        console.error('Failed to load history with recipient', e);
        if (!cancelled) setHistory(null);
      }
    })();
    return () => { cancelled = true; };
  }, [addressValid, recipientSettled, recipientKey, normalizedAddress, network]);

  const amountAtomic = parseDecimal(amountText, decimals);
  const overBalance = !balanceUnknown && amountAtomic !== null && amountAtomic > availableAtomic;
  // Encrypting needs the recipient's public key on chain (an account has one after its first outgoing
  // transaction). Without it the switch is off and cannot be turned on.
  const canEncrypt = recipientKey !== null;
  const encryptActive = canEncrypt && sendEncrypt;
  // Symbol: XYM / 6 decimals / 1023-byte messages (995 once encrypted); NEM: XEM / 6 decimals / 1024-byte messages.
  const maxMessageBytes = isNem ? (encryptActive ? NEM_MAX_ENCRYPTED_MESSAGE_BYTES : NEM_MAX_MESSAGE_BYTES) : encryptActive ? MAX_ENCRYPTED_MESSAGE_BYTES : MAX_MESSAGE_BYTES;
  const messageBytes = messageByteLength(sendMessage);
  const messageTooLong = messageBytes > maxMessageBytes;
  // While the recipient's public key is still being looked up, an encrypted send has to wait: going on
  // now would send the message in the clear.
  const waitingForKey = sendEncrypt && recipient === 'loading';
  const canGo = addressValid && (noMosaics || amountAtomic !== null) && !overBalance && !loadingAssets && !messageTooLong && !waitingForKey && extrasOk;

  // Fee. Symbol: re-quoted (debounced) whenever the message changes; it depends only on the
  // transaction size. NEM: a fixed formula of the amount sent and the message length.
  useEffect(() => {
    if (isNem) {
      // A formula of the amounts and the message; a mosaic is priced by its supply and divisibility.
      if (loadingAssets) { setFees('loading'); return; }
      try {
        const atLeastOne = (n: bigint | null) => (n !== null ? n : 1n);
        const lines: NemMosaicAmount[] = [
          { id: mainId.toLowerCase(), quantity: atLeastOne(amountAtomic) },
          ...extraLines.map((l) => ({ id: l.line.id.toLowerCase(), quantity: atLeastOne(l.atomic) })),
        ];
        const infos: Record<string, NemMosaicFeeInfo> = {};
        for (const o of assets) if (o.supply !== undefined) infos[o.id.toLowerCase()] = { supply: o.supply, divisibility: o.divisibility };
        const fee = formatAtomic(nemSendFee(activeNetworkByte(), lines, infos, messageTooLong || !sendMessage ? undefined : sendMessage, encryptActive), CURRENCY_DIVISIBILITY);
        setFees(Object.fromEntries(FEE_SPEEDS.map((speed) => [speed, fee])) as Record<FeeSpeed, string>);
      } catch {
        setFees(null);
      }
      return;
    }
    let cancelled = false;
    setFees('loading');
    const timer = setTimeout(async () => {
      try {
        const q = await quoteFees(noMosaics ? 0 : 1 + extras.length, messageTooLong ? undefined : sendMessage, encryptActive);
        if (!cancelled) {
          setFees(Object.fromEntries(FEE_SPEEDS.map((speed) => [speed, formatAtomic(q[speed].fee, CURRENCY_DIVISIBILITY)])) as Record<FeeSpeed, string>);
        }
      } catch {
        if (!cancelled) setFees(null);
      }
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sendMessage, messageTooLong, encryptActive, extras, network, chain, amountText, assets, loadingAssets, sendMosaicId, noMosaics]);

  // The fee is paid in XYM: sending XYM takes it out of the same balance as the amount.
  const feeAtomic = fee !== null && fee !== 'loading' ? (parseDecimal(fee, CURRENCY_DIVISIBILITY) ?? 0n) : 0n;
  // XYM spent by the transfer itself (the main mosaic and any extra line that is XYM) plus the fee.
  const nativeUpper = nativeAssetId().toUpperCase();
  const nativeSpend = (isNative && amountAtomic !== null ? amountAtomic : 0n)
    + extraLines.reduce((n, l) => n + (l.asset?.id.toUpperCase() === nativeUpper && l.atomic !== null ? l.atomic : 0n), 0n);
  const anyOver = overBalance || extraLines.some((l) => l.over);
  const nativeShort = !balanceUnknown && fee !== 'loading' && !loadingAssets && !anyOver && (nativeSpend > 0n || !isNative) && nativeSpend + feeAtomic > xymAtomic;

  // Holdings offered in the selector: XYM (always), every mosaic actually held and the one chosen
  // (e.g. via a scanned QR) even if it is not held.
  const options = assets.filter((o, i) => (i === 0 || o.amount > 0n || isSelectedAsset(o, sendMosaicId)) && !extras.some((l) => l.id.toUpperCase() === o.id.toUpperCase()));

  const onChangeMosaic = (id: string) => {
    setSendMosaicId(id);
    if (sendAllTarget?.kind === 'main') setSendAllTarget(null);
    // Another mosaic can have another divisibility, so a new mosaic starts with an empty amount.
    setAmountText('');
    setSendAmount('');
  };

  const onChangeAmount = (raw: string) => {
    const next = sanitizeAmount(raw, decimals);
    if (sendAllTarget?.kind === 'main') setSendAllTarget(null);
    setAmountText(next);
    setSendAmount(next);
  };

  // 「全額送る」: the whole balance of a mosaic (the main one or an extra line). XYM / XEM pay the fee out of the
  // same balance, so the fee is taken off first; any other mosaic is sent in full (its fee is paid from the XYM balance).
  const feeKnown = fee !== 'loading' && fee !== null;
  const sendAllReady = !loadingAssets && !balanceUnknown;
  const sendAllEnabled = (asset: AssetOption | null) => sendAllReady && asset !== null && asset.amount > 0n && (asset.id.toUpperCase() !== nativeUpper || feeKnown);
  const allAmountFor = (asset: AssetOption, lineIndex: number): bigint => {
    const total = asset.amount;
    if (asset.id.toUpperCase() !== nativeUpper) return total;
    if (!isNem) return total - feeAtomic;
    // The NEM fee depends on the amounts, so settle on an amount whose own fee still fits in the balance.
    const infos: Record<string, NemMosaicFeeInfo> = {};
    for (const o of assets) if (o.supply !== undefined) infos[o.id.toLowerCase()] = { supply: o.supply, divisibility: o.divisibility };
    const feeFor = (a: bigint): bigint => {
      const q = a > 0n ? a : 1n;
      try {
        const lines: NemMosaicAmount[] = [
          { id: mainId.toLowerCase(), quantity: lineIndex === -1 ? q : (amountAtomic !== null && amountAtomic > 0n ? amountAtomic : 1n) },
          ...extraLines.map((l, i) => ({ id: l.line.id.toLowerCase(), quantity: i === lineIndex ? q : (l.atomic !== null && l.atomic > 0n ? l.atomic : 1n) })),
        ];
        return nemSendFee(activeNetworkByte(), lines, infos, messageTooLong || !sendMessage ? undefined : sendMessage, encryptActive);
      } catch {
        return feeAtomic;
      }
    };
    let amount = total;
    for (let i = 0; i < 8; i += 1) {
      const next = total - feeFor(amount);
      if (next === amount) break;
      amount = next;
    }
    while (amount > 0n && amount + feeFor(amount) > total) amount -= 1n;
    return amount;
  };
  const canSendAll = sendAllEnabled(selected);
  const onSendAll = () => {
    if (!selected) return;
    const amount = allAmountFor(selected, -1);
    if (amount <= 0n) {
      setErrorMessage(t('send.send_all_unavailable'));
      return;
    }
    const text = formatAtomic(amount, decimals);
    setAmountText(text);
    setSendAmount(text);
    setSendAllTarget({ kind: 'main' });
  };
  const onSendAllExtra = (index: number) => {
    const asset = extraLines[index]?.asset;
    if (!asset) return;
    const amount = allAmountFor(asset, index);
    if (amount <= 0n) {
      setErrorMessage(t('send.send_all_unavailable'));
      return;
    }
    updateExtra(index, { amount: formatAtomic(amount, asset.divisibility) });
    setSendAllTarget({ kind: 'extra', id: extraLines[index].line.id });
  };

  // 全額送るにしてある欄は、手数料（速さ・メッセージ・暗号化など）が変わるたびに、手数料を引いた全額へ合わせ直す。
  useEffect(() => {
    if (!sendAllTarget || !sendAllReady) return;
    if (sendAllTarget.kind === 'main') {
      if (!selected) return;
      if (selected.id.toUpperCase() === nativeUpper && !feeKnown) return;
      const amount = allAmountFor(selected, -1);
      const text = amount > 0n ? formatAtomic(amount, decimals) : '';
      if (text !== amountText) { setAmountText(text); setSendAmount(text); }
      return;
    }
    const index = extraLines.findIndex((l) => l.line.id === sendAllTarget.id);
    const asset = index === -1 ? null : extraLines[index].asset;
    if (!asset) { setSendAllTarget(null); return; }
    if (asset.id.toUpperCase() === nativeUpper && !feeKnown) return;
    const amount = allAmountFor(asset, index);
    const text = amount > 0n ? formatAtomic(amount, asset.divisibility) : '';
    if (text !== extraLines[index].line.amount) updateExtra(index, { amount: text });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sendAllTarget, feeAtomic, feeKnown, sendAllReady, assets, sendMessage, encryptActive, extras.length]);

  // Called by the scanner after it has put the scanned recipient / amount / mosaic in the store.
  const onScanned = () => {
    setScanOpen(false);
    const s = useAppStore.getState();
    setAddress(s.receiverAddress);
    setAmountText(s.sendAmount);
  };

  // A QR image chosen from the files: handled exactly like a scanned code.
  const onImageDecoded = async (text: string) => {
    const result = await applyScannedText(text);
    if (!result.ok) {
      if (result.reason === 'wrong_network') setMismatch({ other: result.scannedNetwork ?? null });
      else setErrorMessage(scanFailureMessage(result.reason, t));
    } else onScanned();
  };

  const closeUriDialog = () => {
    setUriOpen(false);
    setUriText('');
    setUriError('');
  };

  const onLoadUri = async () => {
    setUriBusy(true);
    setUriError('');
    try {
      const result = await applyScannedText(uriText);
      if (!result.ok) {
        if (result.reason === 'wrong_network') {
          closeUriDialog();
          setMismatch({ other: result.scannedNetwork ?? null });
        } else {
          setUriError(scanFailureMessage(result.reason, t));
        }
        return;
      }
      // Same as a successful scan: the store has the new values, so show them in the form.
      closeUriDialog();
      onScanned();
    } finally {
      setUriBusy(false);
    }
  };

  const onClickedOk = async () => {
    if (!(await WalletsHelper.getActive())) {
      setErrorMessage(t('wallet.not_select_message'));
      return;
    }
    if (!addressValid) {
      setErrorMessage(t('common.invalid_address'));
      return;
    }
    setReceiverAddress(normalizedAddress);
    setSendAmount(amountText);
    setSendEncrypt(encryptActive); // what the form shows is what is sent
    navigate('/send/confirmation');
  };

  const [txUriOpen, setTxUriOpen] = useState(false);
  const txUriReady = !isNem && !noMosaics && !(encryptActive && sendMessage) && canGo && amountAtomic !== null && fees !== 'loading' && fees !== null && feeAtomic > 0n;

  const feeText = (speed: FeeSpeed) => fees === 'loading'
    ? t('send.fee_estimating')
    : fees != null
      ? `${fees[speed]} ${CURRENCY_SYMBOL}`
      : t('send.fee_estimate_unavailable');


  const infoCaution = ownMatch
    ? t(ownMatch.active ? 'send.recipient_is_self_title' : 'send.recipient_is_own_other_title')
    : recipient && recipient !== 'loading' && !recipient.exists ? t('send.newbie_caution_title') : '';

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column' }}>
      <Box sx={{ width: '100%', px: { xs: 2, md: 4 }, py: 2, boxSizing: 'border-box', textAlign: 'left' }}>
        {/* Recipient. */}
        {/* 「送信先」の行の、画面の右端に「トランザクションURIをインポート」。 */}
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1, mb: 1 }}>
          <Typography sx={{ fontWeight: 'bold', whiteSpace: 'nowrap' }}>{t('send.destination')}</Typography>
          {!isNem && (
            <Button variant="outlined" size="small" startIcon={<LinkIcon />} onClick={() => setUriOpen(true)} sx={{ ml: 'auto', whiteSpace: 'nowrap', letterSpacing: { xs: 0, sm: undefined } }}>{t('home.import_uri_ribbon')}</Button>
          )}
        </Box>
        {/* 「送信先」の見出しの行より下は、広い画面でも入力部分を横に伸ばしすぎない（640pxまで。ボタンの行もこの幅の右端）。
            広い画面（lg 以上）では、その右に空いた場所へ「送信先の情報」をボタンで表示する（狭い画面は引き出しで開く）。 */}
        <Box sx={{ display: 'grid', gridTemplateColumns: wide ? 'minmax(0, 640px) minmax(280px, 1fr)' : 'minmax(0, 1fr)', columnGap: 6, alignItems: 'start' }}>
        <Box sx={{ minWidth: 0, maxWidth: 640 }}>
        {/* スマホ幅では、入力欄を1行いっぱいにして、アイコンは下の行の右に並べる。 */}
        <Box sx={{ display: 'flex', flexWrap: { xs: 'wrap', sm: 'nowrap' }, alignItems: 'flex-start', gap: 0.5 }}>
          <TextField
            id="address"
            placeholder={t('send.input_address')}
            value={address}
            onChange={(e) => { setAddress(e.target.value); setReceiverAddress(e.target.value); }}
            fullWidth
            sx={{ flexBasis: { xs: '100%', sm: 'auto' }, minWidth: 0 }}
            error={addressError !== ''}
            helperText={addressError || resolvedNote || (!isNem ? t('send.input_address_hint') : undefined)}
            slotProps={{ formHelperText: { sx: { wordBreak: 'break-all' } }, htmlInput: { 'aria-label': t('send.input_address'), autoComplete: 'off', autoCapitalize: 'none', spellCheck: false } }}
            
          />
          <Box sx={{ display: 'flex', flexDirection: 'column', ml: 'auto', flexShrink: 0 }}>
          <Box sx={{ display: 'flex', gap: 0.5, justifyContent: 'flex-end' }}>
            {!hideContacts && (
              <IconButton onClick={() => navigate('/account?tab=addressbook&pick=1')} aria-label={t('addressbook.pick_title')} color="primary" sx={{ mt: 0.75 }}>
                <PeopleAltOutlinedIcon />
              </IconButton>
            )}
            <IconButton onClick={() => setScanOpen(true)} aria-label={t('home.scan')} color="primary" sx={{ mt: 0.75 }}>
              <CameraAltOutlinedIcon />
            </IconButton>
            <QrImageButton iconOnly onDecoded={(text) => { void onImageDecoded(text); }} onNotFound={() => setErrorMessage(t('signqr.image_not_found'))} sx={{ mt: 0.75 }} />
          </Box>
            {/* アイコンの下。広い画面では、押すと右の空きに「送信先の情報」を出す（もう一度押すと閉じる）。注意がある相手は色を変える。 */}
            {wide && addressValid && (
              <Button
                size="small"
                variant={infoOpen ? 'contained' : 'outlined'}
                color={infoCaution ? 'warning' : 'primary'}
                startIcon={infoCaution ? <WarningAmberIcon /> : <InfoOutlinedIcon />}
                onClick={() => setInfoOpen((v) => !v)}
                aria-expanded={infoOpen}
                sx={{ mt: 0.5, whiteSpace: 'nowrap' }}
              >
                {t('send.recipient_info_title')}
              </Button>
            )}
          </Box>
        </Box>
        {wide && addressValid && infoCaution && (
          <Typography variant="body2" sx={{ mt: 0.5, color: 'warning.main', fontWeight: 700 }}>{infoCaution}</Typography>
        )}

        {addressValid && recipientContact && recipientTrust !== 'black' && (
          <Typography variant="body2" sx={{ mt: 0.5, color: 'success.main' }}>
            {t(recipientTrust === 'white' ? 'addressbook.recipient_whitelisted' : 'addressbook.recipient_contact', { name: displayName(recipientContact) })}
          </Typography>
        )}
        {addressValid && recipientTrust === 'black' && (
          <Alert severity="error" sx={{ mt: 1 }}>{t('addressbook.recipient_blacklisted', { name: recipientContact ? displayName(recipientContact) : '' })}</Alert>
        )}

        {/* What the chain knows about the recipient (shown once the address is valid). */}
        {!wide && addressValid && <RecipientInfoSheet address={normalizedAddress} recipient={recipient} history={history} ownMatch={ownMatch} />}

        {/* Loaded from a transaction URI with no mosaic: it is sent exactly so, with no mosaic and no amount. */}
        {noMosaics && (
          <Alert
            severity="info"
            sx={{ mt: 3 }}
            action={<Button color="inherit" size="small" onClick={() => setSendNoMosaics(false)}>{t('send.no_mosaics_add')}</Button>}
          >
            <Typography sx={{ fontWeight: 'bold', fontSize: '0.9rem' }}>{t('send.no_mosaics_title')}</Typography>
            <Typography sx={{ fontSize: '0.92rem' }}>{t('send.no_mosaics_note')}</Typography>
          </Alert>
        )}

        {!noMosaics && (<>
        {/* The mosaic to send (chosen right here) on the left, the amount to send on the right (one column on a phone). */}
        <Box sx={{ display: 'grid', maxWidth: 508, gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))' }, columnGap: 2, rowGap: 2, alignItems: 'start', mt: 3 }}>
          <Box sx={{ minWidth: 0 }}>
            <Typography sx={{ fontWeight: 'bold', mb: 1 }}>{t('send.select_mosaic_title')}</Typography>
            <AssetSelect
              selected={selected}
              fallbackSymbol={symbol}
              options={options}
              loading={loadingAssets}
              disabled={loadingAssets && assets.length === 0}
              onChange={onChangeMosaic}
            />
          </Box>
          <Box sx={{ minWidth: 0 }}>
            <Typography sx={{ fontWeight: 'bold', mb: 1 }}>{t('common.amount')}</Typography>
            <TextField
              value={amountText}
              onChange={(e) => onChangeAmount(e.target.value)}
              placeholder={t('send.amount_placeholder')}
              fullWidth
              error={overBalance}
              sx={{ '& .MuiOutlinedInput-root': { height: AMOUNT_BOX_HEIGHT } }}
              slotProps={{
                htmlInput: { inputMode: 'decimal', autoComplete: 'off', 'aria-label': t('common.amount'), style: { fontSize: '1.4rem' } },
                input: { endAdornment: <InputAdornment position="end"><Typography sx={{ fontWeight: 'bold' }}>{symbol}</Typography></InputAdornment> },
              }}
            />
            {overBalance && (
              <Typography sx={{ color: 'error.main', fontSize: 14, mt: 0.75 }}>{t('chain.insufficient_balance_error')}</Typography>
            )}
            <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 0.5 }}>
              <Button size="small" disabled={!canSendAll} onClick={onSendAll}>{t('send.send_all')}</Button>
            </Box>
          </Box>
        </Box>

        {/* More mosaics in the same transfer: the mosaic on the left, its amount on the right. */}
        {extraLines.map((l, i) => (
          <Box key={l.line.id} sx={{ mt: 3 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', mb: 1 }}>
              <Typography sx={{ fontWeight: 'bold', flexGrow: 1 }}>{t('send.mosaic_n', { n: i + 2 })}</Typography>
              <IconButton size="small" onClick={() => removeExtra(i)} aria-label={t('send.remove_mosaic')}>
                <DeleteOutlineIcon fontSize="small" />
              </IconButton>
            </Box>
            <Box sx={PAIR_SX}>
              <Box sx={{ minWidth: 0 }}>
                <AssetSelect
                  selected={l.asset}
                  fallbackSymbol={l.line.id}
                  options={assets.filter((o) => {
                    const id = o.id.toUpperCase();
                    return id === l.line.id.toUpperCase() || (o.amount > 0n && !usedIds.has(id));
                  })}
                  loading={loadingAssets}
                  disabled={loadingAssets && assets.length === 0}
                  onChange={(id) => { if (sendAllTarget?.kind === 'extra' && sendAllTarget.id === l.line.id) setSendAllTarget(null); updateExtra(i, { id: isNem ? id : id.toUpperCase(), amount: '' }); }}
                />
              </Box>
              <Box sx={{ minWidth: 0 }}>
                <TextField
                  value={l.line.amount}
                  onChange={(e) => { if (sendAllTarget?.kind === 'extra' && sendAllTarget.id === l.line.id) setSendAllTarget(null); updateExtra(i, { amount: sanitizeAmount(e.target.value, l.decimals) }); }}
                  placeholder={t('send.amount_placeholder')}
                  fullWidth
                  error={l.over}
                  sx={{ '& .MuiOutlinedInput-root': { height: AMOUNT_BOX_HEIGHT } }}
                  slotProps={{
                    htmlInput: { inputMode: 'decimal', autoComplete: 'off', 'aria-label': t('common.amount'), style: { fontSize: '1.4rem' } },
                    input: { endAdornment: <InputAdornment position="end"><Typography sx={{ fontWeight: 'bold' }}>{l.symbol}</Typography></InputAdornment> },
                  }}
                />
                {l.over && (
                  <Typography sx={{ color: 'error.main', fontSize: 14, mt: 0.75 }}>{t('chain.insufficient_balance_error')}</Typography>
                )}
                <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 0.5 }}>
                  <Button size="small" disabled={!sendAllEnabled(l.asset)} onClick={() => onSendAllExtra(i)}>{t('send.send_all')}</Button>
                </Box>
              </Box>
            </Box>
          </Box>
        ))}
        <Box sx={{ mt: 1.5 }}>
          <Button size="small" startIcon={<AddIcon />} disabled={!canAddMosaic} onClick={addExtra}>{t('send.add_mosaic')}</Button>
          {extras.length + 1 >= MAX_MOSAICS_PER_SEND && (
            <Typography sx={{ color: 'text.secondary', fontSize: 14 }}>{t('send.mosaic_limit', { count: MAX_MOSAICS_PER_SEND })}</Typography>
          )}
        </Box>
        </>)}
        {/* NEM: a mosaic with a levy costs the sender an extra amount on every transfer. */}
        {isNem && (selected?.hasLevy || extraLines.some((l) => l.asset?.hasLevy)) && (
          <Alert severity="warning" sx={{ mt: 1.5 }}>{t('send.nem_levy_note')}</Alert>
        )}

        {/* Optional message. */}
        <Typography sx={{ fontWeight: 'bold', mt: 3, mb: 1 }}>{t('send.message_optional')}</Typography>
        <TextField
          value={sendMessage}
          onChange={(e) => setSendMessage(clampToBytes(e.target.value, maxMessageBytes))}
          placeholder={t('common.message_input')}
          fullWidth
          multiline
          minRows={2}
          error={messageTooLong}
          helperText={`${messageBytes} / ${maxMessageBytes} bytes`}
        />
        {/* Encrypt the message for the recipient (Symbol and NEM). */}
        <Box sx={{ mt: 1 }}>
          <FormControlLabel
            control={<Switch checked={encryptActive} disabled={!canEncrypt} onChange={(e) => setSendEncrypt(e.target.checked)} />}
            label={t('send.encrypt_message')}
          />
          <Typography sx={{ color: 'text.secondary', fontSize: 14 }}>
            {addressValid && recipientSettled && !canEncrypt ? t('send.encrypt_unavailable') : t('send.encrypt_hint')}
          </Typography>
        </Box>

        {/* 手数料の枠: 見出し・速さのプルダウン・注意書き。ボタンは枠の右下に置く（幅が広いときは最後の行と同じ高さ）。 */}
        <Box sx={{ mt: 3, ...fieldBoxSx }}>
          <Typography sx={{ fontWeight: 'bold', mb: 1 }}>{t('send.fee_label')}</Typography>
          {/* NEM has a single fixed fee; Symbol offers five levels, the chosen one is what the transfer pays. */}
          <Box sx={{ width: 280, maxWidth: '100%' }}>
            {isNem ? (
              <TextField
                value={feeText('standard')}
                fullWidth
                slotProps={{ input: { readOnly: true }, htmlInput: { 'aria-label': t('send.fee_label') } }}
                
              />
            ) : (
              <Select
                fullWidth
                value={feeSpeed}
                onChange={(e) => setFeeSpeed(e.target.value as FeeSpeed)}
                inputProps={{ 'aria-label': t('send.fee_label') }}
                sx={{ '& .MuiSelect-select': { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 0.25 } }}
              >
                {FEE_SPEEDS.map((speed) => (
                  <MenuItem key={speed} value={speed} sx={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 0.25 }}>
                    <span>{t(`send.fee_speed_${speed}`)}</span>
                    <Typography component="span" sx={{ fontSize: '0.87rem', color: 'text.secondary' }}>{feeText(speed)}</Typography>
                  </MenuItem>
                ))}
              </Select>
            )}
          </Box>
          {!isNem && <Typography sx={{ color: 'text.secondary', fontSize: 14, mt: 1 }}>{t('send.fee_speed_hint')}</Typography>}
          {balanceUnknown && (
            <Alert severity="info" sx={{ mt: 1.5 }}>{t('send.balance_unknown_offline')}</Alert>
          )}
          {nativeShort && (
            <Typography sx={{ color: 'warning.main', fontSize: 14, mt: 1 }}>{t(nativeSpend > 0n ? 'send.amount_plus_fee_warning' : 'send.xym_for_fee_warning')}</Typography>
          )}
        </Box>

        {/* ボタンは手数料の枠の外、すぐ下の右寄せ。 */}
        <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 1.5, mt: 2 }}>
          {/* Symbol only: the transfer being typed as a transaction URI / QR, in a popup (needs a complete, valid form). */}
          {!isNem && (
            <Button variant="outlined" color="primary" size="large" disabled={!txUriReady} onClick={() => setTxUriOpen(true)} sx={{ py: 1.5, minWidth: 180 }}>
              {t('txuri.title')}
            </Button>
          )}
          <Button variant="contained" color="primary" size="large" disabled={!canGo} onClick={onClickedOk} sx={{ py: 1.5, minWidth: 220 }}>
            {t('send.go_confirm')}
          </Button>
        </Box>
        </Box>
        {wide && (
          <Box sx={{ minWidth: 0, maxWidth: 480, '& > :first-of-type': { mt: 0 } }}>
            {infoOpen && addressValid && <RecipientInfoCard address={normalizedAddress} recipient={recipient} history={history} ownMatch={ownMatch} />}
          </Box>
        )}
        </Box>
      </Box>

      {txUriReady && (
        <TransactionUriCard
          open={txUriOpen}
          onClose={() => setTxUriOpen(false)}
          recipient={normalizedAddress}
          mosaics={[
            { id: selected?.id ?? (sendMosaicId || nativeAssetId()), amount: amountAtomic as bigint },
            ...extraLines.map((l) => ({ id: l.line.id, amount: l.atomic ?? 0n })),
          ]}
          message={messageTooLong ? '' : sendMessage}
          maxFee={feeAtomic}
          networkByte={activeNetworkByte()}
        />
      )}
      <ErrorSnackbar message={errorMessage} onClose={() => setErrorMessage('')} />
      <NetworkMismatchDialog open={mismatch !== null} otherNetwork={mismatch?.other ?? null} onClose={() => setMismatch(null)} />

      {/* Paste an address / payment URI / transaction URI (web+symbol://...). */}
      <Dialog open={uriOpen} onClose={closeUriDialog} fullWidth maxWidth="sm">
        <DialogTitle>{t('home.import_uri_ribbon')}</DialogTitle>
        <DialogContent>
          <Typography sx={{ color: 'text.secondary', fontSize: 15, mb: 1.5 }}>{t('txuri.load_hint')}</Typography>
          <TextField
            autoFocus
            fullWidth
            multiline
            minRows={4}
            maxRows={10}
            value={uriText}
            onChange={(e) => { setUriText(e.target.value); setUriError(''); }}
            placeholder="web+symbol://transaction?data=..."
            error={uriError !== ''}
            helperText={uriError || undefined}
            slotProps={{ htmlInput: { autoComplete: 'off', autoCapitalize: 'none', spellCheck: false, style: { fontFamily: 'monospace', fontSize: '1rem' } } }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={closeUriDialog}>{t('common.cancel')}</Button>
          <Button variant="contained" onClick={onLoadUri} disabled={uriBusy || uriText.trim() === ''}>{t('txuri.load_ok')}</Button>
        </DialogActions>
      </Dialog>

      {/* The scanner only mounts while open, so the camera is off otherwise. */}
      <Dialog fullScreen open={scanOpen} onClose={() => setScanOpen(false)}>
        <AppBar position="sticky" color="default" elevation={1} sx={{ top: 'var(--node-bar-height, 0px)' }}>
          <Toolbar>
            <IconButton edge="start" onClick={() => setScanOpen(false)} aria-label={t('common.close')}>
              <CloseIcon />
            </IconButton>
            <Typography variant="h6" sx={{ ml: 1 }}>{t('home.scan')}</Typography>
          </Toolbar>
        </AppBar>
        <Scan isActive={scanOpen} onScanned={onScanned} />
      </Dialog>
    </Box>
  );
}
