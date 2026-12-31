import { useEffect, useState } from 'react';
import { Alert, Button } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { fetchMemberBalances } from '../../lib/dao/daoApi';
import type { DaoInfo } from '../../lib/dao/daoApi';
import { normalizeAddress } from '../../lib/symbol/crypto';

// 管理者向け: 手数料用の XYM を持っていない会員がいれば知らせる（残高を見て回らなくて済むように）。
export default function DaoZeroXymNotice({ dao, onOpen }: { dao: DaoInfo; onOpen: () => void }) {
  const { t } = useTranslation();
  const [count, setCount] = useState(0);
  useEffect(() => {
    let cancelled = false;
    const admins = new Set(dao.admins.map(normalizeAddress));
    fetchMemberBalances(dao)
      .then((rows) => { if (!cancelled) setCount(rows.filter((m) => m.xym === 0n && !admins.has(m.address)).length); })
      // 読めないときは出さないだけ（DAO 設定の一覧ではエラーを出す）。
      .catch((e) => console.error('Failed to load member balances', e));
    return () => { cancelled = true; };
  }, [dao]);
  if (count === 0) return null;
  return (
    <Alert severity="warning" sx={{ my: 1 }} action={<Button color="inherit" size="small" onClick={onOpen}>{t('dao.fund_open')}</Button>}>
      {t('dao.fund_zero_notice', { count })}
    </Alert>
  );
}
