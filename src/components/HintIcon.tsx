import type { ReactNode } from 'react';
import { Box, IconButton, Tooltip } from '@mui/material';
import ErrorOutlineOutlinedIcon from '@mui/icons-material/ErrorOutlineOutlined';

/** A small 「!」 mark: the explanation shows when the cursor is on it (or when it is tapped on a phone). */
export default function HintIcon({ text }: { text: ReactNode }) {
  return (
    <Tooltip title={text} arrow enterTouchDelay={0} leaveTouchDelay={8000}>
      <IconButton size="small" color="primary" aria-label={typeof text === 'string' ? text : undefined} sx={{ flexShrink: 0, p: 0.25 }}><ErrorOutlineOutlinedIcon fontSize="small" /></IconButton>
    </Tooltip>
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
