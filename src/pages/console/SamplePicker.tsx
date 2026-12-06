import { useState } from 'react';
import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, List, ListItemButton, ListItemText, Typography } from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import { useTranslation } from 'react-i18next';
import type { ConsoleSample } from '../../lib/console/samples';

// コンソールの「サンプル」を選ぶ部品。数が多いので、画面には「サンプルを選ぶ」ボタンだけを置き、
// 押すと、種類ごとに見出しを付けた一覧がダイアログで開く。名前を押すと、そのサンプルを入れて閉じる。
// 一覧の見出しに入らない id は、最後の「その他」にまとめる（サンプルを足しても、一覧から消えない）。

const GROUPS: { key: string; ids: string[] }[] = [
  { key: 'basic', ids: ['node', 'account', 'accountinfo', 'keys', 'crypt'] },
  { key: 'send', ids: ['tx_create', 'tx_announce', 'tx_status'] },
  { key: 'mosaic_ns', ids: ['mosaic', 'mosaic_supply', 'ns_fee', 'namespace'] },
  { key: 'metadata', ids: ['metadata', 'metadata_list'] },
  { key: 'bonded', ids: ['bonded', 'hash_lock', 'bonded_announce', 'bonded_cosign', 'secret', 'secret_lock', 'secret_proof'] },
  { key: 'multisig', ids: ['multisig_fund', 'multisig_create', 'multisig_info', 'multisig_send', 'multisig_add', 'multisig_remove', 'multisig_replace', 'multisig_shrink'] },
  { key: 'listener', ids: ['listener', 'listen_tx', 'listen_block', 'listen_partial'] },
  { key: 'restrict', ids: ['restrict_address', 'restrict_mosaic', 'restrict_op', 'restrict_info', 'restrict_global', 'restrict_global_address', 'restrict_global_info'] },
  { key: 'offline', ids: ['offline_sign', 'offline_restore', 'offline_cosign', 'offline_announce'] },
  { key: 'verify', ids: ['verify_payload', 'verify_merkle', 'verify_block', 'verify_account', 'verify_metadata'] },
];

interface Props {
  samples: ConsoleSample[];
  disabled?: boolean;
  onPick: (id: string) => void;
}

export default function SamplePicker({ samples, disabled, onPick }: Props) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const have = new Set(samples.map((s) => s.id));
  const used = new Set(GROUPS.flatMap((g) => g.ids));
  const groups = [
    ...GROUPS.map((g) => ({ key: g.key, ids: g.ids.filter((id) => have.has(id)) })),
    { key: 'other', ids: samples.map((s) => s.id).filter((id) => !used.has(id)) },
  ].filter((g) => g.ids.length > 0);

  return (
    <>
      <Box sx={{ display: 'inline-block', minWidth: 0, textAlign: 'left' }}>
        <Typography sx={{ display: 'block', fontWeight: 'bold', mb: 1 }}>{t('console.samples')}</Typography>
        <Button
          variant="outlined" color="inherit" disabled={disabled} endIcon={<ExpandMoreIcon />} onClick={() => setOpen(true)}
          sx={{ minWidth: 240, height: 56, justifyContent: 'space-between', textTransform: 'none', fontWeight: 'normal', px: 2 }}
        >
          {t('console.samples_pick')}
        </Button>
      </Box>
      <Dialog open={open} onClose={() => setOpen(false)} fullWidth maxWidth="xs" scroll="paper">
        <DialogTitle>{t('console.samples')}</DialogTitle>
        <DialogContent dividers sx={{ p: 0 }}>
          <Typography variant="caption" sx={{ display: 'block', color: 'text.secondary', px: 3, pt: 1.5 }}>{t('console.samples_hint')}</Typography>
          {groups.map((g) => (
            <Box key={g.key} sx={{ pt: 1 }}>
              <Typography variant="subtitle2" sx={{ px: 3, pt: 1, color: 'text.secondary', fontWeight: 'bold' }}>{t(`console.sample_group_${g.key}`)}</Typography>
              <List dense disablePadding>
                {g.ids.map((id) => (
                  <ListItemButton key={id} sx={{ px: 3 }} onClick={() => { setOpen(false); onPick(id); }}>
                    <ListItemText primary={t(`console.sample_${id}`)} />
                  </ListItemButton>
                ))}
              </List>
            </Box>
          ))}
        </DialogContent>
        <DialogActions><Button onClick={() => setOpen(false)}>{t('common.close')}</Button></DialogActions>
      </Dialog>
    </>
  );
}
