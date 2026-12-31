import { useState, type FormEvent } from 'react';
import { Box, Button, Typography, IconButton, InputAdornment, Dialog, DialogTitle, DialogContent, DialogActions, FormControlLabel, Checkbox } from '@mui/material';
import TextField from '../../components/TextField';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import IromeStage from '../../components/irome/IromeStage';
import { MIN_PASSWORD_LENGTH, passwordProblem } from '../../lib/passwordPolicy';
import ErrorSnackbar from '../../components/ErrorSnackbar';
import { MnemonicHelper } from '../../lib/symbol/hd';
import type { MnemonicKind } from '../../lib/symbol/hd';
import OptionSelect, { OptionItem } from '../../components/OptionSelect';
import { getPendingCreation, setPendingCreation } from '../../lib/pendingCreation';
import ChainPicker from '../../components/ChainPicker';
import { fitChoice } from '../../lib/profilePurpose';
import { useAppStore } from '../../store/appStore';
import type { ChainChoice } from '../../lib/chain';

export default function WalletCreationName() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const currentChain = useAppStore((s) => s.chain);
  const currentNetwork = useAppStore((s) => s.network);
  const language = useAppStore((s) => s.language);
  const setAppChain = useAppStore((s) => s.setChain);
  const setAppNetwork = useAppStore((s) => s.setNetwork);
  // 新しいプロファイルで最初に開くチェーンとネットワーク（Symbol / NEM × メインネット / テストネット）。次の画面に進むときにアプリの現在のものにする。
  // ニーモニック画面から戻ってきたときは、入力済みの内容をそのまま表示する（まだ端末には保存していない）。
  const draft = getPendingCreation();
  const [selected, setSelected] = useState<ChainChoice>(() => fitChoice({ chain: draft?.chain ?? currentChain, network: draft?.network ?? currentNetwork }));
  // ニーモニックの方式。既定は BIP-39。SIP-3939（日本語ワードリスト）は、表示言語が日本語のときだけ選べる。
  const [kindChoice, setKindChoice] = useState<MnemonicKind>(draft?.mnemonicKind ?? 'bip39');
  // SIP-3939 を選ぶときは、よく考えずに選ばないよう、確認ダイアログ（チェック必須）を通す。
  const [sip3939Confirm, setSip3939Confirm] = useState(false);
  const [sip3939Understood, setSip3939Understood] = useState(false);
  const sip3939Available = language === 'ja';
  const mnemonicKind: MnemonicKind = sip3939Available ? kindChoice : 'bip39';
  const [walletName, setWalletName] = useState(draft?.name ?? '');
  // インデックス 0 のウォレットにつける名前（任意）。
  const [indexZeroName, setIndexZeroName] = useState(draft?.indexZeroName ?? '');
  const [errorMessage, setErrorMessage] = useState('');
  // パスワードはプロファイルごとに設定する。新しいプロファイルには、この画面で新しいパスワードを
  // 2回入力して設定する（ほかのプロファイルのパスワードとは別）。
  const [password, setPassword] = useState(draft?.password ?? '');
  const [confirm, setConfirm] = useState(draft?.password ?? '');
  const [showText, setShowText] = useState(false);
  const [fieldError, setFieldError] = useState('');
  const [errorOn, setErrorOn] = useState<'password' | 'confirm'>('password');
  const [busy, setBusy] = useState(false);

  // パスワードの設定が済んだあとに呼ばれる。`pin` はこの新しいプロファイルを守るパスワード。
  // ここでは端末に何も保存しない。ニーモニックを生成してメモリに持ち、ニーモニック画面の確認テストを
  // 通過したときに、はじめてプロファイル（インデックス 0〜N-1 のアカウント）を端末に保存する。
  const onPinReady = async (pin: string) => {
    try {
      // 保存・ニーモニック表示画面（チェーンごとの案内文）に進む前に、選んだチェーンに切り替える。
      // ネットワークを先に切り替える（NEM は mijin v2 にできない。次の画面のアドレス表示や問い合わせも、このネットワークで行う）。
      setAppNetwork(selected.network);
      setAppChain(selected.chain);
      // 戻ってきて同じ内容で進むときは、すでに控えたかもしれないので同じニーモニックを使う。
      // ただし方式を変えたときは（または日本語以外に切り替えて SIP-3939 が使えなくなったときは）作り直す。
      const previous = getPendingCreation();
      const phrase = previous && (previous.mnemonicKind ?? 'bip39') === mnemonicKind ? previous.phrase : MnemonicHelper.generate(mnemonicKind);
      setPendingCreation({ chain: selected.chain, network: selected.network, name: walletName, indexZeroName: indexZeroName.trim(), password: pin, phrase, mnemonicKind });
      navigate('/wallet/creation/mnemonic');
    } catch {
      // Never let an unexpected error leave the OK button looking like it did nothing.
      setErrorMessage(t('wallet.creation_failed'));
      setBusy(false);
    }
  };

  // 名前・パスワードを検証して、ウォレット（プロファイル）を作る。
  const createWallet = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || walletName.length === 0) {
      return;
    }
    setFieldError('');
    setErrorOn('password');
    setBusy(true);

    // register
    const problem = passwordProblem(password);
    if (problem === 'too_short') {
      setFieldError(t('common.password_too_short', { count: MIN_PASSWORD_LENGTH }));
      setBusy(false);
      return;
    }
    if (problem === 'weak') {
      setFieldError(t('common.password_weak'));
      setBusy(false);
      return;
    }
    if (new TextEncoder().encode(password).length > 72) {
      setFieldError(t('common.password_too_long'));
      setBusy(false);
      return;
    }
    if (password !== confirm) {
      setErrorOn('confirm');
      setFieldError(t('common.password_mismatch'));
      setBusy(false);
      return;
    }
    await onPinReady(password);
  };

  const canSubmit = !busy && walletName.length > 0 && password.length > 0 && confirm.length > 0;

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
    <IromeStage onBack={() => navigate('/wallet/select', { replace: true })} back="/wallet/select" title={t('wallet.name_title')} maxWidth={440} panel>
      <Box component="form" onSubmit={createWallet} noValidate sx={{ width: '100%' }}>
        <Box sx={{ mt: 3 }}>
          <ChainPicker value={selected} onChange={setSelected} />
        </Box>
        {sip3939Available && (
          <Box sx={{ mt: 3 }}>
            <Typography sx={{ fontWeight: 'bold', mb: 0.5 }}>{t('wallet.mnemonic_kind_label')}</Typography>
            <OptionSelect
              exclusive
              fullWidth
              color="primary"
              value={mnemonicKind}
              onChange={(_, v: MnemonicKind | null) => {
                if (v === 'bip39') setKindChoice('bip39');
                else if (v === 'sip3939' && kindChoice !== 'sip3939') { setSip3939Understood(false); setSip3939Confirm(true); }
              }}
            >
              <OptionItem value="bip39">{t('wallet.mnemonic_kind_bip39')}</OptionItem>
              <OptionItem value="sip3939">{t('wallet.mnemonic_kind_sip3939')}</OptionItem>
            </OptionSelect>
            {mnemonicKind === 'sip3939' && (
              <Typography sx={{ mt: 0.5, color: 'text.secondary', fontSize: 14 }}>{t('wallet.mnemonic_kind_sip3939_hint')}</Typography>
            )}
          </Box>
        )}
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, mt: 3 }}>
          <TextField
            id="walletName"
            fullWidth
            autoFocus
            label={t('wallet.name_input')}
            value={walletName}
            onChange={(e) => setWalletName(e.target.value)}
          />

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

        <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', mt: 3 }}>
          <Button type="submit" variant="contained" color="primary" size="large" disabled={!canSubmit} sx={{ minWidth: 160 }}>
            OK
          </Button>
        </Box>

      </Box>
      <Dialog open={sip3939Confirm} onClose={() => setSip3939Confirm(false)} maxWidth="xs" fullWidth>
        <DialogTitle>{t('wallet.mnemonic_kind_sip3939_confirm_title')}</DialogTitle>
        <DialogContent>
          {(t('wallet.mnemonic_kind_sip3939_confirm_message', { returnObjects: true }) as string[]).map((line, i) => (
            <Typography key={i} sx={{ mb: 1 }}>{line}</Typography>
          ))}
          <FormControlLabel
            control={<Checkbox checked={sip3939Understood} onChange={(e) => setSip3939Understood(e.target.checked)} />}
            label={t('wallet.mnemonic_kind_sip3939_confirm_check')}
          />
        </DialogContent>
        <DialogActions sx={{ flexDirection: 'column', gap: 1, pb: 2 }}>
          <Button variant="contained" onClick={() => setSip3939Confirm(false)} sx={{ minWidth: 200 }}>{t('wallet.mnemonic_kind_sip3939_confirm_cancel')}</Button>
          <Button disabled={!sip3939Understood} onClick={() => { setKindChoice('sip3939'); setSip3939Confirm(false); }}>{t('wallet.mnemonic_kind_sip3939_confirm_ok')}</Button>
        </DialogActions>
      </Dialog>
      <ErrorSnackbar message={errorMessage} onClose={() => setErrorMessage('')} />
    </IromeStage>
  );
}
