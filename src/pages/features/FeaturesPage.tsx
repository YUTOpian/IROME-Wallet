import { Box, ButtonBase, Card, Typography } from '@mui/material';
import { useMenuItems } from '../../components/useMenuItems';
import { cardRadius } from '../../theme/cardRadius';

/** スマホの下のバー「機能」で開く画面。ホーム（下のバーにある）以外のメニューの項目をタイルで並べる。 */
// ホームのタイルの丸の色を、順に使う。
const CIRCLES = ['nemOrange', 'nemBlue', 'nemGreen', 'ribbonBlue'];

export default function FeaturesPage() {
  const tiles = useMenuItems().flatMap((x) => (x !== null && x.id !== 'home' ? [x] : []));
  return (
    <Box sx={{ px: { xs: 2, md: 4 }, py: 2 }}>
      <Card sx={{ p: 2 }}>
        <Box component="nav" aria-label="menu" sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 1.5 }}>
          {/* ホームのタイルと同じ見た目（色の丸にアイコン、下に名前）。 */}
          {tiles.map((item, i) => (
            <ButtonBase key={item.title} onClick={item.action} focusRipple sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 1, minHeight: 104, px: 0.5, py: 1.5, borderRadius: cardRadius, border: 1, borderColor: 'divider', bgcolor: 'action.hover', textAlign: 'center', width: '100%' }}>
              <Box sx={{ width: 48, height: 48, borderRadius: '50%', bgcolor: CIRCLES[i % CIRCLES.length], display: 'flex', alignItems: 'center', justifyContent: 'center', color: (th) => (i % CIRCLES.length === 0 ? th.irome.onGradient : th.palette.mode === 'dark' ? th.irome.ink : '#FFFFFF'), '--nav-accent': 'currentColor', '& svg': { fontSize: 26 } }}>{item.icon}</Box>
              <Typography sx={{ fontSize: 'clamp(0.75rem, 3.6vw, 0.95rem)', fontWeight: 'bold', lineHeight: 1.3, color: 'text.primary', wordBreak: 'keep-all', overflowWrap: 'anywhere', textWrap: 'balance' }}>{item.title}</Typography>
            </ButtonBase>
          ))}
        </Box>
      </Card>
    </Box>
  );
}
