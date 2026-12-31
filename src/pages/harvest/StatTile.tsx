import type { ReactNode } from 'react';
import { Box, Typography } from '@mui/material';
import { cardRadius } from '../../theme/cardRadius';

/** One figure of a statistics panel: a small label above the value, both centred. */
export function StatTile({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <Box sx={{ border: 1, borderColor: 'divider', borderRadius: cardRadius, px: 1.5, py: 1, minWidth: 0, textAlign: 'center' }}>
      <Typography variant="caption" sx={{ display: 'block', color: 'text.secondary' }}>{label}</Typography>
      <Typography component="div" sx={{ fontSize: '1.15rem', color: 'primary.main', wordBreak: 'break-all', fontVariantNumeric: 'tabular-nums' }}>{children}</Typography>
      {hint && <Typography variant="caption" sx={{ display: 'block', color: 'text.secondary' }}>{hint}</Typography>}
    </Box>
  );
}

/** The tiles of a panel, as a grid that wraps on a narrow screen. */
// `rows`: スマホでは1項目を1行（左に項目名、右に値）にする。
export function StatGrid({ children, columns, rows = false }: { children: ReactNode; columns?: number; rows?: boolean }) {
  // With `columns` the tiles sit in that many columns (2 on a phone); without it they wrap by width.
  const template = columns === undefined ? 'repeat(auto-fit, minmax(150px, 1fr))' : { xs: rows ? 'minmax(0, 1fr)' : 'repeat(2, minmax(0, 1fr))', sm: `repeat(${columns}, minmax(0, 1fr))` };
  return <Box sx={{ display: 'grid', gridTemplateColumns: template, gap: rows ? { xs: 0.75, sm: 1.5 } : 1.5, mb: 2, ...(rows && { '& > *': {
    display: { xs: 'flex', sm: 'block' }, alignItems: 'center', justifyContent: 'space-between', columnGap: 1.5, textAlign: { xs: 'left', sm: 'center' },
    '& > :first-of-type': { flex: '0 1 50%', wordBreak: 'keep-all', overflowWrap: 'anywhere', fontSize: { xs: '0.85rem', sm: '0.75rem' } },
    '& > div': { flex: '1 1 0', minWidth: 0, textAlign: { xs: 'right', sm: 'center' }, wordBreak: 'normal', overflowWrap: 'anywhere' },
  } }) }}>{children}</Box>;
}
