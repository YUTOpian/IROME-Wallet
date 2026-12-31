import { useId, useState } from 'react';
import { Box, ButtonBase, Collapse, IconButton, List, ListItemButton, Switch, Typography } from '@mui/material';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutlined';
import CheckIcon from '@mui/icons-material/Check';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';

export interface SettingsItem {
  text: string;
  /** 右側に出すいまの値。 */
  value?: string;
  /** 項目名の下に出す補足（長い値や説明）。 */
  note?: string;
  /** 項目名の右の「!」を押すと出る説明（切り替えの項目だけ）。 */
  hint?: string;
  /** あれば、切り替えの項目（スイッチを出す）。 */
  checked?: boolean;
  /** 無ければ、表示だけで選べない。 */
  action?: () => void;
}

const noteSx = { display: 'block', color: 'text.secondary', fontSize: '0.75rem', lineHeight: 1.6, overflowWrap: 'anywhere' } as const;

// 1項目 = 1行。左に項目名、右に値と「>」かスイッチ。値が入りきらないときは、次の行の右に回る。
export function SettingsRow({ item }: { item: SettingsItem }) {
  if (item.hint) return <HintToggleRow item={item} hint={item.hint} />;
  const toggle = item.checked !== undefined;
  return (
    <ListItemButton
      divider
      disabled={!item.action}
      onClick={item.action}
      {...(toggle && { role: 'switch', 'aria-checked': item.checked })}
      sx={{ display: 'block', px: 2, py: 1.25, '&.Mui-disabled': { opacity: 0.7 } }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minHeight: 28 }}>
        <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: 1.5 }}>
          <Typography className="st-label" sx={{ fontSize: '0.875rem', fontWeight: 700, lineHeight: 1.6 }}>{item.text}</Typography>
          {item.value && <Typography className={toggle ? 'st-value st-state' : 'st-value'} sx={{ ml: 'auto', fontSize: '0.8125rem', lineHeight: 1.6, color: 'text.secondary', textAlign: 'right', overflowWrap: 'anywhere' }}>{item.value}</Typography>}
        </Box>
        {/* 右端の幅をそろえて、値の右端がどの行でも同じ位置になるようにする。 */}
        <Box sx={{ width: 40, flexShrink: 0, display: 'flex', justifyContent: 'flex-end', color: 'text.secondary' }}>
          {toggle
            ? <Switch size="small" checked={item.checked} tabIndex={-1} disableRipple slotProps={{ input: { 'aria-hidden': true } }} sx={{ pointerEvents: 'none' }} />
            : item.action && <ChevronRightIcon fontSize="small" />}
        </Box>
      </Box>
      {item.note && <Typography component="span" className="st-note" sx={noteSx}>{item.note}</Typography>}
    </ListItemButton>
  );
}

// 説明つきの切り替え。「!」は説明の開閉、右側（値とスイッチ）は切り替え。ボタンを入れ子にしないように、行を2つのボタンに分ける。
function HintToggleRow({ item, hint }: { item: SettingsItem; hint: string }) {
  const [open, setOpen] = useState(false);
  const hintId = useId();
  return (
    <Box component="li" sx={{ listStyle: 'none', borderBottom: 1, borderColor: 'divider' }}>
      <Box className="st-row" sx={{ display: 'flex', alignItems: 'stretch', minHeight: 48, pl: 2 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25, minWidth: 0, py: 1.25 }}>
          <Typography className="st-label" sx={{ fontSize: '0.875rem', fontWeight: 700, lineHeight: 1.6 }}>{item.text}</Typography>
          <IconButton
            size="small" aria-label={item.text} aria-expanded={open} aria-controls={hintId} onClick={() => setOpen((v) => !v)}
            sx={{ flexShrink: 0, color: open ? 'primary.main' : 'text.secondary' }}
          >
            <ErrorOutlineIcon sx={{ fontSize: 18 }} />
          </IconButton>
        </Box>
        <ButtonBase
          role="switch" aria-checked={item.checked} aria-label={item.text} onClick={item.action}
          sx={{ flex: '1 0 auto', justifyContent: 'flex-end', gap: 1, pl: 1, pr: 2, '&.Mui-focusVisible': { bgcolor: 'action.focus' } }}
        >
          <Typography component="span" className="st-value st-state" sx={{ fontSize: '0.8125rem', color: 'text.secondary', whiteSpace: 'nowrap' }}>{item.value}</Typography>
          <Box component="span" sx={{ width: 40, display: 'flex', justifyContent: 'flex-end' }}>
            <Switch size="small" checked={item.checked} tabIndex={-1} disableRipple slotProps={{ input: { 'aria-hidden': true } }} sx={{ pointerEvents: 'none' }} />
          </Box>
        </ButtonBase>
      </Box>
      {/* 下の方の行は、開いた説明が見える位置まで送る。 */}
      <Collapse in={open} id={hintId} onEntered={(el: HTMLElement) => el.scrollIntoView({ block: 'nearest', behavior: 'smooth' })}>
        <Typography className="st-note" sx={{ ...noteSx, px: 2, pb: 1.25 }}>{hint}</Typography>
      </Collapse>
    </Box>
  );
}

export interface Choice { key: string; label: string; note?: string; selected?: boolean; onSelect: () => void }

/** 選択肢の一覧。選んでいるものに印を付ける。 */
export function ChoiceList({ choices }: { choices: Choice[] }) {
  return (
    <List disablePadding>
      {choices.map((c) => (
        <ListItemButton key={c.key} divider selected={c.selected} aria-current={c.selected ? 'true' : undefined} onClick={c.onSelect} sx={{ gap: 1, px: 2, py: 1.25 }}>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography className="st-label" sx={{ fontSize: '0.875rem', fontWeight: c.selected ? 700 : 400, lineHeight: 1.6, overflowWrap: 'anywhere' }}>{c.label}</Typography>
            {c.note && <Typography component="span" className="st-note" sx={noteSx}>{c.note}</Typography>}
          </Box>
          <CheckIcon fontSize="small" sx={{ color: 'primary.main', visibility: c.selected ? 'visible' : 'hidden' }} />
        </ListItemButton>
      ))}
    </List>
  );
}

/** 画面の中の説明文。 */
export function Hint({ children }: { children: string }) {
  return <Typography className="st-note" sx={{ ...noteSx, px: 2, py: 1.25 }}>{children}</Typography>;
}
