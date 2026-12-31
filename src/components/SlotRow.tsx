import type { ElementType, ReactNode } from 'react';
import { Box, Typography } from '@mui/material';

// プロファイル選択の1行（ゲームのセーブデータ選択のようなスロット）。
// 番号 / アイコン（サムネイル） / 名前と補足 / 札（「使用中」など） / 右端の操作（歯車）。
export interface SlotRowProps {
  // スロット番号。番号の無い行（SSS・新規）も、同じ幅を空けて左端をそろえる。
  no?: number;
  icon: ElementType;
  // アイコンの代わりに出す画像（プロファイルのサムネイルなど）。
  iconImage?: string;
  title: string;
  // 名前のすぐ右に出す、種類の札（ウォレット / DAO など）。
  tag?: string;
  // 名前の下の補足。空の項目は出さない。
  details?: (string | undefined)[];
  badge?: string;
  action?: ReactNode;
  dashed?: boolean;
  // 幅の狭い場所用: 番号と右端の空きを省き、名前は切らずに折り返す。action があれば、名前だけの低い行にして右端に出す。
  compact?: boolean;
  // 設定を開いている行は active（塗りと右向きの印）、そのほかの行は dim（薄くする）。
  active?: boolean;
  dim?: boolean;
  // active の印の向き（パネルが行の左に出るときは 'left'）。
  pointer?: 'left' | 'right';
  onClick: () => void;
}

export default function SlotRow({ no, icon: Icon, iconImage, title, tag, details, badge, action, dashed, compact, active, dim, pointer = 'right', onClick }: SlotRowProps) {
  const lines = (details ?? []).filter(Boolean) as string[];
  // 狭い場所の日本語は、助詞（の・を・に）のあとでだけ折り返す（単語の途中で切らない）。
  const phrased = !!compact && /[ぁ-ん]/.test(title);
  const shownTitle = phrased ? title.replace(/([のをに])(?=[^ぁ-ん])/g, '$1\u200b') : title;
  const slim = !!compact && !!action;
  return (
    <Box
      onClick={onClick}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onClick(); }
      }}
      sx={{
        display: 'flex', alignItems: 'center', gap: slim ? 1 : { xs: 1.25, sm: 2 }, minHeight: slim ? 48 : 72, boxSizing: 'border-box',
        px: slim ? 1.25 : { xs: 1.5, sm: 2 }, py: slim ? 0.5 : 1, cursor: 'pointer', outline: 'none', textAlign: 'left',
        bgcolor: dashed ? 'transparent' : (t) => t.irome.cardBg, borderRadius: '14px',
        border: 2, borderStyle: dashed ? 'dashed' : 'solid', borderColor: (t) => (badge ? t.irome.accent : t.irome.line),
        transition: 'border-color 0.15s ease, box-shadow 0.15s ease, transform 0.15s ease',
        '&:hover': { borderColor: (t) => t.irome.accent, boxShadow: (t) => t.irome.cardShadowHover, transform: 'translateX(4px)' },
        '&:active': { transform: 'scale(0.99)' },
        '&:focus-visible': { boxShadow: (t) => `0 0 0 3px ${t.irome.accent}` },
        ...(dim && { opacity: 0.4, '&:hover': { opacity: 1 } }),
        ...(active && {
          position: 'relative', bgcolor: 'action.selected', borderColor: 'primary.main',
          boxShadow: (t) => `0 0 0 2px ${t.palette.primary.main}`,
          '&::after': { content: '""', position: 'absolute', [pointer === 'left' ? 'right' : 'left']: 'calc(100% + 6px)', top: '50%', transform: 'translateY(-50%)', borderTop: '10px solid transparent', borderBottom: '10px solid transparent', ...(pointer === 'left'
            ? { borderRight: '12px solid', borderRightColor: 'primary.main' }
            : { borderLeft: '12px solid', borderLeftColor: 'primary.main' }) },
        }),
      }}
    >
      {!compact && <Typography aria-hidden sx={{ width: '1.6em', flexShrink: 0, textAlign: 'center', fontSize: 14, fontWeight: 700, color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}>
        {no === undefined ? '' : String(no).padStart(2, '0')}
      </Typography>}
      <Box sx={{ width: slim ? 32 : 44, height: slim ? 32 : 44, flexShrink: 0, display: 'grid', placeItems: 'center' }}>
        {iconImage ? (
          <Box component="img" src={iconImage} alt="" draggable={false} sx={{ width: 44, height: 44, objectFit: 'cover', borderRadius: '50%', display: 'block', userSelect: 'none' }} />
        ) : (
          <Icon sx={{ fontSize: slim ? 26 : 30, color: 'primary.main' }} />
        )}
      </Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}>
          <Typography title={title} noWrap={!compact} sx={{ minWidth: 0, overflowWrap: 'anywhere', textWrap: 'balance', ...(phrased && { wordBreak: 'keep-all' }), fontWeight: 800, fontSize: slim ? 15.5 : { xs: 16, sm: 17 }, lineHeight: 1.5, color: 'text.primary' }}>{shownTitle}</Typography>
          {tag && (
            <Box component="span" sx={{ flexShrink: 0, px: 0.75, borderRadius: '6px', border: 1, borderColor: 'primary.main', color: 'primary.main', fontSize: 11.5, fontWeight: 700, lineHeight: '18px' }}>
              {tag}
            </Box>
          )}
        </Box>
        {lines.length > 0 && (
          <Box sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 1.5 }}>
            {lines.map((line) => (
              <Typography key={line} variant="caption" sx={{ color: 'text.secondary', lineHeight: 1.6 }}>{line}</Typography>
            ))}
          </Box>
        )}
      </Box>
      {badge && (
        <Box sx={{ flexShrink: 0, px: 1, py: 0.25, borderRadius: 10, border: 1, borderColor: 'primary.main', color: 'primary.main', fontSize: 11, fontWeight: 700 }}>
          {badge}
        </Box>
      )}
      {/* 歯車の無い行も同じ幅を空けて、札の位置をそろえる。 */}
      {(!compact || slim) && <Box onClick={action ? (e) => e.stopPropagation() : undefined} sx={{ width: slim ? 28 : 34, flexShrink: 0, display: 'flex', justifyContent: 'center' }}>{action}</Box>}
    </Box>
  );
}
