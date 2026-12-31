import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import BackButton from './BackButton';
import { getProfilePurpose, PURPOSE_PATHS } from '../lib/profilePurpose';
import { Box, Button, useMediaQuery } from '@mui/material';
import type { Theme } from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import { useTranslation } from 'react-i18next';
import { Fragment, useEffect, useRef } from 'react';
import type { CSSProperties } from 'react';
import { cardRadius } from '../theme/cardRadius';
import NavigationDrawer from './NavigationDrawer';
import LiveUpdates from './LiveUpdates';
import NodeBar from './NodeBar';
import NemNamespaceExpiryNotice from './NemNamespaceExpiryNotice';
import SymbolNamespaceExpiryNotice from './SymbolNamespaceExpiryNotice';
import OfflineIssueHost from './OfflineIssueHost';
import { useAppStore } from '../store/appStore';
import { useMenuStore } from '../store/menuStore';
import { hasNoMenuPath } from '../theme/designScope';
import { Environment } from '../lib/environment';

// From this viewport width up the page is shrunk next to the expanded menu; below it the
// expanded menu floats OVER the page instead (see the doc comment on MenuShell).
const WIDE_QUERY = '(min-width: 900px)';
// Expanded sidebar: 280px, but never more than ~78% of a narrow phone screen.
const MENU_WIDTH = 'min(280px, 78vw)';
// Collapsed sidebar: a narrow icon rail that is always visible and always takes its own space.
const RAIL_WIDTH = '72px';
// モバイル表示（iOS / Android）の下のナビゲーションの高さ（ホームバーなどの安全領域は別に足す）。
const BOTTOM_NAV_HEIGHT = '60px';

// 上のノードバーの高さ（切り欠きの安全領域は別に足す）。
// スマホは、ネットワーク切り替えを大きく見せるために高くする。
// PCの61pxは、左のメニューのハンバーガーの段の下線に合わせた高さ（余白8px + ボタン40px + 余白12px + 線1px）。
const NODE_BAR_HEIGHT = Environment.isMobile() ? '56px' : '61px';

// 「機能」の画面から開く画面（モバイルでは、上に「機能選択に戻る」を出す）。
const FEATURE_PATHS = ['/account', '/addressbook', '/mosaic', '/namespace', '/metadata', '/multisig', '/harvest', '/aggregate', '/links', '/supernode', '/optin', '/post-optin'];
// タブをボタンの並びにする画面（モバイル）。
const BUTTON_TAB_PATHS = [...FEATURE_PATHS, '/top', '/console', '/dao', '/apostille', '/settings'];
const under = (paths: string[], pathname: string) => paths.some((p) => pathname === p || pathname.startsWith(`${p}/`));

// モバイル: 下線のタブを、折り返して並ぶボタンにする（横スクロールはしない）。
const BUTTON_TABS_SX = {
  '& .MuiTabs-root': { borderBottom: 0, minHeight: 0 },
  '& .MuiTabs-scroller': { overflow: 'visible !important', whiteSpace: 'normal' },
  '& .MuiTabs-list': { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 1, py: 0.5 },
  '& .MuiTab-root:last-of-type:nth-of-type(odd)': { gridColumn: '1 / -1' },
  '& .MuiTabs-indicator, & .MuiTabs-scrollButtons': { display: 'none' },
  '& .MuiTab-root': {
    // 見た目は ButtonTabs のボタン（選択中はグラデーション、ほかは透明）にそろえる。
    minWidth: 0, maxWidth: 'none', minHeight: 48, px: 0.5, py: 0.75, border: 1, borderColor: 'primary.main', borderRadius: cardRadius,
    background: 'transparent', color: 'primary.main', textTransform: 'none', fontSize: '0.85rem', fontWeight: 'bold', lineHeight: 1.35, letterSpacing: 0,
    wordBreak: 'keep-all', overflowWrap: 'anywhere', textWrap: 'balance',
  },
  '& .MuiTab-root.Mui-selected': { borderColor: 'transparent', background: (th: Theme) => th.irome.gradient, color: (th: Theme) => th.irome.onGradient },
} as const;

// Sign-in / onboarding / profile-selection screens have no menu at all (the list lives in theme/designScope.ts).

/**
 * Layout wrapped around every route. A full-height sidebar sits on the left edge with no dimming
 * backdrop. It is always visible as a narrow icon rail; its hamburger button widens it into the
 * labelled menu and collapses it back. Nothing else opens or closes it.
 * The page is NEVER pushed off-screen or clipped - it is always laid out at the full width of
 * the space that is actually available:
 *  - Menu hidden (no sidebar on this route): the page uses the whole width.
 *  - Collapsed: the page uses the space right of the icon rail.
 *  - Expanded, wide screens (>= 900px): the page shrinks to the space right of the menu.
 *  - Expanded, narrow screens (phones): the labelled menu floats over the page, which keeps the
 *    full width it has next to the rail (shrinking it to the ~100px left of a 280px menu would
 *    be unusable, and pushing it aside is what used to cut off its right-hand part).
 *  - モバイル表示（iOS / Android からのアクセス。画面の幅ではなく端末で決める）: 左のレールは出さず、ページは全幅。
 *    下にナビゲーション（ホーム・機能）が付き、ほかの項目は「機能」の画面に並ぶ。
 */
export default function MenuShell() {
  const expanded = useMenuStore((s) => s.open);
  const toggle = useMenuStore((s) => s.toggle);
  const { pathname, search } = useLocation();
  const { t } = useTranslation();
  // ブラウザが「戻る」「進む」で前のスクロール位置を勝手に戻さないようにする（画面遷移は、必ず一番上から始めるため）。
  useEffect(() => {
    const prev = window.history.scrollRestoration;
    try { window.history.scrollRestoration = 'manual'; } catch { /* 変えられない環境はそのまま */ }
    return () => { try { window.history.scrollRestoration = prev; } catch { /* 同上 */ } };
  }, []);
  // 画面を移ったとき（パスが変わったとき、同じ画面の ?view= などが変わったときも）は、必ず一番上から始める。
  // 描画の直後にもう一度合わせて、あとから中身が伸びても一番下に取り残されないようにする。
  useEffect(() => {
    window.scrollTo(0, 0);
    const id = window.requestAnimationFrame(() => window.scrollTo(0, 0));
    return () => window.cancelAnimationFrame(id);
  }, [pathname, search]);
  // 上のバーでアカウントを切り替えたら、開いている画面を作り直して読み直す。
  const accountRev = useAppStore((s) => s.accountRev);
  const isWide = useMediaQuery(WIDE_QUERY);
  const hasMenu = !hasNoMenuPath(pathname);
  // DAO / アポスティーユのプロファイルには、サイドメニュー（モバイルは下のナビゲーション）を出さない。上のバーは出す。
  const navigate = useNavigate();
  const profileKey = useAppStore((s) => s.activeProfileKey);
  const purpose = profileKey ? getProfilePurpose(profileKey)?.purpose : undefined;
  const hasSideMenu = hasMenu && !purpose;
  // iOS / Android: 端末で決める（アクセス中は変わらない）。
  const mobile = Environment.isMobile();
  // The page's left padding animates only while the menu is toggled between rail and full width. Going to or from a
  // screen without a menu (login / logout, onboarding) must not slide the page: that render skips the transition.
  const hadMenu = useRef(hasSideMenu);
  const animatePadding = hadMenu.current && hasSideMenu;
  useEffect(() => { hadMenu.current = hasSideMenu; }, [hasSideMenu]);
  // 下のナビゲーションの高さを <html> にも置く（ダイアログなど、シェルの外に出る固定表示が、ナビゲーションに重ならないように使う）。
  const bottomNav = hasMenu && mobile ? `calc(${BOTTOM_NAV_HEIGHT} + env(safe-area-inset-bottom, 0px))` : '0px';
  useEffect(() => {
    document.documentElement.style.setProperty('--bottom-nav-height', bottomNav);
    return () => { document.documentElement.style.removeProperty('--bottom-nav-height'); };
  }, [bottomNav]);
  // 上のノードバーの高さ。上に固定する見出しや通知が、バーに重ならないように <html> に置く。
  const nodeBar = hasMenu ? `calc(${NODE_BAR_HEIGHT} + env(safe-area-inset-top, 0px))` : '0px';
  useEffect(() => {
    document.documentElement.style.setProperty('--node-bar-height', nodeBar);
    return () => { document.documentElement.style.removeProperty('--node-bar-height'); };
  }, [nodeBar]);

  const vars = {
    '--menu-width': MENU_WIDTH,
    '--rail-width': RAIL_WIDTH,
    // Left edge of the usable area, for full-width fixed bars.
    // (Narrow screens: the expanded menu overlays the page, so only the rail is reserved.)
    '--menu-left': !hasSideMenu || mobile ? '0px' : expanded && isWide ? MENU_WIDTH : RAIL_WIDTH,
    // 下のナビゲーションの高さ（モバイルでメニューのある画面だけ）。ページはこの分だけ上に空ける。
    '--bottom-nav-height': bottomNav,
    '--node-bar-height': nodeBar,
  } as CSSProperties;

  return (
    <Box style={vars} sx={{ overflowX: 'clip', flexGrow: 1, width: '100%', minWidth: 0, boxSizing: 'border-box' }}>
      {hasMenu && (hasSideMenu || mobile) && <NavigationDrawer expanded={expanded} onToggle={toggle} mobile={mobile} actionsOnly={!!purpose} />}
      {/* Live updates from the node (Symbol): only on screens with the menu, i.e. while a wallet is in use. */}
      {hasMenu && <LiveUpdates />}
      {/* NEM: a warning when a root namespace expires within a month (as in the official wallet). */}
      {hasMenu && <NemNamespaceExpiryNotice />}
      {/* Symbol: the same warning for a root namespace that expires within a month. */}
      {hasMenu && <SymbolNamespaceExpiryNotice />}
      {/* オフラインのため送らずにQRコードにしたトランザクション: どの画面からでも、ここで確認画面が開く。 */}
      <OfflineIssueHost />
      <Box
        sx={{
          // #root is always the full window width, so the page just reserves the sidebar's width.
          // モバイルは、左右の切り欠き（横向きのときのノッチ）の安全領域だけ空ける。下は、下のナビゲーションの高さの分。
          paddingLeft: mobile ? 'env(safe-area-inset-left, 0px)' : 'var(--menu-left)',
          paddingRight: mobile ? 'env(safe-area-inset-right, 0px)' : undefined,
          paddingBottom: 'var(--bottom-nav-height, 0px)',
          boxSizing: 'border-box', width: '100%', minWidth: 0,
          transition: animatePadding && !mobile ? 'padding-left 0.25s ease' : 'none',
        }}
      >
        {hasMenu && <NodeBar />}
        {!mobile && purpose && pathname === '/settings/top' && <BackButton onBack={() => navigate(PURPOSE_PATHS[purpose])} back={PURPOSE_PATHS[purpose]} />}
        {/* 画面の中に別の「戻る」（手順を一つ戻る）があるときは、そちらだけを出す。 */}
        <Box sx={mobile ? { ...(under(BUTTON_TAB_PATHS, pathname) && BUTTON_TABS_SX), '&:has(.app-back) .to-features': { display: 'none' } } : undefined}>
          {mobile && !purpose && under(FEATURE_PATHS, pathname) && (
            <Box className="to-features" sx={{ px: 2, pt: 1.5 }}>
              <Button color="primary" startIcon={<ArrowBackIcon />} onClick={() => navigate('/features')} sx={{ fontWeight: 'bold' }}>
                {t('kusabit_menu.back')}
              </Button>
            </Box>
          )}
          <Fragment key={accountRev}><Outlet /></Fragment>
        </Box>
      </Box>
    </Box>
  );
}
