import { useEffect, useRef, useState } from 'react';
import { Box, IconButton, Link as MuiLink, Typography } from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import CloseIcon from '@mui/icons-material/Close';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { setNewPurpose } from '../lib/profilePurpose';
import type { Purpose } from '../lib/profilePurpose';
import { useBackClose } from '../hooks/useBackClose';
import { useNewProfileChoices } from './useNewProfileChoices';
import OfficialProfileImportDialog from './OfficialProfileImportDialog';
import SlotRow from './SlotRow';
import HintIcon from './HintIcon';

// プロファイル選択の一覧の左の空きに出す「新しいプロファイルを追加」。
// 用途を選ぶと、同じ場所が始め方（新規作成・インポート・閲覧用）に切り替わる。
// 親（一覧の欄）は position: relative であること。
// 下端を一覧の下端（＝最後の行の「新規プロファイル」）にそろえて、行の矢印がパネルを指すようにする。
export default function NewProfilePanel({ inDrawer, onClose, onImported }: { inDrawer?: boolean; onClose: () => void; onImported: () => void }) {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { purposes, methodsOf } = useNewProfileChoices();
  const [choosing, setChoosing] = useState<Purpose | null>(null);
  const [officialOpen, setOfficialOpen] = useState(false);
  const chosen = purposes.find((p) => p.key === choosing);
  const ref = useRef<HTMLDivElement>(null);
  // 一覧の下の方で開いたときにも、パネルが見えるところまで動かす。
  useEffect(() => { ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, []);
  // 「戻る」（Esc）は、始め方 → 用途 → 閉じる の順。
  useBackClose(true, () => (choosing ? setChoosing(null) : onClose()));
  const start = (path: string) => {
    setNewPurpose(choosing ?? 'wallet');
    navigate(path);
  };

  return (
    <Box
      ref={ref}
      component="section"
      aria-label={t('wallet.new_heading')}
      sx={{
        boxSizing: 'border-box', p: 1.5, textAlign: 'left',
        // 広い画面では一覧の左の空きに出す。ドロワー（狭い画面）では中身をそのまま置く。
        ...(!inDrawer && {
          position: 'absolute', bottom: 0, right: 'calc(100% + 48px)', width: 'min(360px, calc((100vw - 560px) / 2 - 64px))',
          bgcolor: (th) => th.irome.cardBg, border: 2, borderColor: (th) => th.irome.line, borderRadius: '14px',
        }),
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mb: 1.25 }}>
        {choosing && (
          <IconButton size="small" aria-label="back" onClick={() => setChoosing(null)}><ArrowBackIcon fontSize="small" /></IconButton>
        )}
        <Typography component="h2" sx={{ flex: 1, minWidth: 0, fontWeight: 800, fontSize: 14, color: (th) => th.irome.wordmark }}>
          {chosen ? chosen.title : t('wallet.new_heading')}
        </Typography>
        <IconButton size="small" aria-label="close" onClick={onClose}><CloseIcon fontSize="small" /></IconButton>
      </Box>

      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
        {chosen
          ? methodsOf(chosen.key).map((m) => (
            <SlotRow key={m.to} compact icon={m.icon} title={m.title} action={<HintIcon text={m.desc} />} onClick={() => start(m.to)} />
          ))
          : purposes.map((p) => (
            <SlotRow key={p.key} compact icon={p.icon} title={p.title} action={<HintIcon text={p.desc} />} onClick={() => setChoosing(p.key)} />
          ))}
      </Box>

      {!chosen && (
        <Typography variant="body2" align="center" sx={{ mt: 1.5, fontSize: 13, textWrap: 'balance' }}>
          <MuiLink component="button" type="button" underline="always" onClick={() => { setNewPurpose('wallet'); setOfficialOpen(true); }} sx={{ verticalAlign: 'baseline' }}>
            {t('wallet.official_import_link')}
          </MuiLink>
        </Typography>
      )}
      <OfficialProfileImportDialog open={officialOpen} onClose={() => { setOfficialOpen(false); onImported(); }} />
    </Box>
  );
}
