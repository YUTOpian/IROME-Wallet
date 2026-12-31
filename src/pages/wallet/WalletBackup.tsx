import { useEffect, useRef, useState } from 'react';
import { clearHandedPassword, readHandedPassword } from '../../lib/passedPassword';
import { Box, Button, Grid, Card, Typography } from '@mui/material';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import IromeStage from '../../components/irome/IromeStage';
import MnemonicQrExport from '../../components/MnemonicQrExport';
import MnemonicCopyButton from '../../components/MnemonicCopyButton';
import PaperWalletButton from '../../components/PaperWalletButton';
import KeystoreButton from '../../components/KeystoreButton';
import MnemonicKeystoreButton from '../../components/MnemonicKeystoreButton';
import OfficialProfileExportButton from '../../components/OfficialProfileExportButton';
import PasswordDialog from '../../components/PasswordDialog';
import { PinCodeHelper, WalletsHelper } from '../../lib/storage';
import { SYMBOL_TESTNET_COIN_TYPE } from '../../lib/symbol/hd';
import { markBackupDone } from '../../lib/onboarding';
import { Environment } from '../../lib/environment';
import cautionIcon from '../../assets/icon_caution.png';
import { getChain } from '../../lib/chain';
import type { ChainKey } from '../../lib/chain';
import type { PaperWalletAccount, PaperWalletImportedKey } from '../../lib/paperWalletExport';
import { BACKUP_SCREEN_IDLE_MS, useSecretAutoHide } from '../../hooks/useSecretAutoHide';

export default function WalletBackup() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  // The password already typed in the popup of WalletBackupCaution. It comes through a one-shot in-memory
  // holder (lib/passedPassword), not router state: state is saved in the browser history entry.
  const passedPin = useRef<string | undefined>(undefined);
  if (passedPin.current === undefined) {
    passedPin.current = readHandedPassword();
  }
  const id = searchParams.get('id') || '';
  // See WalletBackupCaution's matching `back` param - carried forward here so the "完了"
  // button lands in the right place even when this screen was reached from somewhere other
  // than a specific wallet's own settings screen.
  const back = searchParams.get('back') || '';
  // 'mnemonic' when reached from the app-wide Settings screen's バックアップ item (no wallet
  // id, `back=/settings/top`) - shows the recovery phrase for the active wallet. 'key' when
  // reached from a specific wallet's own settings screen (WalletSettings, has `id`) - shows
  // that wallet's private key. See WalletBackupCaution, which sets this same param.
  const requestedMode = searchParams.get('mode') === 'mnemonic' ? 'mnemonic' : 'key';
  // 秘密鍵だけでインポートしたプロファイルにはニーモニックが無い。ニーモニックを求められても、そのプロファイルの
  // 秘密鍵（とペーパーウォレット）をバックアップとして見せる。
  const [noPhrase, setNoPhrase] = useState(false);
  const mode = requestedMode === 'mnemonic' && !noPhrase ? 'mnemonic' : 'key';

  const [key, setKey] = useState('');
  // The secret was hidden again (left untouched for a while, or the page went to the background): shows a notice and a
  // "show again" button instead of the words / key.
  const [autoHidden, setAutoHidden] = useState(false);
  // テストネットで公式互換の鍵（コイン種別 1）を使っているプロファイルのとき 1（ペーパーウォレットの導出に合わせる）。
  const [symbolCoinType, setSymbolCoinType] = useState<number | undefined>(undefined);
  // The accounts the profile shows (not hidden) that the recovery phrase derives: the paper wallet can add a private-key
  // page for each. Only indices and names - no secret.
  const [profileAccounts, setProfileAccounts] = useState<PaperWalletAccount[]>([]);
  // 後から秘密鍵で足したアカウント（インデックスなし）。ニーモニックでは作り直せないので、ペーパーウォレットには秘密鍵そのものを
  // 載せる。これは秘密なので、パスワードを確かめたあとにだけ入れ、ニーモニックと同じく自動で隠すときに消す。
  const [importedKeys, setImportedKeys] = useState<PaperWalletImportedKey[]>([]);
  const [walletNotFound, setWalletNotFound] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [showPinDialog, setShowPinDialog] = useState(false);
  // バックアップするウォレットのプロファイル（パスワードはプロファイルごと）。
  const [profileKey, setProfileKey] = useState('');
  // 「公式ウォレット用に書き出す」で、どのプロファイルかを指すウォレット（そのプロファイルのアカウントのどれか）。
  const [profileWalletId, setProfileWalletId] = useState<string | null>(null);
  // Chain + public key of the wallet whose private key is shown (the paper wallet needs them in 'key' mode).
  const [keyWallet, setKeyWallet] = useState<{ chain: ChainKey; publicKey: string } | null>(null);
  const getWallet = async () => {
    const base = id.length === 0 ? await WalletsHelper.getActiveAny() : await WalletsHelper.get(id);
    // ニーモニックはプロファイルに1つ。開いているアカウントが秘密鍵インポート分などで
    // ニーモニックを持たなくても、同じプロファイルのニーモニックを持つアカウントから取り出す。
    if (base && mode === 'mnemonic' && !base.hasMnemonic()) {
      return (await WalletsHelper.getProfileMnemonicWallet(base.id)) ?? base;
    }
    return base;
  };

  useEffect(() => {
    (async () => {
      setWalletNotFound(false);
      setLoadError(false);
      try {
        const wallet = await getWallet();
        if (wallet == null) {
          setKey('');
          setWalletNotFound(true);
          return;
        }
        setProfileWalletId(wallet.id);
        setSymbolCoinType(wallet.usesTestnetKeys ? SYMBOL_TESTNET_COIN_TYPE : undefined);
        if (mode === 'mnemonic' && !wallet.hasMnemonic()) {
          // Imported by private key - there is no recovery phrase to show: this screen goes on in key mode (see `mode`).
          setNoPhrase(true);
          setKey('');
          return;
        }
        setProfileKey(wallet.profileKey);
        setKeyWallet({ chain: wallet.chain, publicKey: wallet.publicKey });
        if (mode === 'mnemonic') {
          const shown = (await WalletsHelper.getProfileWallets(wallet.id)).filter((w) => !w.hidden && !w.keyless && w.accountIndex !== null);
          setProfileAccounts(shown.map((w) => ({ index: w.accountIndex as number, chain: w.chain, name: w.accountName })));
        }
        if (!(await PinCodeHelper.hasSavedCode(wallet.profileKey))) {
          // 本当のパスワードがまだ無いプロファイル（旧ビルドの固定の既定パスワードのまま）。既定パスワードは
          // ソースに載っている公開値なので、それで自動的に復号して秘密を見せることはしない。
          // パスワードを設定する画面（PasswordExposureGuard と同じ）へ移す。
          setKey('');
          navigate('/wallet/password-required', { replace: true, state: { from: location.pathname + location.search } });
          return;
        } else if (passedPin.current) {
          // Already verified in the popup of the previous screen. Drop it from the holder; a reload
          // starts with an empty holder, so it asks for the password again.
          const pin = passedPin.current;
          clearHandedPassword();
          await onPassed(pin);
        } else {
          setShowPinDialog(true);
        }
      } catch (e) {
        console.error('WalletBackup: failed to load/decrypt wallet secret', e);
        setLoadError(true);
        setKey('');
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, mode]);

  const onPassed = async (pin: string) => {
    try {
      const wallet = await getWallet();
      if (wallet != null) {
        const secret = mode === 'mnemonic'
          ? await WalletsHelper.decryptMnemonic(wallet.id, pin)
          : await WalletsHelper.decryptKey(wallet.id, pin);
        // 後から秘密鍵で足したアカウントの秘密鍵も、同じパスワードで開く（ペーパーウォレットの 2 枚目以降用）。1つでも開けなければ
        // 一部だけ載った用紙になってしまうので、エラーにする。
        const imported: PaperWalletImportedKey[] = [];
        if (mode === 'mnemonic' && secret != null && secret.trim().length > 0) {
          const importedWallets = (await WalletsHelper.getProfileWallets(wallet.id))
            .filter((w) => !w.hidden && !w.keyless && w.accountIndex === null && !w.hasMnemonic());
          for (const w of importedWallets) {
            const privateKey = await w.decryptSecret(pin);
            if (privateKey == null || privateKey.trim().length === 0) throw new Error('imported key could not be opened');
            imported.push({ chain: w.chain, privateKey: privateKey.trim(), publicKey: w.publicKey, name: w.accountName });
          }
        }
        setImportedKeys(imported);
        setLoadError(secret == null || secret.trim().length === 0);
        setKey(secret || '');
      }
    } catch (e) {
      console.error('WalletBackup: failed to decrypt wallet secret after PIN entry', e);
      setLoadError(true);
      setKey('');
      setImportedKeys([]);
    }
  };

  // While the recovery phrase / private key is on screen: hide it after a while without any touch, and as soon as the
  // page goes to the background. It is dropped from state, so showing it again asks for the password again.
  useSecretAutoHide(key !== '', () => { setKey(''); setImportedKeys([]); setAutoHidden(true); }, BACKUP_SCREEN_IDLE_MS);

  const showAgain = () => {
    setAutoHidden(false);
    setShowPinDialog(true);
  };

  const goBackSettings = async () => {
    // Having seen the recovery phrase and pressed 完了 counts as backed up (the reminder stops).
    // 秘密鍵だけのプロファイルには、ニーモニックの代わりに秘密鍵を見たことがバックアップになる。
    if ((mode === 'mnemonic' || noPhrase) && key) {
      try { markBackupDone((await getWallet())?.profileKey ?? ''); } catch { /* the reminder just stays */ }
    }
    // 注意書きをポップアップで出して来たときは、履歴に注意画面が無いので1つだけ戻る。
    const fromPopup = searchParams.get('from') === 'popup';
    if (Environment.isIos() && Environment.isInStandaloneMode()) {
      navigate(back || (fromPopup ? '/wallet/select' : `/wallet/settings?id=${id}`));
    } else if (fromPopup) {
      navigate(-1);
    } else {
      navigate(-2 as any);
    }
  };

  const backParam = back ? `&back=${encodeURIComponent(back)}` : '';
  const modeParam = requestedMode === 'mnemonic' ? '&mode=mnemonic' : '';

  const words = mode === 'mnemonic' && key.length > 0 ? key.split(' ') : [];

  return (
    <IromeStage
      back={searchParams.get('from') === 'popup' ? '/wallet/select' : `/wallet/backup_caution?id=${id}${backParam}${modeParam}`}
      title={mode === 'mnemonic' ? t('wallet.mnemonic_title') : t('wallet.private_key_backup_title')}
      maxWidth={560}
    >
      <Box sx={{ mb: 5 }}>
        <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', mt: 2, gap: 1 }}>
          <Box component="img" src={cautionIcon} sx={{ width: 16, height: 16 }} />
          <span>{t('wallet.key_backup_title')}</span>
        </Box>

        <Typography align="center" sx={{ mt: 2, mx: 2 }}>{t('wallet.key_backup_message')}</Typography>

        {walletNotFound ? (
          <Typography align="center" sx={{ mt: 2, mx: 2, color: 'error.main' }}>{t('wallet.backup_wallet_not_found')}</Typography>
        ) : loadError ? (
          <Typography align="center" sx={{ mt: 2, mx: 2, color: 'error.main' }}>{t('wallet.backup_decrypt_failed')}</Typography>
        ) : autoHidden ? (
          <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', mt: 3, mx: 2, gap: 2 }}>
            <Typography align="center">{t('wallet.backup_auto_hidden')}</Typography>
            <Button variant="outlined" onClick={showAgain}>{t('wallet.backup_show_again')}</Button>
          </Box>
        ) : mode === 'mnemonic' ? (
          <>
            <Typography align="center" sx={{ mt: 2, color: 'error.main' }}>{t('wallet.mnemonic_title')}</Typography>
            <Typography align="center" sx={{ mt: 1, mx: 2, color: 'text.secondary', fontSize: 15 }}>
              {(t(getChain() === 'nem' ? 'wallet.mnemonic_interop_notice_nem' : 'wallet.mnemonic_interop_notice', { returnObjects: true }) as string[]).map((line, i) => (
                <span key={i}>{line}<br /></span>
              ))}
            </Typography>
            <Grid container spacing={0.5} sx={{ justifyContent: 'center', mt: 1, px: 2 }}>
              {words.map((word, index) => (
                <Grid key={index} size={4} sx={{ p: 0.5 }}>
                  <Card variant="outlined" sx={{ bgcolor: 'grey.100', borderColor: 'divider', borderRadius: '12px', p: 1, position: 'relative' }}>
                    <Typography component="span" sx={{ position: 'absolute', left: 8, top: '50%', transform: 'translateY(-50%)', color: 'text.secondary', fontSize: 14 }}>{index + 1}</Typography>
                    <Typography align="center" sx={{ fontSize: 'inherit' }}>{word}</Typography>
                  </Card>
                </Grid>
              ))}
            </Grid>
            <MnemonicCopyButton mnemonic={key} />
            <MnemonicQrExport mnemonic={key} />
            <PaperWalletButton source={key.length > 0 ? { kind: 'mnemonic', mnemonic: key, symbolCoinType, accounts: profileAccounts, importedKeys } : null} />
            <MnemonicKeystoreButton mnemonic={key} symbolCoinType={symbolCoinType} />
            {key.length > 0 && <OfficialProfileExportButton walletId={profileWalletId} />}
          </>
        ) : (
          <>
            {noPhrase && <Typography align="center" sx={{ mt: 2, mx: 2 }}>{t('wallet.mnemonic_unavailable')}</Typography>}
            <Typography align="center" sx={{ mt: 2, color: 'error.main' }}>{t('wallet.private_key_title')}</Typography>
            <Typography align="center" sx={{ mt: 2, mx: 2, wordBreak: 'break-all' }}>{key}</Typography>
            <PaperWalletButton
              source={key.length > 0 && keyWallet ? { kind: 'key', chain: keyWallet.chain, privateKey: key, publicKey: keyWallet.publicKey } : null}
            />
            <KeystoreButton
              source={key.length > 0 && keyWallet ? { chain: keyWallet.chain, privateKey: key, publicKey: keyWallet.publicKey } : null}
            />
          </>
        )}
      </Box>

      <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', pb: 4 }}>
        <Button
          variant="contained" color="primary" size="large" sx={{ minWidth: 200 }}
          onClick={goBackSettings}
        >
          {t('common.done')}
        </Button>
      </Box>

      <PasswordDialog open={showPinDialog} mode="check" popup profileKey={profileKey} onClose={() => setShowPinDialog(false)} onPass={onPassed} />
    </IromeStage>
  );
}
