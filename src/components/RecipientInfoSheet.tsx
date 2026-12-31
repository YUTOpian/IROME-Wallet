import { useState } from 'react';
import type { ComponentProps } from 'react';
import { Box, Button, Drawer, IconButton, Typography, useMediaQuery } from '@mui/material';
import type { Theme } from '@mui/material/styles';
import CloseIcon from '@mui/icons-material/Close';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import { useTranslation } from 'react-i18next';
import RecipientInfoCard from '../pages/top/RecipientInfoCard';
import MobileBackBar from './MobileBackBar';
import { useBackClose } from '../hooks/useBackClose';

/** 送信画面の「送信先の情報」はボタンを押したときだけ出す（スマホは下から、広い画面は右から）。注意がある場合はボタンの下にも出す。 */
export default function RecipientInfoSheet(props: ComponentProps<typeof RecipientInfoCard>) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  useBackClose(open, () => setOpen(false));
  const { recipient, ownMatch } = props;
  const phone = useMediaQuery((th: Theme) => th.breakpoints.down('sm'));
  const caution = ownMatch
    ? t(ownMatch.active ? 'send.recipient_is_self_title' : 'send.recipient_is_own_other_title')
    : recipient && recipient !== 'loading' && !recipient.exists ? t('send.newbie_caution_title') : '';
  return (
    <Box sx={{ mt: 1.5 }}>
      <Button fullWidth variant="outlined" color={caution ? 'warning' : 'primary'} startIcon={caution ? <WarningAmberIcon /> : <InfoOutlinedIcon />} onClick={() => setOpen(true)} sx={{ minHeight: 44 }}>
        {t('send.recipient_info_title')}
      </Button>
      {caution && <Typography variant="body2" align="center" sx={{ mt: 0.5, color: 'warning.main', fontWeight: 700 }}>{caution}</Typography>}
      <Drawer anchor={phone ? 'bottom' : 'right'} open={open} onClose={() => setOpen(false)} sx={{ zIndex: (th) => th.zIndex.modal + 1 }} slotProps={{ paper: { sx: phone ? { maxHeight: '85dvh', borderRadius: '20px 20px 0 0' } : { width: 440 } } }}>
        <MobileBackBar onBack={() => setOpen(false)} />
        {!phone && (
          <Box sx={{ display: 'flex', justifyContent: 'flex-end', p: 1 }}>
            <IconButton aria-label={t('common.close')} onClick={() => setOpen(false)}><CloseIcon /></IconButton>
          </Box>
        )}
        <Box sx={{ px: 1.5, pb: 'calc(16px + env(safe-area-inset-bottom, 0px))' }}>
          <RecipientInfoCard {...props} />
        </Box>
      </Drawer>
    </Box>
  );
}
