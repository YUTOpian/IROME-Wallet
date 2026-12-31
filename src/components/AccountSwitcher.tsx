import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Box, Button, ButtonBase, IconButton, Menu, MenuItem, Popover, Snackbar, Typography } from '@mui/material';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAppStore } from '../store/appStore';
import { WalletsHelper } from '../lib/storage';
import type { Wallet } from '../lib/wallet';
import { currencySymbol, fetchChainBalances, prettyChainAddress } from '../lib/chainApi';
import { rowLabel, shortAccountLabel } from '../lib/accountLabel';
import { cardRadius } from '../theme/cardRadius';
import PasswordDialog from './PasswordDialog';
import WatchAddressDialog from './WatchAddressDialog';
import ImportKeyDialog from '../pages/account/ImportKeyDialog';
import { useKusabitExternal } from '../hooks/useWatchOnly';
import { getProfilePurpose, PURPOSE_PATHS } from '../lib/profilePurpose';
import type { Purpose } from '../lib/profilePurpose';
import MobileBackBar from './MobileBackBar';
import { useBackClose } from '../hooks/useBackClose';

const AccountDetailDialog = lazy(() => import('../pages/account/AccountDetailDialog'));

const PURPOSE_LABELS: Record<Purpose, string> = {
  wallet: 'home.kind_wallet', dao: 'home.nav_dao', apostille: 'home.nav_apostille',
  voting: 'home.nav_voting', console: 'home.nav_console', nemonster: 'home.nav_nemonster',
};

// 上のバーのプロファイルの種類（ウォレット / DAO など）とプロファイル名、右に使用中のアカウント名。押すと、アカウントの選択・詳細・追加・秘密鍵のインポート。
export default function AccountSwitcher() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const chain = useAppStore((s) => s.chain);
  const network = useAppStore((s) => s.network);
  const accountRev = useAppStore((s) => s.accountRev);
  const profileKey = useAppStore((s) => s.activeProfileKey);
  const bumpAccountRev = useAppStore((s) => s.bumpAccountRev);

  const [profileLabel, setProfileLabel] = useState('');
  const [activeLabel, setActiveLabel] = useState('');
  const [accountList, setAccountList] = useState<Wallet[]>([]);
  const [activeAccountId, setActiveAccountId] = useState('');
  const [accountMenu, setAccountMenu] = useState<HTMLElement | null>(null);
  // 一覧に出す各アカウントの残高（開いたときに読む）。
  const [listBalances, setListBalances] = useState<Record<string, string>>({});
  // 「アカウントの追加」で、導出済みの分を使い切ったあとのパスワード確認。
  const [deriveNext, setDeriveNext] = useState(false);
  // 各行の「⋮」メニュー（対象のアカウントと、押したボタン）。
  const [rowMenu, setRowMenu] = useState<{ el: HTMLElement; w: Wallet } | null>(null);
  const [adding, setAdding] = useState(false);
  // 秘密鍵でインポートしたプロファイル（ニーモニックなし）：インデックスが無いので「アカウントの追加」は出さない。
  const [keyProfile, setKeyProfile] = useState(false);
  const [watchProfile, setWatchProfile] = useState(false);
  const [addMessage, setAddMessage] = useState('');
  const [detailId, setDetailId] = useState('');
  const [importTarget, setImportTarget] = useState<{ id: string; profileKey: string } | null>(null);
  const [watchTarget, setWatchTarget] = useState('');
  const accountListEndRef = useRef<HTMLDivElement | null>(null);

  const reload = useCallback(async () => {
    const profile = await WalletsHelper.getActiveAny();
    if (!profile) { setProfileLabel(''); setActiveLabel(''); setAccountList([]); return; }
    const active = await WalletsHelper.getActive();
    const siblings = await WalletsHelper.getProfileWallets(profile.id, chain);
    setProfileLabel(profile.name);
    setActiveLabel(active ? shortAccountLabel(t, active) : '');
    setWatchProfile(profile.watchOnly);
    setKeyProfile(await WalletsHelper.isKeyProfile(profile.id));
    setActiveAccountId(active?.id ?? '');
    setAccountList(siblings.filter((w) => !w.hidden || w.id === active?.id));
  }, [chain, t]);

  useEffect(() => {
    reload().catch((e) => console.error('Failed to load the accounts', e));
  }, [reload, network, accountRev, pathname]);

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
  }, [accountMenu !== null, accountList.length, network]);

  const kusabit = useKusabitExternal();

  // Kusabit のプロファイルは用途を持たず、機能選択画面から各機能を開くので、開いている画面の種類を出す。
  const openedKind = kusabit
    ? (Object.keys(PURPOSE_PATHS) as Purpose[]).find((p) => p !== 'wallet' && (pathname === PURPOSE_PATHS[p] || pathname.startsWith(`${PURPOSE_PATHS[p]}/`)))
    : undefined;
  const kind: Purpose = (profileKey ? getProfilePurpose(profileKey)?.purpose : undefined) ?? openedKind ?? 'wallet';

  // 使うアカウントが変わったあと：開いている画面は読み直す（MenuShell が accountRev で作り直す）。
  // 送金の確認・取引の詳細は前のアカウントの内容なので、ホームに戻る。
  const afterSwitch = () => {
    if (pathname.startsWith('/send') || pathname.startsWith('/transaction')) navigate('/top', { replace: true });
    bumpAccountRev();
  };

  const afterAccountAdded = async (message: string) => {
    await reload();
    bumpAccountRev();
    setAddMessage(message);
    // 追加された行が見えるように、一覧のいちばん下へ。
    setTimeout(() => accountListEndRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 50);
  };

  const onAddAccount = async () => {
    if (adding) return;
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

  const openImport = async () => {
    setAccountMenu(null);
    const profile = await WalletsHelper.getActiveAny();
    if (profile) setImportTarget({ id: profile.id, profileKey: profile.profileKey });
  };

  const openWatchAdd = async () => {
    setAccountMenu(null);
    const profile = await WalletsHelper.getActiveAny();
    if (profile) setWatchTarget(profile.id);
  };

  // インポートしたアカウントは、そのまま使うアカウントにする。
  const onImported = async (id: string) => {
    await WalletsHelper.setActive(id);
    afterSwitch();
  };

  const onAccountChanged = async () => {
    await reload();
    bumpAccountRev();
  };

  const onPickAccount = async (w: Wallet) => {
    setAccountMenu(null);
    if (w.id === activeAccountId) return;
    try {
      await WalletsHelper.setActive(w.id);
      afterSwitch();
    } catch (e) {
      console.error('Failed to switch the active account', e);
    }
  };

  // 後に作った方（行のメニュー）が先に閉じる。
  useBackClose(accountMenu !== null, () => setAccountMenu(null));
  useBackClose(rowMenu !== null, () => setRowMenu(null));

  return (
    <>
      {profileLabel !== '' && (
        <ButtonBase
          onClick={(e) => setAccountMenu(e.currentTarget)}
          disabled={accountList.length === 0}
          aria-haspopup="menu"
          aria-expanded={accountMenu !== null}
          sx={{ gridColumn: 1, gridRow: 1, justifySelf: 'start', maxWidth: '100%', display: 'flex', alignItems: 'center', gap: 0.25, height: '100%', minWidth: 0, px: { xs: 1, sm: 1.5 }, textAlign: 'left' }}
        >
          {/* 種類の枠は広い画面だけ。狭い画面は、プロファイル名とアカウント名を2段にして幅を確保する（アカウント名が無ければ、プロファイル名を2行まで出す）。 */}
          <Box component="span" sx={{ display: 'flex', flexDirection: { xs: 'column', sm: 'row' }, alignItems: { xs: 'flex-start', sm: 'center' }, columnGap: 1, minWidth: 0 }}>
            <Typography component="span" noWrap sx={{ display: { xs: 'none', sm: 'block' }, flexShrink: 0, fontSize: '0.85rem', fontWeight: 700, lineHeight: 1.4, px: 0.75, border: 1, borderColor: 'divider', borderRadius: 999, color: 'text.secondary' }}>
              {t(PURPOSE_LABELS[kind])}
            </Typography>
            <Box component="span" sx={{ display: 'flex', flexDirection: { xs: 'column', sm: 'row' }, alignItems: { xs: 'flex-start', sm: 'center' }, minWidth: 0, maxWidth: '100%', lineHeight: { xs: 1.2, sm: 1.5 } }}>
              <Box component="span" sx={{ display: 'flex', alignItems: 'center', gap: 0.25, minWidth: 0, maxWidth: '100%' }}>
                <Typography component="span" sx={{ fontSize: { xs: activeLabel === '' ? '0.85rem' : '0.95rem', sm: '1.1rem' }, fontWeight: 700, lineHeight: 'inherit', color: 'text.primary', minWidth: 0, overflow: 'hidden', display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: { xs: activeLabel === '' ? 2 : 1, sm: 1 }, overflowWrap: 'anywhere' }}>{profileLabel}</Typography>
                {accountList.length > 0 && <KeyboardArrowDownIcon sx={{ fontSize: 20, color: 'text.secondary', flexShrink: 0 }} />}
              </Box>
              {activeLabel !== '' && (
                <Typography component="span" noWrap sx={{ fontSize: { xs: '0.8rem', sm: '1.1rem' }, lineHeight: 'inherit', color: 'text.secondary', minWidth: 0, maxWidth: '100%', ml: { sm: 0.75 } }}>{activeLabel}</Typography>
              )}
            </Box>
          </Box>
        </ButtonBase>
      )}
      <Popover
        open={accountMenu !== null}
        anchorEl={accountMenu}
        onClose={() => setAccountMenu(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        transformOrigin={{ vertical: 'top', horizontal: 'left' }}
        slotProps={{ paper: { sx: { mt: 0.5, p: 1.5, borderRadius: cardRadius, textShadow: 'none', width: 'min(360px, calc(100vw - 32px))', maxHeight: '70vh', display: 'flex', flexDirection: 'column' } } }}
      >
        <MobileBackBar onBack={() => setAccountMenu(null)} />
        <Typography noWrap sx={{ color: 'text.secondary', fontSize: '0.95rem', px: 0.5, mb: 1, flexShrink: 0 }}>{profileLabel || t('account.my_accounts')}</Typography>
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
                  <Typography noWrap sx={{ fontSize: '1.05rem', lineHeight: 1.3 }}>{rowLabel(t, w)}</Typography>
                  <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, mt: 0.5, px: 1, py: 0.25, borderRadius: 999, bgcolor: 'action.hover', color: 'text.secondary', maxWidth: '100%' }}>
                    <Typography noWrap sx={{ fontSize: '0.87rem' }}>{compact}</Typography>
                    <IconButton
                      size="small"
                      aria-label={t('addressbook.copy_address')}
                      onClick={(e) => { e.stopPropagation(); void navigator.clipboard.writeText(w.address).catch(() => undefined); }}
                      sx={{ p: 0.25, color: 'inherit' }}
                    >
                      <ContentCopyIcon sx={{ fontSize: 16 }} />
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
        {watchProfile ? (
          <Button variant="contained" fullWidth onClick={() => { void openWatchAdd(); }} sx={{ mt: 1.5, flexShrink: 0, borderRadius: 999, py: 1, fontSize: '1rem', textTransform: 'none' }}>
            {t('watch.add')}
          </Button>
        ) : kusabit ? null : (
          // Kusabit のプロファイルは、アカウントを Kusabit Wallet で切り替える（ここでは追加・インポートしない）。
          <>
            {keyProfile ? (
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1.5, textAlign: 'center', lineHeight: 1.6 }}>
                {t('account.add_unavailable_key_profile')}
              </Typography>
            ) : (
              <Button variant="contained" fullWidth disabled={adding} onClick={() => { void onAddAccount(); }} sx={{ mt: 1.5, flexShrink: 0, borderRadius: 999, py: 1, fontSize: '1rem', textTransform: 'none' }}>
                {t('account.add_show_index')}
              </Button>
            )}
            <Button variant="outlined" fullWidth onClick={() => { void openImport(); }} sx={{ mt: 1, flexShrink: 0, borderRadius: 999, py: 1, fontSize: '1rem', textTransform: 'none' }}>
              {t('account.add_import_key')}
            </Button>
          </>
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
              if (target.id !== activeAccountId) { await WalletsHelper.setActive(target.id); afterSwitch(); }
            } catch (e) { console.error('Failed to switch the active account', e); }
            setDetailId(target.id);
          }}
        >
          {t('account.row_open_detail')}
        </MenuItem>
      </Menu>
      {detailId !== '' && (
        <Suspense fallback={null}>
          <AccountDetailDialog accountId={detailId} onClose={() => setDetailId('')} onChanged={onAccountChanged} />
        </Suspense>
      )}
      {importTarget && (
        <ImportKeyDialog open profileId={importTarget.id} profileKey={importTarget.profileKey} onClose={() => setImportTarget(null)} onImported={onImported} />
      )}
      <WatchAddressDialog
        open={watchTarget !== ''}
        profileWalletId={watchTarget}
        onClose={() => setWatchTarget('')}
        onAdded={() => { setWatchTarget(''); void onAccountChanged(); }}
      />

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
    </>
  );
}
