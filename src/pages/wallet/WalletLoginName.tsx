import { useState, type FormEvent } from 'react';
import { Box, Button, Typography, IconButton, InputAdornment } from '@mui/material';
import TextField from '../../components/TextField';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import IromeStage from '../../components/irome/IromeStage';
import { MIN_PASSWORD_LENGTH, passwordProblem } from '../../lib/passwordPolicy';
import { getImportDraft, setImportDraft } from '../../lib/pendingImport';
import ChainPicker from '../../components/ChainPicker';
import { fitChoice } from '../../lib/profilePurpose';
import { useAppStore } from '../../store/appStore';
import type { ChainChoice } from '../../lib/chain';

// First step of importing (same as creating a new profile): choose the chain / network, set the profile name, the name of
// the index-0 wallet and the password (typed twice). The recovery phrase / private key / keystore is entered on the next screen.
// Nothing is saved here; the input lives in memory only and goes back to the screen when coming back from the import screen.
export default function WalletLoginName() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const currentChain = useAppStore((s) => s.chain);
  const currentNetwork = useAppStore((s) => s.network);
  const setAppNetwork = useAppStore((s) => s.setNetwork);
  const draft = getImportDraft();
  // インポートしたプロファイルで最初に開くチェーンとネットワーク（Symbol / NEM × メインネット / テストネット）。
  const [selected, setSelected] = useState<ChainChoice>(() => fitChoice({ chain: draft?.chain ?? currentChain, network: draft?.network ?? currentNetwork }));
  const [name, setName] = useState(draft?.name ?? '');
  const [indexZeroName, setIndexZeroName] = useState(draft?.indexZeroName ?? '');
  const [password, setPassword] = useState(draft?.password ?? '');
  const [confirm, setConfirm] = useState(draft?.password ?? '');
  const [showText, setShowText] = useState(false);
  const [fieldError, setFieldError] = useState('');
  const [errorOn, setErrorOn] = useState<'password' | 'confirm'>('password');

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (name.length === 0) return;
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
    // 次の画面（キーストアの読み込みなど）がこのネットワークで動くよう、先にネットワークを切り替えておく。
    setAppNetwork(selected.network);
    setImportDraft({ chain: selected.chain, network: selected.network, name, indexZeroName: indexZeroName.trim(), password });
    navigate('/wallet/login/import');
  };

  const canSubmit = name.length > 0 && password.length > 0 && confirm.length > 0;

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
    <IromeStage onBack={() => navigate('/wallet/select', { replace: true })} back="/wallet/select" title={t('wallet.login_name_title')} maxWidth={440} panel>
      <Box component="form" onSubmit={onSubmit} noValidate sx={{ width: '100%' }}>
        <Box sx={{ mt: 3 }}>
          <ChainPicker value={selected} onChange={setSelected} />
        </Box>

        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, mt: 3 }}>
          <TextField id="name" fullWidth autoFocus label={t('wallet.name_input')} value={name} onChange={(e) => setName(e.target.value)} />

          <TextField
            id="indexZeroName"
            fullWidth
            label={t('wallet.name_index0_input')}
            helperText={t('wallet.name_index0_hint')}
            value={indexZeroName}
            onChange={(e) => setIndexZeroName(e.target.value)}
          />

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
    </IromeStage>
  );
}
