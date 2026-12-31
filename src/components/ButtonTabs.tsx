import { Box, Button, Tab, Tabs, useMediaQuery } from '@mui/material';
import type { Theme } from '@mui/material';
import { cardRadius } from '../theme/cardRadius';

interface ButtonTabsProps<T extends string> {
  value: T;
  items: { value: T; label: string }[];
  onChange: (value: T) => void;
}

// 画面の中の切り替え。広い画面は下線のタブ、スマホは横にスクロールしないボタンの並びにする。
export default function ButtonTabs<T extends string>({ value, items, onChange }: ButtonTabsProps<T>) {
  const phone = useMediaQuery((th: Theme) => th.breakpoints.down('sm'));
  if (!phone) {
    return (
      <Tabs value={value} onChange={(_, v: T) => onChange(v)} variant="scrollable" scrollButtons="auto" sx={{ mb: 2, borderBottom: 1, borderColor: 'divider' }}>
        {items.map((item) => <Tab key={item.value} value={item.value} label={item.label} />)}
      </Tabs>
    );
  }
  // 2列。1つ余るときは、最後のボタンを横いっぱいにする。
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 1, mb: 2 }}>
      {items.map((item, i) => (
        <Button
          key={item.value}
          variant={item.value === value ? 'contained' : 'outlined'}
          aria-pressed={item.value === value}
          onClick={() => onChange(item.value)}
          sx={{
            minWidth: 0, minHeight: 48, px: 0.5, py: 0.75,
            borderRadius: cardRadius, textTransform: 'none', textAlign: 'center',
            fontSize: '0.85rem', fontWeight: 'bold', lineHeight: 1.35, letterSpacing: 0,
            // 日本語は語の途中で折らない（入りきらないときだけ折る）。
            wordBreak: 'keep-all', overflowWrap: 'anywhere', textWrap: 'balance',
            gridColumn: items.length % 2 === 1 && i === items.length - 1 ? '1 / -1' : undefined,
          }}
        >
          {item.label}
        </Button>
      ))}
    </Box>
  );
}
