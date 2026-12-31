import { useEffect, useState } from 'react';
import { Box, IconButton, Dialog, DialogTitle, DialogContent, DialogActions, Button, Typography, Snackbar } from '@mui/material';
import TextField from '../../components/TextField';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import BackupOutlinedIcon from '@mui/icons-material/BackupOutlined';
import SyncAltOutlinedIcon from '@mui/icons-material/SyncAltOutlined';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutlined';
import ImageOutlinedIcon from '@mui/icons-material/ImageOutlined';
import CloseIcon from '@mui/icons-material/Close';
import WalletBackupCaution from './WalletBackupCaution';
import SlotRow from '../../components/SlotRow';
import MobileBackBar from '../../components/MobileBackBar';
import { useBackClose } from '../../hooks/useBackClose';
import IromeStage from '../../components/irome/IromeStage';
import ChangePasswordDialog from '../../components/ChangePasswordDialog';
import OfficialProfileExportButton from '../../components/OfficialProfileExportButton';
import ProfileThumbnailDialog from '../../components/ProfileThumbnailDialog';
import { loadThumbnail, removeThumbnail } from '../../lib/profileThumbnail';
import { PinCodeHelper, WalletsHelper } from '../../lib/storage';
import type { Wallet } from '../../lib/storage';
import { Environment } from '../../lib/environment';
import { clearHomeCache } from '../../lib/homeCache';
import { CHAINS } from '../../lib/chain';
import cautionIcon from '../../assets/icon_caution.png';

interface Props {
  /** プロファイル選択画面の右側パネルとして出すとき。渡さなければ、これまでどおり1画面。 */
  panel?: { id: string; name: string; no: number; details: string; onClose: () => void; onChanged: () => void };
}

export default function WalletSettings({ panel }: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const id = panel?.id ?? (searchParams.get('id') || '');

  const [renameDialog, setRenameDialog] = useState(false);
  const [backupDialog, setBackupDialog] = useState(false);
  const [newWalletName, setNewWalletName] = useState('');
  // プロファイルの削除は、画面遷移ではなくポップアップで確認する。
  const [deleteDialog, setDeleteDialog] = useState(false);
  const [profileKey, setProfileKey] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [changePasswordDialog, setChangePasswordDialog] = useState(false);
  const [passwordChanged, setPasswordChanged] = useState(false);
  const [officialExportDialog, setOfficialExportDialog] = useState(false);
  // プロファイルのサムネイル（プロファイル選択画面のカードに出す画像）。既定はなし。
  const [thumbnailDialog, setThumbnailDialog] = useState(false);
  const [thumbnail, setThumbnail] = useState<string | null>(null);
  // サムネイルの元にするソーシャルメタデータ・NFT は Symbol のもの。このプロファイルの Symbol のアカウント。
  const [symbolWallets, setSymbolWallets] = useState<Wallet[]>([]);

  // プロファイルのバックアップはニーモニック。ニーモニックを持たないプロファイル
  // （秘密鍵だけでインポートしたもの）は、バックアップの手段がなくならないよう秘密鍵を表示する。
  const [hasMnemonic, setHasMnemonic] = useState(true);
  // 閲覧用プロファイル（アドレスだけ）：バックアップするものも、パスワードも無い。
  const [watchOnly, setWatchOnly] = useState(false);
  // SSS Extension のプロファイル：バックアップもパスワードも、この端末には無い。
  const [sss, setSss] = useState(false);
  const [watchChain, setWatchChain] = useState('');
  // プロファイルの種類（通常・閲覧用・SSS）を読み込み終えたか。読み込む前は watchOnly / sss が既定の false なので、
  // そのまま項目を出すと、閲覧用のプロファイルでも一瞬だけ通常のプロファイルの設定（バックアップ・パスワードなど）が出てしまう。
  // 読み込みが終わるまでは項目を出さない。
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let cancelled = false;
    setLoaded(false);
    (async () => {
      try {
        const [mnemonicWallet, wallet, symbols] = await Promise.all([WalletsHelper.getProfileMnemonicWallet(id), WalletsHelper.get(id), WalletsHelper.getProfileWallets(id, 'symbol')]);
        if (cancelled) return;
        setSymbolWallets(symbols);
        setHasMnemonic(mnemonicWallet !== null);
        if (wallet) {
          setProfileKey(wallet.profileKey);
          setWatchOnly(wallet.watchOnly);
          setSss(wallet.sss);
          setWatchChain(CHAINS[wallet.chain].name);
          setThumbnail(await loadThumbnail(wallet.profileKey));
          if (cancelled) return;
        }
      } catch (e) {
        console.error('Failed to load the profile settings', e);
      } finally {
        if (!cancelled) setLoaded(true);
      }
    })();
    return () => { cancelled = true; };
  }, [id]);

  const items = [
    ...(watchOnly || sss ? [] : [
      {
        text: t('wallet.settings_backup'),
        icon: BackupOutlinedIcon,
        action: () => setBackupDialog(true),
      },
      { text: t('wallet.settings_change_password'), icon: LockOutlinedIcon, action: () => setChangePasswordDialog(true) },
      // 秘密鍵だけでインポートしたプロファイル（ニーモニックなし）には、公式ウォレット用の書き出しを出さない。
      ...(hasMnemonic ? [{ text: t('wallet.official_export_button'), icon: SyncAltOutlinedIcon, action: () => setOfficialExportDialog(true) }] : []),
    ]),
    { text: t('wallet.settings_rename'), icon: EditOutlinedIcon, action: () => { setNewWalletName(''); setRenameDialog(true); } },
    // 閲覧用・SSS のプロファイルでも付けられる（見た目だけの設定で、鍵にもパスワードにも関係しない）。
    { text: t('wallet.settings_thumbnail'), icon: ImageOutlinedIcon, iconImage: thumbnail ?? undefined, action: () => setThumbnailDialog(true) },
    { text: t('wallet.settings_delete'), icon: DeleteOutlineIcon, action: () => setDeleteDialog(true) },
  ];

  const rename = async () => {
    await WalletsHelper.setName(id, newWalletName);
    setRenameDialog(false);
    panel?.onChanged();
  };

  // 削除したあと: パネルなら閉じて一覧を読み直し、1画面なら選択画面へ戻る。
  const leaveDeleted = () => {
    if (!panel) { navigate('/wallet/select', { replace: true }); return; }
    panel.onChanged();
    panel.onClose();
  };

  const deleteProfile = async () => {
    setDeleting(true);
    try {
      // このプロファイルのアカウントをすべて消す：ニーモニックフレーズ、導出済みの各インデックスの秘密鍵、
      // このプロファイルにインポートした秘密鍵（WalletsHelper.delete は同じプロファイルの全アカウントを削除する）。
      await WalletsHelper.delete(id);
      if (profileKey) await removeThumbnail(profileKey);
      clearHomeCache();
      setDeleteDialog(false);
      if ((await WalletsHelper.gets()).length === 0) {
        // そのプロファイルのパスワードは WalletsHelper.delete が消している。最後のプロファイルを消したら、
        // 旧バージョンの共通のパスワードも含めてすべて削除し、最初のウェルカム画面に戻る。
        await PinCodeHelper.remove();
        leaveDeleted();
        return;
      }
      leaveDeleted();
    } finally {
      setDeleting(false);
    }
  };

  // 削除ボタン: パスワードは求めない。パスワードを忘れたプロファイルも消せるようにするため。
  // 確認は、上の警告ダイアログ（REMOVE ボタン）で行う。
  const onConfirmDelete = async () => {
    await deleteProfile();
  };

  const goBack = () => {
    if (Environment.isIos() && Environment.isInStandaloneMode()) navigate('/wallet/select');
    else navigate(-1);
  };

  // パネル表示中の「戻る」操作: 開いているダイアログがあれば先に閉じ、なければパネルを閉じる。
  useBackClose(!!panel, () => {
    if (deleting) return;
    if (backupDialog) setBackupDialog(false);
    else if (renameDialog) setRenameDialog(false);
    else if (deleteDialog) setDeleteDialog(false);
    else if (changePasswordDialog) setChangePasswordDialog(false);
    else if (officialExportDialog) setOfficialExportDialog(false);
    else if (thumbnailDialog) setThumbnailDialog(false);
    else panel?.onClose();
  });

  // Kusabit Wallet のプロファイルは、設定（名前の変更・削除など）をさせない。URL で直接開いても、選択画面に戻す。
  if (loaded && sss) return <Navigate to="/wallet/select" replace />;

  const content = (
    <>
      {loaded && watchOnly && watchChain && (
        <Typography variant="body2" align="center" color="text.secondary" sx={{ mt: 1 }}>{t('watch.badge')} · {watchChain}</Typography>
      )}
      {/* プロファイル選択画面と同じ、1列のスロット。 */}
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.25, width: '100%', maxWidth: 560, mx: 'auto', mt: { xs: 3, md: 4 } }}>
        {loaded && items.map((item) => (
          <SlotRow key={item.text} compact={!!panel} icon={item.icon} iconImage={'iconImage' in item ? item.iconImage : undefined} title={item.text} onClick={item.action} />
        ))}
      </Box>

      {backupDialog && <WalletBackupCaution popup={{ id, mnemonic: hasMnemonic, onClose: () => setBackupDialog(false) }} />}

      <ProfileThumbnailDialog
        open={thumbnailDialog}
        onClose={() => setThumbnailDialog(false)}
        profileKey={profileKey}
        current={thumbnail}
        onChanged={(v) => { setThumbnail(v); panel?.onChanged(); }}
        symbolWallets={symbolWallets}
      />

      <Dialog open={renameDialog} onClose={() => setRenameDialog(false)} maxWidth="sm" fullWidth>
        <DialogTitle>{t('wallet.rename_title')}</DialogTitle>
        <DialogContent>
          <TextField fullWidth autoFocus label={t('wallet.rename_hint')} value={newWalletName} onChange={(e) => setNewWalletName(e.target.value)} sx={{ mt: 1, mb: 2 }} />
          <Box sx={{ display: 'flex', justifyContent: 'center', gap: 2, pb: 1 }}>
            <Button variant="contained" color="primary" disabled={newWalletName.length === 0} onClick={rename}>OK</Button>
            <Button variant="outlined" color="primary" onClick={() => setRenameDialog(false)}>CANCEL</Button>
          </Box>
        </DialogContent>
      </Dialog>

      <Dialog open={deleteDialog} onClose={() => !deleting && setDeleteDialog(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <Box component="img" src={cautionIcon} sx={{ width: 18, height: 18 }} />
          {t('wallet.settings_delete')}
        </DialogTitle>
        <DialogContent>
          <Typography sx={{ fontWeight: 600, mb: 1 }}>{t(watchOnly ? 'watch.delete_caution_title' : 'wallet.key_caution_title')}</Typography>
          <Typography variant="body2" sx={{ lineHeight: 1.8 }}>
            {(t(watchOnly ? 'watch.delete_caution_message' : 'wallet.delete_caution_message', { returnObjects: true }) as string[]).map((line, i) => (
              <span key={i}>{line}<br /></span>
            ))}
          </Typography>
        </DialogContent>
        <DialogActions sx={{ justifyContent: 'center', gap: 2, pb: 2.5 }}>
          <Button variant="outlined" color="primary" disabled={deleting} onClick={() => setDeleteDialog(false)}>CANCEL</Button>
          <Button variant="contained" color="primary" disabled={deleting} onClick={onConfirmDelete}>REMOVE</Button>
        </DialogActions>
      </Dialog>

      <ChangePasswordDialog
        open={changePasswordDialog}
        profileKey={profileKey}
        onClose={() => setChangePasswordDialog(false)}
        onChanged={() => { setChangePasswordDialog(false); setPasswordChanged(true); }}
      />
      <OfficialProfileExportButton walletId={id || null} open={officialExportDialog} onClose={() => setOfficialExportDialog(false)} />
      <Snackbar
        open={passwordChanged}
        autoHideDuration={3000}
        onClose={() => setPasswordChanged(false)}
        message={t('wallet.change_password_done')}
      />
    </>
  );

  if (!panel) return <IromeStage onBack={goBack} title={t('wallet.settings_title')} maxWidth={760}>{content}</IromeStage>;
  return (
    <>
      <MobileBackBar onBack={panel.onClose} />
      <Box sx={{ p: 2 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography component="h2" sx={{ fontWeight: 800, fontSize: 18 }}>{t('wallet.settings_title')}</Typography>
          </Box>
          <IconButton aria-label={t('common.close')} onClick={panel.onClose}><CloseIcon /></IconButton>
        </Box>
        {/* どのプロファイルの設定か。同じ名前があっても分かるように、一覧の番号と種類・作成日も出す。 */}
        <Box sx={{ mt: 1.5, px: 1.5, py: 1.25, borderRadius: '12px', border: 2, borderColor: 'primary.main', bgcolor: 'action.selected' }}>
          <Typography sx={{ fontWeight: 800, fontSize: 20, overflowWrap: 'anywhere' }}>{String(panel.no).padStart(2, '0')}　{panel.name}</Typography>
          <Typography variant="body2" color="text.secondary">{panel.details}</Typography>
        </Box>
        {content}
      </Box>
    </>
  );
}
