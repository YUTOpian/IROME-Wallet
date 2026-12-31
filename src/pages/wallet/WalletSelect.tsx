import { useEffect, useState } from 'react';
import { Box, Button, Typography, IconButton, useMediaQuery, Drawer } from '@mui/material';
import { alpha } from '@mui/material/styles';
import IromeStage from '../../components/irome/IromeStage';
import SettingsIcon from '@mui/icons-material/Settings';
import AddIcon from '@mui/icons-material/Add';
import AccountBalanceWalletOutlinedIcon from '@mui/icons-material/AccountBalanceWalletOutlined';
import DrawOutlinedIcon from '@mui/icons-material/DrawOutlined';
import ReceiptLongOutlinedIcon from '@mui/icons-material/ReceiptLongOutlined';
import { taxAvailable } from '../../lib/tax/availability';
import WifiOffOutlinedIcon from '@mui/icons-material/WifiOffOutlined';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { PinCodeHelper, WalletsHelper, compareAccounts } from '../../lib/storage';
import type { Wallet } from '../../lib/storage';
import { useAppStore } from '../../store/appStore';
import SlotRow from '../../components/SlotRow';
import WalletSettings from './WalletSettings';
import NewProfilePanel from '../../components/NewProfilePanel';
import { useNewProfileChoices } from '../../components/useNewProfileChoices';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import ExtensionOutlinedIcon from '@mui/icons-material/ExtensionOutlined';
import { CHAINS, CHAIN_ORDER, getChain } from '../../lib/chain';
import type { ChainKey } from '../../lib/chain';
import { NEM_ICON } from '../../lib/chainIcons';
import symbolThumbnail from '../../assets/thumb_symbol_kusabit.png';
import { localeOf } from '../../i18n/languages';
import { LanguageThemeButtons, LanguageThemeMenus, pillButtonSx } from '../../components/LanguageThemeControls';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import { IromeWordmark, IromeWalletWord } from '../../components/irome/IromeLogo';
import { BrushYokoso } from '../../components/irome/BrushLogo';
import DisclaimerDialog from '../../components/Disclaimer';
import OfficialProfileImportDialog from '../../components/OfficialProfileImportDialog';
import { dismissOfficialProfiles, findNewOfficialProfiles } from '../../lib/officialProfile/detect';
import type { OfficialFound } from '../../lib/officialProfile/detect';
import PasswordDialog from '../../components/PasswordDialog';
import ErrorSnackbar from '../../components/ErrorSnackbar';
import { externalSigner, readSssAccount, requestErrorKind } from '../../lib/sss';
import { connectKusabit } from '../../lib/kusabit';
import { useSssAccount } from '../../hooks/useSssAccount';
import { getProfilePurpose, PURPOSE_PATHS, setNewPurpose } from '../../lib/profilePurpose';
import { markLoginUnlocked } from '../../lib/loginLock';
import { loadThumbnails, pruneThumbnails } from '../../lib/profileThumbnail';

// プロファイル = 1つのニーモニック。画面には1プロファイルにつき1行だけ出す。
// `representative` は、行を選んだときに開くアカウント：そのプロファイルのアカウントが今アクティブなら
// それ、そうでなければインデックスが一番小さいもの。
interface ProfileRow {
  nem?: Wallet;
  key: string;
  name: string;
  representative: Wallet;
  createdAt: number;
  selected: boolean;
  // プロファイルの種類: 通常（秘密鍵をこの端末に持つ） / SSS Extension / 閲覧用。一覧で一目で見分けられるよう、アイコンと文字で出す。
  kind: ProfileKind;
  // 秘密鍵だけでインポートしたプロファイルか（通常のうち、ニーモニックを持つアカウントが無いもの）。
  privateKey: boolean;
  // 閲覧用プロファイルが見ているチェーン（Symbol / NEM）の名前。
  chainNames: string;
}

type ProfileKind = 'normal' | 'sss' | 'watch';

function kindOf(list: Wallet[]): ProfileKind {
  if (list.every((wallet) => wallet.watchOnly)) return 'watch';
  if (list.every((wallet) => wallet.sss)) return 'sss';
  return 'normal';
}

function groupProfiles(wallets: Wallet[], activeId: string | null): ProfileRow[] {
  const groups = new Map<string, Wallet[]>();
  for (const wallet of wallets) {
    const list = groups.get(wallet.profileKey) ?? [];
    list.push(wallet);
    groups.set(wallet.profileKey, list);
  }
  const chain = getChain();
  return Array.from(groups.entries()).map(([key, list]) => {
    const sorted = [...list].sort(compareAccounts);
    // The row opens an account of the selected chain (Symbol / NEM); a profile with none on this
    // chain yet opens its first account, and Home then offers to set the chain up.
    const ofChain = sorted.filter((wallet) => wallet.chain === chain);
    const active = ofChain.find((wallet) => wallet.id === activeId);
    const kind = kindOf(sorted);
    return {
      key,
      name: sorted[0].name,
      // NEM を開くときのアカウント（NEM が無いプロファイルは undefined）。
      nem: sorted.find((wallet) => wallet.chain === 'nem' && wallet.id === activeId)
        ?? sorted.find((wallet) => wallet.chain === 'nem' && wallet.isDefault)
        ?? sorted.find((wallet) => wallet.chain === 'nem'),
      representative: active ?? ofChain.find((wallet) => wallet.isDefault) ?? ofChain.find((wallet) => !wallet.hidden) ?? ofChain[0] ?? sorted[0],
      createdAt: Math.min(...sorted.map((wallet) => wallet.createdAtMs).filter((ms) => ms > 0), Number.MAX_SAFE_INTEGER),
      selected: active !== undefined,
      kind,
      privateKey: kind === 'normal' && !sorted.some((wallet) => wallet.hasMnemonic()),
      chainNames: CHAIN_ORDER.filter((c) => sorted.some((wallet) => wallet.chain === c)).map((c) => CHAINS[c].name).join(' / '),
    };
  });
}

// ウェルカム画面を兼ねた「プロファイル選択」画面（アプリを開いたときの最初の画面）。
// ここでは「新規プロファイルの作成」か「作成済みプロファイルの選択」だけを行う。
// プロファイル内の別インデックスのアカウントへの切り替えは、メニューの「アカウント」(/account)。
// プロファイルの削除は、歯車マーク →「プロファイルの設定」から行う。
export default function WalletSelect() {
  const navigate = useNavigate();
  const wide = useMediaQuery('(min-width: 900px)');
  const { t, i18n } = useTranslation();
  const isJa = (i18n.language ?? '').startsWith('ja');
  const language = useAppStore((st) => st.language);
  const network = useAppStore((st) => st.network);
  const formatCreated = (ms: number) => {
    if (ms === Number.MAX_SAFE_INTEGER) return '';
    const date = new Date(ms).toLocaleDateString(localeOf(language), { year: 'numeric', month: '2-digit', day: '2-digit' });
    return t('wallet.profile_created', { date });
  };
  // 用途（ウォレット / DAO / アポスティーユ …）。名前の横の札に出す。用途の記録が無いものはウォレット。
  const purposeLabel = (profile: ProfileRow): string => {
    const purpose = getProfilePurpose(profile.key)?.purpose;
    if (!purpose) return t('home.kind_wallet');
    return purpose === 'dao' ? 'DAO' : t(`home.nav_${purpose}`);
  };
  // 名前の下に出す、鍵の種類（ニーモニック / 秘密鍵 / 閲覧用）と、必要なときはチェーン・ネットワーク。
  const keyHint = (profile: ProfileRow): string => {
    if (profile.kind === 'watch') return `${t('watch.badge')} · ${profile.chainNames}`;
    if (profile.kind === 'sss') return t('wallet.kind_sss');
    const kind = t(profile.privateKey ? 'wallet.kind_privatekey' : 'wallet.kind_normal');
    const info = getProfilePurpose(profile.key);
    if (info) return `${kind} · ${CHAINS[info.chain].name} ${t(`chain.network_${info.network}`)}`;
    if (!profile.privateKey) return kind;
    // 秘密鍵のウォレット: 使っているチェーン・ネットワーク（メインネット / テストネット / mijin）を併記する。
    const networkName = network === 'mijin' ? t('chain.network_mijin') : `${profile.chainNames} ${t(`chain.network_${network}`)}`;
    return `${kind} · ${networkName}`;
  };
  const { purposes } = useNewProfileChoices();
  // 閲覧用は目のアイコン、ほかは「新規プロファイル」で選ぶ用途と同じアイコン。
  const profileIcon = (profile: ProfileRow) =>
    profile.kind === 'watch' ? VisibilityOutlinedIcon : purposes.find((p) => p.key === (getProfilePurpose(profile.key)?.purpose ?? 'wallet'))!.icon;
  const [profiles, setProfiles] = useState<ProfileRow[]>([]);
  // プロファイルのサムネイル（プロファイルの設定で付けたもの）。プロファイルのキー → 画像。付けていないプロファイルは入らない。
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  // 読み込みが終わるまで、案内文は出さない（プロファイルの有無で文が変わるため）。
  const [loaded, setLoaded] = useState(false);
  const load = async () => {
    const allWallets = await WalletsHelper.gets();
    const active = await WalletsHelper.getActiveAny();
    const rows = groupProfiles(allWallets, active?.id ?? null);
    setProfiles(rows);
    setLoaded(true);
    // 削除したプロファイルのテーマの設定は、ここで片づける。
    if (rows.length > 0) useAppStore.getState().pruneProfileThemes(rows.map((row) => row.key)); // 読み込みに失敗して空のときは消さない
    // サムネイルも同じ。消したプロファイルの分は片づけ、残っているプロファイルの分を読む。
    if (rows.length > 0) void pruneThumbnails(rows.map((row) => row.key));
    setThumbs(await loadThumbnails(rows.map((row) => row.key)));
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // パスワードの入力待ちのプロファイル。プロファイルを選ぶたびに、そのプロファイルのパスワードを求める。
  const [pending, setPending] = useState<ProfileRow | null>(null);

  // このブラウザに Symbol 公式ウォレットのプロファイルがあるかは、「新規プロファイル」を押したときに確かめる。
  // 見つかれば取り込みのポップアップを出す。取り込まずに閉じたら、そのまま新規作成の画面へ進む。
  const [found, setFound] = useState<OfficialFound | null>(null);
  const [checking, setChecking] = useState(false);
  const [showDisclaimer, setShowDisclaimer] = useState(false);
  // 歯車を押したプロファイル。設定を右側のパネルに出す。
  const [settingsRow, setSettingsRow] = useState<ProfileRow | null>(null);
  // 一覧の右に空きがある幅では、そこに出す。狭い画面では右から出るパネルにする。
  const beside = useMediaQuery('(min-width: 1180px)');
  // 一覧と同じ番号（SSS の行は数えない）。
  const settingsNo = profiles.filter((p) => p.kind !== 'sss').findIndex((p) => p.key === settingsRow?.key) + 1;
  // 「新規プロファイル」のパネル。広い画面では一覧の左の空きに、狭い画面では左から出るドロワーに出す。
  const [adding, setAdding] = useState(false);
  const addingBeside = beside && adding;
  // 左右どちらかのパネルを出している間だけ、選んでいない行を薄くする。
  const focusing = addingBeside || (beside && settingsRow !== null);
  const showNewProfile = () => {
    setSettingsRow(null);
    setAdding(true);
  };
  const settingsPanel = settingsRow && (
    <WalletSettings
      key={settingsRow.key}
      panel={{ id: String(settingsRow.representative.id), name: profiles.find((p) => p.key === settingsRow.key)?.name ?? settingsRow.name, no: settingsNo, details: [purposeLabel(settingsRow), keyHint(settingsRow), formatCreated(settingsRow.createdAt)].filter(Boolean).join('　'), onClose: () => setSettingsRow(null), onChanged: () => { void load(); } }}
    />
  );
  const onNewProfile = async () => {
    if (checking) return;
    if (addingBeside) {
      setAdding(false);
      return;
    }
    setChecking(true);
    try {
      const result = await findNewOfficialProfiles();
      if (result) {
        setFound(result);
        return;
      }
    } catch {
      // 探せなかったときは、ポップアップなしで先へ進む。
    } finally {
      setChecking(false);
    }
    showNewProfile();
  };
  const foundNames = found ? found.profiles.map((p) => p.profileName) : [];
  const onCloseImport = async () => {
    setFound(null);
    const before = profiles.length;
    const after = new Set((await WalletsHelper.gets()).map((w) => w.profileKey)).size;
    if (after > before) await load();
    else showNewProfile();
  };

  const openProfile = async (row: ProfileRow) => {
    await WalletsHelper.setActive(row.representative.id);
    // 開いたプロファイルのテーマをすぐ使えるように、キーを先に渡しておく（main.tsx も画面の移動のあとで読み直す）。
    useAppStore.getState().setActiveProfileKey(row.key);
    const info = getProfilePurpose(row.key);
    if (!info) {
      navigate('/top');
      return;
    }
    // DAO / アポスティーユのプロファイルは、作ったときのチェーン・ネットワークで開く。
    const app = useAppStore.getState();
    app.setNetwork(info.network);
    app.setChain(info.chain);
    const ofChain = (await WalletsHelper.gets()).filter((w) => w.profileKey === row.key && w.chain === info.chain).sort(compareAccounts);
    const wallet = ofChain.find((w) => w.id === row.representative.id) ?? ofChain.find((w) => w.isDefault) ?? ofChain[0];
    if (wallet) await WalletsHelper.setActive(wallet.id);
    navigate(PURPOSE_PATHS[info.purpose]);
  };

  // 一覧の先頭の「SSS Extension」。接続中（このページが許可され、アカウントが読める）ならホームへ進み、
  // そうでなければ接続を促す。SSS のプロファイルは、ここで初めて押したときに作る（公開鍵だけ）。
  const [sssMessage, setSssMessage] = useState('');
  const [openingSss, setOpeningSss] = useState(false);
  // window.catapult が遅れて入っても、下の表示の切り替え（inKusabit）が追いつくように、状態を読み続ける。
  useSssAccount();
  const onSss = async (chain: ChainKey = 'symbol') => {
    if (openingSss) return;
    // 画面の表示は1秒ごとの読み取りなので、押した時点の状態を読み直す。
    let account = readSssAccount();
    setOpeningSss(true);
    // Kusabit Wallet は、接続を許可するまでアカウントが読めないので、ここで許可を求める。
    if (!account && externalSigner() === 'kusabit') {
      try {
        await connectKusabit();
        account = readSssAccount();
      } catch (e) {
        console.error('Failed to connect Kusabit Wallet', e);
        // 利用者がやめたときは、何も出さない。
        if ((e as { code?: unknown }).code !== 'UserRejected') {
          const kind = requestErrorKind(e);
          setSssMessage(t(kind === 'rejected' ? 'sss.error_unknown' : `sss.error_${kind}`));
        }
        setOpeningSss(false);
        return;
      }
    }
    if (!account) {
      setSssMessage(t('sss.connect_please'));
      setOpeningSss(false);
      return;
    }
    try {
      const { wallet } = await WalletsHelper.addSssProfile(account.name || t('sss.default_name'), account.publicKey, true);
      const app = useAppStore.getState();
      app.setActiveProfileKey(wallet.profileKey);
      app.setChain(chain);
      app.setNetwork(account.network);
      // Kusabit Wallet でのログインは、先に機能を選ぶ画面へ。
      // 機能選択（DAO など）は Symbol のものなので、NEM はそのままホームへ。
      navigate(externalSigner() === 'kusabit' && chain === 'symbol' ? '/wallet/kusabit' : '/top');
    } catch (e) {
      console.error('Failed to open the SSS profile', e);
      setSssMessage(t('sss.create_failed'));
      setOpeningSss(false);
    }
  };

  // Kusabit Wallet の中では、Symbol と NEM の2つだけを出す（ほかのプロファイルと新規作成は出さない）。
  const inKusabit = externalSigner() === 'kusabit';
  const lastKusabitChain = profiles.some((p) => p.kind === 'sss' && p.selected) ? getChain() : null;

  const startNem = (path: string) => {
    useAppStore.getState().setChain('nem');
    setNewPurpose('wallet');
    navigate(path);
  };

  const selectProfile = async (row: ProfileRow) => {
    try {
      // 閲覧用・SSS のプロファイルは、守る鍵がこの端末に無いので、パスワードは求めない。
      // パスワードがまだ保存されていないプロファイルは、開いたあとに PasswordExposureGuard がパスワードの設定を求める。
      if (!row.representative.keyless && (await PinCodeHelper.hasSavedCode(row.key))) {
        setPending(row);
        return;
      }
    } catch (e) {
      // 確認できないときに、パスワードを素通りさせない。
      console.error('Failed to check the profile password state', e);
      setPending(row);
      return;
    }
    await openProfile(row);
  };

  const firstVisit = loaded && profiles.length === 0 && !inKusabit;

  return (
    // No top bar and no side menu on this screen. This is the first screen, so there is no back arrow.
    <IromeStage
      showBack={false}
      // 言語・テーマ・免責事項は右上。狭い画面は、ロゴに重ならないようにアイコンだけにする。
      topRight={wide ? (
        <Box sx={{ '& > *': { mt: '0 !important' } }}>
          <LanguageThemeButtons>
            <Button
              aria-label={t('wallet.disclaimer_title')}
              title={t('wallet.disclaimer_title')}
              startIcon={<InfoOutlinedIcon fontSize="small" />}
              onClick={() => setShowDisclaimer(true)}
              sx={pillButtonSx}
            >
              {t('wallet.disclaimer_title')}
            </Button>
          </LanguageThemeButtons>
        </Box>
      ) : (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
          <LanguageThemeMenus />
          <IconButton
            size="small"
            aria-label={t('wallet.disclaimer_title')}
            title={t('wallet.disclaimer_title')}
            onClick={() => setShowDisclaimer(true)}
            sx={{ color: 'text.secondary', width: { xs: 30, sm: 34 }, height: { xs: 30, sm: 34 }, bgcolor: (th) => alpha(th.palette.text.primary, 0.07) }}
          >
            <InfoOutlinedIcon fontSize="small" />
          </IconButton>
        </Box>
      )}
      maxWidth={760}
    >
      <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
        <IromeWordmark width={firstVisit ? 220 : 150} />
        <Box sx={{ mt: 1, display: 'flex', justifyContent: 'center' }}><IromeWalletWord width={firstVisit ? 120 : 82} /></Box>
        {/* はじめての人（プロファイルが無い）にだけ、「ようこそ」とアプリの紹介を出す。2回目からは一覧を上に詰める。 */}
        {firstVisit && (isJa ? (
          <Box component="h1" sx={{ m: 0, mt: { xs: 3, md: 4 }, fontWeight: 400, lineHeight: 1 }} aria-label={t('wallet.welcome_title_2')}>
            <BrushYokoso height={46} />
          </Box>
        ) : (
          <Typography component="h1" sx={{ mt: { xs: 3, md: 4 }, fontWeight: 400, letterSpacing: 6, lineHeight: 1.3, fontSize: { xs: 24, md: 32 }, color: (t) => t.irome.wordmark }}>
            {t('wallet.welcome_title_2')}
          </Typography>
        ))}
        {(firstVisit || inKusabit) && (
          <Typography variant="body2" color="text.secondary" sx={{ mx: 1, mt: 2, lineHeight: 1.8, fontSize: { md: 16 }, whiteSpace: 'pre-line' }}>
            {t(inKusabit ? 'wallet.kusabit_select_message' : 'wallet.welcome_subtitle')}
          </Typography>
        )}
      </Box>

      {/* ゲームのセーブデータ選択のような、1列のスロット。 */}
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.25, width: '100%', maxWidth: 560, mx: 'auto', mt: { xs: 3, md: 4 }, position: 'relative' }}>
        {inKusabit ? (
          <>
            <SlotRow
              icon={ExtensionOutlinedIcon}
              iconImage={symbolThumbnail}
              title="Symbol (Kusabit Wallet)"
              details={[t('sss.new_desc')]}
              badge={lastKusabitChain === 'symbol' ? t('wallet.profile_in_use') : undefined}
              onClick={() => void onSss('symbol')}
            />
            {/* NEM は、通常のニーモニックのプロファイル（パスワードあり）。 */}
            {profiles.filter((p) => p.kind === 'normal' && p.nem && (getProfilePurpose(p.key)?.chain ?? 'nem') === 'nem').map((p, index) => (
              <SlotRow
                key={p.key}
                no={index + 1}
                icon={AccountBalanceWalletOutlinedIcon}
                iconImage={thumbs[p.key] ?? NEM_ICON}
                title={p.name}
                details={['NEM', formatCreated(p.createdAt)]}
                badge={p.selected && getChain() === 'nem' ? t('wallet.profile_in_use') : undefined}
                onClick={() => {
                  useAppStore.getState().setChain('nem');
                  void selectProfile({ ...p, representative: p.nem! });
                }}
              />
            ))}
            <SlotRow dashed icon={AddIcon} title={t('wallet.kusabit_nem_new')} details={[t('wallet.new_create_desc')]} onClick={() => startNem('/wallet/creation/name')} />
            <SlotRow dashed icon={AddIcon} title={t('wallet.kusabit_nem_import')} details={[t('wallet.new_import_desc')]} onClick={() => startNem('/wallet/login/name')} />
          </>
        ) : (
          <>
            {/* SSS Extension: 常に一覧の先頭に置く。名前の変更や削除はさせないので、プロファイルの設定（歯車）は出さない。 */}
            <SlotRow
              icon={ExtensionOutlinedIcon}
              title={t('sss.new_title')}
              dim={focusing}
              details={[t('sss.new_desc')]}
              badge={profiles.some((p) => p.kind === 'sss' && p.selected) ? t('wallet.profile_in_use') : undefined}
              onClick={() => void onSss()}
            />

            {/* SSS のプロファイルは、先頭の行から開くので、ここには並べない */}
            {profiles.filter((profile) => profile.kind !== 'sss').map((profile, index) => (
              <SlotRow
                key={profile.key}
                no={index + 1}
                icon={profileIcon(profile)}
                iconImage={thumbs[profile.key]}
                title={profile.name}
                tag={purposeLabel(profile)}
                active={settingsRow?.key === profile.key}
                dim={focusing && settingsRow?.key !== profile.key}
                details={[keyHint(profile), formatCreated(profile.createdAt)]}
                badge={profile.selected ? t('wallet.profile_in_use') : undefined}
                onClick={() => selectProfile(profile)}
                action={(
                  <IconButton
                    size="small"
                    aria-label={t('wallet.profile_settings')}
                    onClick={() => { setAdding(false); setSettingsRow(profile); }}
                  >
                    <SettingsIcon fontSize="small" sx={{ color: 'text.secondary' }} />
                  </IconButton>
                )}
              />
            ))}

            {/* 新規プロファイル: 点線の枠の「空きスロット」として、一覧の最後に置く */}
            <SlotRow
              dashed
              icon={AddIcon}
              title={t('wallet.new_profile')}
              active={addingBeside}
              pointer="left"
              dim={focusing && !addingBeside}
              details={[t('wallet.new_profile_desc')]}
              onClick={() => void onNewProfile()}
            />
          </>
        )}
        {addingBeside && !inKusabit && (
          <NewProfilePanel onClose={() => setAdding(false)} onImported={() => { void load(); }} />
        )}
        {beside && settingsPanel && (
          <Box sx={{ position: 'absolute', top: 0, left: 'calc(100% + 48px)', width: 'min(360px, calc((100vw - 560px) / 2 - 64px))', textAlign: 'left', bgcolor: (th) => th.irome.cardBg, border: 2, borderColor: (th) => th.irome.line, borderRadius: '14px' }}>
            {settingsPanel}
          </Box>
        )}
        {!inKusabit && (
          <Drawer anchor="left" open={!beside && adding} onClose={() => setAdding(false)} slotProps={{ paper: { sx: { width: { xs: '100%', sm: 400 } } } }}>
            {!beside && adding && <NewProfilePanel inDrawer onClose={() => setAdding(false)} onImported={() => { void load(); }} />}
          </Drawer>
        )}
        <Drawer anchor="right" open={!beside && settingsRow !== null} onClose={() => setSettingsRow(null)} slotProps={{ paper: { sx: { width: { xs: '100%', sm: 400 } } } }}>
          {!beside && settingsPanel}
        </Drawer>
      </Box>

      {/* オフライントランザクション・署名付きメッセージ・税計算は、一覧の下に並べる。 */}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', columnGap: { xs: 1, sm: 1.5 }, rowGap: 1, mt: 3, width: '100%', maxWidth: 640, mx: 'auto' }}>
          <Button
            startIcon={<WifiOffOutlinedIcon fontSize="small" />}
            onClick={() => navigate('/offline')}
            sx={pillButtonSx}
          >
            {t('offline.hub_title')}
          </Button>
          {/* 署名付きメッセージと税計算はプロファイルを作らない：押すと、そのまま画面を開く。 */}
          <Button startIcon={<DrawOutlinedIcon fontSize="small" />} onClick={() => navigate('/signed-message')} sx={pillButtonSx}>
            {t('home.nav_signmsg')}
          </Button>
          {taxAvailable(language) && (
            <Button startIcon={<ReceiptLongOutlinedIcon fontSize="small" />} onClick={() => navigate('/tax')} sx={pillButtonSx}>
              {t('home.nav_tax')}
            </Button>
          )}
      </Box>

      <DisclaimerDialog open={showDisclaimer} onClose={() => setShowDisclaimer(false)} />
      <ErrorSnackbar message={sssMessage} onClose={() => setSssMessage('')} />
      {found && (
        <OfficialProfileImportDialog
          open
          onClose={() => { void onCloseImport(); }}
          auto={{ text: found.text, profiles: foundNames, onNever: () => dismissOfficialProfiles(found.text, foundNames) }}
        />
      )}

      {/* プロファイルを選ぶたびに求めるパスワード。ポップアップの外を押す・戻る・入力ミスの上限で、選ぶのをやめる（パスワードは通らない）。 */}
      <PasswordDialog
        open={pending !== null}
        mode="check"
        popup
        profileKey={pending?.key}
        onClose={() => {}}
        onCancel={() => setPending(null)}
        onPass={() => {
          const row = pending;
          setPending(null);
          if (!row) return;
          markLoginUnlocked(row.key);
          void openProfile(row);
        }}
      />
    </IromeStage>
  );
}
