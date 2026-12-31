import { useMediaQuery } from '@mui/material';
import { Environment } from '../lib/environment';

/**
 * スマホ向けの表示にするか（iOS / Android、または幅の狭い画面）。
 * 「接続ノード」を上のバーと設定のどちらに出すかもこれで決めるので、両方の場所で必ず同じ判定を使う。
 */
export function usePhoneLayout(): boolean {
  const narrow = useMediaQuery('(max-width: 599px)');
  return Environment.isMobile() || narrow;
}
