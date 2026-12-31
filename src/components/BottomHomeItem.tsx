import { Box, ButtonBase, Typography, useTheme } from '@mui/material';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { getProfilePurpose, PURPOSE_PATHS } from '../lib/profilePurpose';
import { useAppStore } from '../store/appStore';
import HomeOutlinedIcon from '@mui/icons-material/HomeOutlined';

/** ウォレット以外の用途（スマホ）の下のバーの「ホーム」。その用途のメインの画面へ行く。 */
export default function BottomHomeItem() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const theme = useTheme();
  const M = theme.irome.menu;
  const profileKey = useAppStore((s) => s.activeProfileKey);
  const home = PURPOSE_PATHS[(profileKey && getProfilePurpose(profileKey)?.purpose) || 'wallet'];
  const active = useLocation().pathname === home;
  return (
    <ButtonBase onClick={() => { navigate(home); }} aria-current={active ? 'page' : undefined} sx={{ flex: 1, minWidth: 0, flexDirection: 'column', justifyContent: 'center', gap: 0.25, color: active ? M.text : M.icon }}>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 52, height: 32, borderRadius: 16, color: active ? M.activeText ?? theme.irome.onGradient : 'inherit', background: active ? M.activeGradient : 'transparent' }}>
        <HomeOutlinedIcon sx={{ fontSize: 28 }} />
      </Box>
      <Typography noWrap sx={{ fontSize: '0.75rem', lineHeight: 1.2, fontWeight: active ? 700 : 400, color: M.text }}>{t('home.nav_home')}</Typography>
    </ButtonBase>
  );
}
