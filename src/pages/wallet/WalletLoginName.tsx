import { useEffect, useState, type FormEvent } from 'react';
import { Box, Button, Typography, IconButton, InputAdornment } from '@mui/material';
import TextField from '../../components/TextField';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import IromeStage from '../../components/irome/IromeStage';
import { MIN_PASSWORD_LENGTH, passwordProblem } from '../../lib/passwordPolicy';
import ErrorSnackbar from '../../components/ErrorSnackbar';
import { WalletsHelper } from '../../lib/storage';
import { keyHolderMessage } from '../../lib/keyHolderMessage';
import { profileAccounts } from '../../lib/accounts';
import { getPendingImport, getPendingKeyImport, getPendingKeySource } from '../../lib/pendingImport';
import { setPendingProfile } from '../../lib/pendingProfile';
import { CHAINS } from '../../lib/chain';
import { NETWORKS } from '../../lib/symbol/constants';

// Second step of importing a recovery phrase: set the profile name, the name of the index-0 wallet and
// the password (typed twice), then create the profile from the phrase typed on the previous screen.
// When the previous screen read a keystore file instead, the profile is made of that one private key (no phrase,
// no index-0 name) and the app opens on the file's chain and network.
export default function WalletLoginName() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [indexZeroName, setIndexZeroName] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showText, setShowText] = useState(false);
  const [fieldError, setFieldError] = useState('');
  const [errorOn, setErrorOn] = useState<'password' | 'confirm'>('password');
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  // The phrase only lives in memory: after a reload (or when opened directly) start over at the import screen.
  const keyImport = getPendingKeyImport();
  const hasPending = getPendingImport() !== null || keyImport !== null;
  useEffect(() => {
    if (!hasPending) navigate('/wallet/login/import', { replace: true });
  }, [hasPending, navigate]);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const pending = getPendingImport();
    const keyPending = getPendingKeyImport();
    if (busy || (!pending && !keyPending) || name.length === 0) return;
    setFieldError('');
    setErrorOn('password');
    const problem = passwordProblem(password);
    if (problem === 'too_short') {
      setFieldError(t('common.password_too_short', { count: MIN_PASSWORD_LENGTH }));
      return;
    }
    if (problem === 'weak') {
      setFieldError(t('common.password_weak'));
      return;
    }
    if (new TextEncoder().encode(password).length > 72) {
      setFieldError(t('common.password_too_long'));
      return;
    }
    if (password !== confirm) {
      setErrorOn('confirm');
      setFieldError(t('common.password_mismatch'));
      return;
    }
    setBusy(true);
    try {
      // Let the busy state paint before the (heavy) key derivation.
      await new Promise((resolve) => setTimeout(resolve, 0));
      if (keyPending) {
        const wallet = await WalletsHelper.buildProfileFromKey(name, keyPending, password);
        if (wallet === 'exists') {
          setErrorMessage(await keyHolderMessage(t, keyPending.chain, keyPending.publicKey, 'wallet.keystore_exists'));
          setBusy(false);
          return;
        }
        // ここでは端末に保存しない。「安全な保管の知識」画面で2つのチェックをして「完了」を押したときに保存する。
        // mijin v2 is only accepted while mijin is already selected (see the import screen), so only mainnet / testnet switch at that point.
        setPendingProfile({
          wallets: [wallet], activeId: wallet.id, password, chain: keyPending.chain,
          network: keyPending.network !== 'mijin' ? keyPending.network : undefined,
        });
        navigate('/wallet/login/end');
        return;
      }
      if (!pending) return;
      // Accounts at index 0..N-1 are derived up front, same as for a newly created profile.
      const accounts = profileAccounts(pending.phrase); // Symbol and NEM accounts of the same phrase
      const wallets = await WalletsHelper.createProfileWithMnemonic(name, pending.phrase, password, accounts, indexZeroName.trim());
      // 選んだインデックスは最初から表示する（残りは、これまでどおりウォレット切り替え画面で表示できる）。
      // インデックス 0 も必須ではない：選ばれなかったものは非表示にする（何も選ばなければ 0 が選ばれている）。
      for (const wallet of wallets) {
        if (wallet.accountIndex !== null) wallet.hidden = !pending.shownIndexes[wallet.chain].includes(wallet.accountIndex);
      }
      // 最初に開くのは、選んだチェーンの、表示されている中でいちばん小さいインデックス。
      const active = wallets
        .filter((w) => w.chain === pending.chain && !w.hidden)
        .sort((a, b) => (a.accountIndex ?? 0) - (b.accountIndex ?? 0))[0] ?? wallets[0];
      // ここでは端末に保存しない。「安全な保管の知識」画面で2つのチェックをして「完了」を押したときに保存する。
      setPendingProfile({ wallets, activeId: active.id, password, chain: pending.chain, network: pending.network && pending.network !== 'mijin' ? pending.network : undefined });
      navigate('/wallet/login/end');
    } catch {
      setErrorMessage(t(keyPending ? 'wallet.invalid_key' : 'wallet.invalid_mnemonic'));
      setBusy(false);
    }
  };

  const canSubmit = !busy && hasPending && name.length > 0 && password.length > 0 && confirm.length > 0;

  const visibilityToggle = (
    <InputAdornment position="end">
      <IconButton
        aria-label={showText ? t('common.password_hide') : t('common.password_show')}
        onClick={() => setShowText((v) => !v)}
        onMouseDown={(e) => e.preventDefault()}
        edge="end"
      >
        {showText ? <VisibilityOffOutlinedIcon /> : <VisibilityOutlinedIcon />}
      </IconButton>
    </InputAdornment>
  );

  return (
    <IromeStage back={keyImport ? '/wallet/login/import' : '/wallet/login/accounts'} title={t('wallet.login_name_title')} maxWidth={440} panel>
      <Box component="form" onSubmit={onSubmit} noValidate sx={{ width: '100%', mt: 2 }}>
        <Typography align="center" sx={{ mx: 2 }}>
          {(t(keyImport ? (getPendingKeySource() === 'privatekey' ? 'wallet.key_name_message' : 'wallet.keystore_name_message') : 'wallet.login_name_message', { returnObjects: true }) as string[]).map((line, i) => (
            <span key={i}>{line}<br /></span>
          ))}
        </Typography>
        {keyImport && (
          <Typography variant="body2" align="center" color="text.secondary" sx={{ mx: 2, mt: 1 }}>
            {t('wallet.keystore_name_info', { chain: CHAINS[keyImport.chain].name, network: NETWORKS[keyImport.network].label })}
          </Typography>
        )}

        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, mt: 3 }}>
          <TextField id="name" fullWidth autoFocus label={t('wallet.name_input')} value={name} onChange={(e) => setName(e.target.value)} />

          {!keyImport && (
            <TextField
              id="indexZeroName"
              fullWidth
              label={t('wallet.name_index0_input')}
              helperText={t('wallet.name_index0_hint')}
              value={indexZeroName}
              onChange={(e) => setIndexZeroName(e.target.value)}
            />
          )}

          <Typography align="center" sx={{ fontWeight: 'bold', mt: 1 }}>
            {t('common.password_settings')}
          </Typography>
          <TextField
            fullWidth
            type={showText ? 'text' : 'password'}
            label={t('common.password_label_new')}
            value={password}
            onChange={(e) => { setPassword(e.target.value); setFieldError(''); }}
            autoComplete="new-password"
            error={!!fieldError && errorOn === 'password'}
            helperText={t('common.password_hint', { count: MIN_PASSWORD_LENGTH })}
            slotProps={{ input: { endAdornment: visibilityToggle } }}
          />
          <TextField
            fullWidth
            type={showText ? 'text' : 'password'}
            label={t('common.password_label_confirm')}
            value={confirm}
            onChange={(e) => { setConfirm(e.target.value); setFieldError(''); }}
            autoComplete="new-password"
            error={!!fieldError && errorOn === 'confirm'}
          />

          {fieldError && (
            <Typography color="error" variant="body2" role="alert" align="center">
              {fieldError}
            </Typography>
          )}
        </Box>

        <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', mt: 3, pb: 3 }}>
          <Button type="submit" variant="contained" color="primary" size="large" disabled={!canSubmit} sx={{ minWidth: 160 }}>
            OK
          </Button>
        </Box>
      </Box>
      <ErrorSnackbar message={errorMessage} onClose={() => setErrorMessage('')} />
    </IromeStage>
  );
}
