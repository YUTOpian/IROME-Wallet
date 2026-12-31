import { Box, Button } from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import { useTranslation } from 'react-i18next';
import { Environment } from '../lib/environment';

/** スマホ画面だけに出す「戻る」。選択パネルの一番上に置き、スクロールしても残る。 */
export default function MobileBackBar({ onBack }: { onBack: () => void }) {
  const { t } = useTranslation();
  return (
    <Box sx={{ display: Environment.isMobile() ? 'flex' : { xs: 'flex', sm: 'none' }, position: 'sticky', top: 0, zIndex: 2, flexShrink: 0, bgcolor: 'background.paper', borderBottom: 1, borderColor: 'divider', px: 0.5, py: 0.5, mb: 0.5 }}>
      <Button onClick={onBack} startIcon={<ArrowBackIcon />} sx={{ fontWeight: 'bold', minHeight: 44, px: 1.5 }}>
        {t('common.back')}
      </Button>
    </Box>
  );
}
// Menu の中に置いても、最初のフォーカス先にしない。
MobileBackBar.muiSkipListHighlight = true;
