import { lazy, Suspense, useState } from 'react';
import type { ReactNode } from 'react';
import { Box, Button, ButtonBase, Popover, Typography, useTheme } from '@mui/material';
import SettingsOutlinedIcon from '@mui/icons-material/SettingsOutlined';
import LogoutOutlinedIcon from '@mui/icons-material/LogoutOutlined';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import MessageDialog from './MessageDialog';
import { lockAllLogins } from '../lib/loginLock';

const SettingsTop = lazy(() => import('../pages/settings/SettingsTop'));

// 設定とログアウトは、PC は上のバーの右、スマホは下のバーの右端に置く（マークだけでは分からないので、文字も書く）。
// 狭い画面は、アイコンの下に小さな文字を重ねて横幅を節約する。広い画面は、アイコンと文字を横に並べる。
const buttonSx = {
  minWidth: { xs: 40, sm: 0 }, px: { xs: 0.25, sm: 1.25 }, py: 0, whiteSpace: 'nowrap', fontWeight: 700, color: 'text.primary',
  flexDirection: { xs: 'column', sm: 'row' }, justifyContent: 'center', alignSelf: 'stretch', lineHeight: 1.1, fontSize: { xs: '0.6rem', sm: '1rem' },
  '& .MuiButton-startIcon': { m: 0, mr: { sm: 0.5 } },
  '& .MuiButton-startIcon > svg': { fontSize: 20 },
  '& .MuiButton-endIcon': { display: { xs: 'none', sm: 'inherit' }, ml: 0.25 },
} as const;

// bottom: スマホの下のバーに並べる形。渡さなければ上のバー（PC）の形。
export default function TopActions({ bottom = false }: { bottom?: boolean }) {
  const theme = useTheme();
  const M = theme.irome.menu;
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [confirm, setConfirm] = useState(false);
  // 上のバー（PC）では、設定もログアウトも押したボタンの下に出す。
  const [settingsAnchor, setSettingsAnchor] = useState<HTMLElement | null>(null);
  const [settingsUsed, setSettingsUsed] = useState(false); // 一度開いたら残す（閉じるときの動きのため）
  const [logoutAnchor, setLogoutAnchor] = useState<HTMLElement | null>(null);
  const logout = () => { setConfirm(false); setLogoutAnchor(null); lockAllLogins(); navigate('/wallet/select', { replace: true }); };
  const logoutTexts = () => t('settings.logout_confirm_message', { returnObjects: true }) as string[];
  const inSettings = useLocation().pathname.startsWith('/settings');
  const bottomItem = (label: string, icon: ReactNode, onClick: () => void, active = false) => (
    <ButtonBase onClick={onClick} aria-current={active ? 'page' : undefined} sx={{ flex: 1, minWidth: 0, flexDirection: 'column', justifyContent: 'center', gap: 0.25, color: active ? M.text : M.icon }}>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 52, height: 32, borderRadius: 16, color: active ? M.activeText ?? theme.irome.onGradient : 'inherit', background: active ? M.activeGradient : 'transparent' }}>{icon}</Box>
      <Typography noWrap sx={{ fontSize: '0.75rem', lineHeight: 1.2, maxWidth: '100%', px: 0.5, fontWeight: active ? 700 : 400, color: M.text }}>{label}</Typography>
    </ButtonBase>
  );
  const dialog = (
      <MessageDialog
        open={confirm}
        title={t('settings.logout_confirm_title')}
        texts={logoutTexts()}
        selectable
        onClose={logout}
        onCancel={() => setConfirm(false)}
      />
  );
  if (bottom) {
    return (
      <>
        {bottomItem(t('common.settings'), <SettingsOutlinedIcon sx={{ fontSize: 28 }} />, () => navigate('/settings/top'), inSettings)}
        {bottomItem(t('settings.logout'), <LogoutOutlinedIcon sx={{ fontSize: 28 }} />, () => setConfirm(true))}
        {dialog}
      </>
    );
  }
  return (
    <Box sx={{ gridColumn: 3, gridRow: 1, justifySelf: 'end', display: 'flex', alignItems: 'stretch', flexShrink: 0, pr: 0.5 }}>
      <Button size="small" startIcon={<SettingsOutlinedIcon />} endIcon={<ExpandMoreIcon />} onClick={(e) => { setSettingsUsed(true); setSettingsAnchor(e.currentTarget); }} aria-haspopup="menu" aria-current={inSettings ? 'page' : undefined} sx={{ ...buttonSx, ...(inSettings && { color: 'primary.main', bgcolor: 'action.selected' }) }}>
        {t('common.settings')}
      </Button>
      <Button size="small" startIcon={<LogoutOutlinedIcon />} endIcon={<ExpandMoreIcon />} onClick={(e) => setLogoutAnchor(e.currentTarget)} aria-haspopup="dialog" sx={buttonSx}>
        {t('settings.logout')}
      </Button>
      {settingsUsed && (
        <Suspense fallback={null}>
          <SettingsTop menu={{ anchorEl: settingsAnchor, onClose: () => setSettingsAnchor(null) }} />
        </Suspense>
      )}
      <Popover
        open={logoutAnchor !== null}
        anchorEl={logoutAnchor}
        onClose={() => setLogoutAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        <Box sx={{ p: 2, width: 'min(300px, calc(100vw - 32px))' }}>
          {logoutTexts().map((line) => <Typography key={line} variant="body2" sx={{ mb: 0.5 }}>{line}</Typography>)}
          <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1, mt: 1.5 }}>
            <Button size="small" onClick={() => setLogoutAnchor(null)}>{t('common.cancel')}</Button>
            <Button size="small" variant="contained" onClick={logout}>{t('settings.logout')}</Button>
          </Box>
        </Box>
      </Popover>
    </Box>
  );
}
