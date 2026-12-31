import { useState } from 'react';
import { Box, Card, IconButton, Typography } from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import PurposeAddressCard from '../../components/PurposeAddressCard';
import { getBalanceCardMosaic, getBalanceHidden, setBalanceCardMosaic, setBalanceHidden } from '../../lib/homeCache';
import { getProfilePurpose, PURPOSE_PATHS } from '../../lib/profilePurpose';
import { useWatchOnly } from '../../hooks/useWatchOnly';
import { useAppStore } from '../../store/appStore';
import MosaicsPanel from '../top/MosaicsPanel';

// ホームを開かない用途の画面（DAO・アポスティーユなど）の「保有モザイク」。残高カードと一覧はホームと同じ。
export default function PurposeMosaics() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const chain = useAppStore((s) => s.chain);
  const network = useAppStore((s) => s.network);
  const profileKey = useAppStore((s) => s.activeProfileKey);
  const home = PURPOSE_PATHS[(profileKey && getProfilePurpose(profileKey)?.purpose) || 'wallet'];
  const watchOnly = useWatchOnly(); // 閲覧用は送る画面が無いので、戻り先はメインの画面
  const [hidden, setHidden] = useState(getBalanceHidden);
  const [, setPickCount] = useState(0); // 選び直したら描き直す
  const changeHidden = (next: boolean) => { setHidden(next); setBalanceHidden(next); };
  const pickCardMosaic = (id: string) => {
    setBalanceCardMosaic(chain, network, id);
    setPickCount((n) => n + 1);
    changeHidden(false);
  };
  return (
    <Box sx={{ width: '100%', pb: 2, boxSizing: 'border-box' }}>
      <PurposeAddressCard balance={{ mosaicId: getBalanceCardMosaic(chain, network), hidden, onToggleHidden: () => changeHidden(!hidden) }} />
      <Box sx={{ px: { xs: 2, md: 4 } }}>
        <Card>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 1, py: 1, borderBottom: 1, borderColor: 'divider' }}>
            <IconButton onClick={() => navigate(watchOnly ? home : '/wallet/send')} aria-label={t('common.back')}>
              <ArrowBackIcon />
            </IconButton>
            <Typography sx={{ fontSize: '1.05rem', fontWeight: 'bold' }}>{t('home.mosaics_ribbon')}</Typography>
          </Box>
          <MosaicsPanel onShowOnBalanceCard={pickCardMosaic} balanceHidden={hidden} onSend={() => navigate('/wallet/send')} />
        </Card>
      </Box>
    </Box>
  );
}
