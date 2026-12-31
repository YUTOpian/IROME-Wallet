import { useState } from 'react';
import { List, ListItemButton, ListItemIcon, ListItemText, Box, Divider, Typography, IconButton, ButtonBase, Tooltip, useTheme } from '@mui/material';
import MenuIcon from '@mui/icons-material/Menu';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import TopActions from './TopActions';
import BottomHomeItem from './BottomHomeItem';
import BottomSendItem from './BottomSendItem';
import ErrorSnackbar from './ErrorSnackbar';
import { IromeWordmark } from './irome/IromeLogo';
import { useMenuItems } from './useMenuItems';
import AppsOutlinedIcon from '@mui/icons-material/AppsOutlined';


// Width of the collapsed icon rail; the header cells below use it so icons keep their x position.
const RAIL_WIDTH_PX = 72;

// Labels (menu names, wordmark, network name) stay mounted in both states and are clipped by the nav while it is narrow;
// they fade with the same 0.25s as the nav's width, a little later when opening so the wipe leads and the text follows.
const labelFadeSx = (expanded: boolean) => ({
  opacity: expanded ? 1 : 0,
  transition: `opacity ${expanded ? '0.18s ease 0.07s' : '0.12s ease'}`,
});

interface NavigationDrawerProps {
  // true = full menu with labels; false = narrow icon rail (the "closed" state).
  expanded: boolean;
  onToggle: () => void;
  // モバイル表示（iOS / Android）: 左のサイドメニューは出さない。下のナビゲーション（ホーム・機能）だけを出す。項目は「機能」の画面に並ぶ。
  mobile?: boolean;
  // ウォレット以外の用途（モバイル）: 下のバーは「設定」「ログアウト」だけ。
  actionsOnly?: boolean;
}

// Ported from src/components/parts/NavigationDrawer.vue. A full-height sidebar fixed to the left
// edge, always visible as a narrow icon rail and widened to a labelled menu by its hamburger
// button (see MenuShell, which makes room for it next to the page). It is never closed
// automatically: navigating, tapping an entry or pressing Escape leave it as it is - only the
// hamburger toggles it.
export default function NavigationDrawer({ expanded, onToggle, mobile = false, actionsOnly = false }: NavigationDrawerProps) {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const theme = useTheme();
  // Panel colours follow the chain (Symbol: warm Symne, NEM: cool Symne) and the light / dark scheme.
  const M = theme.irome.menu;
  // Text / icons of the active entry sit on the gradient (or, in NEMホワイト, white) pill.
  const INK = M.activeText ?? theme.irome.onGradient;
  const ACTIVE_BG = M.activeGradient;
  const TEXT = M.text;
  const ICON = M.icon;
  const LINE = M.line;
  const [errorMessage, setErrorMessage] = useState('');
  const showLabels = expanded;
  const items = useMenuItems();
  const { pathname } = useLocation();

  return (
    <>
      {!mobile && (
      <Box
        component="nav"
        aria-label="menu"
        sx={{
          position: 'fixed', top: 0, bottom: 0, left: 0, zIndex: 1200,
          width: expanded ? 'var(--menu-width, 280px)' : 'var(--rail-width, 72px)',
          transition: 'width 0.25s ease',
          background: M.panel, color: TEXT, overflowY: 'auto', overflowX: 'hidden',
          // Keep the rail scrollable on short windows, but without a fat scrollbar covering the icons.
          scrollbarWidth: 'none', msOverflowStyle: 'none', '&::-webkit-scrollbar': { display: 'none' },
          borderRight: `1px solid ${LINE}`, boxShadow: M.shadow,
        }}
      >
        {/* One header layout for both states, and the SAME elements in both: nothing is swapped or
            mounted/unmounted when the menu is toggled, so the width animation only wipes the
            labels in and out (the nav clips them). The hamburger and the avatar sit on the rail's
            centre line (RAIL_WIDTH_PX / 2) and never move, and the header has the same height in both
            states. The texts are laid out at their final (expanded) width and never re-wrap while the
            nav is narrower, which is what used to make the header jump during the animation. */}
        <Box
          sx={{
            borderBottom: `1px solid ${LINE}`, pt: 1, pb: 1.5,
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center' }}>
            <Box sx={{ width: RAIL_WIDTH_PX, display: 'flex', justifyContent: 'center', flexShrink: 0 }}>
              <IconButton
                onClick={onToggle}
                aria-label={expanded ? 'collapse menu' : 'expand menu'}
                aria-expanded={expanded}
                sx={{ color: TEXT }}
              >
                <MenuIcon />
              </IconButton>
            </Box>
            <Box aria-hidden={!showLabels} sx={{ flexShrink: 0, pointerEvents: 'none', ...labelFadeSx(showLabels) }}>
              <IromeWordmark width={104} color={TEXT} />
            </Box>
          </Box>
        </Box>


        <List sx={{ px: 1.5, py: 1.5 }}>
          {items.map((item, i) =>
            item === null ? (
              <Divider key={i} sx={{ my: 1, borderColor: LINE }} />
            ) : (
              <Tooltip key={item.title} title={showLabels ? '' : item.title} placement="right">
                <ListItemButton
                  onClick={item.action}
                  selected={item.active}
                  sx={{
                    // The open page is filled with the menu's colour gradient. px keeps the 32px icon centred in the collapsed rail.
                    borderRadius: '14px', mb: 0.5, py: 1.5, px: '8px', overflow: 'hidden', flexShrink: 0, color: item.active ? INK : ICON,
                    '&.Mui-selected, &.Mui-selected:hover': { background: ACTIVE_BG, boxShadow: M.activeShadow },
                    // On the gradient the accent strokes (magenta) nearly vanish, so the open page's icon is drawn
                    // entirely in the dark ink colour with a slightly heavier line.
                    '&.Mui-selected': { '--nav-accent': INK },
                    '&.Mui-selected svg g': { strokeWidth: 1.9 },
                    '&:hover': { bgcolor: M.hover },
                  }}
                >
                  {/* Same x position as the icon in the collapsed rail, so widening the menu only
                     reveals the labels instead of moving the icons. The label stays mounted (never display: none)
                     and is clipped by the button while the rail is narrow, so it is wiped in/out with the width. */}
                  <ListItemIcon sx={{ color: 'inherit', minWidth: 32, width: 32, height: 32, flexShrink: 0, justifyContent: 'center' }}>{item.icon}</ListItemIcon>
                  <ListItemText
                    primary={item.title}
                    // 長い名前は切らずに2行にする。幅は開いたメニューに合わせて固定し、開閉のアニメーション中に折り返し直さない。
                    // 97px = 右の線1px + 一覧の左右の余白24px + 項目の左右の余白16px + アイコン32px + ml 24px
                    sx={{ ml: 3, flex: 'none', width: 'calc(var(--menu-width, 280px) - 97px)', ...labelFadeSx(showLabels) }}
                    // keep-all: 日本語は文の途中で切らず、文言に入れた区切り（U+200B）で折り返す。
                    slotProps={{ primary: { sx: { color: item.active ? INK : TEXT, fontWeight: item.active ? 600 : 400, fontSize: '1.05rem', lineHeight: 1.35, wordBreak: 'keep-all', overflowWrap: 'anywhere' } } }}
                  />
                </ListItemButton>
              </Tooltip>
            )
          )}
        </List>
      </Box>
      )}
      {mobile && (
        <>
          {/* モバイル: 下のナビゲーション。ホーム・機能・設定・ログアウト。 */}
          <Box
            component="nav"
            aria-label="bottom navigation"
            sx={{
              position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 1200,
              display: 'flex', alignItems: 'stretch', justifyContent: 'space-around',
              height: 'var(--bottom-nav-height, 60px)', boxSizing: 'border-box',
              paddingBottom: 'env(safe-area-inset-bottom, 0px)', paddingLeft: 'env(safe-area-inset-left, 0px)', paddingRight: 'env(safe-area-inset-right, 0px)',
              background: M.panel, color: TEXT, borderTop: `1px solid ${LINE}`, boxShadow: M.shadow,
            }}
          >
            {!actionsOnly && [
              ...items.flatMap((x) => (x !== null && x.id === 'home' ? [x] : [])),
              // 機能: ホーム以外の項目をまとめた画面。その中の画面を開いている間も、選んだ状態にする。
              {
                id: 'features', title: t('home.nav_features'), icon: <AppsOutlinedIcon sx={{ fontSize: 28 }} />,
                active: pathname.startsWith('/features') || items.some((x) => x !== null && x.id !== 'home' && x.active),
                action: () => navigate('/features'),
              },
            ].map((it) => (
              <ButtonBase
                key={it.id}
                onClick={it.action}
                aria-current={it.active ? 'page' : undefined}
                sx={{ flex: 1, minWidth: 0, flexDirection: 'column', justifyContent: 'center', gap: 0.25, color: it.active ? TEXT : ICON, '--nav-accent': it.active ? INK : undefined }}
              >
                {/* 開いているページは、PCのメニューと同じ色のグラデーションの丸い座布団に載せる。 */}
                <Box
                  sx={{
                    display: 'flex', alignItems: 'center', justifyContent: 'center', width: 52, height: 32, borderRadius: 16,
                    color: it.active ? INK : 'inherit', background: it.active ? ACTIVE_BG : 'transparent',
                    '& svg g': it.active ? { strokeWidth: 1.9 } : undefined,
                  }}
                >
                  {it.icon}
                </Box>
                <Typography noWrap sx={{ fontSize: '0.75rem', lineHeight: 1.2, maxWidth: '100%', px: 0.5, fontWeight: it.active ? 700 : 400, color: it.active ? TEXT : ICON }}>{it.title}</Typography>
              </ButtonBase>
            ))}
            {actionsOnly && <BottomHomeItem />}
            {actionsOnly && <BottomSendItem />}
            <TopActions bottom />
          </Box>
        </>
      )}
      <ErrorSnackbar message={errorMessage} onClose={() => setErrorMessage('')} />
    </>
  );
}
