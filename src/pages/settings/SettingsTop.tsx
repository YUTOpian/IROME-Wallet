import { useEffect, useState } from 'react';
import { Box, Typography, List, ListItemButton, ListItemText, IconButton, Dialog, DialogTitle, DialogContent, DialogActions, Button, Alert, CircularProgress } from '@mui/material';
import TextField from '../../components/TextField';
import { useTranslation } from 'react-i18next';
import DisclaimerDialog from '../../components/Disclaimer';
import ErrorSnackbar from '../../components/ErrorSnackbar';
import { useAppStore } from '../../store/appStore';
import type { AppLanguage } from '../../store/appStore';
import { FONT_SCALES } from '../../store/appStore';
import { LANGUAGES } from '../../i18n/languages';
import { checkNode, diagnoseSymbolNodes, resolveNode } from '../../lib/symbol/api';
import { FEE_SPEEDS, isBelowAverageFee } from '../../lib/symbol/feeSpeed';
import { checkNemNode, diagnoseNemNodes, isHttpsUrl, resolveNemNode } from '../../lib/nem/api';
import { isAllowedNodeUrl } from '../../lib/nodePolicy';
import { CHAINS } from '../../lib/chain';
import { getStartupTarget, setStartupTarget, STARTUP_TARGETS } from '../../lib/startupSetting';
import type { StartupTarget } from '../../lib/startupSetting';
import type { ChainKey } from '../../lib/chain';
import { NETWORKS } from '../../lib/symbol/constants';
import type { SymbolNetwork } from '../../lib/symbol/constants';
import { nemNetworkOf } from '../../lib/nem/network';
import SymbolNodeDialog from '../../components/SymbolNodeDialog';
import InfoCard, { tileGridSx } from '../../components/InfoCard';
import { useLedgerProfile, useSssProfile, useWatchOnly } from '../../hooks/useWatchOnly';
import TestnetReturnDialog from '../../components/TestnetReturnDialog';
import CustomThemeDialog from '../../components/CustomThemeDialog';
import { LIVE_SOUND_THEMES, playLiveSound, previewLiveSound, type LiveSoundTheme } from '../../lib/liveSound';
import { CUSTOM_SOUND_MAX_SECONDS, LIVE_SOUND_KINDS, hasCustomSound, removeCustomSound, saveCustomSound } from '../../lib/customLiveSound';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutlined';
import { applyProfileThemeChoice, useProfileThemeChoice, useThemeChoice, useThemeChoices } from '../../theme/useThemeChoices';

export default function SettingsTop() {
  const { t } = useTranslation();
  // Each language's own name, shown in its own script regardless of the app's current
  // display language (the standard "endonym" pattern - e.g. always "日本語", never a
  // translated word like "Japanese"/"日本語" depending on which language happens to be
  // active right now).
  const LANGUAGE_OPTIONS: { code: AppLanguage; label: string }[] = LANGUAGES.map(({ code, label }) => ({ code, label }));
  const language = useAppStore((s) => s.language);
  const setLanguage = useAppStore((s) => s.setLanguage);
  const themeChoice = useThemeChoice();
  // カスタムテーマの設定を開いているか。'app' = 共通のテーマ用、'profile' = このプロファイルのテーマ用。
  const [showCustomTheme, setShowCustomTheme] = useState<'app' | 'profile' | null>(null);
  // このプロファイルだけのテーマ（'' = 共通の設定に合わせる）。
  // 開いているプロファイルのテーマは、いま開いているチェーン（Symbol / NEM）ごとに持つ。選んでいなければ、
  // 以前の「プロファイル全体」の設定（あれば）、それも無ければ共通のテーマに合わせる。
  const profileThemeChain = useAppStore((s) => s.chain);
  const profileThemeChoice = useProfileThemeChoice(profileThemeChain);
  const profileAllChoice = useProfileThemeChoice('all');
  const activeProfileKey = useAppStore((s) => s.activeProfileKey);
  const [showProfileThemeDialog, setShowProfileThemeDialog] = useState(false);
  // The built-in themes, then every saved カスタムテーマ by name (they are made in the dialog below).
  const THEME_OPTIONS = useThemeChoices();
  const defaultFeeSpeed = useAppStore((s) => s.defaultFeeSpeed);
  const setDefaultFeeSpeed = useAppStore((s) => s.setDefaultFeeSpeed);
  const network = useAppStore((s) => s.network);
  const setNetwork = useAppStore((s) => s.setNetwork);
  const chain = useAppStore((s) => s.chain);
  // 通知音とその種類は、いま開いているチェーン（Symbol / NEM）ごと。
  const liveSound = useAppStore((s) => s.liveSoundByChain[s.chain]);
  const setLiveSound = useAppStore((s) => s.setLiveSound);
  const liveSoundTheme = useAppStore((s) => s.liveSoundThemeByChain[s.chain]);
  const setLiveSoundTheme = useAppStore((s) => s.setLiveSoundTheme);
  const showMultisigHistory = useAppStore((s) => s.showMultisigHistory);
  const setShowMultisigHistory = useAppStore((s) => s.setShowMultisigHistory);
  const allowUnknownSigners = useAppStore((s) => s.allowUnknownSigners);
  const setAllowUnknownSigners = useAppStore((s) => s.setAllowUnknownSigners);
  const ledgerStrictRecipients = useAppStore((s) => s.ledgerStrictRecipients);
  const setLedgerStrictRecipients = useAppStore((s) => s.setLedgerStrictRecipients);
  // テストXYM / テストXEM の返還は、テストネットのときだけ（閲覧用のプロファイルは署名できないので出さない）。
  const watchOnly = useWatchOnly();
  // SSS Extension のプロファイルは、SSS と連携できている間、ネットワークは SSS で決まる（ここでは選べない）。
  // フックは、条件によって呼んだり呼ばなかったりしない（&& の右側に置くと、プロファイルの読み込み後に呼ぶ数が変わり、React がエラーで止まる）。
  const sssProfile = useSssProfile();
  const ledgerProfile = useLedgerProfile();
  const sssLocked = sssProfile;
  const [showTestnetReturn, setShowTestnetReturn] = useState(false);
  const chainName = CHAINS[chain].name;
  // Hand-entered node: a Symbol REST node or a NEM (NIS1) node, depending on the selected chain.
  const symbolNodes = useAppStore((s) => s.customNodes);
  const nemNodes = useAppStore((s) => s.nemCustomNodes);
  const customNodes: Record<string, string | undefined> = chain === 'nem' ? nemNodes : symbolNodes;
  const setSymbolNode = useAppStore((s) => s.setCustomNode);
  const setNemNode = useAppStore((s) => s.setNemCustomNode);
  // NEM has no mijin v2 (the app is never on NEM while the network is mijin), so its nodes are kept for mainnet / testnet only.
  const setCustomNode = (network: SymbolNetwork, url: string) => (chain === 'nem' ? setNemNode(nemNetworkOf(network), url) : setSymbolNode(network, url));
  const [showNetworkDialog, setShowNetworkDialog] = useState(false);
  const [showNodeDialog, setShowNodeDialog] = useState(false);
  const [nodeInput, setNodeInput] = useState('');
  const [nodeError, setNodeError] = useState('');
  const [nodeChecking, setNodeChecking] = useState(false);
  // Result of the NEM connection test: null = not run, 'loading' while running.
  const [diagnosis, setDiagnosis] = useState<Array<{ url: string; ok: boolean; detail: string }> | 'loading' | null>(null);
  const [showLanguageDialog, setShowLanguageDialog] = useState(false);
  const [showFeeDialog, setShowFeeDialog] = useState(false);
  const [showFontDialog, setShowFontDialog] = useState(false);
  const fontScale = useAppStore((s) => s.fontScale);
  const setFontScale = useAppStore((s) => s.setFontScale);
  const [showSoundDialog, setShowSoundDialog] = useState(false);
  // 通知音のカスタム: 置く・消すたびに表示を読み直すための印と、置けなかったときの理由。
  const [, setSoundTick] = useState(0);
  const [soundError, setSoundError] = useState('');
  const [showSymbolNodes, setShowSymbolNodes] = useState(false);
  const [showDisclaimer, setShowDisclaimer] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  // The node requests actually go to right now ('' while still being picked or when none is reachable).
  const [connectedNode, setConnectedNode] = useState('');
  const [connectedChecking, setConnectedChecking] = useState(false);
  // A stored http:// Symbol node on the open internet is no longer used (lib/nodePolicy.ts): it reads as "auto".
  const savedNodeRaw = customNodes[network] ?? '';
  const savedNode = chain === 'symbol' && savedNodeRaw !== '' && !isAllowedNodeUrl(savedNodeRaw) ? '' : savedNodeRaw;
  useEffect(() => {
    let cancelled = false;
    setConnectedNode('');
    setConnectedChecking(true);
    (async () => {
      try {
        const node = savedNode || (chain === 'nem' ? await resolveNemNode() : await resolveNode());
        if (!cancelled) setConnectedNode(node);
      } catch {
        if (!cancelled) setConnectedNode('');
      } finally {
        if (!cancelled) setConnectedChecking(false);
      }
    })();
    return () => { cancelled = true; };
  }, [chain, network, savedNode]);


  // One list for chain + network together: Symbol mainnet / testnet, NEM mainnet / testnet. mijin v2 is not a choice here:
  // the app moves to it when a mijin v2 node is connected (設定 > ノード), and the current mijin network is only shown as the label.
  const setAppChain = useAppStore((s) => s.setChain);
  const NETWORK_CHOICES: { chain: ChainKey; network: SymbolNetwork }[] = [
    { chain: 'symbol', network: 'mainnet' },
    { chain: 'symbol', network: 'testnet' },
    { chain: 'nem', network: 'mainnet' },
    { chain: 'nem', network: 'testnet' },
  ];
  const choiceLabel = (c: { chain: ChainKey; network: SymbolNetwork }) =>
    c.network === 'mijin' ? t('settings.network_mijin') : `${CHAINS[c.chain].name} ${t(`settings.network_${c.network}`)}`;
  const onSelectNetwork = (choice: { chain: ChainKey; network: SymbolNetwork }) => {
    setShowNetworkDialog(false);
    if (choice.network !== network) setNetwork(choice.network); // from mijin this goes back to Symbol mainnet / testnet
    // Stay on this screen, like a mainnet <-> testnet switch.
    if (choice.chain !== chain) setAppChain(choice.chain);
  };

  const openNodeDialog = () => {
    setNodeInput(customNodes[network] ?? '');
    setNodeError('');
    setDiagnosis(null);
    setShowNodeDialog(true);
    if (chain === 'symbol') void runNodeTest(); // Symbol's candidate list is short and quick to probe, so it loads by itself.
  };

  // Saves a hand-entered REST node after checking it answers and belongs to the selected network.
  // An empty field goes back to automatic node selection.
  const runNodeTest = async () => {
    setDiagnosis('loading');
    try {
      setDiagnosis(chain === 'nem' ? await diagnoseNemNodes() : await diagnoseSymbolNodes());
    } catch {
      setDiagnosis([]);
    }
  };

  const saveNode = async () => {
    const url = nodeInput.trim().replace(/\/+$/, '');
    if (url === '') {
      setCustomNode(network, '');
      setShowNodeDialog(false);
      return;
    }
    if (!/^https?:\/\/[^\s/]+/i.test(url)) {
      setNodeError(t('settings.node_invalid_url'));
      return;
    }
    if (chain === 'symbol' && !isAllowedNodeUrl(url)) {
      // Plain http:// is only for this computer / the local network (lib/nodePolicy.ts).
      setNodeError(t('settings.node_http_local_only'));
      return;
    }
    if (chain === 'nem' && !isHttpsUrl(url)) {
      // A page served over HTTPS cannot call plain-HTTP nodes, and NEM nodes should be reached encrypted.
      setNodeError(t('settings.node_https_only'));
      return;
    }
    setNodeChecking(true);
    setNodeError('');
    const ok = chain === 'nem' ? await checkNemNode(url, network) : await checkNode(url, network);
    setNodeChecking(false);
    if (!ok) {
      setNodeError(t('settings.node_check_failed', { chain: chainName, network: NETWORKS[network].label }));
      return;
    }
    setCustomNode(network, url);
    setShowNodeDialog(false);
  };

  const currentLanguageLabel = LANGUAGE_OPTIONS.find((o) => o.code === language)?.label ?? '';

  const onSelectLanguage = (code: AppLanguage) => {
    setLanguage(code);
    setShowLanguageDialog(false);
  };

  const currentThemeLabel = THEME_OPTIONS.find((o) => o.code === themeChoice)?.label ?? '';

  // このプロファイルのテーマ: 自分で選んでいなければ、共通の設定に合わせる（そのとき共通のテーマの名前も添える）。
  const followLabel = t('settings.theme_follow_common');
  const themeLabelOf = (code: string) => THEME_OPTIONS.find((o) => o.code === code)?.label ?? followLabel;
  // 自分で選んでいないチェーンが従う先（以前のプロファイル全体の設定、無ければ共通のテーマ）。
  const fallbackThemeLabel = profileAllChoice === '' ? currentThemeLabel : themeLabelOf(profileAllChoice);
  const profileThemeLabel = profileThemeChoice === '' ? `${followLabel} (${fallbackThemeLabel})` : themeLabelOf(profileThemeChoice);
  const onSelectProfileTheme = (code: string) => {
    applyProfileThemeChoice(code, profileThemeChain);
    setShowProfileThemeDialog(false);
  };

  // 起動時の画面（スタート画面から始めるか、ホームへ直接入るか。ホームはチェーンも選べる）。
  const [showStartupDialog, setShowStartupDialog] = useState(false);
  const [startupTarget, setStartupTargetState] = useState<StartupTarget>(() => getStartupTarget());
  const startupLabel = (target: StartupTarget) => t(`settings.startup_${target}`);
  const onSelectStartup = (target: StartupTarget) => {
    setStartupTarget(target);
    setStartupTargetState(target);
    setShowStartupDialog(false);
  };

  const generalItems = [
    { text: t('settings.network_select'), secondary: choiceLabel({ chain, network }), action: watchOnly || sssLocked ? undefined : () => setShowNetworkDialog(true) }, // 閲覧用プロファイルは、アドレスのネットワークで固定（表示だけで選べない）
    { text: t('settings.node_select'), secondary: savedNode || (connectedNode ? `${t('settings.node_auto')} (${connectedNode.replace(/^https?:\/\//, '')})` : t('settings.node_auto')), action: chain === 'symbol' ? () => setShowSymbolNodes(true) : openNodeDialog },
    { text: t('settings.language_select'), secondary: currentLanguageLabel, action: () => setShowLanguageDialog(true) },
    // プロファイルごとのテーマ（このプロファイルを開いている間だけ）。共通のテーマの設定項目は無い（スタート画面などで選ぶ）。
    { text: t('settings.theme_profile_title'), secondary: profileThemeLabel, action: activeProfileKey ? () => setShowProfileThemeDialog(true) : undefined },
    { text: t('settings.font_size'), secondary: t(`settings.font_size_${Math.round(fontScale * 100)}`), action: () => setShowFontDialog(true) },
    { text: t('settings.startup_title'), secondary: startupLabel(startupTarget), action: () => setShowStartupDialog(true) },
    { text: t('wallet.disclaimer_title'), secondary: '', action: () => setShowDisclaimer(true) },
    // Both chains listen for new transactions (Symbol: WebSocket, NEM: polling). One switch for the sounds: the new-transaction sound and the confirmed sound play together or not at all.
    { text: t('settings.live_sound'), secondary: t(liveSound ? 'settings.on' : 'settings.off'), action: () => setLiveSound(chain, !liveSound) },
    // Which sounds: the new IROME ones or the classic ones (the former sounds).
    { text: t('settings.live_sound_theme'), secondary: t(`settings.live_sound_theme_${liveSoundTheme}`), action: () => setShowSoundDialog(true) },
    // テストネットのときだけ：使い終わったテストXYM / テストXEM を全額返還する。
    ...(network === 'testnet' && !watchOnly ? [
      { text: t(chain === 'nem' ? 'settings.testnet_return_xem_title' : 'settings.testnet_return_xym_title'), secondary: t('settings.testnet_return_caption'), action: () => setShowTestnetReturn(true) },
    ] : []),
    // Ledger のプロファイルの送金先を、マイ連絡先（と自分のアカウント）に限る。オフなら、初めての宛先は警告と再確認だけ（Symbol・NEM とも）。
    // Ledger のプロファイルを開いているときだけ出す（それ以外のプロファイルには関係ない）。
    ...(ledgerProfile ? [
      { text: t('ledger.guard_strict_label'), secondary: t(ledgerStrictRecipients ? 'settings.on' : 'settings.off'), action: () => setLedgerStrictRecipients(!ledgerStrictRecipients) },
    ] : []),
    // The rest is Symbol only.
    ...(chain === 'symbol' ? [
      { text: t('settings.fee_default'), secondary: t(`send.fee_speed_${defaultFeeSpeed}`), action: () => setShowFeeDialog(true) },
      // Multisig accounts and signature requests exist on Symbol only.
      { text: t('settings.multisig_history'), secondary: t(showMultisigHistory ? 'settings.on' : 'settings.off'), action: () => setShowMultisigHistory(!showMultisigHistory) },
      { text: t('settings.unknown_signers'), secondary: t(allowUnknownSigners ? 'settings.allowed' : 'settings.denied'), action: () => setAllowUnknownSigners(!allowUnknownSigners) },
    ] : []),
  ];

  return (
    <Box>
      <Box sx={{ display: 'flex', flexDirection: 'column' }}>
        {/* 3列。幅が狭い画面（スマホ）では1列（3列だと1枚が約100pxになり、日本語の項目名が何行にも折れる）。 */}
        <Box sx={{ ...tileGridSx, gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(3, minmax(0, 1fr))' } }}>
          {generalItems.map((item) => (
            <InfoCard key={item.text} title={item.text} caption={item.secondary || undefined} onClick={item.action} />
          ))}
        </Box>
        {chain === 'symbol' && (
          <Box sx={{ px: 1, pt: 1.5, display: 'flex', flexDirection: 'column', gap: 0.5 }}>
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>{t('settings.multisig_history_hint')}</Typography>
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>{t('settings.unknown_signers_hint')}</Typography>
          </Box>
        )}
      </Box>

      <Dialog open={showNetworkDialog} onClose={() => setShowNetworkDialog(false)}>
        <DialogTitle>{t('settings.network_select')}</DialogTitle>
        <List sx={{ minWidth: 240, pt: 0 }}>
          {NETWORK_CHOICES.map((c) => (
            <ListItemButton key={`${c.chain}-${c.network}`} selected={c.chain === chain && c.network === network} onClick={() => onSelectNetwork(c)}>
              <ListItemText primary={choiceLabel(c)} />
            </ListItemButton>
          ))}
        </List>
      </Dialog>
      <Dialog open={showNodeDialog} onClose={() => !nodeChecking && setShowNodeDialog(false)} fullWidth maxWidth="xs">
        <DialogTitle>{t('settings.node_select')}</DialogTitle>
        <DialogContent>
          <Box sx={{ fontSize: 'small', mb: 1, wordBreak: 'break-all' }}>
            <Box component="span" sx={{ color: 'text.secondary' }}>{t('settings.node_current')}: </Box>
            {connectedNode ? connectedNode : connectedChecking ? t('settings.node_connecting') : t('settings.node_none')}
            {connectedNode && !savedNode && <Box component="span" sx={{ color: 'text.secondary' }}> ({t('settings.node_auto')})</Box>}
          </Box>
          <Box sx={{ color: 'text.secondary', fontSize: 'small', mb: 1 }}>{t('settings.node_message', { chain: chainName, network: NETWORKS[network].label })}</Box>
          {chain === 'nem' && <Box sx={{ color: 'text.secondary', fontSize: 'small', mb: 1 }}>{t('settings.nem_node_hint')}</Box>}
          <TextField
            label="URL"
            placeholder="https://example.com:3001"
            fullWidth
            value={nodeInput}
            onChange={(e) => setNodeInput(e.target.value)}
            disabled={nodeChecking}
            slotProps={{ htmlInput: { autoComplete: 'off', autoCapitalize: 'none', spellCheck: false } }}
          />
          {nodeError && <Alert severity="error" sx={{ mt: 1 }}>{nodeError}</Alert>}
          {(chain === 'nem' || chain === 'symbol') && (
            <Box sx={{ mt: 1.5 }}>
              <Button size="small" variant="outlined" onClick={runNodeTest} disabled={diagnosis === 'loading' || nodeChecking}>
                {diagnosis === 'loading' ? <CircularProgress size={18} /> : t('settings.node_candidates_load')}
              </Button>
              {Array.isArray(diagnosis) && (
                <Box sx={{ mt: 1, maxHeight: 220, overflowY: 'auto' }}>
                  {diagnosis.length === 0 && <Box sx={{ fontSize: 'small', color: 'text.secondary' }}>{t('settings.node_candidates_none')}</Box>}
                  {diagnosis.map((d) => (
                    <Box
                      key={d.url}
                      onClick={() => d.ok && setNodeInput(d.url)}
                      sx={{ display: 'flex', gap: 1, fontSize: 14, py: 0.25, cursor: d.ok ? 'pointer' : 'default', color: d.ok ? 'success.main' : 'text.disabled', wordBreak: 'break-all' }}
                    >
                      <span>{d.ok ? '✓' : '✗'}</span>
                      <span style={{ flexGrow: 1, fontWeight: d.url === connectedNode ? 700 : 400 }}>{d.url.replace('https://', '')}{d.url === connectedNode ? ` (${t('settings.node_in_use')})` : ''}</span>
                      <span>{d.detail}</span>
                    </Box>
                  ))}
                  {diagnosis.some((d) => d.ok) && <Box sx={{ fontSize: 13, color: 'text.secondary', mt: 0.5 }}>{t('settings.nem_node_test_pick')}</Box>}
                </Box>
              )}
            </Box>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setShowNodeDialog(false)} disabled={nodeChecking}>{t('common.cancel')}</Button>
          <Button variant="contained" onClick={saveNode} disabled={nodeChecking}>
            {nodeChecking ? <CircularProgress size={20} /> : t('common.done')}
          </Button>
        </DialogActions>
      </Dialog>
      <Dialog open={showLanguageDialog} onClose={() => setShowLanguageDialog(false)}>
        <DialogTitle>{t('settings.language_select')}</DialogTitle>
        <List sx={{ minWidth: 240, pt: 0 }}>
          {LANGUAGE_OPTIONS.map((option) => (
            <ListItemButton key={option.code} selected={option.code === language} onClick={() => onSelectLanguage(option.code)}>
              <ListItemText primary={option.label} />
            </ListItemButton>
          ))}
        </List>
      </Dialog>
      <Dialog open={showStartupDialog} onClose={() => setShowStartupDialog(false)}>
        <DialogTitle>{t('settings.startup_title')}</DialogTitle>
        <Typography variant="body2" sx={{ color: 'text.secondary', px: 3, pb: 1, maxWidth: 360 }}>{t('settings.startup_hint')}</Typography>
        <List sx={{ minWidth: 240, pt: 0 }}>
          {STARTUP_TARGETS.map((target) => (
            <ListItemButton key={target} selected={target === startupTarget} onClick={() => onSelectStartup(target)}>
              <ListItemText primary={startupLabel(target)} />
            </ListItemButton>
          ))}
        </List>
      </Dialog>
      <Dialog open={showProfileThemeDialog} onClose={() => setShowProfileThemeDialog(false)}>
        <DialogTitle>{t('settings.theme_profile_title')} ({profileThemeChain === 'nem' ? 'NEM' : 'Symbol'})</DialogTitle>
        <Typography variant="body2" sx={{ color: 'text.secondary', px: 3, pb: 1, maxWidth: 360 }}>{t('settings.theme_profile_hint', { chain: profileThemeChain === 'nem' ? 'NEM' : 'Symbol' })}</Typography>
        <List sx={{ minWidth: 240, pt: 0 }}>
          <ListItemButton selected={profileThemeChoice === ''} onClick={() => onSelectProfileTheme('')}>
            <ListItemText primary={`${followLabel} (${fallbackThemeLabel})`} />
          </ListItemButton>
          {THEME_OPTIONS.map((option) => (
            <ListItemButton key={option.code} selected={option.code === profileThemeChoice} onClick={() => onSelectProfileTheme(option.code)}>
              <ListItemText primary={option.label} />
            </ListItemButton>
          ))}
          <ListItemButton onClick={() => { setShowProfileThemeDialog(false); setShowCustomTheme('profile'); }}>
            <ListItemText primary={t('settings.profile_custom_theme_menu')} />
          </ListItemButton>
        </List>
      </Dialog>
      {/* Mounted only while open, so a closed dialog keeps no half-read file. */}
      {showCustomTheme && <CustomThemeDialog open scope={showCustomTheme} profileScope={profileThemeChain} onClose={() => setShowCustomTheme(null)} />}
      {showTestnetReturn && network === 'testnet' && <TestnetReturnDialog open onClose={() => setShowTestnetReturn(false)} />}
      <SymbolNodeDialog open={showSymbolNodes && chain === 'symbol'} onClose={() => setShowSymbolNodes(false)} />
      {/* Mounted only while open, so a closed popup keeps no half-read code or camera. */}
      <Dialog open={showSoundDialog} onClose={() => setShowSoundDialog(false)}>
        <DialogTitle>{t('settings.live_sound_theme')}</DialogTitle>
        <List sx={{ minWidth: 260, pt: 0 }}>
          {LIVE_SOUND_THEMES.map((theme: LiveSoundTheme) => (
            <Box key={theme} sx={{ display: 'flex', alignItems: 'center' }}>
              {/* 「カスタム」を選んだときは、下で音のファイルを選べるように、ダイアログを開いたままにする。 */}
              <ListItemButton selected={theme === liveSoundTheme} onClick={() => { setLiveSoundTheme(chain, theme); if (theme !== 'custom') setShowSoundDialog(false); }}>
                <ListItemText primary={t(`settings.live_sound_theme_${theme}`)} />
              </ListItemButton>
              {/* 試し聴き：選ばずに、この種類の音（取引の開始 → 承認）を鳴らす。 */}
              <IconButton
                aria-label={t('settings.live_sound_preview')}
                title={t('settings.live_sound_preview')}
                sx={{ mx: 1 }}
                onClick={() => previewLiveSound(theme, chain)}
              >
                <PlayArrowIcon />
              </IconButton>
            </Box>
          ))}
        </List>
        {/* カスタム: 自分の音声ファイルを、取引の開始・承認のそれぞれに選ぶ（この端末の中だけに置く。チェーンごと）。 */}
        <Box sx={{ px: 3, pb: 1, maxWidth: 360 }}>
          <Typography sx={{ fontSize: 15, fontWeight: 600 }}>{t('settings.custom_sound_title')}</Typography>
          <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mb: 0.5 }}>
            {t('settings.custom_sound_hint', { sec: CUSTOM_SOUND_MAX_SECONDS })}
          </Typography>
          {LIVE_SOUND_KINDS.map((kind) => {
            const has = hasCustomSound(chain, kind);
            return (
              <Box key={kind} sx={{ display: 'flex', alignItems: 'center', gap: 0.5, py: 0.5 }}>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography sx={{ fontSize: 15 }}>{t(`settings.custom_sound_${kind}`)}</Typography>
                  <Typography variant="caption" sx={{ color: 'text.secondary' }}>{t(has ? 'settings.custom_sound_set' : 'settings.custom_sound_unset')}</Typography>
                </Box>
                <Button size="small" variant="outlined" component="label">
                  {t('settings.custom_sound_choose')}
                  <input
                    hidden
                    type="file"
                    accept="audio/*"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = ''; // the same file can be picked again
                      if (!file) return;
                      const result = await saveCustomSound(chain, kind, file);
                      if (result.ok) {
                        setSoundError('');
                        setLiveSoundTheme(chain, 'custom');
                      } else {
                        setSoundError(t(`settings.custom_sound_err_${result.reason}`, { sec: CUSTOM_SOUND_MAX_SECONDS }));
                      }
                      setSoundTick((n) => n + 1);
                    }}
                  />
                </Button>
                <IconButton size="small" disabled={!has} aria-label={t('settings.live_sound_preview')} title={t('settings.live_sound_preview')} onClick={() => playLiveSound('custom', kind, chain)}>
                  <PlayArrowIcon fontSize="small" />
                </IconButton>
                <IconButton
                  size="small"
                  disabled={!has}
                  aria-label={t('settings.custom_sound_delete')}
                  title={t('settings.custom_sound_delete')}
                  onClick={async () => { await removeCustomSound(chain, kind); setSoundError(''); setSoundTick((n) => n + 1); }}
                >
                  <DeleteOutlineIcon fontSize="small" />
                </IconButton>
              </Box>
            );
          })}
          {soundError && <Alert severity="error" sx={{ mt: 1 }}>{soundError}</Alert>}
        </Box>
        <Box sx={{ px: 3, pb: 2, maxWidth: 360 }}>
          <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block' }}>{t('settings.live_sound_theme_hint')}</Typography>
        </Box>
      </Dialog>
      <Dialog open={showFontDialog} onClose={() => setShowFontDialog(false)}>
        <DialogTitle>{t('settings.font_size')}</DialogTitle>
        <List sx={{ minWidth: 240, pt: 0 }}>
          {FONT_SCALES.map((scale) => (
            <ListItemButton key={scale} selected={scale === fontScale} onClick={() => setFontScale(scale)}>
              <ListItemText primary={t(`settings.font_size_${Math.round(scale * 100)}`)} secondary={`${Math.round(scale * 100)}%`} />
            </ListItemButton>
          ))}
        </List>
        <Box sx={{ px: 3, pb: 2, maxWidth: 360 }}>
          <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block' }}>{t('settings.font_size_hint')}</Typography>
        </Box>
        <DialogActions><Button onClick={() => setShowFontDialog(false)}>{t('common.close')}</Button></DialogActions>
      </Dialog>
      <Dialog open={showFeeDialog} onClose={() => setShowFeeDialog(false)}>
        <DialogTitle>{t('settings.fee_default')}</DialogTitle>
        <List sx={{ minWidth: 240, pt: 0 }}>
          {FEE_SPEEDS.map((speed) => (
            <ListItemButton key={speed} selected={speed === defaultFeeSpeed} onClick={() => { setDefaultFeeSpeed(speed); setShowFeeDialog(false); }}>
              <ListItemText primary={t(`send.fee_speed_${speed}`)} />
            </ListItemButton>
          ))}
        </List>
        <Box sx={{ px: 3, pb: 2, maxWidth: 360 }}>
          <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block' }}>{t('settings.fee_default_hint')}</Typography>
          {isBelowAverageFee(defaultFeeSpeed) && <Alert severity="warning" sx={{ mt: 1 }}>{t('harvest.keys_fee_slow_warning')}</Alert>}
        </Box>
      </Dialog>
      <DisclaimerDialog open={showDisclaimer} onClose={() => setShowDisclaimer(false)} />
      <ErrorSnackbar message={errorMessage} onClose={() => setErrorMessage('')} />
    </Box>
  );
}
