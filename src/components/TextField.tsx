import { useId } from 'react';
import { Box, TextField as MuiTextField, Typography } from '@mui/material';
import type { TextFieldProps } from '@mui/material';
import { AMOUNT_BOX_HEIGHT } from './mosaicBox';

// 入力欄の共通部品。MUI の TextField と同じ使い方で、label を渡すと
// 「枠線に乗るラベル」ではなく「欄の上の太字の見出し」として出す（中は placeholder の薄い文字だけ）。
// プルダウン（select）も同じ形。枠にラベルを乗せたい場所（履歴の絞り込みなど）は MUI の TextField をそのまま使う。label が無い欄は何も変えない。

// 1.4rem（約 22px）の文字で、欄の幅（最大 508px から余白を引いた約 440px）に収まるかの目安。半角は 0.6 文字分、全角は 1 文字分で数える。
const LARGE_FIT_EM = 19.5;
function fitsLarge(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  let em = 0;
  for (const ch of String(value)) em += ch.charCodeAt(0) > 255 ? 1 : 0.6;
  return em <= LARGE_FIT_EM;
}

export default function TextField(props: TextFieldProps) {
  const { label, sx, fullWidth, id, required, ...rest } = props;
  const autoId = useId();
  if (label === undefined || label === null || label === '') return <MuiTextField {...props} />;
  const fieldId = id ?? autoId;
  // 1 行の欄・プルダウンは、金額欄（初期供給量など）と同じ高さ（64px）・文字の大きさ（1.4rem）にそろえる。
  // 複数行の欄は行数で伸びるので触らない。入っている文字が長くて 1.4rem では欄に収まらないとき（アドレスなど）だけ 1rem にする。
  const textSize = rest.select ? (String(rest.value ?? '').length <= 8 ? '1.4rem' : '1rem') : fitsLarge(rest.value) ? '1.4rem' : '1rem';
  const sizeSx = rest.multiline
    ? undefined
    : {
        '& .MuiOutlinedInput-root': { height: AMOUNT_BOX_HEIGHT },
        '& .MuiOutlinedInput-input': { fontSize: textSize },
        '& .MuiSelect-select': { py: 0, display: 'flex', alignItems: 'center', alignSelf: 'stretch', boxSizing: 'border-box', fontSize: textSize },
      };
  return (
    <Box
      sx={[
        { display: fullWidth ? 'block' : 'inline-block', width: fullWidth ? '100%' : undefined, minWidth: 0, textAlign: 'left' },
        ...(Array.isArray(sx) ? sx : sx ? [sx] : []),
      ]}
    >
      <Typography component="label" htmlFor={fieldId} sx={{ display: 'block', fontWeight: 'bold', mb: 1 }}>
        {label}{required ? ' *' : ''}
      </Typography>
      <MuiTextField {...(rest as TextFieldProps)} id={fieldId} required={required} fullWidth sx={sizeSx} />
    </Box>
  );
}
