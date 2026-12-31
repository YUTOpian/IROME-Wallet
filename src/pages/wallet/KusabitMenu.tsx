import { Box } from '@mui/material';
import AccountBalanceWalletOutlinedIcon from '@mui/icons-material/AccountBalanceWalletOutlined';
import AccountBalanceOutlinedIcon from '@mui/icons-material/AccountBalanceOutlined';
import VerifiedOutlinedIcon from '@mui/icons-material/VerifiedOutlined';
import HowToVoteOutlinedIcon from '@mui/icons-material/HowToVoteOutlined';
import TerminalOutlinedIcon from '@mui/icons-material/TerminalOutlined';
import PetsOutlinedIcon from '@mui/icons-material/PetsOutlined';
import ReceiptLongOutlinedIcon from '@mui/icons-material/ReceiptLongOutlined';
import DrawOutlinedIcon from '@mui/icons-material/DrawOutlined';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import IromeStage from '../../components/irome/IromeStage';
import ChoiceCard, { choiceGridSx } from '../../components/ChoiceCard';
import { PURPOSE_PATHS } from '../../lib/profilePurpose';
import { taxAvailable } from '../../lib/tax/availability';

// Kusabit Wallet でログインした直後の機能選択。アカウントは Kusabit Wallet のものを使い、新規作成はしない。
export default function KusabitMenu() {
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const features = [
    { to: PURPOSE_PATHS.wallet, icon: AccountBalanceWalletOutlinedIcon, title: t('kusabit_menu.wallet'), desc: t('wallet.purpose_wallet_desc') },
    { to: PURPOSE_PATHS.dao, icon: AccountBalanceOutlinedIcon, title: t('home.nav_dao'), desc: t('service.dao_desc') },
    { to: PURPOSE_PATHS.apostille, icon: VerifiedOutlinedIcon, title: t('home.nav_apostille'), desc: t('service.apostille_desc') },
    { to: PURPOSE_PATHS.voting, icon: HowToVoteOutlinedIcon, title: t('home.nav_voting'), desc: t('service.voting_desc') },
    { to: PURPOSE_PATHS.console, icon: TerminalOutlinedIcon, title: t('home.nav_console'), desc: t('service.console_desc') },
    { to: PURPOSE_PATHS.nemonster, icon: PetsOutlinedIcon, title: t('home.nav_nemonster'), desc: t('service.nemonster_desc', { context: 'symbol' }) },
    // 税計算は日本語のときだけ使える（プロファイル選択画面のボタンと同じ条件）。
    ...(taxAvailable(i18n.language) ? [{ to: '/tax', icon: ReceiptLongOutlinedIcon, title: t('home.nav_tax'), desc: t('kusabit_menu.tax_desc') }] : []),
    { to: '/signed-message', icon: DrawOutlinedIcon, title: t('kusabit_menu.signmsg'), desc: t('kusabit_menu.signmsg_desc') },
  ];

  return (
    <IromeStage onBack={() => navigate('/wallet/select', { replace: true })} back="/wallet/select" title={t('sss.new_title')} maxWidth={900}>
      <Box sx={{ ...choiceGridSx, gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', md: 'repeat(3, minmax(0, 1fr))' } }}>
        {features.map((f) => (
          <ChoiceCard key={f.to} icon={f.icon} title={f.title} desc={f.desc} onClick={() => navigate(f.to)} />
        ))}
      </Box>
    </IromeStage>
  );
}
