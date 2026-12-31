import { Box, Button } from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAppStore } from '../store/appStore';
import { useKusabitProfile } from '../hooks/useKusabitProfile';

/** Kusabit Wallet でログイン中の各画面に出す、機能選択画面へ戻るボタン。 */
export default function KusabitMenuBack() {
  const kusabit = useKusabitProfile();
  const chain = useAppStore((s) => s.chain);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { t } = useTranslation();
  // 機能選択は Symbol の機能なので、NEM では出さない。
  if (!kusabit || chain === 'nem' || pathname.startsWith('/wallet/') || pathname === '/welcome') return null;
  return (
    <Box sx={{ px: { xs: 1, md: 3 }, pt: 1.5 }}>
      <Button onClick={() => navigate('/wallet/kusabit')} startIcon={<ArrowBackIcon />} color="primary" sx={{ fontWeight: 'bold' }}>
        {t('kusabit_menu.back')}
      </Button>
    </Box>
  );
}
