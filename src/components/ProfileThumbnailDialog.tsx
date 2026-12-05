import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, LinearProgress, Tab, Tabs, Typography } from '@mui/material';
import ImageOutlinedIcon from '@mui/icons-material/ImageOutlined';
import { useTranslation } from 'react-i18next';
import { useAppStore } from '../store/appStore';
import type { Wallet } from '../lib/storage';
import { fetchBalances } from '../lib/symbol/api';
import { findNftImage } from '../lib/symbol/nftImage';
import type { NftImage } from '../lib/symbol/nftImage';
import { getNetworkConfig } from '../lib/symbol/network';
import { loadSocialImage, loadSocialMetadata } from '../lib/symbol/socialMetadata';
import { ThumbnailError, removeThumbnail, saveThumbnail, thumbnailFromBlob, thumbnailFromBlobUrl } from '../lib/profileThumbnail';

// プロファイルのサムネイルを選ぶ。元になる画像は3通り:
//   ・アップロード: 端末の画像ファイル
//   ・ソーシャルメタデータ: プロファイルの Symbol アカウントに登録した「ソーシャルメタデータ」のアイコン画像
//   ・NFT: プロファイルの Symbol アカウントが持っているモザイクのうち、画像が紐づけられたもの（COMSA・NFT-Drive・ウクライナNFT・NEMber ART）
// どれも、選んだら正方形に切り出して小さく描き直してから保存する（lib/profileThumbnail.ts）ので、元の画像や参照は残らない。
// ソーシャルメタデータ・NFT は、いま選んでいるネットワーク（メインネット / テストネット）のアドレスで調べる。

type Source = 'upload' | 'social' | 'nft';
const SCAN_CONCURRENCY = 3;

interface Props {
  open: boolean;
  onClose: () => void;
  profileKey: string;
  /** いま付いているサムネイル（無ければ null）。 */
  current: string | null;
  /** 付けた・外したあとに呼ぶ（新しいサムネイル。外したときは null）。 */
  onChanged: (thumbnail: string | null) => void;
  /** このプロファイルの Symbol のアカウント（NEM のアカウントは、ソーシャルメタデータも NFT も無いので渡さない）。 */
  symbolWallets: Wallet[];
}

interface Candidate { id: string; label: string; url: string; blob?: Blob }

function Thumb({ item, onUse, disabled }: { item: Candidate; onUse: (item: Candidate) => void; disabled: boolean }) {
  return (
    <Box
      component="button" type="button" disabled={disabled} onClick={() => onUse(item)} title={item.label} aria-label={item.label}
      sx={{
        p: 0, border: 1, borderColor: 'divider', borderRadius: 1, overflow: 'hidden', cursor: disabled ? 'default' : 'pointer', bgcolor: 'action.hover',
        width: 96, height: 96, display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.6 : 1,
        '&:hover:not(:disabled)': { borderColor: 'primary.main' },
      }}
    >
      <img src={item.url} alt={item.label} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
    </Box>
  );
}

export default function ProfileThumbnailDialog({ open, onClose, profileKey, current, onChanged, symbolWallets }: Props) {
  const { t } = useTranslation();
  const network = useAppStore((s) => s.network);
  const [source, setSource] = useState<Source>('upload');
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  // --- ソーシャルメタデータ ---
  const [socialItems, setSocialItems] = useState<Candidate[]>([]);
  const [socialLoading, setSocialLoading] = useState(false);
  const [socialDone, setSocialDone] = useState(false);
  const socialRun = useRef(0);

  // --- NFT ---
  const [nftItems, setNftItems] = useState<Candidate[]>([]);
  const [nftTotal, setNftTotal] = useState(0);
  const [nftChecked, setNftChecked] = useState(0);
  const [nftScanning, setNftScanning] = useState(false);
  const [nftError, setNftError] = useState(false);
  const [nftDone, setNftDone] = useState(false);
  const nftRun = useRef(0);

  const accountLabel = useCallback((wallet: Wallet) => {
    if (wallet.accountName) return wallet.accountName;
    if (wallet.accountIndex !== null) return t('wallet.account_index', { index: wallet.accountIndex });
    return wallet.name;
  }, [t]);

  const errorText = (e: unknown) => t(`wallet.thumbnail_error_${e instanceof ThumbnailError ? e.code : 'decode'}`);

  // 付ける（描き直して保存）。成功したら閉じる。
  const apply = async (make: () => Promise<string>) => {
    setError('');
    setApplying(true);
    try {
      const uri = await make();
      if (!(await saveThumbnail(profileKey, uri))) {
        setError(t('wallet.thumbnail_error_save'));
        return;
      }
      onChanged(uri);
      onClose();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setApplying(false);
    }
  };

  const onFile = (file: File | undefined) => {
    if (!file) return;
    void apply(() => thumbnailFromBlob(file));
  };

  const removeCurrent = async () => {
    setError('');
    setApplying(true);
    try {
      await removeThumbnail(profileKey);
      onChanged(null);
      onClose();
    } finally {
      setApplying(false);
    }
  };

  // ソーシャルメタデータの画像：アカウントごとに、登録したアイコン画像を取る。
  const scanSocial = useCallback(async () => {
    socialRun.current += 1;
    const run = socialRun.current;
    setSocialItems([]); setSocialDone(false);
    if (symbolWallets.length === 0) return;
    setSocialLoading(true);
    try {
      const found = await Promise.all(symbolWallets.map(async (wallet): Promise<Candidate | null> => {
        const address = wallet.address;
        if (!address) return null;
        const meta = await loadSocialMetadata(address);
        if (!meta?.imageUrl) return null;
        const url = await loadSocialImage(meta.imageUrl);
        if (url === null) return null;
        return { id: wallet.id, label: meta.name ? `${meta.name} (${accountLabel(wallet)})` : accountLabel(wallet), url };
      }));
      if (run !== socialRun.current) return;
      setSocialItems(found.filter((c): c is Candidate => c !== null));
    } catch (e) {
      console.warn('Social metadata lookup failed', e);
    } finally {
      if (run === socialRun.current) { setSocialLoading(false); setSocialDone(true); }
    }
  }, [symbolWallets, accountLabel]);

  // NFT：プロファイルの Symbol アカウントが持っているモザイク（ネットワークの通貨は除く）のうち、画像のあるものを探す。
  const scanNft = useCallback(async () => {
    nftRun.current += 1;
    const run = nftRun.current;
    setNftItems([]); setNftTotal(0); setNftChecked(0); setNftError(false); setNftDone(false);
    if (symbolWallets.length === 0) return;
    setNftScanning(true);
    try {
      const currency = getNetworkConfig().currencyMosaicId.toUpperCase();
      // 複数のアカウントが同じモザイクを持っていても、1回だけ調べる。
      const targets = new Map<string, string>(); // モザイクID → 表示名
      let failed = 0;
      await Promise.all(symbolWallets.map(async (wallet) => {
        const address = wallet.address;
        if (!address) return;
        try {
          for (const b of await fetchBalances(address)) {
            if (b.amount > 0n && b.id.toUpperCase() !== currency && !targets.has(b.id.toUpperCase())) targets.set(b.id.toUpperCase(), b.name ?? b.id);
          }
        } catch (e) {
          failed += 1;
          console.warn('Balance lookup failed', e);
        }
      }));
      if (run !== nftRun.current) return;
      // すべてのアカウントで残高を取れなかったときだけ、エラーにする（一部だけなら、取れた分で探す）。
      if (failed === symbolWallets.length) { setNftError(true); return; }
      const list = Array.from(targets.entries());
      setNftTotal(list.length);
      let next = 0;
      const worker = async () => {
        for (;;) {
          const entry = list[next];
          next += 1;
          if (!entry) return;
          try {
            const image: NftImage | null = await findNftImage(entry[0]);
            if (run !== nftRun.current) return;
            if (image) setNftItems((cur) => [...cur, { id: entry[0], label: entry[1], url: image.url, blob: image.blob }]);
          } catch (e) {
            console.warn('NFT image lookup failed', entry[0], e);
          }
          if (run === nftRun.current) setNftChecked((n) => n + 1);
        }
      };
      await Promise.all(Array.from({ length: Math.min(SCAN_CONCURRENCY, list.length) }, worker));
    } catch (e) {
      console.warn('NFT scan failed', e);
      if (run === nftRun.current) setNftError(true);
    } finally {
      if (run === nftRun.current) { setNftScanning(false); setNftDone(true); }
    }
  }, [symbolWallets]);

  // 開いたとき・ネットワーク（メインネット/テストネット）を切り替えたとき・アカウントが変わったときに、調べ直す。
  // 重い（通信が出る）ので、そのタブを開いたときだけ調べる。閉じたら、調べている途中のものは捨てる。
  useEffect(() => {
    if (!open) return undefined;
    setError('');
    if (source === 'social') void scanSocial();
    if (source === 'nft') void scanNft();
    return () => { socialRun.current += 1; nftRun.current += 1; };
  }, [open, source, network, scanSocial, scanNft]);

  // 開くたびに、最初のタブ（アップロード）に戻す。
  useEffect(() => { if (open) setSource('upload'); }, [open]);

  const noSymbol = symbolWallets.length === 0;

  return (
    <Dialog open={open} onClose={applying ? undefined : onClose} fullWidth maxWidth="sm">
      <DialogTitle>{t('wallet.thumbnail_title')}</DialogTitle>
      <DialogContent dividers>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 2 }}>
          {current ? (
            <Box component="img" src={current} alt="" sx={{ width: 64, height: 64, borderRadius: '50%', objectFit: 'cover', border: 1, borderColor: 'divider' }} />
          ) : (
            <Box sx={{ width: 64, height: 64, borderRadius: '50%', border: 1, borderStyle: 'dashed', borderColor: 'divider', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'text.secondary' }}>
              <ImageOutlinedIcon />
            </Box>
          )}
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="body2" sx={{ color: 'text.secondary' }}>{current ? t('wallet.thumbnail_current') : t('wallet.thumbnail_none')}</Typography>
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>{t('wallet.thumbnail_hint')}</Typography>
          </Box>
          {current && <Button size="small" color="inherit" disabled={applying} onClick={() => void removeCurrent()}>{t('wallet.thumbnail_remove')}</Button>}
        </Box>

        <Tabs value={source} onChange={(_, v: Source) => { setError(''); setSource(v); }} variant="fullWidth" sx={{ mb: 2 }}>
          <Tab value="upload" label={t('wallet.thumbnail_tab_upload')} />
          <Tab value="social" label={t('wallet.thumbnail_tab_social')} />
          <Tab value="nft" label={t('wallet.thumbnail_tab_nft')} />
        </Tabs>

        {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}

        {source === 'upload' && (
          <Box sx={{ textAlign: 'center', py: 2 }}>
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ''; }} />
            <Button variant="contained" startIcon={<ImageOutlinedIcon />} disabled={applying} onClick={() => fileRef.current?.click()}>{t('wallet.thumbnail_choose_file')}</Button>
            <Typography variant="caption" sx={{ display: 'block', color: 'text.secondary', mt: 1.5 }}>{t('wallet.thumbnail_upload_hint')}</Typography>
          </Box>
        )}

        {source === 'social' && (noSymbol ? (
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>{t('wallet.thumbnail_need_symbol')}</Typography>
        ) : (
          <Box>
            <Typography variant="body2" sx={{ color: 'text.secondary', mb: 1.5 }}>{t('wallet.thumbnail_social_hint')}</Typography>
            {socialLoading && <LinearProgress sx={{ mb: 1 }} />}
            {!socialLoading && socialDone && socialItems.length === 0 && <Typography variant="body2" sx={{ color: 'text.secondary' }}>{t('wallet.thumbnail_social_none')}</Typography>}
            {socialItems.length > 0 && (
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                {socialItems.map((it) => <Thumb key={it.id} item={it} disabled={applying} onUse={(x) => void apply(() => thumbnailFromBlobUrl(x.url))} />)}
              </Box>
            )}
          </Box>
        ))}

        {source === 'nft' && (noSymbol ? (
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>{t('wallet.thumbnail_need_symbol')}</Typography>
        ) : (
          <Box>
            <Typography variant="body2" sx={{ color: 'text.secondary', mb: 1.5 }}>{t('wallet.thumbnail_nft_hint')}</Typography>
            {nftScanning && (
              <Box sx={{ mb: 1 }}>
                <Typography variant="caption" sx={{ color: 'text.secondary' }}>{t('settings.custom_theme_mosaic_scanning', { done: nftChecked, total: nftTotal })}</Typography>
                <LinearProgress variant={nftTotal > 0 ? 'determinate' : 'indeterminate'} value={nftTotal > 0 ? (nftChecked / nftTotal) * 100 : 0} sx={{ mt: 0.5 }} />
              </Box>
            )}
            {nftError && <Alert severity="error">{t('settings.custom_theme_mosaic_load_error')}</Alert>}
            {!nftScanning && !nftError && nftDone && nftItems.length === 0 && <Typography variant="body2" sx={{ color: 'text.secondary' }}>{t('wallet.thumbnail_nft_none')}</Typography>}
            {nftItems.length > 0 && (
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                {[...nftItems].sort((a, b) => a.label.localeCompare(b.label)).map((it) => (
                  <Thumb key={it.id} item={it} disabled={applying} onUse={(x) => void apply(() => (x.blob ? thumbnailFromBlob(x.blob) : thumbnailFromBlobUrl(x.url)))} />
                ))}
              </Box>
            )}
          </Box>
        ))}
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 1.5 }}>
        {applying && <CircularProgress size={18} sx={{ mr: 1 }} />}
        <Button onClick={onClose} disabled={applying}>{t('common.cancel')}</Button>
      </DialogActions>
    </Dialog>
  );
}
