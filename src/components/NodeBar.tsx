import { useState } from 'react';
import { Box, ButtonBase, Typography } from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import NodeMenu from './NodeMenu';
import { useTranslation } from 'react-i18next';
import { useNodeStatus } from '../hooks/useNodeStatus';
import AccountSwitcher from './AccountSwitcher';
import TopActions from './TopActions';
import NetworkSwitchButton from './NetworkSwitchButton';
import { Environment } from '../lib/environment';
import { usePhoneLayout } from '../hooks/usePhoneLayout';

// 画面の上の細いバー：左はプロファイル名（アカウントの選択）、右は接続中のノード（パソコンだけ）と、設定・ログアウト（どれも押すと下にメニューが出る）。
export default function NodeBar() {
  const { t } = useTranslation();
  const node = useNodeStatus();
  const [nodeMenu, setNodeMenu] = useState<HTMLElement | null>(null);
  // スマホは上のバーが窮屈になるので、接続ノードは設定の中に置く。
  const phone = usePhoneLayout();

  const host = node.url.replace(/^https?:\/\//, '');
  const stateText = node.status === 'checking' ? t('settings.node_bar_checking') : node.status === 'down' ? t('settings.node_bar_down') : '';
  const color = node.status === 'ok' ? 'success.main' : node.status === 'down' ? 'error.main' : 'text.disabled';

  return (
    <>
      <Box
        sx={{
          position: 'sticky', top: 0, zIndex: 1100, height: 'var(--node-bar-height)', boxSizing: 'border-box',
          pt: 'env(safe-area-inset-top, 0px)', display: Environment.isMobile() ? { xs: 'grid', sm: 'flex' } : 'flex', gridTemplateColumns: Environment.isMobile() ? 'minmax(0, 1fr) auto auto' : 'minmax(0, 1fr) auto minmax(0, 1fr)', alignItems: 'stretch', justifyContent: 'space-between', gap: { xs: 0.5, sm: 1 }, bgcolor: 'background.paper', borderBottom: 1, borderColor: 'divider',
        }}
      >
        <AccountSwitcher />
        <NetworkSwitchButton />
        {!phone && <ButtonBase
          onClick={(e) => setNodeMenu(e.currentTarget)}
          aria-haspopup="dialog"
          aria-label={[t('settings.node_select'), host, stateText].filter(Boolean).join(' ')}
          sx={{ gridColumn: Environment.isMobile() ? 3 : 2, gridRow: 1, ml: Environment.isMobile() ? { sm: 'auto' } : 'auto', minWidth: 0, maxWidth: { xs: '36vw', sm: '55%' }, display: 'flex', alignItems: 'center', justifyContent: { xs: 'center', sm: 'flex-end' }, gap: 0.75, px: { xs: 0.5 }, pl: { sm: 1 }, pr: { sm: 0.5 }, textAlign: { xs: 'center', sm: 'right' } }}
        >
          <Box aria-hidden sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: color, flexShrink: 0 }} />
          {/* 狭い画面は見出しとノードを2段に、広い画面は1行にする。 */}
          <Box component="span" sx={{ display: 'flex', flexDirection: { xs: 'column', sm: 'row' }, alignItems: { xs: 'center', sm: 'baseline' }, columnGap: 0.75, minWidth: 0, lineHeight: 1.25 }}>
            <Typography component="span" sx={{ fontSize: { xs: '0.8rem', sm: '0.95rem' }, fontWeight: 700, lineHeight: 'inherit', whiteSpace: 'nowrap', color: 'text.primary' }}>{t('settings.node_select')}</Typography>
            {(host || stateText) && (
              <Typography component="span" noWrap={!Environment.isMobile()} sx={{ ...(Environment.isMobile() && { display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: 2, overflow: 'hidden', overflowWrap: 'anywhere' }), fontSize: { xs: '0.72rem', sm: '0.95rem' }, lineHeight: 'inherit', maxWidth: '100%', color: node.status === 'down' ? 'error.main' : 'text.secondary' }}>
                {/* スマホは省略せず、「.」の位置で折り返す。 */}
                {[stateText, Environment.isMobile() ? host.replace(/\./g, '.\u200b') : host].filter(Boolean).join(' ')}
              </Typography>
            )}
          </Box>
          <ExpandMoreIcon sx={{ display: { xs: 'none', sm: 'block' }, fontSize: 18, color: 'text.secondary', flexShrink: 0 }} />
        </ButtonBase>}
        {!Environment.isMobile() && <TopActions />}
      </Box>
      {nodeMenu && <NodeMenu anchorEl={nodeMenu} onClose={() => setNodeMenu(null)} />}
    </>
  );
}
