import { Box, InputAdornment, MenuItem, Typography } from '@mui/material';
import type { ReactNode } from 'react';

// ホームの送金フォームの「送るモザイク」「金額」の枠と同じ見た目の部品。
// モザイクの選択欄と金額欄は同じ高さ（64px）にして、横に並べたときに揃える。
export const AMOUNT_BOX_HEIGHT = 64;

/** TextField（select も）の sx に渡す: 欄の高さを 64px にし、プルダウンの中身（2 行）が収まるようにする。 */
export const amountBoxSx = {
  '& .MuiOutlinedInput-root': { height: AMOUNT_BOX_HEIGHT },
  '& .MuiSelect-select': { py: 1.25 },
} as const;

/** 数字だけのプルダウン（分割可能数など）用: 高さは amountBoxSx と同じで、選んだ数字も金額欄と同じ 1.4rem。 */
export const amountSelectSx = {
  '& .MuiOutlinedInput-root': { height: AMOUNT_BOX_HEIGHT },
  '& .MuiSelect-select': { py: 1.25, fontSize: '1.4rem' },
} as const;

/** 金額の入力文字（送金フォームと同じ 1.4rem）。 */
export const amountInputStyle = { fontSize: '1.4rem' } as const;

/** 金額欄の右端に出す単位（XYM など）。送金フォームと同じ太字。 */
export function UnitAdornment({ symbol }: { symbol: ReactNode }) {
  return <InputAdornment position="end"><Typography sx={{ fontWeight: 'bold' }}>{symbol}</Typography></InputAdornment>;
}

/** 閉じたプルダウンに出すモザイク: 太字の名前と、その下に小さく補足（利用可能残高など）。 */
export function MosaicValue({ symbol, sub }: { symbol: ReactNode; sub?: ReactNode }) {
  return (
    <Box sx={{ minWidth: 0 }}>
      <Typography noWrap sx={{ fontWeight: 'bold' }}>{symbol}</Typography>
      {sub !== undefined && sub !== null && sub !== '' && <Typography noWrap sx={{ color: 'text.secondary', fontSize: 13 }}>{sub}</Typography>}
    </Box>
  );
}

/** プルダウンの 1 項目（送金フォームと同じ 2 段）。 */
export function MosaicMenuItem({ value, symbol, sub }: { value: string; symbol: ReactNode; sub?: ReactNode }) {
  return (
    <MenuItem value={value} sx={{ gap: 1.5 }}>
      <Box sx={{ minWidth: 0 }}>
        <Typography noWrap sx={{ fontWeight: 'bold' }}>{symbol}</Typography>
        {sub !== undefined && sub !== null && sub !== '' && <Typography noWrap sx={{ color: 'text.secondary', fontSize: 12 }}>{sub}</Typography>}
      </Box>
    </MenuItem>
  );
}
