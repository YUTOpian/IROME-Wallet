import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Box, Button, Card, CircularProgress, IconButton, Tooltip, Typography } from '@mui/material';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import SendOutlinedIcon from '@mui/icons-material/SendOutlined';
import TokenOutlinedIcon from '@mui/icons-material/TokenOutlined';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined';
import { useTranslation } from 'react-i18next';
import { WalletsHelper } from '../lib/storage';
import { prettyChainAddress } from '../lib/chainApi';
import { chainMeta } from '../lib/chain';
import { getBalanceCardMosaic, getBalanceHidden, setBalanceHidden } from '../lib/homeCache';
import { Environment } from '../lib/environment';
import { getProfilePurpose } from '../lib/profilePurpose';
import { useSymbolBalance } from '../hooks/useSymbolBalance';
import { useWatchOnly } from '../hooks/useWatchOnly';
import { useAppStore } from '../store/appStore';

// DAO / アポスティーユなどの用途の画面は、ホームを開かないので、ホームと同じ見た目の残高カードと「送る」をここに出す。
// balance: 残高カードに出すモザイクと「残高を隠す」を呼び出し元が持つとき（保有モザイクの画面）。
export default function PurposeAddressCard({ balance }: { balance?: { mosaicId: string; hidden: boolean; onToggleHidden: () => void } } = {}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const chain = useAppStore((s) => s.chain);
  const network = useAppStore((s) => s.network);
  const accountRev = useAppStore((s) => s.accountRev);
  const liveTick = useAppStore((s) => s.liveTick);
  const watchOnly = useWatchOnly();
  const { balances, fetchXymBalance, hydrateBalances } = useSymbolBalance();
  const [address, setAddress] = useState('');
  const [failed, setFailed] = useState(false);
  const [ownHidden, setOwnHidden] = useState(getBalanceHidden);

  useEffect(() => {
    let cancelled = false;
    hydrateBalances({ xym: '0', mosaicCount: 0 }); // 別のアカウントの残高を残さない
    setFailed(false);
    (async () => {
      const wallet = await WalletsHelper.getActive();
      if (cancelled) return;
      setAddress(wallet?.address ?? '');
      if (wallet && (await fetchXymBalance()) === null && !cancelled) setFailed(true);
    })().catch((e) => console.error('Failed to read the balance', e));
    return () => { cancelled = true; };
  }, [chain, network, accountRev, liveTick, pathname, fetchXymBalance, hydrateBalances]);

  const profileKey = useAppStore((s) => s.activeProfileKey);
  const sendInBottomBar = Environment.isMobile() && !!(profileKey && getProfilePurpose(profileKey)?.purpose);

  if (!address) return null;

  const native = balances[0];
  // ホームと同じく、保有モザイクの「残高表示」で選んだモザイクを出す（持っていなければ通貨）。
  const mosaicId = (balance ? balance.mosaicId : getBalanceCardMosaic(chain, network)).toUpperCase();
  const picked = mosaicId === '' ? undefined : balances.find((b, i) => i > 0 && b.amount > 0n && b.id.toUpperCase() === mosaicId);
  const shownBalance = picked ?? native;
  const symbol = picked ? picked.symbol : chainMeta(chain).currencySymbol;
  const others = balances.filter((b, i) => b.amount > 0n && (picked ? b.id !== picked.id : i > 0)).length;
  const hidden = balance ? balance.hidden : ownHidden;
  const toggleHidden = balance ? balance.onToggleHidden : () => { setOwnHidden(!hidden); setBalanceHidden(!hidden); };
  const openSend = () => {
    const app = useAppStore.getState();
    app.clearReceiverAddress();
    app.clearSendDraft();
    app.setSendMosaicId('');
    navigate('/wallet/send');
  };

  // 上のバーとの間は、ウォレットのホームの残高カードと同じだけ空ける。
  return (
    <Box sx={{ px: { xs: 2, md: 4 }, pt: 3, mb: 2 }}>
      <Card sx={{ background: (th) => th.irome.hero, border: 'none', color: (th) => th.irome.heroText, textShadow: (th) => th.irome.heroTextShadow, textAlign: 'left' }}>
        <Box sx={{ px: 2, pt: 1.5, pb: 2 }}>
          <Typography sx={{ fontSize: '0.82rem', color: (th) => th.irome.heroTextSoft }}>
            {t('home.address_label')}
          </Typography>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, minWidth: 0 }}>
            <Typography sx={{ fontSize: '1rem', color: (th) => th.irome.heroText, fontWeight: 'bold', wordBreak: 'break-all', lineHeight: 1.4 }}>
              {prettyChainAddress(address).replace(/-/g, '')}
            </Typography>
            <IconButton size="small" aria-label={t('addressbook.copy_address')} onClick={() => void navigator.clipboard.writeText(address).catch(() => undefined)} sx={{ p: 0.25, color: (th) => th.irome.heroTextSoft, flexShrink: 0 }}>
              <ContentCopyIcon sx={{ fontSize: 18 }} />
            </IconButton>
          </Box>

          {/* ボタンは残高の右に、下をそろえて置く（下に専用の行を作ると、左側に空きができるため）。 */}
          <Box sx={{ mt: 2, display: 'flex', alignItems: 'flex-end', gap: 1.5 }}>
          <Box sx={{ flex: 1, minWidth: 0 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
            <Typography sx={{ fontSize: '0.77rem', color: (th) => th.irome.heroTextSoft }}>
              {symbol} {t('home.balance_ribbon')}
            </Typography>
            <Tooltip title={hidden ? t('home.balance_reveal') : t('home.balance_hide')}>
              <IconButton size="small" onClick={toggleHidden} aria-label={hidden ? t('home.balance_reveal') : t('home.balance_hide')} aria-pressed={hidden} sx={{ color: (th) => th.irome.heroTextSoft, p: 0.25 }}>
                {hidden ? <VisibilityOutlinedIcon sx={{ fontSize: 20 }} /> : <VisibilityOffOutlinedIcon sx={{ fontSize: 20 }} />}
              </IconButton>
            </Tooltip>
          </Box>
          {!native && !failed ? (
            <CircularProgress size={22} sx={{ color: (th) => th.irome.heroText, mt: 0.5, display: 'block' }} />
          ) : (
            <Typography sx={{ fontSize: 'xx-large', color: (th) => th.irome.heroText, fontWeight: 'bold', lineHeight: 1.2, wordBreak: 'break-all' }}>
              {hidden ? '••••••' : shownBalance ? Number(shownBalance.balance).toLocaleString(undefined, { maximumFractionDigits: picked ? picked.divisibility : 6 }) : '-'} {symbol}
            </Typography>
          )}
          {others > 0 && (
            <Typography sx={{ fontSize: '0.87rem', color: (th) => th.irome.heroTextSoft, mt: 0.5 }}>
              {t('home.other_mosaics', { count: others })}
            </Typography>
          )}
          {failed && (
            <Typography sx={{ fontSize: '0.82rem', mt: 0.5 }}>{t(chain === 'nem' ? 'home.balance_failed_nem' : 'home.balance_failed')}</Typography>
          )}

          </Box>
          {/* 閲覧用プロファイルは送る画面が無いので、保有モザイクはここから開く。 */}
          {watchOnly && pathname !== '/wallet/mosaics' && (
            <Box sx={{ flexShrink: 0 }}>
              <Button variant="contained" startIcon={<TokenOutlinedIcon />} onClick={() => navigate('/wallet/mosaics')} sx={{ textShadow: 'none' }}>{t('home.mosaics_ribbon')}</Button>
            </Box>
          )}
          {/* スマホの用途の画面では、「送る」は下のバーにある。 */}
          {!watchOnly && !sendInBottomBar && (
            <Box sx={{ flexShrink: 0 }}>
              <Button variant="contained" startIcon={<SendOutlinedIcon />} onClick={openSend} sx={{ textShadow: 'none' }}>{t('home.send')}</Button>
            </Box>
          )}
          </Box>
        </Box>
      </Card>
    </Box>
  );
}
