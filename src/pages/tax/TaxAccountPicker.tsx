import { useEffect, useState } from 'react';
import { Box, Checkbox, FormControlLabel, MenuItem, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import TextField from '../../components/TextField';
import { accountLabel } from '../../lib/accountLabel';
import { CHAINS } from '../../lib/chain';
import { Storage } from '../../lib/storage';
import { parseTaxAddresses } from '../../lib/tax/addresses';
import type { TaxAddresses } from '../../lib/tax/addresses';
import { compareAccounts } from '../../lib/wallet';
import type { Wallet } from '../../lib/wallet';
import { useAppStore } from '../../store/appStore';

// 税計算の「プロファイルから選ぶ」。この端末のプロファイルとアカウントを選ぶと、そのアドレスをアドレス欄に入れる。
// 使うのはアドレスだけ（公開の情報）なので、パスワードは求めない。
export default function TaxAccountPicker({ selected, disabled, onChange }: { selected: TaxAddresses; disabled: boolean; onChange: (input: string) => void }) {
  const { t } = useTranslation();
  const network = useAppStore((s) => s.network);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [profileKey, setProfileKey] = useState('');

  // テストネットの鍵や名前に差し替わらないように、メインネットになってから読む。
  useEffect(() => {
    if (network !== 'mainnet') return undefined;
    let alive = true;
    Storage.loadWallets()
      .then((stored) => { if (alive) setWallets(stored.gets()); })
      .catch((e) => console.error('Failed to read the profiles', e));
    return () => { alive = false; };
  }, [network]);

  if (wallets.length === 0) return null;
  const profiles = [...new Map(wallets.map((w) => [w.profileKey, w.name])).entries()];
  const accounts = wallets.filter((w) => w.profileKey === profileKey && !w.hidden).sort(compareAccounts);

  const toggle = (address: string, chain: Wallet['chain'], checked: boolean) => {
    // NEM と Symbol は一緒に計算できないので、別のチェーンを選んだら入れ替える。
    const kept = selected.chain === chain ? selected.addresses : [];
    onChange((checked ? [...new Set([...kept, address])] : kept.filter((a) => a !== address)).join('\n'));
  };

  return (
    <Box sx={{ mb: 2 }}>
      <TextField select label="プロファイルから選ぶ" value={profileKey} onChange={(e) => setProfileKey(e.target.value)} disabled={disabled} fullWidth>
        {profiles.map(([key, name]) => <MenuItem key={key} value={key}>{name}</MenuItem>)}
      </TextField>
      {accounts.map((w) => {
        const address = parseTaxAddresses(w.address).addresses[0];
        if (!address) return null;
        return (
          <FormControlLabel
            key={w.id}
            sx={{ display: 'flex', mt: 1 }}
            disabled={disabled}
            control={<Checkbox checked={selected.addresses.includes(address)} onChange={(e) => toggle(address, w.chain, e.target.checked)} />}
            label={(
              <Box>
                <Typography variant="body2">{accountLabel(t, w)}（{CHAINS[w.chain].name}）</Typography>
                <Typography variant="caption" sx={{ color: 'text.secondary', wordBreak: 'break-all' }}>{address}</Typography>
              </Box>
            )}
          />
        );
      })}
    </Box>
  );
}
