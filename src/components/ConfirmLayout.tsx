import type { ReactNode } from 'react';
import { Box, Divider, Typography } from '@mui/material';
import type { Theme } from '@mui/material/styles';
import { cardRadius } from '../theme/cardRadius';

/** One line of a confirmation screen. `cost` rows go to the cost card on the right; the first `big` row is the headline. */
export interface ConfirmRow {
  label: string;
  value: string;
  big?: boolean;
  cost?: boolean;
  total?: boolean;
  wide?: boolean;
}

interface ConfirmLayoutProps {
  rows: ConfirmRow[];
  /** The heading of the cost card (e.g. "手数料"). */
  costTitle?: string;
  /** Warnings that must be seen first: shown above the two cards. */
  top?: ReactNode;
  /** Notes or warnings shown under the details card. */
  extra?: ReactNode;
  /** Extra information shown under the details card (and under `extra`), e.g. what the chain knows about the recipient. */
  below?: ReactNode;
  /** The question and the confirm button. Shown at the bottom of the right card. */
  footer: ReactNode;
}

const cardSx = {
  bgcolor: (th: Theme) => th.irome.cardBg,
  border: 1,
  borderColor: 'divider',
  borderRadius: cardRadius,
  boxSizing: 'border-box',
} as const;

// Long values (addresses, lists) take a whole line of the details grid; short ones sit two to a line.
const isWide = (row: ConfirmRow) => row.wide === true || row.value.includes('\n') || row.value.length > 28;

/**
 * The review screen shown before the password is asked: what will be done (and what it costs) on the left,
 * the confirm button on the right (stacked on a phone). The button keeps a sensible width.
 * A single cost (the fee) is one more line of the details, right under the last one (e.g. the message);
 * several costs (rental fee, fee, total) get their own block at the bottom of the same card.
 */
export default function ConfirmLayout({ rows, costTitle, top, extra, below, footer }: ConfirmLayoutProps) {
  const allCostRows = rows.filter((r) => r.cost);
  const singleCost = allCostRows.length === 1 && allCostRows[0].total !== true;
  const costRows = singleCost ? [] : allCostRows;
  const bodyRows = rows.filter((r) => !r.cost);
  const headline = bodyRows.find((r) => r.big);
  // 手数料が1つだけなら、詳細の最後の行（メッセージなど）の下に、1行を使って出す。
  const detailRows = [...bodyRows.filter((r) => r !== headline), ...(singleCost ? [{ ...allCostRows[0], wide: true }] : [])];

  return (
    <Box sx={{ flexGrow: 1, width: '100%', px: { xs: 2, md: 4 }, py: 3, boxSizing: 'border-box', textAlign: 'left' }}>
      {top}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 3fr) minmax(0, 2fr)' }, gap: { xs: 2, md: 3 }, alignItems: 'start' }}>
        {/* 左: 内容 */}
        <Box sx={{ minWidth: 0 }}>
          <Box sx={{ ...cardSx, px: { xs: 2.5, md: 4 }, py: { xs: 2.5, md: 3.5 } }}>
            {headline && (
              <>
                <Typography sx={{ color: 'primary.main', fontSize: '0.85rem', mb: 0.5 }}>{headline.label}</Typography>
                <Typography sx={{ fontSize: headline.value.length > 24 ? { xs: '1.2rem', md: '1.4rem' } : { xs: '1.6rem', md: '2rem' }, fontWeight: 'bold', lineHeight: 1.4, wordBreak: 'break-all', whiteSpace: 'pre-wrap', mb: detailRows.length > 0 ? 2.5 : 0 }}>
                  {headline.value}
                </Typography>
                {detailRows.length > 0 && <Divider />}
              </>
            )}
            {detailRows.length > 0 && (
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))' }, columnGap: 4, rowGap: 2.5, mt: headline ? 2.5 : 0 }}>
                {detailRows.map((row, i) => (
                  <Box key={`${row.label}-${i}`} sx={{ gridColumn: isWide(row) || row.big ? { sm: '1 / -1' } : undefined, minWidth: 0 }}>
                    <Typography sx={{ color: 'primary.main', fontSize: '0.85rem', mb: 0.5 }}>{row.label}</Typography>
                    <Typography sx={{ fontSize: row.big ? '1.2rem' : '1rem', fontWeight: row.big ? 'bold' : 'normal', lineHeight: 1.5, wordBreak: 'break-all', whiteSpace: 'pre-wrap' }}>
                      {row.value}
                    </Typography>
                  </Box>
                ))}
              </Box>
            )}
            {costRows.length > 0 && (
              <Box sx={{ mt: headline || detailRows.length > 0 ? 2.5 : 0, pt: headline || detailRows.length > 0 ? 2.5 : 0, borderTop: headline || detailRows.length > 0 ? 1 : 0, borderColor: 'divider' }}>
                {costTitle && costRows.length > 1 && <Typography sx={{ fontWeight: 'bold', mb: 1 }}>{costTitle}</Typography>}
                {costRows.map((c, i) => (
                  <Box
                    key={`${c.label}-${i}`}
                    sx={{
                      display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 2, py: 1,
                      ...(c.total ? { borderTop: 1, borderColor: 'divider', mt: 1, pt: 1.5 } : {}),
                    }}
                  >
                    <Typography sx={{ color: c.total ? 'text.primary' : 'text.secondary', fontWeight: c.total ? 'bold' : 'normal' }}>{c.label}</Typography>
                    <Typography sx={{ fontWeight: c.total ? 'bold' : 'normal', fontSize: c.total ? '1.15rem' : '1rem', textAlign: 'right', wordBreak: 'break-all', whiteSpace: 'pre-wrap' }}>{c.value}</Typography>
                  </Box>
                ))}
              </Box>
            )}
          </Box>
          {extra}
          {below}
        </Box>

        {/* 右: 確定ボタン */}
        <Box sx={{ ...cardSx, px: { xs: 2.5, md: 3.5 }, py: { xs: 2.5, md: 3.5 }, position: { md: 'sticky' }, top: { md: 16 } }}>
          <Box
            sx={{
              display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1.5, textAlign: 'center',
              // 確定ボタンは幅いっぱいにせず、ほどよい大きさにする
              '& .MuiButton-root': { width: 'auto', minWidth: 240, maxWidth: '100%', px: 4, py: 1.25 },
            }}
          >
            {footer}
          </Box>
        </Box>
      </Box>
    </Box>
  );
}
