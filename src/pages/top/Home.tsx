import type { ReactElement, ReactNode } from 'react';
import { lazy, Suspense, useEffect, useRef, useState, useCallback } from 'react';
import { Alert, Box, Button, ButtonBase, Card, Chip, IconButton, Menu, MenuItem, Popover, Tab, Tabs, Tooltip, Typography, CircularProgress, Divider, Snackbar } from '@mui/material';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined';
import ReceiptLongOutlinedIcon from '@mui/icons-material/ReceiptLongOutlined';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import QrCode2Icon from '@mui/icons-material/QrCode2';
import QrCodeScannerIcon from '@mui/icons-material/QrCodeScanner';
import PublicIcon from '@mui/icons-material/Public';
import TokenOutlinedIcon from '@mui/icons-material/TokenOutlined';
import SendOutlinedIcon from '@mui/icons-material/SendOutlined';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { Environment } from '../../lib/environment';
import MosaicsPanel from './MosaicsPanel';
import InvoicePanel from './InvoicePanel';
import SendForm from './SendForm';
import SymbolHistoryPanel from './SymbolHistoryPanel';
import NemHistoryPanel from './NemHistoryPanel';
// The import sections are only needed when opened; the QR reader pulls in the camera scanner and the signing screens.
const NetworkStatsPanel = lazy(() => import('./NetworkStatsPanel'));
const NemNetworkStatsPanel = lazy(() => import('./NemNetworkStatsPanel'));
const ImportQrDialog = lazy(() => import('../settings/ImportQrDialog'));
import { useSymbolBalance } from '../../hooks/useSymbolBalance';
import { useAppStore } from '../../store/appStore';
import type { HomePanel } from '../../store/appStore';
import { WalletsHelper } from '../../lib/storage';
import type { Wallet } from '../../lib/wallet';
import { activeNetworkLabel, currencySymbol, fetchChainBalances, prettyChainAddress } from '../../lib/chainApi';
import { chainMeta } from '../../lib/chain';
import NemSetup from './NemSetup';
import PasswordDialog from '../../components/PasswordDialog';
import WatchAddressEmpty from './WatchAddressEmpty';
import { useNoKey, useWatchOnly } from '../../hooks/useWatchOnly';
import { getBalanceCardMosaic, getBalanceHidden, getHomeCache, setBalanceCardMosaic, setBalanceHidden, setHomeCache } from '../../lib/homeCache';
import { cardRadius } from '../../theme/cardRadius';

export default function Home() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  // mijin v2 has no built-in nodes: until a node is connected (設定 > ノード) nothing can be read or sent.
  const mijinSetupNeeded = useAppStore((s) => s.network === 'mijin' && s.mijinParams === null);
  // Which section (保有モザイク / インボイス / 送る / 履歴) is expanded - one at a time.
  const panel = useAppStore((s) => s.homePanel);
  const setHomePanel = useAppStore((s) => s.setHomePanel);
  const clearReceiverAddress = useAppStore((s) => s.clearReceiverAddress);
  const clearSendDraft = useAppStore((s) => s.clearSendDraft);
  const setSendMosaicId = useAppStore((s) => s.setSendMosaicId);
  const { xymBalance, mosaicCount, balances, fetchXymBalance, hydrateBalances } = useSymbolBalance();
  // Reading the chain / network from the store re-renders Home when either is switched.
  const network = useAppStore((st) => st.network);
  const chain = useAppStore((st) => st.chain);
  const nativeSymbol = chainMeta(chain).currencySymbol;
  // The balance card shows the currency (XYM / XEM) unless another mosaic the wallet holds was picked from its menu.
  const [cardMosaic, setCardMosaic] = useState(() => getBalanceCardMosaic(chain, network));
  useEffect(() => { setCardMosaic(getBalanceCardMosaic(chain, network)); }, [chain, network]);
  const cardOptions = balances.filter((b, i) => i === 0 || b.amount > 0n);
  const sameId = (a: string, b: string) => a.toUpperCase() === b.toUpperCase();
  const cardPicked = cardMosaic === '' ? undefined : cardOptions.find((b, i) => i > 0 && sameId(b.id, cardMosaic));
  const cardSymbol = cardPicked ? cardPicked.symbol : nativeSymbol;
  const cardAmount = cardPicked ? cardPicked.balance : xymBalance;
  const cardDivisibility = cardPicked ? cardPicked.divisibility : 6;
  const cardOthers = balances.length > 0
    ? balances.filter((b, i) => b.amount > 0n && (cardPicked ? !sameId(b.id, cardPicked.id) : i > 0)).length
    : mosaicCount;
  // 残高を隠す: the amount on the balance card (and in its menu) is replaced by dots until it is shown again.
  const [balanceHidden, setBalanceHiddenState] = useState(getBalanceHidden);
  const toggleBalanceHidden = () => { const next = !balanceHidden; setBalanceHiddenState(next); setBalanceHidden(next); };
  const MASK = '••••••';
  // Showing a mosaic on the balance card (from 保有モザイク) also brings a hidden balance back.
  const pickCardMosaic = (id: string) => {
    setCardMosaic(id); setBalanceCardMosaic(chain, network, id);
    if (balanceHidden) { setBalanceHiddenState(false); setBalanceHidden(false); }
  };
  // 閲覧用プロファイル（アドレスだけ）：署名が要る「送る」やハーベスト設定は出さない。
  const watchOnly = useWatchOnly();
  // QRコードのインポート reads signing QR codes (Symbol only); a view-only or Ledger profile cannot sign them.
  const noKey = useNoKey();
  const [showImportQr, setShowImportQr] = useState(false);
  // 秘密鍵が無いプロファイル（閲覧用・Ledger）：署名QR・トランザクションURIの取り込みは、秘密鍵で署名する機能なので出さない。

  const [loadingBalance, setLoadingBalance] = useState(false);
  const [balanceFailed, setBalanceFailed] = useState(false);
  const [address, setAddress] = useState('');
  const [walletName, setWalletName] = useState('');
  // 同じプロファイルのアカウント一覧（名前の「∨」から選べる）。
  const [accountList, setAccountList] = useState<Wallet[]>([]);
  const [activeAccountId, setActiveAccountId] = useState('');
  const [accountMenu, setAccountMenu] = useState<HTMLElement | null>(null);
  // 一覧に出す各アカウントの残高（開いたときに読む）。
  const [listBalances, setListBalances] = useState<Record<string, string>>({});
  // 「アカウントの追加」：次のインデックスをこの一覧の下に足す（アカウント画面へは移動しない）。
  const [deriveNext, setDeriveNext] = useState(false);
  // 各行の「⋮」メニュー（対象のアカウントと、押したボタン）。
  const [rowMenu, setRowMenu] = useState<{ el: HTMLElement; w: Wallet } | null>(null);
  const [adding, setAdding] = useState(false);
  // 秘密鍵でインポートしたプロファイル（ニーモニックなし）：インデックスが無いので、インデックスの「アカウントの追加」は出さない（秘密鍵のインポートはアカウント画面）。
  const [keyProfile, setKeyProfile] = useState(false);
  const [addMessage, setAddMessage] = useState('');
  const accountListEndRef = useRef<HTMLDivElement | null>(null);
  const accountRev = useAppStore((s) => s.accountRev);
  const bumpAccountRev = useAppStore((s) => s.bumpAccountRev);
  const [addressCopied, setAddressCopied] = useState(false);
  // Importing a signing QR code / transaction URI is a Symbol feature that needs the key (a view-only profile cannot sign).

  // True when the active profile has no account on the selected chain yet.
  const [noWallet, setNoWallet] = useState(false);
  // ...and that profile is a view-only one (the answer is then to add an address, not to set the chain up).
  const [noWalletWatch, setNoWalletWatch] = useState(false);

  // リボンを切り替えたとき、中身はアニメーションなしでそのまま入れ替わる（開閉・フェードなし）。
  const shown = panel;

  // Addresses are shown in the 6-character groups the wallets of the chain use; copying
  // always copies the plain address.
  const displayedAddress = address ? prettyChainAddress(address) : '';

  const onCopyAddress = useCallback(async () => {
    if (!displayedAddress) return;
    try {
      await navigator.clipboard.writeText(address);
      setAddressCopied(true);
    } catch (e) {
      console.error('Failed to copy address', e);
    }
  }, [address]);

  // カードに出すアカウント名（名前の決まりは、これまでのカードの表示と同じ）。
  const accountLabel = (w: Wallet): string => {
    if (w.watchOnly) {
      // 閲覧用：プロファイル名（アドレスに名前をつけていればそれも添える）。
      return w.accountName ? `${w.name} · ${w.accountName}` : w.name;
    }
    if (w.accountIndex === null) {
      // 秘密鍵でインポートしたアカウント。プロファイルに追加したものだけ、名前を添えて区別する。
      const addedToProfile = w.profileId !== '' && w.profileId !== w.id;
      return addedToProfile ? `${w.name} · ${w.accountName || t('wallet.account_imported')}` : w.name;
    }
    return w.accountName ? `${w.name} · ${w.accountName}` : `${w.name} #${w.accountIndex}`;
  };

  // マイアカウント一覧の各行: 名前をつけたアカウントは、その名前だけを出す（プロファイル名は一覧の見出しに出す）。名前がないものは、これまでどおり。
  const rowLabel = (w: Wallet): string => (w.accountName ? w.accountName : accountLabel(w));
  // 一覧の見出しに出すプロファイル名（同じプロファイルのアカウントは同じ名前）。
  const profileLabel = (accountList.find((w) => w.id === activeAccountId) ?? accountList[0])?.name ?? '';

  useEffect(() => {
    if (accountMenu === null || activeAccountId === '') return undefined;
    let cancelled = false;
    WalletsHelper.isKeyProfile(activeAccountId)
      .then((v) => { if (!cancelled) setKeyProfile(v); })
      .catch(() => { /* 判定できないときは、これまでどおり追加ボタンを出す */ });
    return () => { cancelled = true; };
  }, [accountMenu !== null, activeAccountId]);

  useEffect(() => {
    if (accountMenu === null) return undefined;
    let cancelled = false;
    setListBalances({});
    accountList.forEach(async (w) => {
      let balance = '-';
      try { balance = (await fetchChainBalances(w.address))[0]?.balance ?? '0'; } catch { /* shown as - */ }
      if (!cancelled) setListBalances((prev) => ({ ...prev, [w.id]: balance }));
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountMenu !== null, accountList.length]);

  // 「アカウントの追加」：まだ表示していないシードアカウントのうち、いちばん若いインデックスを1つ表示する。
  // 導出済みの分を使い切っていたら、パスワードを確認して次のインデックスをニーモニックから導出する。
  // どちらも、いま開いている一覧の下に足す（アカウント画面へは移動しない）。
  const afterAccountAdded = async (message: string) => {
    await update();
    bumpAccountRev();
    setAddMessage(message);
    // 追加された行が見えるように、一覧のいちばん下へ。
    setTimeout(() => accountListEndRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 50);
  };

  const onAddAccount = async () => {
    if (adding) return;
    // 閲覧用プロファイルはインデックスを持たない（アドレスの追加はアカウント画面）。
    if (watchOnly) {
      setAccountMenu(null);
      navigate('/account');
      return;
    }
    setAdding(true);
    try {
      const profile = await WalletsHelper.getActiveAny();
      if (!profile) return;
      const list = await WalletsHelper.getProfileWallets(profile.id, chain);
      const next = list
        .filter((w) => w.hidden && w.accountIndex !== null)
        .sort((a, b) => (a.accountIndex ?? 0) - (b.accountIndex ?? 0))[0];
      if (!next) {
        setDeriveNext(true);
        return;
      }
      await WalletsHelper.updateAccount(next.id, { hidden: false });
      await afterAccountAdded(t('account.index_added', { index: next.accountIndex }));
    } catch (e) {
      console.error('Failed to add the next account', e);
      setAddMessage(t('account.add_failed'));
    } finally {
      setAdding(false);
    }
  };

  const deriveNextWithPassword = async (password: string) => {
    setDeriveNext(false);
    setAdding(true);
    try {
      const profile = await WalletsHelper.getActiveAny();
      if (!profile) return;
      const result = await WalletsHelper.addNextDerivedAccount(profile.id, password);
      if (result.status !== 'added') {
        setAddMessage(t(result.status === 'no-mnemonic' ? 'account.add_no_mnemonic' : 'wallet.invalid_key'));
        return;
      }
      await afterAccountAdded(t('account.index_added', { index: result.index }));
    } catch (e) {
      console.error('Failed to derive the next account', e);
      setAddMessage(t('account.add_failed'));
    } finally {
      setAdding(false);
    }
  };

  const onPickAccount = async (w: Wallet) => {
    setAccountMenu(null);
    if (w.id === activeAccountId) return;
    try {
      await WalletsHelper.setActive(w.id);
      bumpAccountRev();
      await update();
    } catch (e) {
      console.error('Failed to switch the active account', e);
    }
  };

  const update = useCallback(async () => {
    const activeWallet = await WalletsHelper.getActive();
    if (activeWallet == null) {
      // The selected chain has no account in this profile yet (NEM not set up): offer to set it up.
      setAddress('');
      setWalletName('');
      setLoadingBalance(false);
      setNoWalletWatch(await WalletsHelper.isActiveWatchOnly());
      setNoWallet(true);
      return;
    }
    setNoWallet(false);
    setAddress(activeWallet.address);
    setWalletName(rowLabel(activeWallet));
    setActiveAccountId(activeWallet.id);
    const profile = await WalletsHelper.getActiveAny();
    const siblings = profile ? await WalletsHelper.getProfileWallets(profile.id, chain) : [];
    setAccountList(siblings.filter((w) => !w.hidden || w.id === activeWallet.id));

    // Show the last-known balance for this wallet instantly (see lib/homeCache.ts) while a
    // fresh fetch runs underneath and silently corrects it. No cache hit -> spinner.
    const cached = getHomeCache(activeWallet.address);
    if (cached) {
      hydrateBalances({ xym: cached.xymBalance, mosaicCount: cached.mosaicCount });
    } else {
      // Another chain / network: do not leave the previous one's balance on screen while this one loads.
      hydrateBalances({ xym: '0', mosaicCount: 0 });
      setLoadingBalance(true);
    }
    setBalanceFailed(false);

    const startedOn = `${useAppStore.getState().chain}:${useAppStore.getState().network}`;
    const balanceResult = await fetchXymBalance().finally(() => setLoadingBalance(false));
    // The chain / network was switched while this was loading: the answer belongs to the previous one (the reload for the new one is already running).
    if (startedOn !== `${useAppStore.getState().chain}:${useAppStore.getState().network}`) return;

    // balanceResult is null only on a transient node failure - keep what was shown before.
    if (balanceResult === null) setBalanceFailed(true);
    setHomeCache(activeWallet.address, {
      xymBalance: balanceResult?.xym ?? cached?.xymBalance ?? '0',
      mosaicCount: balanceResult?.mosaicCount ?? cached?.mosaicCount ?? 0,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchXymBalance, hydrateBalances]);

  // Loads on first show, and again when the chain or the network (mainnet <-> testnet) is switched while Home stays on screen.
  useEffect(() => {
    update();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chain, network]);

  // The node reported something for this account (WebSocket, see components/LiveUpdates.tsx): reload.
  const liveTick = useAppStore((st) => st.liveTick);
  useEffect(() => {
    if (liveTick > 0) void update();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveTick]);

  // Pressing a ribbon expands its section below it (and collapses the others); pressing the
  // expanded one collapses it. Opening 送る from collapsed starts a fresh transfer, with no
  // leftover recipient / amount / message / mosaic.
  const onToggle = (target: Exclude<HomePanel, null>) => {
    if (panel === target) {
      setHomePanel(null);
      return;
    }
    if (target === 'send') {
      clearReceiverAddress();
      clearSendDraft();
      setSendMosaicId('');
    }
    setHomePanel(target);
  };

  // スマホ（iOS / Android）: リボンの横並びは窓が狭く、ごちゃごちゃして分かりにくいので、タイル（2列）にする。
  // タイルを押すとその画面に切り替わり、画面の上の「戻る」でタイルに戻る。PCは今までのリボンのまま。
  const mobile = Environment.isMobile();
  const tileDefs: { key: Exclude<HomePanel, null>; text: string; color: string; iconColor?: string; icon: ReactElement; hidden?: boolean }[] = [
    { key: 'mosaics', text: t('home.mosaics_ribbon'), color: 'nemOrange', iconColor: 'onGradient', icon: <TokenOutlinedIcon /> },
    { key: 'history', text: t('home.transaction_ribbon'), color: 'nemBlue', icon: <ReceiptLongOutlinedIcon /> },
    { key: 'send', text: t('home.send'), color: 'nemGreen', icon: <SendOutlinedIcon />, hidden: watchOnly },
    { key: 'invoice', text: t('home.invoice_ribbon'), color: 'ribbonBlue', icon: <QrCode2Icon /> },
    { key: 'network', text: t('home.network_ribbon'), color: 'nemGreen', icon: <PublicIcon /> },
  ];
  const tileSx = { display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 1, minHeight: 104, px: 0.5, py: 1.5, borderRadius: cardRadius, border: 1, borderColor: 'divider', bgcolor: 'action.hover', textAlign: 'center', width: '100%' } as const;
  const tileCircle = (color: string, iconColor: string | undefined, icon: ReactNode) => (
    <Box sx={{ width: 48, height: 48, borderRadius: '50%', bgcolor: color, display: 'flex', alignItems: 'center', justifyContent: 'center', color: (th) => (iconColor === 'onGradient' ? th.irome.onGradient : th.palette.mode === 'dark' ? th.irome.ink : '#FFFFFF'), '& svg': { fontSize: 26 } }}>
      {icon}
    </Box>
  );
  // 「ネットワーク統計」などが途中で折り返されないよう、語の途中では改行しない（収まらない端末では文字を少し小さくする）。
  const tileLabel = (text: string) => <Typography sx={{ fontSize: 'clamp(0.75rem, 3.6vw, 0.95rem)', fontWeight: 'bold', lineHeight: 1.3, color: 'text.primary', wordBreak: 'keep-all', overflowWrap: 'normal', whiteSpace: 'nowrap' }}>{text}</Typography>;
  const activeTile = tileDefs.find((d) => d.key === panel);

  if (noWallet) {
    return noWalletWatch ? <WatchAddressEmpty onDone={update} /> : <NemSetup onDone={update} />;
  }

  return (
    <Box sx={{ width: '100%', px: { xs: 2, md: 4 } }}>
      {mijinSetupNeeded && (
        <Alert severity="warning" sx={{ mt: 2 }} action={<Button color="inherit" size="small" onClick={() => navigate('/settings/top')}>{t('home.mijin_setup_button')}</Button>}>
          {t('home.mijin_setup_notice')}
        </Alert>
      )}
      <Box sx={{ display: 'flex', flexDirection: 'column', mt: 2 }}>
        <Card sx={{ background: (t) => t.irome.hero, border: 'none', color: (t) => t.irome.heroText, position: 'relative', overflow: 'hidden', textShadow: (t) => t.irome.heroTextShadow }}>
          <Box sx={{ position: 'relative', px: 2, pt: 1.5, pb: 2 }}>
            <Box>
              {walletName && (
                <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', columnGap: 1, mb: 0.75 }}>
                  {/* アカウントが1つだけでも「名前 #0 ⌄」にする（開くと、そこから次のアカウントを足せる）。閲覧用・秘密鍵インポートの単独アカウントは今までどおり名前だけ。 */}
                  {accountList.length > 1 || (accountList.length === 1 && !watchOnly && accountList[0].accountIndex !== null) ? (
                    <>
                      <ButtonBase
                        onClick={(e) => setAccountMenu(e.currentTarget)}
                        aria-haspopup="menu"
                        aria-expanded={accountMenu !== null}
                        aria-label={walletName}
                        sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.25, minWidth: 0, textAlign: 'left', borderRadius: 1 }}
                      >
                        <Typography component="span" sx={{ fontSize: '1.1rem', color: (t) => t.irome.heroText, fontWeight: 'bold', wordBreak: 'break-all', lineHeight: 1.3 }}>
                          {walletName}
                        </Typography>
                        <KeyboardArrowDownIcon sx={{ fontSize: 20, color: (t) => t.irome.heroText, flexShrink: 0 }} />
                      </ButtonBase>
                      <Popover
                        open={accountMenu !== null}
                        anchorEl={accountMenu}
                        onClose={() => setAccountMenu(null)}
                        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
                        transformOrigin={{ vertical: 'top', horizontal: 'left' }}
                        slotProps={{ paper: { sx: { mt: 0.5, p: 1.5, borderRadius: cardRadius, textShadow: 'none', width: 'min(360px, calc(100vw - 32px))', maxHeight: '70vh', display: 'flex', flexDirection: 'column' } } }}
                      >
                        <Typography noWrap sx={{ color: 'text.secondary', fontSize: '0.95rem', px: 0.5, mb: 1 }}>{profileLabel || t('account.my_accounts')}</Typography>
                        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5, flexGrow: 1, overflowY: 'auto' }}>
                          {accountList.map((w) => {
                            const active = w.id === activeAccountId;
                            const full = prettyChainAddress(w.address);
                            const compact = w.address.length > 14 ? `${w.address.slice(0, 6)}...${w.address.slice(-4)}` : full;
                            const bal = listBalances[w.id];
                            return (
                              <ButtonBase
                                key={w.id}
                                component="div"
                                onClick={() => { void onPickAccount(w); }}
                                sx={{ display: 'flex', alignItems: 'center', gap: 1.5, textAlign: 'left', width: '100%', borderRadius: cardRadius, px: 1.5, py: 1.25, border: active ? 2 : 1, borderColor: active ? 'primary.main' : 'divider', bgcolor: active ? 'action.selected' : 'transparent', color: 'text.primary' }}
                              >
                                <Box sx={{ width: 44, height: 44, flexShrink: 0, borderRadius: 1.5, bgcolor: 'action.hover', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold', fontSize: '0.95rem', color: 'text.secondary' }}>
                                  {w.accountIndex !== null ? `#${w.accountIndex}` : '•'}
                                </Box>
                                <Box sx={{ minWidth: 0, flexGrow: 1 }}>
                                  <Typography noWrap sx={{ fontSize: '1.05rem', lineHeight: 1.3 }}>{rowLabel(w)}</Typography>
                                  <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, mt: 0.5, px: 1, py: 0.25, borderRadius: 999, bgcolor: 'action.hover', color: 'text.secondary', maxWidth: '100%' }}>
                                    <Typography noWrap sx={{ fontSize: '0.8rem' }}>{compact}</Typography>
                                    <IconButton
                                      size="small"
                                      aria-label={t('addressbook.copy_address')}
                                      onClick={(e) => { e.stopPropagation(); void navigator.clipboard.writeText(w.address).catch(() => undefined); }}
                                      sx={{ p: 0.25, color: 'inherit' }}
                                    >
                                      <ContentCopyIcon sx={{ fontSize: 14 }} />
                                    </IconButton>
                                  </Box>
                                </Box>
                                <Typography sx={{ fontSize: '0.9rem', fontWeight: 'bold', flexShrink: 0, whiteSpace: 'nowrap' }}>{bal === undefined ? '…' : `${bal} ${currencySymbol()}`}</Typography>
                                <IconButton
                                  size="small"
                                  aria-label={t('account.row_menu')}
                                  onClick={(e) => { e.stopPropagation(); setRowMenu({ el: e.currentTarget, w }); }}
                                  sx={{ flexShrink: 0, color: 'text.secondary' }}
                                >
                                  <MoreVertIcon fontSize="small" />
                                </IconButton>
                              </ButtonBase>
                            );
                          })}
                          <div ref={accountListEndRef} />
                        </Box>
                        {keyProfile ? (
                          <>
                            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1.5, textAlign: 'center', lineHeight: 1.6 }}>
                              {t('account.add_unavailable_key_profile')}
                            </Typography>
                            <Button
                              variant="contained"
                              fullWidth
                              onClick={() => { setAccountMenu(null); navigate('/account'); }}
                              sx={{ mt: 1, borderRadius: 999, py: 1, fontSize: '1rem', textTransform: 'none' }}
                            >
                              {t('account.add_import_key')}
                            </Button>
                          </>
                        ) : (
                          <Button
                            variant="contained"
                            fullWidth
                            disabled={adding}
                            onClick={() => { void onAddAccount(); }}
                            sx={{ mt: 1.5, borderRadius: 999, py: 1, fontSize: '1rem', textTransform: 'none' }}
                          >
                            {t('account.add_show_index')}
                          </Button>
                        )}
                      </Popover>
                      <Menu anchorEl={rowMenu?.el ?? null} open={rowMenu !== null} onClose={() => setRowMenu(null)}>
                        <MenuItem
                          onClick={async () => {
                            const target = rowMenu?.w;
                            setRowMenu(null);
                            setAccountMenu(null);
                            if (!target) return;
                            try {
                              if (target.id !== activeAccountId) { await WalletsHelper.setActive(target.id); bumpAccountRev(); }
                            } catch (e) { console.error('Failed to switch the active account', e); }
                            navigate('/account');
                          }}
                        >
                          {t('account.row_open_detail')}
                        </MenuItem>
                      </Menu>
                    </>
                  ) : (
                    <Typography sx={{ fontSize: '1.1rem', color: (t) => t.irome.heroText, fontWeight: 'bold', wordBreak: 'break-all', lineHeight: 1.3 }}>
                      {walletName}
                    </Typography>
                  )}
                  {watchOnly && (
                    <Chip size="small" label={t('watch.badge')} sx={{ height: 20, fontSize: '0.7rem', color: (t) => t.irome.heroText, bgcolor: (t) => t.irome.heroChipBg, textShadow: 'none' }} />
                  )}
                </Box>
              )}
              <Typography sx={{ fontSize: '0.75rem', color: (t) => t.irome.heroTextSoft }}>
                {t('home.address_label')} ({activeNetworkLabel()})
              </Typography>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, minWidth: 0 }}>
                <Typography sx={{ fontSize: '1rem', color: (t) => t.irome.heroText, fontWeight: 'bold', wordBreak: 'break-all', lineHeight: 1.4 }}>
                  {displayedAddress || '-'}
                </Typography>
                {displayedAddress && (
                  <IconButton size="small" onClick={onCopyAddress} aria-label={t('addressbook.copy_address')} sx={{ p: 0.25, color: (t) => t.irome.heroTextSoft, flexShrink: 0 }}>
                    <ContentCopyIcon sx={{ fontSize: 16 }} />
                  </IconButton>
                )}
              </Box>
            </Box>

            <Box sx={{ mt: 2 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
              <Typography sx={{ fontSize: '0.7rem', color: (t) => t.irome.heroTextSoft, wordBreak: 'break-all', textAlign: 'left' }}>
                {cardSymbol} {t('home.balance_ribbon')}
              </Typography>
              <Tooltip title={balanceHidden ? t('home.balance_reveal') : t('home.balance_hide')}>
                <IconButton size="small" onClick={toggleBalanceHidden} aria-label={balanceHidden ? t('home.balance_reveal') : t('home.balance_hide')} aria-pressed={balanceHidden} sx={{ color: (t) => t.irome.heroTextSoft, p: 0.25 }}>
                  {balanceHidden ? <VisibilityOutlinedIcon sx={{ fontSize: 18 }} /> : <VisibilityOffOutlinedIcon sx={{ fontSize: 18 }} />}
                </IconButton>
              </Tooltip>
              </Box>
              {loadingBalance ? (
                <CircularProgress size={22} sx={{ color: (t) => t.irome.heroText, mt: 0.5, display: 'block' }} />
              ) : (
                <Typography sx={{ fontSize: 'xx-large', color: (t) => t.irome.heroText, fontWeight: 'bold', lineHeight: 1.2, wordBreak: 'break-all' }}>
                  {balanceHidden ? MASK : Number(cardAmount).toLocaleString(undefined, { maximumFractionDigits: cardDivisibility })} {cardSymbol}
                </Typography>
              )}
              {cardOthers > 0 && (
                <Typography sx={{ fontSize: '0.8rem', color: (t) => t.irome.heroTextSoft, mt: 0.5 }}>
                  {t('home.other_mosaics', { count: cardOthers })}
                </Typography>
              )}
              {balanceFailed && (
                <Typography sx={{ fontSize: '0.75rem', color: (t) => t.irome.heroText, mt: 0.5 }}>
                  {t(chain === 'nem' ? 'home.balance_failed_nem' : 'home.balance_failed')}
                </Typography>
              )}
            </Box>
          </Box>
        </Card>

        {/* 保有モザイク / 履歴 / 送る / インボイス / ネットワーク統計 ribbons side by side; the pressed one expands below the row. */}
        <Card sx={{ mt: 2, mb: 2 }}>
          {mobile ? (
            !activeTile ? (
              // スマホ: タイル（押すとその画面が開く）
              <Box sx={{ p: 2 }}>
                {/* QRコードのインポート: タイルではなく、これまで通りの右端のアイコン（ポップアップを開く）。Symbol only. */}
                {chain === 'symbol' && !noKey && (
                  <Box sx={{ display: 'flex', justifyContent: 'flex-end', mb: 0.5 }}>
                    <IconButton size="small" aria-label={t('home.import_qr_ribbon')} onClick={() => setShowImportQr(true)}>
                      <QrCodeScannerIcon />
                    </IconButton>
                  </Box>
                )}
              <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 1.5 }}>
                {tileDefs.filter((d) => !d.hidden).map((d) => (
                  <ButtonBase key={d.key} onClick={() => onToggle(d.key)} aria-label={d.text} sx={tileSx}>
                    {tileCircle(d.color, d.iconColor, d.icon)}
                    {tileLabel(d.text)}
                  </ButtonBase>
                ))}
              </Box>
              </Box>
            ) : (
              // スマホ: 開いた画面の見出し（左の矢印でタイルに戻る）
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 1, py: 1 }}>
                <IconButton onClick={() => setHomePanel(null)} aria-label={t('common.back')}>
                  <ArrowBackIcon />
                </IconButton>
                <Typography sx={{ fontSize: '1.05rem', fontWeight: 'bold' }}>{activeTile.text}</Typography>
              </Box>
            )
          ) : (
            // PC: 下線のタブ（押すとその画面が開き、開いているタブをもう一度押すと閉じる）。
            <Box sx={{ display: 'flex', alignItems: 'center', px: { xs: 1, md: 3 }, pt: 0.5 }}>
              <Tabs value={panel ?? false} variant="scrollable" scrollButtons="auto" allowScrollButtonsMobile sx={{ minWidth: 0, flex: 1 }}>
                {tileDefs.filter((d) => !d.hidden).map((d) => (
                  <Tab key={d.key} value={d.key} label={d.text} icon={d.icon} iconPosition="start" onClick={() => onToggle(d.key)} />
                ))}
              </Tabs>
              {/* QRコードのインポート: an icon at the right end of the row; opens a popup (署名・連署のQR、アドレス・請求書のQR). Symbol only. */}
              {chain === 'symbol' && !noKey && (
                <Tooltip title={t('home.import_qr_ribbon')}>
                  <IconButton size="small" aria-label={t('home.import_qr_ribbon')} onClick={() => setShowImportQr(true)} sx={{ ml: 1, flexShrink: 0 }}>
                    <QrCodeScannerIcon />
                  </IconButton>
                </Tooltip>
              )}
            </Box>
          )}

          <Box key={accountRev}>
                {shown === 'mosaics' && (
                  <>
                    <Divider />
                    <MosaicsPanel onShowOnBalanceCard={pickCardMosaic} balanceHidden={balanceHidden} />
                  </>
                )}

                {/* The invoice (a payment-request QR): Symbol and NEM each have their own format. */}
                {shown === 'invoice' && (
                  <>
                    <Divider />
                    <InvoicePanel />
                  </>
                )}

                {shown === 'send' && !watchOnly && (
                  <>
                    <Divider />
                    <SendForm />
                  </>
                )}

                {/* The whole history lives here: the transactions and (Symbol) the harvest rewards. */}
                {shown === 'history' && (
                  <>
                    <Divider />
                    {chain === 'symbol' ? <SymbolHistoryPanel /> : <NemHistoryPanel />}
                  </>
                )}

                {/* ネットワーク統計: chain height, peers, block time … (Symbol: also finalization and fees; NEM: the NIS1 node's figures. Read-only, so view-only profiles see it too). */}
                {shown === 'network' && (
                  <>
                    <Divider />
                    <Suspense fallback={<Box sx={{ display: 'flex', justifyContent: 'center', py: 3 }}><CircularProgress size={24} /></Box>}>
                      {chain === 'symbol' ? <NetworkStatsPanel /> : <NemNetworkStatsPanel />}
                    </Suspense>
                  </>
                )}
          </Box>
        </Card>
      </Box>

      {showImportQr && (
        <Suspense fallback={null}>
          <ImportQrDialog open onClose={() => setShowImportQr(false)} />
        </Suspense>
      )}

      <PasswordDialog
        open={deriveNext}
        mode="check"
        popup
        onClose={() => setDeriveNext(false)}
        onPass={(pw) => { void deriveNextWithPassword(pw); }}
      />
      <Snackbar
        open={addMessage !== ''}
        autoHideDuration={2500}
        onClose={() => setAddMessage('')}
        message={addMessage}
      />
      <Snackbar
        open={addressCopied}
        autoHideDuration={2000}
        onClose={() => setAddressCopied(false)}
        message={t('home.address_copied')}
      />
    </Box>
  );
}
