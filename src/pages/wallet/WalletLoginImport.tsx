import { useState, useRef } from 'react';
import type { ClipboardEvent, KeyboardEvent } from 'react';
import { Box, Button, Typography, Dialog, IconButton, InputAdornment, Popper, Paper, List, ListItemButton, ListItemText, Tab, Tabs } from '@mui/material';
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
import { setPendingImport, setPendingKeyImport } from '../../lib/pendingImport';
import type { KeystoreAccount } from '../../lib/keystore';
import { MnemonicHelper, PrivateKeyHelper } from '../../lib/symbol/hd';
import { accountFromPrivateKey } from '../../lib/accounts';
import { addressFromPublicKey } from '../../lib/symbol/crypto';
import { nemAddressFromPublicKey } from '../../lib/nem/crypto';
import { getNetworkConfig } from '../../lib/symbol/network';
import { parseMnemonicQr } from '../../lib/symbol/mnemonicQr';
import { cardRadius } from '../../theme/cardRadius';
import ChainPicker from '../../components/ChainPicker';
import { useAppStore } from '../../store/appStore';
import type { ChainChoice } from '../../lib/chain';

// Symbol wallets use 24-word phrases; a 12-word phrase is accepted too (leave the rest blank).
const MNEMONIC_LENGTH = 24;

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
  const currentChain = useAppStore((s) => s.chain);
  const appNetwork = useAppStore((s) => s.network);
  const setAppNetwork = useAppStore((s) => s.setNetwork);
  // インポートしたプロファイルで最初に開くチェーンとネットワーク（Symbol / NEM × メインネット / テストネット）。
  const [selected, setSelected] = useState<ChainChoice>({ chain: currentChain, network: appNetwork });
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
  // that are in use on the network); after that the profile name and password are set and the profile is created.
  const createWallet = () => {
    if (!MnemonicHelper.isValid(key)) {
      setErrorMessage(t('wallet.invalid_mnemonic'));
      return;
    }
    // 次の画面で、選んだネットワークにアドレスを問い合わせる。先にネットワークを切り替えておく。
    setAppNetwork(selected.network);
    setPendingImport(MnemonicHelper.normalize(key), selected.chain, selected.network);
    navigate('/wallet/login/accounts');
  };

  // 秘密鍵: 鍵を次の画面（プロファイル名とパスワード）に渡して、秘密鍵1本だけのプロファイルを作る（キーストアと同じ流れ）。
  // 選んだチェーンとネットワークのアカウントだけになる（NEM の秘密鍵は Symbol のものとは別の公開鍵・アドレスになる）。
  // 別のチェーンも使うときは、チェーンを選び直して、別のプロファイルとして取り込む。
  const createWalletFromKey = () => {
    try {
      const account = accountFromPrivateKey(keyText, selected.chain);
      const networkByte = getNetworkConfig(selected.network).networkByte;
      const address = selected.chain === 'nem'
        ? nemAddressFromPublicKey(account.publicKey, networkByte)
        : addressFromPublicKey(account.publicKey, networkByte);
      setPendingKeyImport({
        chain: selected.chain,
        network: selected.network,
        address,
        privateKey: PrivateKeyHelper.normalize(keyText),
        publicKey: account.publicKey,
      }, 'privatekey');
      navigate('/wallet/login/name');
    } catch {
      setErrorMessage(t('wallet.invalid_key'));
    }
  };

  // キーストアファイル: 鍵を次の画面（プロファイル名とパスワード）に渡して、秘密鍵1本だけのプロファイルを作る。
  // mijin v2 のファイルは、mijin のノードの設定（生成ハッシュなど）が要るので、すでに mijin のノードに接続している（ネットワークが mijin になっている）ときだけ受け付ける。
  // mijin はネットワークの選択肢にないので、先にノードを接続するよう案内する。
  const onKeystoreLoaded = (account: KeystoreAccount) => {
    if (account.network === 'mijin' && appNetwork !== 'mijin') {
      setErrorMessage(t('wallet.keystore_mijin_node_first'));
      return;
    }
    setPendingKeyImport(account);
    navigate('/wallet/login/name');
  };

  return (
    <IromeStage onBack={() => navigate('/wallet/new', { replace: true })} back="/wallet/new" title={t(mode === 'key' ? 'wallet.import_title_key' : 'wallet.import_title')} maxWidth={640} panel>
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

        <Box sx={{ mx: 1, mt: 2 }}>
          <ChainPicker value={selected} onChange={setSelected} privateKey={mode === 'key'} />
        </Box>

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
                  <ListItemText primary={word} slotProps={{ primary: { sx: { fontSize: 15 } } }} />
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
          <Typography align="center" sx={{ color: 'error.main', fontSize: 12 }}>{t('wallet.invalid_mnemonic')}</Typography>
        )}

        <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', mt: 2 }}>
          <Button variant="contained" color="primary" disabled={!isValidInput} onClick={mode === 'key' ? createWalletFromKey : createWallet}>OK</Button>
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
