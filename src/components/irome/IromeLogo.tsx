import { Box, useTheme } from '@mui/material';
import { BrushIrome, BrushWallet } from './BrushLogo';

// Symne mark: three brush strokes turning in a ring, in the three NEM colours (三筆の輪).

export function IromeMark({ size = 160 }: { size?: number }) {
  // カスタムテーマの画像があれば、同じ大きさの枠の中に、縦横比を保って入れる。
  const custom = useTheme().irome.images.logoMark;
  if (custom) {
    return <Box component="img" src={custom} alt="Symne" sx={{ display: 'block', width: size, height: (size * 328) / 380, objectFit: 'contain', flexShrink: 0 }} />;
  }
  return (
    <Box
      component="svg"
      viewBox="103.5 85 788 680"
      width={size}
      height={(size * 328) / 380}
      role="img"
      aria-label="Symne"
      sx={{ display: 'block', overflow: 'visible', flexShrink: 0 }}
    >
      <path fill="#9B6CF0" d="M215 272C250 205 318 142 410 115C445 105 485 104 517 96C590 105 652 140 705 184L697 195C672 188 640 186 612 190C515 190 430 215 368 258C345 275 338 305 318 327C290 338 258 330 232 312C218 300 212 285 215 272Z" />
      <path fill="#1B7F55" d="M740 262C762 260 780 264 787 276C808 312 817 350 814 385C822 420 825 445 820 475C805 590 725 690 610 737L600 728C615 702 645 672 663 632C692 575 708 505 705 450C712 405 700 372 682 338C675 318 680 300 695 285C708 268 722 262 740 262Z" />
      <path fill="#C24A47" d="M172 376L192 375C205 405 218 430 238 455C285 540 350 595 430 628C452 638 470 636 495 638C515 648 528 665 526 685C524 715 515 735 498 755C470 750 445 750 415 744C290 720 200 610 178 510C168 465 165 420 172 376Z" />
    </Box>
  );
}

// "Symne" in thin, wide geometric strokes (pale yellow-green).
export function IromeWordmark({ width = 260, color }: { width?: number; color?: string }) {
  const theme = useTheme();
  const stroke = color ?? theme.irome.wordmark;
  const custom = theme.irome.images.logoWordmark;
  if (custom) {
    return <Box component="img" src={custom} alt="Symne" sx={{ display: 'block', width, height: (width * 166) / 856, objectFit: 'contain', flexShrink: 0 }} />;
  }
  // 習字（筆）で書いたような「Symne」。
  return <BrushIrome width={width} color={stroke} />;
}

// "WALLET" in the same thin geometric strokes, set smaller and wide-spaced under the Symne wordmark.
export function IromeWalletWord({ width = 170, color }: { width?: number; color?: string }) {
  const theme = useTheme();
  const stroke = color ?? theme.irome.wordmark;
  return <BrushWallet width={width} color={stroke} />;
}
