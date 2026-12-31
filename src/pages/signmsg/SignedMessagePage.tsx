import { useEffect, useState } from 'react';
import { Box, MenuItem } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import BackButton from '../../components/BackButton';
import { useKusabitProfile } from '../../hooks/useKusabitProfile';
import TextField from '../../components/TextField';
import { CHAINS } from '../../lib/chain';
import type { ChainKey } from '../../lib/chain';
import { useAppStore } from '../../store/appStore';
import NemSignedMessage from '../nem/NemSignedMessage';
import SymbolSignedMessage from './SymbolSignedMessage';

type PublicNetwork = 'mainnet' | 'testnet';
const CHOICES = ['symbol:mainnet', 'symbol:testnet', 'nem:mainnet', 'nem:testnet'] as const;

// 「署名付きメッセージ」: プロファイル選択画面の上部のボタンから開く。プロファイルは作らない。
// 検証はプロファイルが無くても使え、作成はこの端末のアカウントを選んで、そのプロファイルのパスワードで署名する。
export default function SignedMessagePage() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const kusabit = useKusabitProfile();
  const appNetwork = useAppStore((s) => s.network);
  const setNetwork = useAppStore((s) => s.setNetwork);
  const [chain, setChain] = useState<ChainKey>(() => useAppStore.getState().chain);
  const network: PublicNetwork = appNetwork === 'testnet' ? 'testnet' : 'mainnet';

  // 画面の中でネットワークを選ぶので、離れたら元に戻す。mijin からはメインネットで始める。
  useEffect(() => {
    const before = useAppStore.getState().network;
    if (before === 'mijin') setNetwork('mainnet');
    return () => { if (useAppStore.getState().network !== before) useAppStore.getState().setNetwork(before); };
  }, [setNetwork]);

  return (
    <Box sx={{ minHeight: '100vh', pb: 4 }}>
      {!kusabit && <BackButton onBack={() => navigate('/wallet/select')} back="/wallet/select" />}
      <Box sx={{ px: { xs: 2, md: 4 }, pt: 2 }}>
        <TextField
          select label={t('settings.network_select')} value={`${chain}:${network}`} sx={{ minWidth: 240 }}
          onChange={(e) => {
            const [nextChain, nextNetwork] = e.target.value.split(':') as [ChainKey, PublicNetwork];
            setChain(nextChain);
            setNetwork(nextNetwork);
          }}
        >
          {CHOICES.map((c) => {
            const [key, net] = c.split(':') as [ChainKey, PublicNetwork];
            return <MenuItem key={c} value={c}>{CHAINS[key].name} {t(`chain.network_${net}`)}</MenuItem>;
          })}
        </TextField>
      </Box>
      {/* mijin から切り替わるのを待ってから出す。チェーン・ネットワークを変えたら、入力を持ち越さず作り直す。 */}
      {appNetwork !== 'mijin' && (chain === 'nem' ? <NemSignedMessage key={network} /> : <SymbolSignedMessage key={network} />)}
    </Box>
  );
}
