import { useMemo } from 'react';
import { Box, Button, ButtonBase, Typography } from '@mui/material';
import type { Theme } from '@mui/material/styles';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAddressBook } from '../../hooks/useAddressBook';
import { displayName, plainAddress } from '../../lib/addressBook';
import { useAppStore } from '../../store/appStore';
import { cardRadius } from '../../theme/cardRadius';

// ホームの「送る」を広い画面（PC）で開いたときの、フォームの右側に置く枠。
//  - ContactQuickPick: 送信先がまだ入っていないとき、マイ連絡先から相手を1タップで選ぶ。
// 送信先が入ると、ContactQuickPick の場所には「送信先の情報」（RecipientInfoCard）が出る（SendForm 側で切り替える）。

const cardSx = {
  bgcolor: (t: Theme) => t.irome.cardBg,
  border: 1,
  borderColor: 'divider',
  borderRadius: cardRadius,
  px: 2,
  py: 1.5,
} as const;

const titleSx = { color: 'primary.main', fontWeight: 'bold', fontSize: '0.9rem', mb: 1 } as const;

// 並べる連絡先の数（それ以上は「すべて見る」から）。
const MAX_CONTACTS = 6;

const shortAddress = (a: string) => (a.length > 12 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a);

interface QuickPickProps {
  /** 連絡先を選んだとき（ハイフンなしのアドレス）。 */
  onPick: (address: string) => void;
}

export function ContactQuickPick({ onPick }: QuickPickProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const chain = useAppStore((s) => s.chain);
  const network = useAppStore((s) => s.network);
  const { entries } = useAddressBook();

  // 送れる相手だけ（ブラックリストは出さない）。選んでいるチェーン・ネットワークのもの。新しく更新した順。
  const contacts = useMemo(
    () => entries
      .filter((e) => e.chain === chain && e.network === network && e.list === 'white')
      .sort((a, b) => b.updatedAt - a.updatedAt),
    [entries, chain, network],
  );
  const shown = contacts.slice(0, MAX_CONTACTS);

  return (
    <Box sx={cardSx}>
      <Typography sx={titleSx}>{t('send.contacts_title')}</Typography>
      {shown.length === 0 ? (
        <Typography sx={{ color: 'text.secondary', fontSize: 13, lineHeight: 1.7 }}>{t('send.contacts_empty')}</Typography>
      ) : (
        <>
          <Box sx={{ display: 'flex', flexDirection: 'column' }}>
            {shown.map((e, i) => {
              const name = displayName(e);
              const address = plainAddress(e.address);
              return (
                <ButtonBase
                  key={e.id}
                  onClick={() => onPick(address)}
                  aria-label={`${name} ${shortAddress(address)}`}
                  sx={{ display: 'flex', alignItems: 'center', gap: 1.5, width: '100%', textAlign: 'left', py: 1, borderTop: i === 0 ? 0 : 1, borderColor: 'divider' }}
                >
                  <Box sx={{ width: 36, height: 36, flexShrink: 0, borderRadius: '50%', bgcolor: 'action.hover', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold', color: 'text.secondary' }}>
                    {Array.from(name)[0] ?? '•'}
                  </Box>
                  <Box sx={{ minWidth: 0, flexGrow: 1 }}>
                    <Typography noWrap sx={{ fontSize: 14, fontWeight: 'bold' }}>{name}</Typography>
                    <Typography noWrap sx={{ fontSize: 12, color: 'text.secondary' }}>{shortAddress(address)}</Typography>
                  </Box>
                </ButtonBase>
              );
            })}
          </Box>
          <Button size="small" sx={{ mt: 0.5, ml: -1 }} onClick={() => navigate('/account?tab=addressbook&pick=1')}>{t('send.contacts_all')}</Button>
        </>
      )}
    </Box>
  );
}
