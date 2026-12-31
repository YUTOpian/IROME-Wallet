import { Box, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import BackButton from '../../components/BackButton';
import DiagnosticsPanel from '../console/DiagnosticsPanel';
import { SectionCard } from '../multisig/parts';

// 設定 > 診断ログ。中身は、コンソールの「診断ログ」タブと同じ。
export default function DiagnosticsPage() {
  const { t } = useTranslation();
  return (
    <Box sx={{ minHeight: '100vh', pb: 4 }}>
      <BackButton back="/settings/top" />
      <Box sx={{ px: { xs: 2, md: 4 }, py: 1, textAlign: 'left' }}>
        <Typography sx={{ fontSize: '1.4rem', fontWeight: 400, mb: 2 }}>{t('console.tab_diag')}</Typography>
        <SectionCard><DiagnosticsPanel visible /></SectionCard>
      </Box>
    </Box>
  );
}
