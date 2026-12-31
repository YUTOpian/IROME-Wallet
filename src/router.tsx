import { lazy, Suspense, useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { createHashRouter, Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { Box, CircularProgress } from '@mui/material';
import PlaceholderPage from './pages/PlaceholderPage';
import PasswordExposureGuard from './components/PasswordExposureGuard';
import { getChain } from './lib/chain';
import KusabitMenuBack from './components/KusabitMenuBack';
import PurposeGate from './components/PurposeGate';
import PurposeAddressCard from './components/PurposeAddressCard';
import LoginPasswordGate from './components/LoginPasswordGate';
import MenuShell from './components/MenuShell';
import RouteError from './components/RouteError';
import { WalletsHelper } from './lib/storage';
import { useAppStore } from './store/appStore';
import { getStartupTarget } from './lib/startupSetting';
import { externalSigner } from './lib/sss';
import { useNoKey, useSssProfile, useWatchOnly } from './hooks/useWatchOnly';

// Every real screen is loaded via React.lazy() so the initial JS bundle only contains the
// app shell (router, theme, i18n bootstrap) — each route's code is fetched on first visit
// instead of all being bundled into one ~1.4MB file up front.
const WalletCreationName = lazy(() => import('./pages/wallet/WalletCreationName'));
const WalletCreationMnemonic = lazy(() => import('./pages/wallet/WalletCreationMnemonic'));
const WalletCreationNew = lazy(() => import('./pages/wallet/WalletCreationNew'));
const WalletCreationEnd = lazy(() => import('./pages/wallet/WalletCreationEnd'));
const WalletLoginImport = lazy(() => import('./pages/wallet/WalletLoginImport'));
const WalletCreationAccounts = lazy(() => import('./pages/wallet/WalletCreationAccounts'));
const WalletLoginAccounts = lazy(() => import('./pages/wallet/WalletLoginAccounts'));
const WalletLoginName = lazy(() => import('./pages/wallet/WalletLoginName'));
const WalletLoginEnd = lazy(() => import('./pages/wallet/WalletLoginEnd'));
const WalletWatchNew = lazy(() => import('./pages/wallet/WalletWatchNew'));
const KusabitMenu = lazy(() => import('./pages/wallet/KusabitMenu'));
const WalletSelect = lazy(() => import('./pages/wallet/WalletSelect'));
const AccountPage = lazy(() => import('./pages/account/AccountPage'));
const Top = lazy(() => import('./pages/top/Top'));
const PurposeSend = lazy(() => import('./pages/wallet/PurposeSend'));
const PurposeMosaics = lazy(() => import('./pages/wallet/PurposeMosaics'));
const SendConfirmation = lazy(() => import('./pages/send/SendConfirmation'));
const TransactionDetail = lazy(() => import('./pages/transaction/TransactionDetail'));
const SymbolTransactionDetail = lazy(() => import('./pages/transaction/SymbolTransactionDetail'));
const WalletSettings = lazy(() => import('./pages/wallet/WalletSettings'));
const WalletBackupCaution = lazy(() => import('./pages/wallet/WalletBackupCaution'));
const WalletBackup = lazy(() => import('./pages/wallet/WalletBackup'));
const SettingsTop = lazy(() => import('./pages/settings/SettingsTop'));
const Links = lazy(() => import('./pages/links/Links'));
const FeaturesPage = lazy(() => import('./pages/features/FeaturesPage'));
const WalletPasswordRequired = lazy(() => import('./pages/wallet/WalletPasswordRequired'));
const MosaicList = lazy(() => import('./pages/mosaic/MosaicList'));
const NamespaceList = lazy(() => import('./pages/namespace/NamespaceList'));
const MetadataPage = lazy(() => import('./pages/metadata/MetadataPage'));
const NemMosaicList = lazy(() => import('./pages/nem/NemMosaicList'));
const NemNamespaceList = lazy(() => import('./pages/nem/NemNamespaceList'));
const NemMultisigTop = lazy(() => import('./pages/nem/NemMultisigTop'));
const NemMultisigConvert = lazy(() => import('./pages/nem/NemMultisigConvert'));
const NemMultisigSend = lazy(() => import('./pages/nem/NemMultisigSend'));
const NemHarvest = lazy(() => import('./pages/nem/NemHarvest'));
const NemMultisigHarvest = lazy(() => import('./pages/nem/NemMultisigHarvest'));
const TaxPage = lazy(() => import('./pages/tax/TaxPage'));
const OptinPage = lazy(() => import('./pages/optin/OptinPage'));
const PostOptinPage = lazy(() => import('./pages/optin/PostOptinPage'));
const ApostillePage = lazy(() => import('./pages/apostille/ApostillePage'));
const NemMonster = lazy(() => import('./pages/nem/NemMonster'));
const SignedMessagePage = lazy(() => import('./pages/signmsg/SignedMessagePage'));
const NemVotingList = lazy(() => import('./pages/nem/NemVotingList'));
const NemVotingDetail = lazy(() => import('./pages/nem/NemVotingDetail'));
const NemVotingCreate = lazy(() => import('./pages/nem/NemVotingCreate'));
const ConsolePage = lazy(() => import('./pages/console/ConsolePage'));
const DiagnosticsPage = lazy(() => import('./pages/settings/DiagnosticsPage'));
const SymbolVotingList = lazy(() => import('./pages/voting/SymbolVotingList'));
const SymbolVotingDetail = lazy(() => import('./pages/voting/SymbolVotingDetail'));
const SymbolVotingCreate = lazy(() => import('./pages/voting/SymbolVotingCreate'));
const MultisigTop = lazy(() => import('./pages/multisig/MultisigTop'));
const MultisigConvert = lazy(() => import('./pages/multisig/MultisigConvert'));
const MultisigSend = lazy(() => import('./pages/multisig/MultisigSend'));
const AggregatePage = lazy(() => import('./pages/aggregate/AggregatePage'));
const OfflineImportPage = lazy(() => import('./pages/offline/OfflineImportPage'));
const SignQrPage = lazy(() => import('./pages/signqr/SignQrPage'));
const OfflineSignPage = lazy(() => import('./pages/offline/OfflineSignPage'));
const OfflineCosignPage = lazy(() => import('./pages/offline/OfflineCosignPage'));
const HarvestSettings = lazy(() => import('./pages/harvest/HarvestSettings'));
const SupernodePage = lazy(() => import('./pages/supernode/SupernodePage'));
const DaoTop = lazy(() => import('./pages/dao/DaoTop'));
const DaoCreate = lazy(() => import('./pages/dao/DaoCreate'));
const DaoFrame = lazy(() => import('./pages/dao/DaoFrame'));

function RouteFallback() {
  return (
    <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh' }}>
      <CircularProgress color="primary" />
    </Box>
  );
}

// Wraps a lazily-loaded page in its own Suspense boundary so navigating to one route
// shows a spinner only for that route, not a blank screen for the whole app.
function withSuspense(element: ReactElement): ReactElement {
  return <Suspense fallback={<RouteFallback />}>{element}</Suspense>;
}

// Every route (other than the root redirect) is wrapped in PasswordExposureGuard, which
// transparently redirects to /wallet/password-required instead of rendering the requested
// page whenever the active wallet still has no real password behind it - see that component
// for why this can still happen (pre-fix installations) even though normal usage no
// longer produces the state. Outside the Suspense boundary so the guard's own check
// (a couple of storage reads) resolves before the destination page's lazy chunk even
// starts loading.
// Symbol-only screens: on NEM they go Home. (Harvesting exists on both chains, with different screens.)
function SymbolOnly({ children }: { children: ReactElement }) {
  const chain = useAppStore((s) => s.chain);
  return chain === 'symbol' ? children : <Navigate to="/top" replace />;
}

// NEM 「モザイク定義の編集」: the mosaic list with the edit form open for ?id=namespace:name (Symbol mosaics can't be re-defined).
function NemMosaicEditRoute() {
  const [params] = useSearchParams();
  return <NemMosaicList initialEditId={params.get('id')} />;
}

// DNS はネームスペース画面のタブになった。古い /dns（と ?name=）は、そのタブへ。
function DnsRedirect() {
  const { search } = useLocation();
  return <Navigate to={`/namespace/dns${search}`} replace />;
}

// Namespaces and mosaics exist on both chains with different screens (NIS1 vs Symbol).
function ByChain({ symbol, nem }: { symbol: ReactElement; nem: ReactElement }) {
  const chain = useAppStore((s) => s.chain);
  return chain === 'nem' ? nem : symbol;
}

// DAO・アポスティーユ・投票・コンソール・NEMonster はサービスではなくプロファイルの用途なので、「戻る」は置かない。
function HomeFrame({ children }: { children: ReactElement }) {
  return (
    <>
      <PurposeAddressCard />
      {children}
    </>
  );
}

// The SuperNode Program is a NEM (NIS1) feature; signed messages and Voting have Symbol screens too: on Symbol they go Home (NEMonster, Apostille and DNS exist on both chains).
function NemOnly({ children }: { children: ReactElement }) {
  const chain = useAppStore((s) => s.chain);
  return chain === 'nem' ? children : <Navigate to="/top" replace />;
}

// オプトイン（事前・事後）は NEM メインネットだけ: それ以外の直接アクセスは Home へ。
function NemMainnetOnly({ children }: { children: ReactElement }) {
  const chain = useAppStore((s) => s.chain);
  const network = useAppStore((s) => s.network);
  return chain === 'nem' && network === 'mainnet' ? children : <Navigate to="/top" replace />;
}

// mijin has no harvesting: a direct visit to the harvest screen goes Home.
function NotMijin({ children }: { children: ReactElement }) {
  const chain = useAppStore((s) => s.chain);
  const network = useAppStore((s) => s.network);
  return chain === 'symbol' && network === 'mijin' ? <Navigate to="/top" replace /> : children;
}

// 閲覧用プロファイル（アドレスだけ）では使えない画面：署名・送信・作成・設定など、秘密鍵が要るもの。
// メニューにも出さないが、アドレスを直接開かれても Home に戻す。
// SSS Extension のプロファイルは、`sssOk` を付けた画面（SSS で署名できるもの：いまは送金）だけ開く。
function KeyRequired({ children, sssOk = false }: { children: ReactElement; sssOk?: boolean }) {
  const watchOnly = useWatchOnly();
  const sss = useSssProfile();
  return watchOnly || (sss && !sssOk) ? <Navigate to="/top" replace /> : children;
}

// NEM のハーベストは秘密鍵が要る（SSS では使えない）: 鍵の無いプロファイルは Home に戻す。
function NemHarvestKeyed() {
  const noKey = useNoKey();
  return noKey ? <Navigate to="/top" replace /> : <NemHarvest />;
}

// The transaction history is a section of Home now: old links to /transaction/list (bookmarks, the
// iOS home-screen app's saved screen) land on Home with that section open.
// The address book lives on the アカウント screen now: the old /addressbook (and its ?pick=1) opens that tab.
function AddressBookRedirect() {
  const [params] = useSearchParams();
  return <Navigate to={params.get('pick') === '1' ? '/account?tab=addressbook&pick=1' : '/account?tab=addressbook'} replace />;
}

function ToHomeHistory() {
  const setHomePanel = useAppStore((s) => s.setHomePanel);
  useEffect(() => { setHomePanel('history'); }, [setHomePanel]);
  return <Navigate to="/top" replace />;
}

// Kusabit Wallet の中で作れるのは、NEM のニーモニックのプロファイルだけ（Symbol は Kusabit のアカウントを使う）。
function NotInKusabit({ children }: { children: ReactElement }) {
  return externalSigner() === 'kusabit' ? <Navigate to="/wallet/select" replace /> : children;
}

function NemOnlyInKusabit({ children }: { children: ReactElement }) {
  return externalSigner() === 'kusabit' && getChain() !== 'nem' ? <Navigate to="/wallet/select" replace /> : children;
}

function withGuard(element: ReactElement): ReactElement {
  return <PasswordExposureGuard><LoginPasswordGate><PurposeGate><><KusabitMenuBack />{element}</></PurposeGate></LoginPasswordGate></PasswordExposureGuard>;
}

// 起動時の振り分け:
// - アプリを開いたとき（ページを読み込んだ最初の1回）は、ウォレットが登録済みでも、/wallet/select（ウェルカムを兼ねたプロファイル選択）から始める。
//   ブラウザに前のプロファイルが残っていても、いきなりホームやNEMの設定画面などから始まらないようにする。
// - そのあとアプリの中で「/」に戻ったときは、アクティブなウォレットがあれば /top（ホーム）、なければ /wallet/select。
// - 以前のウェルカム画面の URL（/welcome）は、/wallet/select へ移す。
let launchPending = true;
// 最初から /top など別の画面を直接開いたときは、起動時の振り分けの対象外（あとで /welcome に来ても、そのまま表示する）。
try {
  const initialPath = window.location.hash.replace(/^#/, '').split('?')[0];
  if (initialPath !== '' && initialPath !== '/' && initialPath !== '/welcome' && initialPath !== '/wallet/select' && initialPath !== '/top') launchPending = false;
} catch {
  // window が無い環境（テストなど）では何もしない。
}

// 起動時の行き先を決める。設定（kasane.startup）が 'last' で、アクティブなプロファイルがあればホーム。それ以外はプロファイル選択。
async function resolveLaunchTarget(): Promise<string> {
  if (getStartupTarget() !== 'last') return '/wallet/select';
  try {
    return (await WalletsHelper.getActiveAny()) !== null ? '/top' : '/wallet/select';
  } catch (e) {
    console.error('Failed to open the startup screen on launch', e);
    return '/wallet/select';
  }
}

// 最初に開かれたのが /welcome・/wallet/select・/top（例: index.html#/welcome で開いた、保存したブックマーク）でも、
// 起動時の設定（プロファイル選択／ホームから始める）を守る。アプリの中でこれらの画面に来たときは、そのまま表示する。
function LaunchGate({ self, children }: { self: string; children: ReactElement }) {
  // 画面（/top・/wallet/select・/welcome）が変わっても React が同じ部品を使い回し、前の画面の判定が残って元の画面へ戻されないように、画面ごとに別の部品にする。
  return <LaunchGateInner key={self} self={self}>{children}</LaunchGateInner>;
}

function LaunchGateInner({ self, children }: { self: string; children: ReactElement }) {
  const [isLaunch] = useState(() => launchPending);
  const [target, setTarget] = useState<string | null>(() => (isLaunch ? null : self));

  useEffect(() => {
    if (!isLaunch || target !== null) return;
    let cancelled = false;
    resolveLaunchTarget().then((t) => {
      if (!cancelled) setTarget(t);
    });
    return () => {
      cancelled = true;
    };
  }, [isLaunch, target]);

  if (target === null) return <RouteFallback />;
  launchPending = false;
  return target === self ? children : <Navigate to={target} replace />;
}

function RootRedirect() {
  // 開発時の StrictMode が effect や初期化を2回動かしても結果が変わらないよう、最初の1回かどうかはここで決めて持っておく。
  const [isLaunch] = useState(() => launchPending);
  const [target, setTarget] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (isLaunch) {
      // 既定は、プロファイル選択画面から。設定でホームを選んでいて、使えるプロファイルがあるときだけ、そこへ直接入る。
      // パスワード入力を求める設定のプロファイルは、ホームの前に LoginPasswordGate が入力を求める。
      resolveLaunchTarget().then((t) => {
        if (!cancelled) setTarget(t);
      });
      return () => {
        cancelled = true;
      };
    }
    (async () => {
      try {
        // Any chain's active account counts (the selected chain may not be set up for the profile yet).
        const activeWallet = await WalletsHelper.getActiveAny();
        if (!cancelled) setTarget(activeWallet ? '/top' : '/wallet/select');
      } catch (e) {
        // ストレージの読み込みに失敗した場合（初期化がまだ済んでいない、ドライバが
        // 使えない等）でもここで固まらないように、安全側の /wallet/select にフォールバックする。
        console.error('Failed to determine active wallet', e);
        if (!cancelled) setTarget('/wallet/select');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isLaunch]);

  if (target === null) {
    return <RouteFallback />;
  }
  launchPending = false; // 最初の振り分けは済んだ。次に「/」へ来たときはウォレットの有無で決める。
  return <Navigate to={target} replace />;
}

// Route list ported 1:1 from the Vue app's src/router/index.ts. Every path exists from
// day one; most still point at PlaceholderPage so in-app navigation/back-buttons don't
// 404 while screens are ported one at a time — replace an entry's element with the real
// component as each screen gets built.
const routeDefs: { path: string; name: string; element?: ReactElement }[] = [
  { path: '/welcome', name: 'Welcome', element: <LaunchGate self="/welcome"><Navigate to="/wallet/select" replace /></LaunchGate> },
  { path: '/top', name: 'Top', element: <LaunchGate self="/top"><Top /></LaunchGate> },
  { path: '/transaction/list', name: 'TransactionList', element: <ToHomeHistory /> },
  { path: '/transaction/view', name: 'TransactionView', element: <SymbolOnly><SymbolTransactionDetail /></SymbolOnly> },
  { path: '/transaction/detail', name: 'TransactionDetail', element: <TransactionDetail /> },
  { path: '/wallet/select', name: 'WalletSelect', element: <LaunchGate self="/wallet/select"><WalletSelect /></LaunchGate> },
  { path: '/wallet/kusabit', name: 'KusabitMenu', element: <KusabitMenu /> },
  // 追加画面は廃止（プロファイル選択のパネルに置き換えた）。古い URL は選択画面へ戻す。
  { path: '/wallet/new', name: 'WalletNewRedirect', element: <Navigate to="/wallet/select" replace /> },
  { path: '/wallet/watch', name: 'WalletWatchNew', element: <NotInKusabit><WalletWatchNew /></NotInKusabit> },
  { path: '/account', name: 'AccountPage', element: <AccountPage /> },
  // Old name of the screen (bookmarks, the iOS home-screen app's saved screen).
  { path: '/wallet/switch', name: 'WalletSwitch', element: <Navigate to="/top" replace /> },
  { path: '/wallet/creation/name', name: 'WalletCreationName', element: <NemOnlyInKusabit><WalletCreationName /></NemOnlyInKusabit> },
  { path: '/wallet/creation/mnemonic', name: 'WalletCreationMnemonic', element: <NemOnlyInKusabit><WalletCreationMnemonic /></NemOnlyInKusabit> },
  { path: '/wallet/creation/accounts', name: 'WalletCreationAccounts', element: <NemOnlyInKusabit><WalletCreationAccounts /></NemOnlyInKusabit> },
  { path: '/wallet/creation/new', name: 'WalletCreationNew', element: <NemOnlyInKusabit><WalletCreationNew /></NemOnlyInKusabit> },
  { path: '/wallet/creation/end', name: 'WalletCreationEnd', element: <NemOnlyInKusabit><WalletCreationEnd /></NemOnlyInKusabit> },
  { path: '/wallet/login/import', name: 'WalletLoginImport', element: <NemOnlyInKusabit><WalletLoginImport /></NemOnlyInKusabit> },
  { path: '/wallet/login/accounts', name: 'WalletLoginAccounts', element: <NemOnlyInKusabit><WalletLoginAccounts /></NemOnlyInKusabit> },
  { path: '/wallet/login/name', name: 'WalletLoginName', element: <NemOnlyInKusabit><WalletLoginName /></NemOnlyInKusabit> },
  { path: '/wallet/login/end', name: 'WalletLoginEnd', element: <NemOnlyInKusabit><WalletLoginEnd /></NemOnlyInKusabit> },
  { path: '/wallet/settings', name: 'WalletSettings', element: <WalletSettings /> },
  { path: '/wallet/backup_caution', name: 'WalletBackupCaution', element: <KeyRequired><WalletBackupCaution /></KeyRequired> },
  { path: '/wallet/backup', name: 'WalletBackup', element: <KeyRequired><WalletBackup /></KeyRequired> },
  { path: '/wallet/password-required', name: 'WalletPasswordRequired', element: <WalletPasswordRequired /> },
  { path: '/wallet/mosaics', name: 'PurposeMosaics', element: <PurposeMosaics /> },
  { path: '/wallet/send', name: 'PurposeSend', element: <KeyRequired sssOk><PurposeSend /></KeyRequired> },
  { path: '/send/confirmation', name: 'SendConfirmation', element: <KeyRequired sssOk><SendConfirmation /></KeyRequired> },
  { path: '/links', name: 'Links', element: <Links /> },
  { path: '/features', name: 'Features', element: <FeaturesPage /> },
  // 旧アドレス（/about）で開いたときは、リンク集へ。
  { path: '/about', name: 'AboutOld', element: <Navigate to="/links" replace /> },
  { path: '/settings/top', name: 'SettingsTop', element: <SettingsTop /> },
  // 診断ログ（設定から開く）。コンソールのプロファイルでは、コンソールの「診断ログ」タブでも見られる。
  { path: '/settings/diagnostics', name: 'Diagnostics', element: <DiagnosticsPage /> },
  // QRコードのインポート（署名・連署のQR、アドレス・請求書のQR）: Symbol only, and not for view-only profiles (they cannot sign).
  // It is a popup from the icon at the right end of the Home ribbon row now; the old address just opens 設定.
  { path: '/settings/import-qr', name: 'ImportQr', element: <Navigate to="/settings/top" replace /> },
  // マイ連絡先は「アドレス帳」画面（/account）。古いアドレス（ブックマーク、iOSのホーム画面アプリの保存画面）は、そこを開く（?pick=1 は送金先の選択）。
  { path: '/addressbook', name: 'AddressBook', element: <AddressBookRedirect /> },
  { path: '/mosaic', name: 'MosaicList', element: <ByChain symbol={<MosaicList />} nem={<NemMosaicList />} /> },
  // The same screen as /mosaic with the 作成 tab open (only its lower part is the form), on both chains.
  { path: '/mosaic/create', name: 'MosaicCreate', element: <KeyRequired sssOk><ByChain symbol={<MosaicList initialTab="create" />} nem={<NemMosaicList initialTab="create" />} /></KeyRequired> },
  // 供給量の変更: the same screen as /mosaic with the 供給量の変更 tab open, on both chains.
  { path: '/mosaic/supply', name: 'MosaicSupply', element: <KeyRequired sssOk><ByChain symbol={<Navigate to="/mosaic" replace />} nem={<Navigate to="/mosaic" replace />} /></KeyRequired> },
  // 定義の編集（NEM のみ）: 自分が作ったモザイクの説明・設定・徴収を、同じ名前で定義を送り直して変える。Symbol は一覧へ戻る。
  { path: '/mosaic/edit', name: 'MosaicEdit', element: <KeyRequired><ByChain symbol={<Navigate to="/mosaic" replace />} nem={<NemMosaicEditRoute />} /></KeyRequired> },
  { path: '/namespace', name: 'NamespaceList', element: <ByChain symbol={<NamespaceList />} nem={<NemNamespaceList />} /> },
  // エイリアスのリンク / 解除（Symbol のみ）: the same screen as /namespace with the エイリアス tab open. NEM goes back to the list.
  { path: '/namespace/alias', name: 'NamespaceAlias', element: <KeyRequired sssOk><ByChain symbol={<Navigate to="/namespace" replace />} nem={<Navigate to="/namespace" replace />} /></KeyRequired> },
  // ネームスペースの更新（NEM のみ）: /namespace の「ネームスペースの更新」タブを開く。Symbol は一覧へ戻る。
  { path: '/namespace/renew', name: 'NamespaceRenew', element: <KeyRequired sssOk><ByChain symbol={<Navigate to="/namespace" replace />} nem={<Navigate to="/namespace" replace />} /></KeyRequired> },
  // DNS（ネームスペースにサイトや連絡先を紐づける）は、「ネームスペース」画面の「ネームスペース検索」「DNS設定」タブ。ここは「ネームスペース検索」タブを開く（?name= で名前を渡せる）。
  { path: '/namespace/dns', name: 'NamespaceDns', element: <NotMijin><ByChain symbol={<NamespaceList initialTab="dns_search" />} nem={<NemNamespaceList initialTab="dns_search" />} /></NotMijin> },
  // 古い「サービス > DNS」のアドレス（ブックマーク・?name= のリンク）は、ネームスペース画面へ。
  { path: '/dns', name: 'Dns', element: <DnsRedirect /> },
  { path: '/namespace/register', name: 'NamespaceRegister', element: <KeyRequired sssOk><ByChain symbol={<NamespaceList initialTab="create_root" />} nem={<NemNamespaceList initialTab="create_root" />} /></KeyRequired> },
  // メタデータ（Symbol のみ）: サイドメニューの項目。アカウント・モザイク・ネームスペースにキーと値を付ける。
  { path: '/metadata', name: 'MetadataPage', element: <KeyRequired sssOk><SymbolOnly><MetadataPage /></SymbolOnly></KeyRequired> },
  // ソーシャルメタデータは「メタデータ」画面の「ソーシャルメタデータ」タブに統合した。昔の URL（ブックマーク・iOS のホーム画面アプリ）はそこへ。
  { path: '/social-directory', name: 'SocialDirectoryPage', element: <Navigate to="/metadata?tab=social" replace /> },
  { path: '/social-metadata', name: 'SocialMetadataPage', element: <Navigate to="/metadata?tab=social" replace /> },
  // アカウント制限（アドレス / モザイク / オペレーション）：Symbol のみ。現在の設定は閲覧用プロファイルでも見られる（変更は画面側で隠す）。
  { path: '/multisig', name: 'MultisigTop', element: <KeyRequired sssOk><ByChain symbol={<MultisigTop />} nem={<NemMultisigTop />} /></KeyRequired> },
  { path: '/multisig/convert', name: 'MultisigConvert', element: <KeyRequired sssOk><ByChain symbol={<MultisigConvert />} nem={<NemMultisigConvert />} /></KeyRequired> },
  // マルチシグツリーはマルチシグの管理画面の一部になった。昔の URL はそちらへ。
  { path: '/multisig/tree', name: 'MultisigTree', element: <MultisigTreeRedirect /> },
  // 委任ハーベスト of a multisig account (NEM only): a cosigner activates its remote account and starts harvesting.
  { path: '/multisig/harvest', name: 'NemMultisigHarvest', element: <KeyRequired><NemOnly><NemMultisigHarvest /></NemOnly></KeyRequired> },
  { path: '/multisig/send', name: 'MultisigSend', element: <KeyRequired sssOk><ByChain symbol={<MultisigSend />} nem={<NemMultisigSend />} /></KeyRequired> },
  { path: '/aggregate', name: 'AggregatePage', element: <KeyRequired sssOk><SymbolOnly><AggregatePage /></SymbolOnly></KeyRequired> },
  { path: '/signqr', name: 'SignQr', element: <KeyRequired sssOk><SignQrPage /></KeyRequired> },
  // オフライントランザクション: opened from the profile-selection screen, so it does not depend on the selected
  // chain or on the active profile (the screen has its own chain switch and account picker).
  { path: '/offline', name: 'OfflineHub', element: <Navigate to="/offline/sign" replace /> },
  { path: '/offline/sign', name: 'OfflineSign', element: <OfflineSignPage /> },
  { path: '/offline/cosign', name: 'OfflineCosign', element: <OfflineCosignPage /> },
  // 読み込んで送信: 端末がオフラインのときに作られた QR（どの画面のトランザクションでも）を、ネットにつながった端末で読み込んで送る。
  { path: '/offline/import', name: 'OfflineImport', element: <OfflineImportPage /> },
  // Old address of the screen (it used to be an item of the Symbol menu).
  { path: '/offline-sign', name: 'OfflineSignOld', element: <Navigate to="/offline/sign" replace /> },
  { path: '/harvest', name: 'HarvestSettings', element: <KeyRequired sssOk><NotMijin><ByChain symbol={<HarvestSettings />} nem={<NemHarvestKeyed />} /></NotMijin></KeyRequired> },
  // 旧「サービス」画面のアドレス（ブックマーク）は、ホームへ。
  { path: '/service', name: 'ServiceOld', element: <Navigate to="/top" replace /> },
  // Symbol 事前オプトインの体験（デモ）。全画面で自前の「閉じる」を持つので 戻るボタンは付けない。
  { path: '/optin', name: 'OptinPage', element: <KeyRequired><NemMainnetOnly><OptinPage /></NemMainnetOnly></KeyRequired> },
  { path: '/post-optin', name: 'PostOptinPage', element: <KeyRequired><NemMainnetOnly><PostOptinPage /></NemMainnetOnly></KeyRequired> },
  { path: '/supernode', name: 'SupernodePage', element: <KeyRequired><NemOnly><SupernodePage /></NemOnly></KeyRequired> },
  // アポスティーユ: 監査・履歴・エクスプローラーは鍵が要らないので、閲覧用・SSS のプロファイルでも開ける（作成は鍵のあるプロファイルだけ。画面が絞る）。
  { path: '/apostille', name: 'ApostillePage', element: <HomeFrame><ApostillePage /></HomeFrame> },
  // 確定申告（税計算）: プロファイルは要らない。アドレスを入力して計算する（日本語のときだけ。画面の中で確かめる）。
  { path: '/tax', name: 'Tax', element: <TaxPage /> },
  // 署名付きメッセージ: プロファイルは要らない（プロファイル選択画面の上部のボタンから開く）。
  { path: '/signed-message', name: 'SignedMessage', element: <SignedMessagePage /> },
  { path: '/nemonster', name: 'NemMonster', element: <KeyRequired sssOk><NotMijin><HomeFrame><NemMonster /></HomeFrame></NotMijin></KeyRequired> },
  // コンソール (Symbol / NEM): コードを、ウォレットのアカウントで動かす。
  { path: '/console', name: 'ConsolePage', element: <KeyRequired sssOk><HomeFrame><ConsolePage /></HomeFrame></KeyRequired> },
  { path: '/voting', name: 'NemVotingList', element: <KeyRequired sssOk><NotMijin><HomeFrame><ByChain symbol={<SymbolVotingList />} nem={<NemVotingList />} /></HomeFrame></NotMijin></KeyRequired> },
  { path: '/voting/create', name: 'NemVotingCreate', element: <KeyRequired sssOk><NotMijin><ByChain symbol={<SymbolVotingCreate />} nem={<NemVotingCreate />} /></NotMijin></KeyRequired> },
  { path: '/voting/poll/:address', name: 'NemVotingDetail', element: <KeyRequired sssOk><NotMijin><ByChain symbol={<SymbolVotingDetail />} nem={<NemVotingDetail />} /></NotMijin></KeyRequired> },
  // DAO: 一覧・作成・開いた DAO（?id=<公開鍵>&tab=…）。Symbol 版（symbol_book_v3_demo_dao の移植）は、秘密鍵をパスワードで開いて署名するプロファイルと SSS Extension のプロファイル（閲覧用は不可）。NEM には DAO は無い（Symbol のみ。NEM では /top へ戻す）。
  { path: '/dao', name: 'DaoTop', element: <KeyRequired sssOk><NotMijin><SymbolOnly><HomeFrame><DaoTop /></HomeFrame></SymbolOnly></NotMijin></KeyRequired> },
  { path: '/dao/create', name: 'DaoCreate', element: <KeyRequired sssOk><NotMijin><SymbolOnly><DaoCreate /></SymbolOnly></NotMijin></KeyRequired> },
  { path: '/dao/view', name: 'DaoView', element: <KeyRequired sssOk><NotMijin><SymbolOnly><DaoFrame /></SymbolOnly></NotMijin></KeyRequired> },
];

// HashRouter (not BrowserRouter) so this works both when opened directly as a local
// file (file://index.html) and when hosted on GitHub Pages: routing state lives entirely
// in the URL fragment (#/top, #/wallet/select, ...), so no server-side rewrite rules are
// needed for a route to be requested directly or refreshed — the server (or filesystem)
// only ever sees a request for index.html itself.
/** 旧 /multisig/tree（マルチシグツリーの別画面）→ マルチシグの管理画面（?account= は引き継ぐ）。 */
function MultisigTreeRedirect() {
  const [params] = useSearchParams();
  const account = params.get('account');
  return <Navigate to={account ? `/multisig?account=${encodeURIComponent(account)}` : '/multisig'} replace />;
}

export const router = createHashRouter([
  {
    // Layout route: the side menu + page-pushing wrapper around every screen.
    element: <MenuShell />,
    errorElement: <RouteError />,
    children: [
      { path: '/', element: <RootRedirect /> },
      ...routeDefs.map(({ path, name, element }) => ({
        path,
        element: withGuard(withSuspense(element ?? <PlaceholderPage name={name} />)),
      })),
    ],
  },
]);
