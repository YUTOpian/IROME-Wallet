import type { ReactNode } from 'react';
import { Box, useTheme } from '@mui/material';
import HomeOutlinedIcon from '@mui/icons-material/HomeOutlined';
import DnsOutlinedIcon from '@mui/icons-material/DnsOutlined';
import SwapHorizOutlinedIcon from '@mui/icons-material/SwapHorizOutlined';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAppStore } from '../store/appStore';
import { AccountNavIcon, AggregateNavIcon, HarvestNavIcon, MetadataNavIcon, MosaicNavIcon, MultisigNavIcon, NamespaceNavIcon } from './NavIcons';
import type { ImageKey } from '../theme/customTheme';
import { Environment } from '../lib/environment';
import { useNoKey, useSssProfile, useWatchOnly } from '../hooks/useWatchOnly';

export type MenuItemDef = { id?: 'home' | 'account'; title: string; icon: ReactNode; active: boolean; action: () => void };

/** サイドメニュー・スマホのメニューのシート・ホームのタイルで共通の項目（null は区切り線）。 */
export function useMenuItems(): (MenuItemDef | null)[] {
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  // 送る画面から開いたマイ連絡先（/account?tab=addressbook&pick=1、旧 /addressbook?pick=1 も）は、メニューではホームを選んだ状態にする。
  const pickingContact = (pathname.startsWith('/account') || pathname.startsWith('/addressbook')) && new URLSearchParams(search).get('pick') === '1';
  const { t } = useTranslation();
  const chain = useAppStore((s) => s.chain);
  const network = useAppStore((s) => s.network);
  const setHomePanel = useAppStore((s) => s.setHomePanel);
  // 閲覧用プロファイル（アドレスだけ）では、署名が要る機能はメニューに出さない。
  const watchOnly = useNoKey();
  const pureWatchOnly = useWatchOnly();
  const sssProfile = useSssProfile();
  const theme = useTheme();
  const iconSx = { color: 'inherit', fontSize: 28 };
  // カスタムテーマで、サイドメニューのアイコンを画像に替えていれば、その画像を（32px の枠に収めて）使う。
  const navImages = theme.irome.images;
  const navIcon = (key: ImageKey, fallback: ReactNode): ReactNode =>
    navImages[key] ? <Box component="img" src={navImages[key]} alt="" sx={{ display: 'block', width: 30, height: 30, objectFit: 'contain' }} /> : fallback;
  const items: (MenuItemDef | null)[] = [
    // 受け取る / 送る / 取引履歴 live on Home (the history is a section of Home), so Home also counts as active on those screens and on a transaction's detail.
    { id: 'home', title: t('home.nav_home'), icon: navIcon('navHome', <HomeOutlinedIcon sx={iconSx} />), active: pathname === '/top' || pathname.startsWith('/send') || pathname.startsWith('/transaction') || pickingContact, action: () => { if (Environment.isMobile()) setHomePanel(null); navigate('/top', { replace: true }); } },
    // Order: Home, then アカウント, then モザイク, then ネームスペース, then マルチシグ, then ハーベスト, then アグリゲート (Symbol only).
    // アカウント制限は「アカウント」画面の中にある。メタデータは Symbol のみ、ネームスペースの下に置く（各画面のダイアログからも設定できる）。
    { id: 'account', title: t('wallet.switch'), icon: navIcon('navAccount', <AccountNavIcon />), active: !pickingContact && (pathname.startsWith('/account') || pathname.startsWith('/addressbook')), action: () => navigate('/account') },
    // 上の「アドレス帳」はマイ連絡先（連絡先・ホワイトリスト/ブラックリスト）の画面。
    // Aggregate is a Symbol feature, so NEM mode leaves it out.
    // Mosaics and namespaces are on both chains.
    { title: t('home.nav_mosaic'), icon: navIcon('navMosaic', <MosaicNavIcon />), active: pathname.startsWith('/mosaic'), action: () => navigate('/mosaic') },
    { title: t('home.nav_namespace'), icon: navIcon('navNamespace', <NamespaceNavIcon />), active: pathname.startsWith('/namespace'), action: () => navigate('/namespace') },
    ...(chain === 'symbol' && !watchOnly ? [
      { title: t('home.nav_metadata'), icon: navIcon('navMetadata', <MetadataNavIcon />), active: pathname.startsWith('/metadata'), action: () => navigate('/metadata') },
    ] : []),
    ...(!watchOnly ? [
      { title: t('home.nav_multisig'), icon: navIcon('navMultisig', <MultisigNavIcon />), active: pathname.startsWith('/multisig'), action: () => navigate('/multisig') },
    ] : []),
    // Harvest (Symbol: delegated harvesting; NEM: delegated harvesting via a remote account) sits below
    // the main navigation items, just above the Links / Settings group.
    // mijin has no harvesting entry.
    // SSS Extension のプロファイルも、Symbol ではハーベストできる（署名は拡張で行う）。
    ...(!pureWatchOnly && (!watchOnly || chain === 'symbol') && !(chain === 'symbol' && network === 'mijin') ? [
      { title: t('home.nav_harvest'), icon: navIcon('navHarvest', <HarvestNavIcon />), active: pathname.startsWith('/harvest'), action: () => navigate('/harvest') },
    ] : []),
    // Aggregate is a Symbol feature (NEM mode leaves it out); it follows Harvest.
    ...(chain === 'symbol' && !pureWatchOnly && (!watchOnly || sssProfile) ? [
      { title: t('home.nav_aggregate'), icon: navIcon('navAggregate', <AggregateNavIcon />), active: pathname.startsWith('/aggregate'), action: () => navigate('/aggregate') },
    ] : []),
    // SuperNode Program とオプトインは NEM にしか無い。閲覧用・SSS Extension のプロファイルには出さない。オプトインはメインネットだけ。
    ...(chain === 'nem' && !watchOnly && !sssProfile ? [
      { title: t('home.nav_supernode'), icon: <DnsOutlinedIcon sx={iconSx} />, active: pathname.startsWith('/supernode'), action: () => navigate('/supernode') },
      ...(network === 'mainnet' ? [
        { title: t('home.nav_optin'), icon: <SwapHorizOutlinedIcon sx={iconSx} />, active: pathname.startsWith('/optin'), action: () => navigate('/optin') },
        { title: t('home.nav_post_optin'), icon: <SwapHorizOutlinedIcon sx={iconSx} />, active: pathname.startsWith('/post-optin'), action: () => navigate('/post-optin') },
      ] : []),
    ] : []),
    null,
    { title: t('links.title'), icon: navIcon('navLinks', <InfoOutlinedIcon sx={iconSx} />), active: pathname.startsWith('/links'), action: () => navigate('/links') },
  ];
  return items;
}
