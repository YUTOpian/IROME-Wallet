import { useState, useRef, useEffect, useMemo } from 'react';
import type { ClipboardEvent, KeyboardEvent } from 'react';
import { Box, Button, Typography, Dialog, IconButton, InputAdornment, Popper, Paper, List, ListItemButton, ListItemText, Tab, Tabs, TextField as MuiTextField, MenuItem, Chip } from '@mui/material';
import TextField from '../../components/TextField';
import CloseIcon from '@mui/icons-material/Close';
import QrCodeScannerIcon from '@mui/icons-material/QrCodeScanner';
import ImageOutlinedIcon from '@mui/icons-material/ImageOutlined';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Scanner } from '@yudiel/react-qr-scanner';
import IromeStage from '../../components/irome/IromeStage';
import ErrorSnackbar from '../../components/ErrorSnackbar';
import MnemonicQrPasswordDialog from '../../components/MnemonicQrPasswordDialog';
import KeystoreImportButton from '../../components/KeystoreImportButton';
import QrImageButton from '../../components/QrImageButton';
import { getImportDraft, setPendingImport } from '../../lib/pendingImport';
import { buildKeyProfile } from '../../lib/importProfile';
import { keyHolderMessage } from '../../lib/keyHolderMessage';
import type { KeystoreAccount } from '../../lib/keystore';
import { MnemonicHelper, PrivateKeyHelper } from '../../lib/symbol/hd';
import { accountFromPrivateKey } from '../../lib/accounts';
import { addressFromPublicKey } from '../../lib/symbol/crypto';
import { nemAddressFromPublicKey } from '../../lib/nem/crypto';
import { getNetworkConfig } from '../../lib/symbol/network';
import { parseMnemonicQr } from '../../lib/symbol/mnemonicQr';
import { cardRadius } from '../../theme/cardRadius';
import { CHAINS } from '../../lib/chain';
import { useAppStore } from '../../store/appStore';

// Symbol wallets use 24-word phrases; a 12-word phrase is accepted too (leave the rest blank).
const MNEMONIC_LENGTH = 24;
// ニーモニックの単語数として有効なもの（BIP-39）。
const VALID_LENGTHS = [12, 15, 18, 21, 24];

// 秘密鍵のQR（公式の Symbol ウォレットやペーパーウォレットの「アカウント」QR: type 2）か、16進数の文字列そのものから秘密鍵を取り出す。
function privateKeyFromScan(decoded: string): string | null {
  const text = decoded.trim();
  if (PrivateKeyHelper.isValid(text)) return text;
  try {
    const json = JSON.parse(text) as { type?: number; data?: { privateKey?: unknown } };
    const key = json?.data?.privateKey;
    if (json?.type === 2 && typeof key === 'string' && PrivateKeyHelper.isValid(key)) return key;
  } catch {
    /* JSON ではない */
  }
  return null;
}

export default function WalletLoginImport() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const appNetwork = useAppStore((s) => s.network);
  // 前の画面で入力したチェーン・ネットワーク・プロファイル名・パスワード。メモリ上にしかないので、再読み込みしたあとは最初の画面からやり直す。
  const draft = getImportDraft();
  useEffect(() => {
    if (!draft) navigate('/wallet/login/name', { replace: true });
  }, [draft, navigate]);
  const [busy, setBusy] = useState(false);
  // 取り込む方法：ニーモニックフレーズ（インデックスのアカウントを復元）か、秘密鍵（アカウント1つだけのプロファイル）。
  const [mode, setMode] = useState<'mnemonic' | 'key'>('mnemonic');
  const [privateKey, setPrivateKey] = useState('');
  const [showPrivateKey, setShowPrivateKey] = useState(false);
  const [words, setWords] = useState<string[]>(Array(MNEMONIC_LENGTH).fill(''));
  const [showScanner, setShowScanner] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  // An encrypted mnemonic QR that was read and is waiting for its password.
  const [encryptedQr, setEncryptedQr] = useState<{ ciphertext: string; salt: string } | null>(null);
  // いま入力中の欄。その欄の単語の候補を、欄の真下にリストで出して、タップ / クリックで入力できるようにする。
  const [focusedIndex, setFocusedIndex] = useState<number | null>(null);
  // 候補リストを出す位置（入力欄）と、矢印キーで選んでいる候補（なければ null）。
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const [highlight, setHighlight] = useState<number | null>(null);
  const wordRefs = useRef<(HTMLInputElement | null)[]>([]);
  // 忘れた単語を1つだけ探す「もしかして」。単語数は、入力した単語の数から自動で判定する（12 / 15 / 18 / 21 / 24 のうち、1語足りない数）。
  // 忘れた欄を空欄にしてあれば、その位置を探す。空けずに入力したときは、位置を選ぶ（初期値は末尾）。
  const [recoverOpen, setRecoverOpen] = useState(false);
  const [recoverPosChoice, setRecoverPosChoice] = useState<number | null>(null);
  const recover = useMemo(() => {
    const last = words.reduce((acc, w, i) => (w.trim() !== '' ? i : acc), -1);
    const holes = words.map((w, i) => (i < last && w.trim() === '' ? i : -1)).filter((i) => i >= 0);
    const filled = words.filter((w) => w.trim() !== '').length;
    if (holes.length > 1) return { kind: 'many_holes' as const, filled };
    // 空欄が1つ: そこが忘れた位置。全体の単語数は、最後に入力した欄まで。
    // 空欄なし: 入力した単語の数 + 1 が全体の単語数。位置は選べる（初期値は末尾）。
    const total = holes.length === 1 ? last + 1 : filled + 1;
    if (!VALID_LENGTHS.includes(total)) return { kind: 'bad_count' as const, filled };
    const fixed = holes.length === 1;
    const pos = fixed ? holes[0] : Math.min(recoverPosChoice ?? total - 1, total - 1);
    const compact = words.slice(0, fixed ? total : filled);
    const full = fixed ? compact : [...compact.slice(0, pos), '', ...compact.slice(pos)];
    const ready = full.every((w, i) => i === pos || (w.trim() !== '' && MnemonicHelper.isValidWord(w)));
    return { kind: 'ok' as const, filled, total, pos, fixed, full, ready, candidates: ready ? MnemonicHelper.findMissingWord(full, pos) : [] };
  }, [words, recoverPosChoice]);
  // 候補を入れる。空欄なら、その欄に入れる。位置を選んだときは、そこに入れて、あとの単語を1つずつ後ろにずらす。
  const pickRecover = (candidate: string) => {
    if (recover.kind !== 'ok') return;
    const next = Array(MNEMONIC_LENGTH).fill('');
    recover.full.forEach((w, i) => { next[i] = i === recover.pos ? candidate : w; });
    setWords(next);
  };

  // ここで新しいプロファイルにできるのは、ニーモニックフレーズ、秘密鍵、キーストアファイル（秘密鍵1本）。
  // 秘密鍵（とキーストア）から作ったプロファイルは、選んだチェーンのアカウント1つだけ。ニーモニックが無いので、あとからアカウントは追加できない。
  const key = words.join(' ').trim();
  const isValidMnemonic = key.length > 0 && MnemonicHelper.isValid(key);
  const keyText = privateKey.trim();
  const isValidKey = PrivateKeyHelper.isValid(keyText);
  const isValidInput = mode === 'key' ? isValidKey : isValidMnemonic;

  // Distributes a run of whitespace-separated words across the 12 boxes, starting at
  // startIndex. Used both for typing a space/enter to move on, and for pasting a full
  // phrase into any one of the boxes.
  const distributeWords = (tokens: string[], startIndex: number) => {
    setWords((prev) => {
      const next = [...prev];
      tokens.forEach((word, i) => {
        if (startIndex + i < MNEMONIC_LENGTH) {
          next[startIndex + i] = word;
        }
      });
      return next;
    });
    const lastIndex = Math.min(startIndex + tokens.length, MNEMONIC_LENGTH - 1);
    wordRefs.current[lastIndex]?.focus();
  };

  const suggestions = focusedIndex === null ? [] : MnemonicHelper.suggest(words[focusedIndex] ?? '');
  // 候補を選んだら、その欄に入れて次の欄へ進む。
  const pickSuggestion = (index: number, word: string) => {
    setWords((prev) => {
      const next = [...prev];
      next[index] = word;
      return next;
    });
    setHighlight(null);
    const nextIndex = Math.min(index + 1, MNEMONIC_LENGTH - 1);
    wordRefs.current[nextIndex]?.focus();
  };

  const onWordChange = (index: number, value: string) => {
    setHighlight(null);
    if (/\s/.test(value)) {
      const tokens = value.split(/\s+/).filter((w) => w.length > 0);
      distributeWords(tokens, index);
      return;
    }
    setWords((prev) => {
      const next = [...prev];
      next[index] = value;
      return next;
    });
  };

  const onWordKeyDown = (index: number, e: KeyboardEvent<HTMLDivElement>) => {
    // 日本語入力（IME）で変換を確定するための Enter では、次の欄へ移らない（確定だけする）。
    if (e.nativeEvent.isComposing) return;
    // 候補リスト: ↑↓で選び、Enter で入れる。選んでいなくても、入力が単語として未完成で候補があれば先頭を入れる。
    const list = MnemonicHelper.suggest(words[index] ?? '');
    if (list.length > 0 && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      setHighlight((cur) => {
        const step = e.key === 'ArrowDown' ? 1 : -1;
        return cur === null ? (step === 1 ? 0 : list.length - 1) : (cur + step + list.length) % list.length;
      });
      return;
    }
    if (e.key === 'Enter' && list.length > 0 && (highlight !== null || !MnemonicHelper.isExactWord(words[index] ?? ''))) {
      e.preventDefault();
      pickSuggestion(index, list[Math.min(highlight ?? 0, list.length - 1)]);
      return;
    }
    if (e.key === 'Enter' && index < MNEMONIC_LENGTH - 1) {
      e.preventDefault();
      wordRefs.current[index + 1]?.focus();
    } else if (e.key === 'Backspace' && words[index] === '' && index > 0) {
      e.preventDefault();
      wordRefs.current[index - 1]?.focus();
    }
  };

  const onWordPaste = (index: number, e: ClipboardEvent<HTMLDivElement>) => {
    const pasted = e.clipboardData.getData('text');
    if (/\s/.test(pasted.trim())) {
      e.preventDefault();
      distributeWords(pasted.trim().split(/\s+/), index);
    }
  };

  const fillWords = (phrase: string) => {
    const tokens = phrase.trim().split(/\s+/).filter((w) => w.length > 0);
    if (tokens.length >= 12) setWords(tokens.slice(0, MNEMONIC_LENGTH));
    else setErrorMessage(t('wallet.invalid_mnemonic'));
  };

  // The QR is the mnemonic QR of the Symbol wallets: password-encrypted (asks for the password), or the plain one
  // of a paper wallet. A plain list of words is still accepted.
  const onDecodeQr = (decoded: string) => {
    setShowScanner(false);
    if (mode === 'key') {
      const scanned = privateKeyFromScan(decoded);
      if (scanned) setPrivateKey(PrivateKeyHelper.normalize(scanned));
      else setErrorMessage(t('wallet.invalid_key'));
      return;
    }
    const qr = parseMnemonicQr(decoded);
    if (qr?.encrypted) setEncryptedQr({ ciphertext: qr.ciphertext, salt: qr.salt });
    else fillWords(qr ? qr.mnemonic : decoded);
  };

  // OK: hand the phrase to the next screen, where the accounts to show are picked (from the addresses
  // that are in use on the network); after that the profile is created.
  const createWallet = () => {
    if (!draft) return;
    if (!MnemonicHelper.isValid(key)) {
      setErrorMessage(t('wallet.invalid_mnemonic'));
      return;
    }
    setPendingImport(MnemonicHelper.normalize(key), draft.chain, draft.network);
    navigate('/wallet/login/accounts');
  };

  // 秘密鍵 / キーストアから、アカウント1つだけのプロファイルを作って、「安全な保管の知識」画面へ進む。
  const finishWithKey = async (account: KeystoreAccount) => {
    if (!draft || busy) return;
    setBusy(true);
    try {
      // Let the busy state paint before the (heavy) key derivation.
      await new Promise((resolve) => setTimeout(resolve, 0));
      if ((await buildKeyProfile(draft, account)) === 'exists') {
        setErrorMessage(await keyHolderMessage(t, account.chain, account.publicKey, 'wallet.keystore_exists'));
        setBusy(false);
        return;
      }
      navigate('/wallet/login/end');
    } catch {
      setErrorMessage(t('wallet.invalid_key'));
      setBusy(false);
    }
  };

  // 秘密鍵: 前の画面で選んだチェーンとネットワークのアカウントだけになる（NEM の秘密鍵は Symbol のものとは別の公開鍵・アドレスになる）。
  // 別のチェーンも使うときは、チェーンを選び直して、別のプロファイルとして取り込む。
  const createWalletFromKey = () => {
    if (!draft) return;
    try {
      const account = accountFromPrivateKey(keyText, draft.chain);
      const networkByte = getNetworkConfig(draft.network).networkByte;
      const address = draft.chain === 'nem'
        ? nemAddressFromPublicKey(account.publicKey, networkByte)
        : addressFromPublicKey(account.publicKey, networkByte);
      void finishWithKey({
        chain: draft.chain,
        network: draft.network,
        address,
        privateKey: PrivateKeyHelper.normalize(keyText),
        publicKey: account.publicKey,
      });
    } catch {
      setErrorMessage(t('wallet.invalid_key'));
    }
  };

  // キーストアファイル: ファイルのチェーン・ネットワークで、秘密鍵1本だけのプロファイルを作る。
  // mijin v2 のファイルは、mijin のノードの設定（生成ハッシュなど）が要るので、すでに mijin のノードに接続している（ネットワークが mijin になっている）ときだけ受け付ける。
  // mijin はネットワークの選択肢にないので、先にノードを接続するよう案内する。
  const onKeystoreLoaded = (account: KeystoreAccount) => {
    if (account.network === 'mijin' && appNetwork !== 'mijin') {
      setErrorMessage(t('wallet.keystore_mijin_node_first'));
      return;
    }
    void finishWithKey(account);
  };

  if (!draft) return null;

  return (
    <IromeStage back="/wallet/login/name" title={t(mode === 'key' ? 'wallet.import_title_key' : 'wallet.import_title')} maxWidth={640} panel>
      <Box>
        <Box sx={{ display: 'flex', justifyContent: 'center', mb: 2 }}>
          {/* ホームの「保有モザイク／履歴」と同じ、下線（グラデーション）のタブ。 */}
          <Tabs
            value={mode}
            onChange={(_, value: 'mnemonic' | 'key') => setMode(value)}
            aria-label={t('wallet.import_mode_label')}
            sx={{ borderBottom: 1, borderColor: 'divider', width: '100%', maxWidth: 420 }}
            variant="fullWidth"
          >
            <Tab value="mnemonic" label={t('wallet.import_mode_mnemonic')} />
            <Tab value="key" label={t('wallet.import_mode_key')} />
          </Tabs>
        </Box>

        <Typography align="center" sx={{ mx: 2 }}>
          {(
            t(mode === 'key' ? 'wallet.import_key_message' : 'wallet.import_message', { returnObjects: true }) as string[]
          ).map((line, i) => (
            <span key={i}>{line}<br /></span>
          ))}
        </Typography>

        <Typography align="center" sx={{ mt: 2, fontWeight: 700 }}>
          {t('chain.tile_title', { chain: CHAINS[draft.chain].name, network: t(`chain.network_${draft.network}`) })}
        </Typography>

        {mode === 'key' && (
          <Box sx={{ mx: 1, mt: 2 }}>
            <TextField
              fullWidth
              type={showPrivateKey ? 'text' : 'password'}
              label={t('wallet.import_input_label_privatekey')}
              value={privateKey}
              onChange={(e) => setPrivateKey(e.target.value)}
              error={keyText.length > 0 && !isValidKey}
              helperText={keyText.length > 0 && !isValidKey ? t('wallet.import_key_invalid') : t('wallet.import_key_hint')}
              autoComplete="off"
              slotProps={{
                input: {
                  autoCapitalize: 'off',
                  autoCorrect: 'off',
                  spellCheck: false,
                  endAdornment: (
                    <InputAdornment position="end">
                      <IconButton
                        aria-label={showPrivateKey ? t('common.password_hide') : t('common.password_show')}
                        onClick={() => setShowPrivateKey((v) => !v)}
                        onMouseDown={(e) => e.preventDefault()}
                        edge="end"
                      >
                        {showPrivateKey ? <VisibilityOffOutlinedIcon /> : <VisibilityOutlinedIcon />}
                      </IconButton>
                    </InputAdornment>
                  ),
                },
              }}
            />
            <Typography variant="body2" align="center" color="text.secondary" sx={{ mt: 1 }}>
              {t('wallet.import_key_note')}
            </Typography>
          </Box>
        )}

        {mode === 'mnemonic' && (
          <>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', sm: 'repeat(3, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' }, gap: 1.5, mx: 1, mt: 2 }}>
            {words.map((word, i) => {
              const invalid = !MnemonicHelper.isValidWord(word);
              return (
                <TextField
                  key={i}
                  inputRef={(el) => { wordRefs.current[i] = el; }}
                  value={word}
                  onChange={(e) => onWordChange(i, e.target.value)}
                  onKeyDown={(e) => onWordKeyDown(i, e)}
                  onFocus={(e) => { setFocusedIndex(i); setHighlight(null); setAnchorEl((e.currentTarget.closest('.MuiInputBase-root') as HTMLElement | null) ?? e.currentTarget); }}
                  onBlur={() => setFocusedIndex((cur) => (cur === i ? null : cur))}
                  onPaste={(e) => onWordPaste(i, e)}
                  error={invalid}
                  sx={{
                    '& .MuiOutlinedInput-root': { pl: 1.25, pr: 0.5 },
                    '& .MuiInputBase-input': { pl: 0.5, pr: 0.5, ...(invalid ? { color: 'error.main' } : {}) },
                  }}
                  slotProps={{
                    input: {
                      autoCapitalize: 'off',
                      autoCorrect: 'off',
                      spellCheck: false,
                      startAdornment: (
                        <InputAdornment position="start" sx={{ mr: 0 }}>
                          <Typography component="span" sx={{ minWidth: 24, fontSize: '1rem', color: invalid ? 'error.main' : 'text.secondary', textAlign: 'left' }}>{i + 1}</Typography>
                        </InputAdornment>
                      ),
                    },
                    htmlInput: { 'aria-label': t('wallet.import_mnemonic_word_label', { index: i + 1 }) },
                  }}
                />
              );
            })}
          </Box>

        {/* 忘れた単語を1つだけ探す（チェックサムが合う単語を、「もしかして」として出す） */}
        <Box sx={{ mx: 1, mt: 1.5, textAlign: 'center' }}>
          <Button size="small" onClick={() => setRecoverOpen((v) => !v)}>{t(recoverOpen ? 'wallet.recover_close' : 'wallet.recover_open')}</Button>
        </Box>
        {recoverOpen && (
          <Box sx={{ mx: 1, mt: 1, p: 2, border: 1, borderColor: 'divider', borderRadius: cardRadius }}>
            <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.8 }}>{t('wallet.recover_desc')}</Typography>
            {recover.kind === 'many_holes' && (
              <Typography variant="body2" sx={{ mt: 1.5, color: 'warning.main' }}>{t('wallet.recover_many_holes')}</Typography>
            )}
            {recover.kind === 'bad_count' && (
              <Typography variant="body2" sx={{ mt: 1.5, color: 'warning.main' }}>{t('wallet.recover_bad_count', { filled: recover.filled })}</Typography>
            )}
            {recover.kind === 'ok' && (
              <>
                <Typography variant="body2" sx={{ mt: 1.5 }}>{t('wallet.recover_total', { total: recover.total, index: recover.pos + 1 })}</Typography>
                {!recover.fixed && (
                  <MuiTextField
                    select
                    size="small"
                    label={t('wallet.recover_position_label')}
                    value={recover.pos}
                    onChange={(e) => setRecoverPosChoice(Number(e.target.value))}
                    sx={{ minWidth: 140, mt: 1.5 }}
                  >
                    {Array.from({ length: recover.total }, (_, i) => <MenuItem key={i} value={i}>{t('wallet.recover_position_option', { index: i + 1 })}</MenuItem>)}
                  </MuiTextField>
                )}
                {!recover.ready ? (
                  <Typography variant="body2" sx={{ mt: 1.5, color: 'warning.main' }}>{t('wallet.recover_need_others', { index: recover.pos + 1 })}</Typography>
                ) : recover.candidates.length === 0 ? (
                  <Typography variant="body2" sx={{ mt: 1.5, color: 'error.main' }}>{t('wallet.recover_none')}</Typography>
                ) : (
                  <>
                    <Typography variant="body2" sx={{ mt: 1.5, fontWeight: 700 }}>{t('wallet.recover_result', { index: recover.pos + 1, count: recover.candidates.length })}</Typography>
                    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 1 }}>
                      {recover.candidates.map((c) => (
                        <Chip key={c} label={c} variant="outlined" onClick={() => pickRecover(c)} />
                      ))}
                    </Box>
                    <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1 }}>{t('wallet.recover_note')}</Typography>
                  </>
                )}
              </>
            )}
          </Box>
        )}

        {/* 候補のリスト: 入力中の欄の真下（下に余白がなければ上）に出る。欄からフォーカスを外さずに選べる。 */}
        <Popper open={focusedIndex !== null && suggestions.length > 0 && anchorEl !== null} anchorEl={anchorEl} placement="bottom-start" sx={{ zIndex: (t) => t.zIndex.modal + 1, width: Math.max(anchorEl?.clientWidth ?? 0, 150) }}>
          <Paper elevation={6} sx={{ mt: 0.5, borderRadius: cardRadius, border: 1, borderColor: 'divider', overflow: 'hidden', maxHeight: 260, overflowY: 'auto' }} role="listbox" aria-label={focusedIndex !== null ? t('wallet.import_mnemonic_suggestions', { index: focusedIndex + 1 }) : undefined}>
            <List dense disablePadding>
              {suggestions.map((word, k) => (
                <ListItemButton
                  key={word}
                  role="option"
                  selected={highlight === k}
                  // 入力欄からフォーカスを外さずに選べるようにする。
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => focusedIndex !== null && pickSuggestion(focusedIndex, word)}
                >
                  <ListItemText primary={word} slotProps={{ primary: { sx: { fontSize: 17 } } }} />
                </ListItemButton>
              ))}
            </List>
          </Paper>
        </Popper>
          </>
        )}

        <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', flexWrap: 'wrap', columnGap: 2, mt: 1.5 }}>
          <Button startIcon={<QrCodeScannerIcon />} onClick={() => setShowScanner(true)}>
            {t('wallet.import_scan_qr')}
          </Button>
          <QrImageButton variant="text" size="medium" fullWidth={false} startIcon={<ImageOutlinedIcon />} onDecoded={onDecodeQr} onNotFound={() => setErrorMessage(t('signqr.image_not_found'))} />
        </Box>

        <Box sx={{ display: 'flex', justifyContent: 'center', mt: 1 }}>
          <KeystoreImportButton variant="text" onLoaded={onKeystoreLoaded} />
        </Box>

        {mode === 'mnemonic' && key.length > 0 && !isValidInput && (
          <Typography align="center" sx={{ color: 'error.main', fontSize: 14 }}>{t('wallet.invalid_mnemonic')}</Typography>
        )}

        <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', mt: 2 }}>
          <Button variant="contained" color="primary" disabled={!isValidInput || busy} onClick={mode === 'key' ? createWalletFromKey : createWallet}>OK</Button>
        </Box>

      </Box>

      <ErrorSnackbar message={errorMessage} onClose={() => setErrorMessage('')} />
      <MnemonicQrPasswordDialog qr={encryptedQr} onClose={() => setEncryptedQr(null)} onDecrypted={(phrase) => { setEncryptedQr(null); fillWords(phrase); }} />

      <Dialog fullScreen open={showScanner} onClose={() => setShowScanner(false)}>
        <Box sx={{ position: 'relative', height: '100%', bgcolor: 'black' }}>
          <IconButton
            onClick={() => setShowScanner(false)}
            sx={{ position: 'absolute', top: 8, right: 8, zIndex: 1, color: 'white' }}
          >
            <CloseIcon />
          </IconButton>
          <Typography align="center" sx={{ color: 'white', position: 'absolute', top: 12, left: 0, right: 0, zIndex: 1 }}>
            {t('wallet.import_scan_title')}
          </Typography>
          {showScanner && (
            <Scanner
              onScan={(results) => { if (results[0]) onDecodeQr(results[0].rawValue); }}
              onError={(error) => setErrorMessage(error instanceof Error ? error.message : String(error))}
            />
          )}
          <Box sx={{ position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 1, px: 3, py: 2, bgcolor: 'rgba(0,0,0,0.6)' }}>
            <QrImageButton onDecoded={onDecodeQr} onNotFound={() => setErrorMessage(t('signqr.image_not_found'))} sx={{ bgcolor: 'background.paper', '&:hover': { bgcolor: 'background.paper' } }} />
          </Box>
        </Box>
      </Dialog>
    </IromeStage>
  );
}
