import { Box, ButtonBase, Typography, useTheme } from '@mui/material';
import SendOutlinedIcon from '@mui/icons-material/SendOutlined';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useWatchOnly } from '../hooks/useWatchOnly';
import { useAppStore } from '../store/appStore';

/** ウォレット以外の用途（スマホ）の下のバーの「送る」。閲覧用プロファイルには出さない。 */
export default function BottomSendItem() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const theme = useTheme();
  const M = theme.irome.menu;
  const watchOnly = useWatchOnly();
  const active = useLocation().pathname === '/wallet/send';
  if (watchOnly) return null;
  const openSend = () => {
    if (active) return;
    const app = useAppStore.getState();
    app.clearReceiverAddress();
    app.clearSendDraft();
    app.setSendMosaicId('');
    navigate('/wallet/send');
  };
  return (
    <ButtonBase onClick={openSend} aria-current={active ? 'page' : undefined} sx={{ flex: 1, minWidth: 0, flexDirection: 'column', justifyContent: 'center', gap: 0.25, color: active ? M.text : M.icon }}>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 52, height: 32, borderRadius: 16, color: active ? M.activeText ?? theme.irome.onGradient : 'inherit', background: active ? M.activeGradient : 'transparent' }}>
        <SendOutlinedIcon sx={{ fontSize: 28 }} />
      </Box>
      <Typography noWrap sx={{ fontSize: '0.75rem', lineHeight: 1.2, fontWeight: active ? 700 : 400, color: M.text }}>{t('home.send')}</Typography>
    </ButtonBase>
  );
}
