import { useState } from 'react';
import { Box, Button, Card, IconButton, Typography } from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import TokenOutlinedIcon from '@mui/icons-material/TokenOutlined';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Environment } from '../../lib/environment';
import { getProfilePurpose } from '../../lib/profilePurpose';
import { useAppStore } from '../../store/appStore';
import SendForm from '../top/SendForm';
import MosaicsPanel from '../top/MosaicsPanel';
import { getBalanceHidden, setBalanceCardMosaic, setBalanceHidden } from '../../lib/homeCache';

// ホームを開かない用途の画面（DAO・アポスティーユなど）からの「送る」。中身はホームの送金フォームと同じ。
export default function PurposeSend() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const profileKey = useAppStore((s) => s.activeProfileKey);
  // スマホの用途の画面は、下のバーの「ホーム」で戻るので、「戻る」は出さない。
  const hasHomeInBar = Environment.isMobile() && !!(profileKey && getProfilePurpose(profileKey));
  const chain = useAppStore((s) => s.chain);
  const network = useAppStore((s) => s.network);
  // 「保有モザイク」を押すと、同じ画面のまま、入力欄の代わりに一覧を出す。
  const [listing, setListing] = useState(false);
  const [hidden, setHidden] = useState(getBalanceHidden);
  const [formKey, setFormKey] = useState(0); // 一覧でモザイクを選んだら、フォームを作り直して反映する
  const showOnBalanceCard = (id: string) => {
    setBalanceCardMosaic(chain, network, id);
    setBalanceHidden(false);
    setHidden(false);
  };
  const sendPicked = () => {
    setFormKey((n) => n + 1);
    setListing(false);
  };
  return (
    <Box sx={{ width: '100%', px: { xs: 2, md: 4 }, py: 2, boxSizing: 'border-box' }}>
      <Card>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 1, py: 1, borderBottom: 1, borderColor: 'divider' }}>
          {(listing || !hasHomeInBar) && (
            <IconButton onClick={() => (listing ? setListing(false) : navigate(-1))} aria-label={t('common.back')}>
              <ArrowBackIcon />
            </IconButton>
          )}
          <Typography sx={{ fontSize: '1.05rem', fontWeight: 'bold' }}>{t(listing ? 'home.mosaics_ribbon' : 'home.send')}</Typography>
          {!listing && (
            <Button variant="outlined" startIcon={<TokenOutlinedIcon />} onClick={() => setListing(true)} sx={{ ml: 'auto' }}>
              {t('home.mosaics_ribbon')}
            </Button>
          )}
        </Box>
        {listing && <MosaicsPanel onShowOnBalanceCard={showOnBalanceCard} balanceHidden={hidden} onSend={sendPicked} />}
        {/* 一覧を見ている間も、入力した内容は残す。 */}
        <Box sx={{ display: listing ? 'none' : 'block' }}>
          <SendForm key={formKey} hideContacts />
        </Box>
      </Card>
    </Box>
  );
}
