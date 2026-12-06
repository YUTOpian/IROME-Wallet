import { Box } from '@mui/material';
import RecipientInfoCard from '../pages/top/RecipientInfoCard';
import { useRecipientInfo } from '../hooks/useRecipientInfo';

/**
 * 確認画面の下に置く「相手のアドレスの情報」。アドレスが有効なときだけ出す（無効・空なら何も出さない）。
 * 送る画面の右側に出るものと同じカード（RecipientInfoCard）。`title` で見出しを変えられる（送信先ではない画面向け）。
 */
export default function RecipientInfoPanel({ address, title }: { address: string; title?: string }) {
  const { valid, address: normalized, recipient, history, ownMatch } = useRecipientInfo(address);
  if (!valid) return null;
  return (
    <Box sx={{ mt: 1.5 }}>
      <RecipientInfoCard address={normalized} recipient={recipient} history={history} ownMatch={ownMatch} title={title} />
    </Box>
  );
}
