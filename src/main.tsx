import './lib/frameGuard'
import { StrictMode, useEffect, useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import { ThemeProvider, CssBaseline } from '@mui/material'
import App from './App.tsx'
import EmbeddedBrowserGate from './components/EmbeddedBrowserGate'
import { useIromeTheme } from './theme/useIromeTheme'
import { useEffectiveTheme } from './theme/useThemeChoices'
import { alpha } from '@mui/material/styles'
import { resolveDesign } from './theme/designScope'
import { router } from './router'
import { Storage, WalletsHelper, hasSeenProfile, markProfileSeen } from './lib/storage'
import { selectActiveCustomTheme, useAppStore } from './store/appStore'
import { sanitizeCustomTheme } from './theme/customTheme'
import { applyTabIdentity } from './theme/tabIdentity'
import './i18n'
import { installDiagnostics } from './lib/diagnostics'
import { Environment } from './lib/environment'

// localForage's driver (IndexedDB → WebSQL → localStorage fallback) must be configured
// before any Storage/WalletsHelper read happens. Previously this call didn't exist
// anywhere, so a browser/profile where IndexedDB throws at open time (a completely fresh
// browser profile, some privacy modes, file:// origins) never fell back to WebSQL/
// localStorage — the wallet-detection read in router.tsx's RootRedirect would reject
// silently, leaving RootRedirect stuck and never reaching /welcome.
installDiagnostics();
Storage.setup();

// iOS / Android からのアクセスは、モバイル向けの画面（下のナビゲーション・スマホ向けの大きさ）にする。index.css の `html[data-ui='mobile']` がそれに合わせる。
document.documentElement.dataset.ui = Environment.isMobile() ? 'mobile' : 'desktop';

// The Zustand store rehydrates the persisted network / custom node synchronously; make sure the
// module-level copies used by plain (non-React) code agree with it before the first screen renders.
{
  const { network, customNodes, setNetwork, setCustomNode } = useAppStore.getState();
  setNetwork(network);
  setCustomNode('mainnet', customNodes.mainnet);
  setCustomNode('testnet', customNodes.testnet);
  setCustomNode('mijin', customNodes.mijin ?? '');
}

// Builds the IROME MUI theme from the dark / white choice in 設定 > テーマ and the selected chain
// (Symbol / NEM) and the network (mijin v2 has its own look), all persisted in the app store,
// and mirrors it onto <html> so index.css, the browser's colour-scheme (scrollbars, form
// controls) and the mobile browser chrome (theme-color) follow it too.
function ThemedApp() {
  const setActiveProfileKey = useAppStore((s) => s.setActiveProfileKey);
  const storedChain = useAppStore((s) => s.chain);
  const storedNetwork = useAppStore((s) => s.network);
  // The design is fixed per group of screens (see theme/designScope.ts), so it depends on the route too.
  const pathname = useSyncExternalStore(
    (onChange) => router.subscribe(onChange),
    () => router.state.location.pathname,
  );
  // The theme of the open profile (if it has its own) applies inside the wallet; the start-screen group keeps the common one.
  const effective = useEffectiveTheme(pathname);
  const { mode, chain } = resolveDesign(pathname, effective.mode, storedChain, storedNetwork);
  const theme = useIromeTheme(mode, chain, effective.customId);
  // The browser tab's logo and title follow the common カスタムテーマ (設定 > テーマ), whichever screen or profile is open.
  const commonMode = useAppStore((s) => s.themeMode);
  const commonCustom = useAppStore(selectActiveCustomTheme);
  useEffect(() => {
    applyTabIdentity(commonMode === 'custom' ? sanitizeCustomTheme(commonCustom) : null);
  }, [commonMode, commonCustom]);
  // 文字サイズ (設定): 画面全体の拡大率。ポップアップも body の中にあるので、body に掛ける。
  const fontScale = useAppStore((s) => s.fontScale);
  useEffect(() => {
    document.body.style.zoom = fontScale === 1 ? '' : String(fontScale);
  }, [fontScale]);
  // Which profile is open can change on any screen change (choosing a profile, creating or deleting one): read it again from the saved wallets.
  useEffect(() => {
    let alive = true;
    void WalletsHelper.getActiveAny()
      .then((wallet) => { if (alive) setActiveProfileKey(wallet?.profileKey ?? null); })
      .catch(() => { /* the saved wallets could not be read: keep what is known */ });
    return () => { alive = false; };
  }, [pathname, setActiveProfileKey]);
  useEffect(() => {
    const root = document.documentElement;
    const custom = mode === 'custom';
    // カスタムテーマ is the dark or white look underneath, so index.css's data-theme follows the base brightness.
    root.dataset.theme = custom ? theme.palette.mode : mode;
    root.dataset.chain = chain;
    root.style.colorScheme = (custom ? theme.palette.mode === 'dark' : mode === 'dark' || mode === 'yoi') ? 'dark' : 'light'; // the other themes are light schemes
    // The plain-HTML colours of index.css (headings, <code>) follow the person's colours too.
    const vars: Record<string, string | null> = custom
      ? {
          '--bg': theme.irome.bg,
          '--text': theme.palette.text.secondary,
          '--text-h': theme.palette.text.primary,
          '--border': theme.irome.line,
          '--code-bg': alpha(theme.irome.accent, 0.14),
          '--accent': theme.irome.accent,
          '--accent-bg': alpha(theme.irome.accent, 0.1),
          '--accent-border': alpha(theme.irome.accent, 0.5),
        }
      : { '--bg': null, '--text': null, '--text-h': null, '--border': null, '--code-bg': null, '--accent': null, '--accent-bg': null, '--accent-border': null };
    for (const [name, value] of Object.entries(vars)) {
      if (value === null) root.style.removeProperty(name);
      else root.style.setProperty(name, value);
    }
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.irome.bg);
  }, [mode, chain, theme]);
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      {/* AIコーディングツールの内蔵ブラウザなどで開かれたときは、同意するまでアプリ本体を出さない。 */}
      <EmbeddedBrowserGate>
        <App />
      </EmbeddedBrowserGate>
    </ThemeProvider>
  );
}

// プロファイルが1つも無い状態で、はじめて起動したとき（この端末でプロファイルを持ったことが無いとき）は、保存されているテーマに関わらず、必ず「色目」にする。
// 前に選んだ Symbolダークなどが残っていても、はじめての画面は色目で出す。最初の画面を描く前に確かめる。
// 保存データが読めないときは、アプリが開かなくならないよう、短い待ちで諦めてそのまま開く。
async function applyFirstRunTheme() {
  try {
    const hasProfile = await Promise.race([
      WalletsHelper.hasAny(),
      new Promise<null>((resolve) => { window.setTimeout(() => resolve(null), 1500); }),
    ]);
    if (hasProfile === null) return; // 読み込みが間に合わなかった: 何も変えない
    if (hasProfile) { markProfileSeen(); return; }
    // すべて削除したあとの起動は対象外（前にプロファイルを持ったことがあれば、選んでいたテーマのまま）。
    if (hasSeenProfile()) return;
    const { themeMode, setThemeMode } = useAppStore.getState();
    if (themeMode !== 'irome') setThemeMode('irome');
  } catch (e) {
    console.error('Failed to check for saved profiles', e);
  }
}

void applyFirstRunTheme().then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ThemedApp />
    </StrictMode>,
  );
});
