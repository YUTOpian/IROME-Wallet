import type { ReactNode } from 'react';
import { Box, Button, CircularProgress } from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ErrorIcon from '@mui/icons-material/Error';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import { useTranslation } from 'react-i18next';
import type { CheckItem } from '../../lib/symbol/harvestEligibility';
import EligibilityList from './EligibilityList';

interface Props { title: string; items: CheckItem[]; values?: Record<string, string>; loading?: boolean; open: boolean; onToggle: () => void; children: ReactNode; openUp?: boolean }

// この幅があれば、内訳は右の空きに重ねて出す（下の項目は動かさない）。入力欄の幅は開閉で変えない。
export const BESIDE = '@container (min-width: 676px)';
export const FIELD_WIDTH = 'min(640px, 100cqw - 316px)';

/**
 * 入力欄（children）と、その右のチェックボタン（OK / 注意 / 未達で色と文字が変わる）。
 * 押すと、ボタンの右の空きに内訳を出す。幅が足りないときは下に出す。
 * openUp はカードの下の方にある行で使う。内訳の下端を行にそろえて上へ伸ばし、カードからはみ出さないようにする。
 */
export default function CheckRow({ title, items, values = {}, loading = false, open, onToggle, children, openUp = false }: Props) {
  const { t } = useTranslation();
  const shown = loading || items.length > 0;
  const state = items.some((i) => i.state === 'ng') ? 'ng' : items.some((i) => i.state === 'warn') ? 'warn' : 'ok';
  const look = {
    ok: { color: 'success', Icon: CheckCircleIcon },
    warn: { color: 'warning', Icon: WarningAmberIcon },
    ng: { color: 'error', Icon: ErrorIcon },
  } as const;
  const { color, Icon } = look[state];
  return (
    <Box className="check-row" sx={{ position: 'relative' }}>
      <Box sx={{ display: 'flex', gap: 1, alignItems: 'flex-start', minWidth: 0, [BESIDE]: { width: FIELD_WIDTH } }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>{children}</Box>
        {shown && (
          <Button
            variant="outlined" color={loading ? 'primary' : color} disabled={loading} onClick={onToggle}
            aria-expanded={open}
            aria-label={loading ? title : `${title}: ${t(`harvest.check_button_${state}`)}`}
            sx={{ flexShrink: 0, minWidth: 84, height: 56, px: 1, borderWidth: 2, flexDirection: 'column', fontSize: 12, fontWeight: 700, lineHeight: 1.3 }}
          >
            {loading ? <CircularProgress size={20} /> : <><Icon sx={{ fontSize: 22 }} />{t(`harvest.check_button_${state}`)}</>}
          </Button>
        )}
      </Box>
      {open && items.length > 0 && (
        <Box sx={{
          mt: 1, zIndex: 2, bgcolor: 'background.paper', borderRadius: '16px', '& > *': { mb: 0 },
          [BESIDE]: { position: 'absolute', ...(openUp ? { bottom: 0 } : { top: 0 }), mt: 0, left: `calc(${FIELD_WIDTH} + 16px)`, width: `min(480px, 100cqw - ${FIELD_WIDTH} - 16px)` },
        }}>
          <EligibilityList title={title} items={items} values={values} />
        </Box>
      )}
    </Box>
  );
}
