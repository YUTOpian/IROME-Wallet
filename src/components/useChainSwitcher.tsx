import { useEffect, useState } from 'react';
import { Avatar, Box, Menu, MenuItem, Typography, useTheme } from '@mui/material';
import CheckIcon from '@mui/icons-material/Check';
import UnfoldMoreIcon from '@mui/icons-material/UnfoldMore';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAppStore } from '../store/appStore';
import { activeNetworkLabel } from '../lib/chainApi';
import { CHAIN_LOGOS, chainLogo } from '../lib/chainIcons';
import { CHAINS, CHAIN_ORDER } from '../lib/chain';
import type { ChainKey } from '../lib/chain';
import type { SymbolNetwork } from '../lib/symbol/constants';
import { WalletsHelper } from '../lib/storage';
import { getProfilePurpose, PURPOSE_PATHS, setPurposeNetwork } from '../lib/profilePurpose';
import { useKusabitExternal, usePrivateKeyProfile, useSssProfile, useWatchOnly } from '../hooks/useWatchOnly';
import MobileBackBar from './MobileBackBar';
import { useBackClose } from '../hooks/useBackClose';

// ネットワーク切り替えメニューの大きさ（一定）: 幅と、1行の高さ。
const CHAIN_MENU_WIDTH = 252;
const CHAIN_MENU_ROW_HEIGHT = 40;

/** チェーン・ネットワークの切り替え。PC のサイドメニューと、スマホの「機能」画面で使う。 */
export function useChainSwitcher() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const chain = useAppStore((s) => s.chain);
  const setChain = useAppStore((s) => s.setChain);
  const setNetwork = useAppStore((s) => s.setNetwork);
  const theme = useTheme();
  const M = theme.irome.menu;
  const TEXT = M.text;
  // 閲覧用プロファイル（アドレスだけ）。SSS は秘密鍵が無いが、署名はできるので、これとは分ける。
  const pureWatchOnly = useWatchOnly();
  // 閲覧用プロファイルは、アドレスのチェーン・ネットワークで固定。ロゴの切り替えメニュー（ネットワーク選択）は開かない。
  // SSS Extension のプロファイルは、SSS と連携できているかに関わらず、ネットワークは SSS で決まる（アプリ側では選ばせない）。
  // フックは、条件によって呼んだり呼ばなかったりしない（&& の右側に置くと、プロファイルの読み込み後に呼ぶ数が変わり、React がエラーで止まる）。
  const sssProfile = useSssProfile();
  // Kusabit Wallet は NEM にも切り替えられる（ネットワークは Kusabit で決まるので、選べるのはチェーンだけ）。
  const kusabit = useKusabitExternal();
  const sssLocked = sssProfile && !kusabit;
  // 秘密鍵だけでインポートしたプロファイルも、チェーン・ネットワークは固定（切り替えメニューは開かない）。
  const privateKeyProfile = usePrivateKeyProfile();
  // Kusabit Wallet は、選んだチェーンのまま（切り替えはプロファイル選択画面から）。メインネット / テストネットは Kusabit Wallet で決まる。
  const viewOnly = pureWatchOnly || sssLocked || privateKeyProfile || kusabit;
  const [chainMenuAnchor, setChainMenuAnchor] = useState<HTMLElement | null>(null);
  // 「もっと見る」: Symbol / NEM のテストネットを出す。
  const [moreOpen, setMoreOpen] = useState(false);
  // The header shows which chain and network the wallet is on (Symbol / NEM, Mainnet / Testnet).
  const network = useAppStore((st) => st.network);
  // ウォレット以外の用途のプロファイル。選べるのは、このプロファイルにアカウントがあるチェーンだけ（DAO は Symbol だけ）。
  const profileKey = useAppStore((s) => s.activeProfileKey);
  const purpose = profileKey ? getProfilePurpose(profileKey)?.purpose : undefined;
  const [profileChains, setProfileChains] = useState<ChainKey[]>([]);
  useEffect(() => {
    if (!purpose) return undefined;
    let cancelled = false;
    void WalletsHelper.gets().then((all) => {
      if (!cancelled) setProfileChains(CHAIN_ORDER.filter((key) => all.some((w) => w.profileKey === profileKey && w.chain === key)));
    });
    return () => { cancelled = true; };
  }, [profileKey, purpose]);
  // mijin is shown as just "mijin" (not "Symbol mijin").
  const networkName = chain === 'symbol' && network === 'mijin' ? activeNetworkLabel() : `${CHAINS[chain].name} ${activeNetworkLabel()}`;

  // The logo of the selected chain, with the little up/down badge that tells it can be switched (not shown for a view-only profile).
  const avatarVisual = (size: number) => (
    <Box sx={{ position: 'relative', display: 'inline-flex', flexShrink: 0 }}>
      <Avatar sx={{ width: size, height: size, bgcolor: M.avatarBg, flexShrink: 0 }}>
        <Box component="img" src={chainLogo(chain, network)} sx={{ width: '75%' }} />
      </Avatar>
      {!viewOnly && <UnfoldMoreIcon sx={{ position: 'absolute', right: -6, bottom: -4, fontSize: 18, color: TEXT, bgcolor: M.hover, borderRadius: '50%' }} />}
    </Box>
  );

  // The choices of the network picker: Symbol and NEM (mainnet) are always shown; the testnets sit behind 「もっと見る」.
  // mijin is not a choice: the app moves to it when a mijin v2 node is connected (設定 > ノード), and while it is on mijin
  // none of the entries is ticked (the header above shows "mijin").
  type NetworkChoice = { chain: ChainKey; network: SymbolNetwork };
  // 並び順は、選んでいるチェーンが先頭: Symbol → Symbol メイン, NEM メイン, Symbol テスト, NEM テスト。
  // NEM → NEM メイン, Symbol メイン, NEM テスト, Symbol テスト。
  const ORDERED_CHAINS: ChainKey[] = [chain, ...CHAIN_ORDER.filter((key) => key !== chain)];
  const shownChains = purpose ? ORDERED_CHAINS.filter((key) => (purpose === 'dao' ? key === 'symbol' : profileChains.includes(key))) : ORDERED_CHAINS;
  const mainChoices: NetworkChoice[] = shownChains.map((key) => ({ chain: key, network: kusabit ? network : 'mainnet' }));
  const testChoices: NetworkChoice[] = kusabit ? [] : shownChains.map((key): NetworkChoice => ({ chain: key, network: 'testnet' }));
  // DAO は2つだけなので、「もっと見る」にしまわず両方出す。
  const MAIN_CHOICES = purpose === 'dao' ? [...mainChoices, ...testChoices] : mainChoices;
  const MORE_CHOICES = purpose === 'dao' ? [] : testChoices;
  const isSelectedChoice = (c: NetworkChoice) => c.chain === chain && c.network === network;
  const choiceName = (c: NetworkChoice) =>
    `${CHAINS[c.chain].name} ${t(c.network === 'testnet' ? 'settings.network_testnet' : 'settings.network_mainnet')}`;
  const choiceLogo = (c: NetworkChoice) => (c.chain === 'symbol' ? chainLogo('symbol', c.network) : CHAIN_LOGOS[c.chain]);
  const openChainMenu = (el: HTMLElement) => {
    if (viewOnly) return;
    setMoreOpen(MORE_CHOICES.some(isSelectedChoice)); // open with the current network visible
    setChainMenuAnchor(el);
  };

  const onSelectChain = async (choice: NetworkChoice) => {
    const next = choice.chain;
    setChainMenuAnchor(null);
    if (choice.network === network && next === chain) return;
    if (purpose && profileKey) {
      // 先に保存する（PurposeGate は、保存してあるチェーン・ネットワークに合わせ直すため）。
      setPurposeNetwork(profileKey, next, choice.network);
      if (choice.network !== network) setNetwork(choice.network);
      if (next !== chain) {
        setChain(next);
        const ofChain = (await WalletsHelper.gets()).filter((w) => w.profileKey === profileKey && w.chain === next);
        const wallet = ofChain.find((w) => w.isDefault) ?? ofChain[0];
        if (wallet) await WalletsHelper.setActive(wallet.id);
      }
      // 開いている中身は前のネットワークのものなので、その用途の最初の画面に戻る。
      navigate(PURPOSE_PATHS[purpose], { replace: true });
      return;
    }
    // Same as 設定 > ネットワーク: the network is shared by the app (picking mainnet / testnet while on mijin leaves mijin).
    if (choice.network !== network) setNetwork(choice.network);
    if (next === chain) return; // e.g. Symbol mainnet <-> testnet: stay on this screen
    setChain(next); // also updates the module-level chain the storage / API helpers read
    // A chain without a wallet yet goes to the wallet screen to create / import one.
    // 閲覧用プロファイルは、そのチェーンのアドレスが無くても Home へ（Home でアドレスを追加できる）。
    const active = await WalletsHelper.getActive();
    const viewOnly = active === null && await WalletsHelper.isActiveWatchOnly();
    // Kusabit の NEM アカウントがまだ無いときは、Home で作る。
    navigate(active || viewOnly || kusabit ? '/top' : '/wallet/select', { replace: true });
  };

  useBackClose(chainMenuAnchor !== null, () => setChainMenuAnchor(null));

  const chainMenu = (
    <Menu
      anchorEl={chainMenuAnchor}
      open={chainMenuAnchor !== null}
      onClose={() => setChainMenuAnchor(null)}
      // The menu is a fixed element above the page, so it must sit above the side panel.
      // 大きさは状態ごとに一定: 幅は常に同じで、高さは行数ぶん（Symbol・NEMの2つだけのときは、その2行＋「もっと見る」の大きさ。
      // 「もっと見る」で全項目を出したときは、全項目＋「閉じる」の大きさ）。余白は足さない。
      slotProps={{
        root: { sx: { zIndex: 1300 } },
        paper: { sx: { width: `min(${CHAIN_MENU_WIDTH}px, calc(100vw - 32px))` } },
      }}
    >
      <MobileBackBar onBack={() => setChainMenuAnchor(null)} />
      {[...MAIN_CHOICES, ...(moreOpen ? MORE_CHOICES : [])].map((c) => (
        <MenuItem key={`${c.chain}-${c.network}`} selected={isSelectedChoice(c)} onClick={() => void onSelectChain(c)} sx={{ gap: 1.5, height: CHAIN_MENU_ROW_HEIGHT, minHeight: CHAIN_MENU_ROW_HEIGHT }}>
          <Avatar src={choiceLogo(c)} sx={{ width: 28, height: 28, bgcolor: 'transparent' }} />
          <Typography sx={{ flexGrow: 1 }}>{choiceName(c)}</Typography>
          {isSelectedChoice(c) && <CheckIcon fontSize="small" />}
        </MenuItem>
      ))}
      {MORE_CHOICES.length > 0 && (
        <MenuItem onClick={() => setMoreOpen((v) => !v)} sx={{ gap: 1.5, height: CHAIN_MENU_ROW_HEIGHT, minHeight: CHAIN_MENU_ROW_HEIGHT, color: 'text.secondary' }}>
          <Box sx={{ width: 28, height: 28, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            {moreOpen ? <ExpandLessIcon fontSize="small" /> : <ExpandMoreIcon fontSize="small" />}
          </Box>
          <Typography sx={{ flexGrow: 1 }}>{t(moreOpen ? 'chain.less' : 'chain.more')}</Typography>
        </MenuItem>
      )}
    </Menu>
  );

  return { networkName, viewOnly, openChainMenu, avatarVisual, chainMenu };
}
