import { useState } from 'react';
import type { ReactNode } from 'react';
import { Box, ClickAwayListener, IconButton, Tooltip } from '@mui/material';
import ErrorOutlineOutlinedIcon from '@mui/icons-material/ErrorOutlineOutlined';

/** A small 「!」 mark: the explanation shows when the mark is clicked (or tapped on a phone), and closes when it is clicked again, when something else is clicked, or on Esc. */
export default function HintIcon({ text }: { text: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <ClickAwayListener onClickAway={() => setOpen(false)}>
      <Box component="span" sx={{ display: 'inline-flex', flexShrink: 0 }}>
        <Tooltip
          title={text}
          arrow
          open={open}
          onClose={() => setOpen(false)}
          disableHoverListener
          disableFocusListener
          disableTouchListener
        >
          <IconButton
            size="small"
            color="primary"
            aria-label={typeof text === 'string' ? text : undefined}
            aria-expanded={open}
            sx={{ flexShrink: 0, p: 0.25 }}
            onClick={(e) => { e.stopPropagation(); e.preventDefault(); setOpen((v) => !v); }}
            onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }}
          >
            <ErrorOutlineOutlinedIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      </Box>
    </ClickAwayListener>
  );
}

/** A field's heading with the 「!」 mark right after it. */
export function LabelWithHint({ label, hint }: { label: ReactNode; hint: ReactNode }) {
  return (
    <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}>
      {label}
      <HintIcon text={hint} />
    </Box>
  );
}
