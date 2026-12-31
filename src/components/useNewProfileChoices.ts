import { useTranslation } from 'react-i18next';
import MenuBookOutlinedIcon from '@mui/icons-material/MenuBookOutlined';
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import AccountBalanceWalletOutlinedIcon from '@mui/icons-material/AccountBalanceWalletOutlined';
import AccountBalanceOutlinedIcon from '@mui/icons-material/AccountBalanceOutlined';
import VerifiedOutlinedIcon from '@mui/icons-material/VerifiedOutlined';
import HowToVoteOutlinedIcon from '@mui/icons-material/HowToVoteOutlined';
import TerminalOutlinedIcon from '@mui/icons-material/TerminalOutlined';
import PetsOutlinedIcon from '@mui/icons-material/PetsOutlined';
import type { Purpose } from '../lib/profilePurpose';

// 「新規プロファイル」の用途と始め方。プロファイル選択のパネル（NewProfilePanel）と、一覧のアイコンで共通。
export function useNewProfileChoices() {
  const { t } = useTranslation();
  const purposes = [
    { key: 'wallet', icon: AccountBalanceWalletOutlinedIcon, title: t('wallet.purpose_wallet_title'), desc: t('wallet.purpose_wallet_desc') },
    { key: 'dao', icon: AccountBalanceOutlinedIcon, title: t('wallet.purpose_dao_title'), desc: t('service.dao_desc') },
    { key: 'apostille', icon: VerifiedOutlinedIcon, title: t('home.nav_apostille'), desc: t('service.apostille_desc') },
    { key: 'voting', icon: HowToVoteOutlinedIcon, title: t('home.nav_voting'), desc: t('service.voting_desc') },
    { key: 'console', icon: TerminalOutlinedIcon, title: t('home.nav_console'), desc: t('service.console_desc') },
    { key: 'nemonster', icon: PetsOutlinedIcon, title: t('home.nav_nemonster'), desc: t('service.nemonster_desc', { context: 'both' }) },
  ] as const;
  // ウォレット作成は 新規作成・インポート・閲覧用、ほかの用途は 新規作成・インポート。
  const methodsOf = (purpose: Purpose | null) => [
    { icon: MenuBookOutlinedIcon, title: t('wallet.new_create_title'), desc: t('wallet.new_create_desc'), to: '/wallet/creation/name' },
    { icon: FileDownloadOutlinedIcon, title: t('wallet.new_import_title'), desc: t('wallet.new_import_desc'), to: '/wallet/login/name' },
    ...(purpose === 'wallet' ? [{ icon: VisibilityOutlinedIcon, title: t('watch.new_title'), desc: t('watch.new_desc'), to: '/wallet/watch' }] : []),
  ];
  return { purposes, methodsOf };
}
