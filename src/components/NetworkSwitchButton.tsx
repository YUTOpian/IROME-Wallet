import { Box, ButtonBase, Typography } from '@mui/material';
import { useChainSwitcher } from './useChainSwitcher';

/** 上のバー: ネットワーク（チェーン）の切り替え。アカウント選択の右、ノード選択の左。 */
export default function NetworkSwitchButton() {
  const { networkName, viewOnly, openChainMenu, avatarVisual, chainMenu } = useChainSwitcher();
  return (
    <>
      <ButtonBase
        onClick={(e) => openChainMenu(e.currentTarget)}
        aria-label={networkName}
        aria-haspopup={viewOnly ? undefined : 'menu'}
        disableRipple={viewOnly}
        sx={{ gridColumn: 2, gridRow: 1, minWidth: 0, flexShrink: 0, gap: 0.75, px: 0.5, cursor: viewOnly ? 'default' : 'pointer' }}
      >
        {avatarVisual(32)}
        {/* 「Symbol Mainnet」は1行の横書き。 */}
        <Box component="span" sx={{ whiteSpace: 'nowrap', textAlign: 'left' }}>
          <Typography component="span" sx={{ display: 'block', fontSize: { xs: 'clamp(0.72rem, 3.5vw, 0.9rem)', sm: '1.05rem' }, fontWeight: 700, lineHeight: 1.2, color: 'text.primary' }}>{networkName}</Typography>
        </Box>
      </ButtonBase>
      {chainMenu}
    </>
  );
}
