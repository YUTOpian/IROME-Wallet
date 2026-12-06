import type { Theme } from '@mui/material/styles';

// 入力欄・プルダウン（OutlinedInput）と同じ見た目の枠。費用などの情報ボックスの sx に展開して使う。
// 枠線の色・背景・角丸は、テーマの kasane.field（= MuiOutlinedInput と同じ値）から取る。
export const fieldBoxSx = {
  maxWidth: 508, // 入力欄と同じ幅の上限（theme の FIELD_MAX_WIDTH）
  bgcolor: (t: Theme) => t.irome.field.bg,
  border: '1px solid transparent',
  borderRadius: (t: Theme) => `${t.irome.field.radius}px`,
  px: 2,
  // 1 行だけのとき入力欄と同じ高さ（64px）になるように、上下の余白を 20px にして最低の高さも 64px にする。
  py: 2.5,
  minHeight: 64,
  boxSizing: 'border-box' as const,
};
