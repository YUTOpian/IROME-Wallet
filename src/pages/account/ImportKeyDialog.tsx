import { useRef, useState } from 'react';
import { Box, Button, Dialog, DialogContent, DialogTitle, IconButton, Typography } from '@mui/material';
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined';
import CloseIcon from '@mui/icons-material/Close';
import { useTranslation } from 'react-i18next';
import TextField from '../../components/TextField';
import PasswordDialog from '../../components/PasswordDialog';
import ErrorSnackbar from '../../components/ErrorSnackbar';
import KeystoreImportButton from '../../components/KeystoreImportButton';
import type { KeystoreAccount } from '../../lib/keystore';
import { NETWORKS } from '../../lib/symbol/constants';
import { WalletsHelper } from '../../lib/storage';
import { PrivateKeyHelper } from '../../lib/symbol/hd';
import { accountFromPrivateKey } from '../../lib/accounts';
import { keyHolderMessage } from '../../lib/keyHolderMessage';
import { openWlt, parseWlt } from '../../lib/nem/wlt';
import type { ParsedWlt } from '../../lib/nem/wlt';
import { prettyNemAddress } from '../../lib/nem/crypto';
import { getNetworkConfig } from '../../lib/symbol/network';
import { CHAINS, getChain } from '../../lib/chain';
import { useAppStore } from '../../store/appStore';

const mono = { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace' };

interface Props {
  open: boolean;
  // 追加先のプロファイル（そのアカウントのどれか1つのID）と、パスワード確認に使うプロファイルのキー。
  profileId: string;
  profileKey?: string;
  onClose: () => void;
  // 追加（または再表示）できたとき。引数はそのアカウントのID。
  onImported: (walletId: string) => void | Promise<void>;
}

// 「秘密鍵のインポート」：秘密鍵・キーストアファイル（NEM は .wlt も）から、いまのプロファイルにアカウントを追加する。
export default function ImportKeyDialog({ open, profileId, profileKey, onClose, onImported }: Props) {
  const { t } = useTranslation();
  const network = useAppStore((st) => st.network);
  const chain = getChain();
  const isSymbol = chain === 'symbol';

  const [errorMessage, setErrorMessage] = useState('');
  const [importKey, setImportKey] = useState('');
  const [importPassword, setImportPassword] = useState(false);
  // NEM: a wallet file (.wlt, the official NEM wallet's) that was picked and is waiting for its password.
  const [wltFile, setWltFile] = useState<ParsedWlt | null>(null);
  const [wltPassword, setWltPassword] = useState('');
  const [wltError, setWltError] = useState('');
  const wltInputRef = useRef<HTMLInputElement | null>(null);
  // 閉じるときは、入力した秘密鍵を残さない。
  const close = () => { setImportKey(''); onClose(); };

  // .wlt: read the picked file, then ask for the password it was sealed with.
  const onWltPicked = async (file: File | undefined) => {
    if (wltInputRef.current) wltInputRef.current.value = '';
    if (!file) return;
    try {
      setWltFile(parseWlt(await file.text()));
      setWltPassword('');
      setWltError('');
    } catch (e) {
      setErrorMessage(t(e instanceof Error && e.message === 'unsupported_wlt' ? 'wallet.wlt_unsupported' : 'wallet.wlt_invalid'));
    }
  };
  const closeWlt = () => {
    setWltFile(null);
    setWltPassword('');
    setWltError('');
  };
  const openWltWithPassword = () => {
    if (!wltFile) return;
    if (wltFile.networkByte !== getNetworkConfig().networkByte) {
      setWltError(t('wallet.wlt_network_mismatch'));
      return;
    }
    try {
      const account = openWlt(wltFile, wltPassword);
      // From here it is the same as typing the private key: the profile's password is asked, then the account is added.
      setImportKey(account.privateKey);
      closeWlt();
      setImportPassword(true);
    } catch {
      setWltError(t('wallet.wlt_wrong_password'));
    }
  };

  // キーストアファイル: 読み込めたら、秘密鍵を入力したときと同じ流れ（プロファイルのパスワードを聞いて、アカウントを追加）。
  // このダイアログが追加するのは、いま選んでいるチェーン・ネットワークのアカウントだけ。
  const onKeystoreLoaded = (account: KeystoreAccount) => {
    if (account.chain !== chain) {
      setErrorMessage(t('wallet.keystore_chain_mismatch', { file: CHAINS[account.chain].name, current: CHAINS[chain].name }));
      return;
    }
    if (account.network !== network) {
      setErrorMessage(t('wallet.keystore_network_mismatch', { file: NETWORKS[account.network].label, current: NETWORKS[network].label }));
      return;
    }
    setImportKey(account.privateKey);
    setImportPassword(true);
  };

  const importKeyValid = PrivateKeyHelper.isValid(importKey);
  const importWithPassword = async (password: string) => {
    try {
      const account = accountFromPrivateKey(importKey);
      const result = await WalletsHelper.addImportedKeyToProfile(profileId, account.publicKey, account.privateKey, password, chain);
      if (result === 'other-profile') {
        setErrorMessage(await keyHolderMessage(t, chain, account.publicKey, 'wallet.account_import_exists_other'));
      } else {
        setImportKey('');
        const added = (await WalletsHelper.getProfileWallets(profileId, chain)).find((w) => w.publicKey === account.publicKey);
        onClose();
        if (added) await onImported(added.id);
      }
    } catch (e) {
      console.error('Failed to import private key', e);
      setErrorMessage(t('wallet.invalid_key'));
    } finally {
      setImportPassword(false);
    }
  };

  return (
    <>
      {/* 秘密鍵でインポート */}
      <Dialog open={open} onClose={close} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', pr: 1 }}>
          {t('wallet.account_import_title')}
          <IconButton aria-label={t('common.close')} onClick={close}><CloseIcon /></IconButton>
        </DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>{t('wallet.account_import_message')}</Typography>
          <TextField
            fullWidth
            autoFocus
            label={t('wallet.import_input_label_privatekey')}
            value={importKey}
            onChange={(e) => setImportKey(e.target.value)}
            error={importKey.trim().length > 0 && !importKeyValid}
            helperText={importKey.trim().length > 0 && !importKeyValid ? t('wallet.invalid_key') : ' '}
            slotProps={{ input: { autoCapitalize: 'off', autoCorrect: 'off', spellCheck: false } }}
            sx={{ mt: 1 }}
          />
          <Box sx={{ display: 'flex', justifyContent: 'center', mb: 2 }}>
            <KeystoreImportButton onLoaded={onKeystoreLoaded} />
          </Box>
          {/* NEM: the wallet file (.wlt) of the official NEM wallet. No `accept`: iOS greys out unknown extensions. */}
          {!isSymbol && (
            <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', mb: 2 }}>
              <input ref={wltInputRef} type="file" hidden onChange={(e) => { void onWltPicked(e.target.files?.[0]); }} />
              <Button variant="outlined" startIcon={<UploadFileOutlinedIcon />} onClick={() => wltInputRef.current?.click()}>{t('wallet.wlt_import')}</Button>
              <Typography variant="caption" color="text.secondary" align="center" sx={{ mt: 0.5 }}>{t('wallet.wlt_import_hint')}</Typography>
            </Box>
          )}
          <Box sx={{ display: 'flex', justifyContent: 'center', gap: 2, pb: 2 }}>
            <Button variant="contained" color="primary" disabled={!importKeyValid} onClick={() => setImportPassword(true)}>OK</Button>
          </Box>
        </DialogContent>
      </Dialog>
      <Dialog open={wltFile !== null} onClose={closeWlt} maxWidth="xs" fullWidth>
        <DialogTitle>{t('wallet.wlt_open_title')}</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
            {t('wallet.wlt_open_message', { name: wltFile?.name ?? '' })}
          </Typography>
          <Typography variant="body2" sx={{ mb: 1, wordBreak: 'break-all', ...mono }}>{wltFile ? prettyNemAddress(wltFile.address) : ''}</Typography>
          <TextField
            fullWidth
            autoFocus
            type="password"
            autoComplete="off"
            label={t('wallet.wlt_password_label_open')}
            value={wltPassword}
            onChange={(e) => { setWltPassword(e.target.value); setWltError(''); }}
            onKeyDown={(e) => { if (e.key === 'Enter' && wltPassword !== '') openWltWithPassword(); }}
            error={wltError !== ''}
            helperText={wltError !== '' ? wltError : ' '}
            sx={{ mt: 1 }}
          />
          <Box sx={{ display: 'flex', justifyContent: 'center', gap: 2, pb: 2 }}>
            <Button variant="contained" color="primary" disabled={wltPassword === ''} onClick={openWltWithPassword}>OK</Button>
            <Button variant="contained" color="secondary" onClick={closeWlt}>CANCEL</Button>
          </Box>
        </DialogContent>
      </Dialog>
      <PasswordDialog
        open={importPassword}
        mode="check"
        popup
        profileKey={profileKey}
        onClose={() => setImportPassword(false)}
        onPass={importWithPassword}
      />
      <ErrorSnackbar message={errorMessage} onClose={() => setErrorMessage('')} />
    </>
  );
}
