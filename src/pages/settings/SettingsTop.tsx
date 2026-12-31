import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Box, Typography, List, ListItemButton, ListItemText, IconButton, Button, Alert, Popover } from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import { useTranslation } from 'react-i18next';
import { DisclaimerPoints } from '../../components/Disclaimer';
import ErrorSnackbar from '../../components/ErrorSnackbar';
import { useAppStore } from '../../store/appStore';
import type { AppLanguage } from '../../store/appStore';
import { FONT_SCALES } from '../../store/appStore';
import { LANGUAGES } from '../../i18n/languages';
import { FEE_SPEEDS, isBelowAverageFee } from '../../lib/symbol/feeSpeed';
import { getStartupTarget, setStartupTarget, STARTUP_TARGETS } from '../../lib/startupSetting';
import type { StartupTarget } from '../../lib/startupSetting';
import { useWatchOnly } from '../../hooks/useWatchOnly';
import TestnetReturnDialog from '../../components/TestnetReturnDialog';
import CloseIcon from '@mui/icons-material/Close';
import NodeMenu from '../../components/NodeMenu';
import { useNodeStatus } from '../../hooks/useNodeStatus';
import { usePhoneLayout } from '../../hooks/usePhoneLayout';
import CustomThemeDialog from '../../components/CustomThemeDialog';
import { LIVE_SOUND_THEMES, playLiveSound, previewLiveSound, type LiveSoundTheme } from '../../lib/liveSound';
import { CUSTOM_SOUND_MAX_SECONDS, LIVE_SOUND_KINDS, hasCustomSound, removeCustomSound, saveCustomSound } from '../../lib/customLiveSound';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutlined';
import { InlineContext } from '../../components/inlineContext';
import { useBackClose } from '../../hooks/useBackClose';
import { ChoiceList, Hint, SettingsRow, type SettingsItem } from './SettingsRows';
import { applyProfileThemeChoice, useProfileThemeChoice, useThemeChoice, useThemeChoices } from '../../theme/useThemeChoices';

// 設定パネル。項目を押すと、同じパネルの中身が切り替わる（ポップアップは出さない）。
// menu を渡すと上のバーの「設定」の下に出し、渡さなければ画面の中に置く（中身は同じ）。
// パネルの大きさは、中身を切り替えても、文字サイズを変えても変わらない。
const PANEL_WIDTH = 420;
const PANEL_HEIGHT = 640;
// スマホ（と幅の狭い画面）では画面いっぱいに出し、行・文字・押す場所を指に合わせて大きくする。
const phoneSx = {
  '& .st-head': { minHeight: 60 },
  '& .MuiListItemButton-root, & .st-row': { minHeight: 60 },
  '& .st-label': { fontSize: '1rem' },
  '& .st-value': { fontSize: '0.9375rem' },
  '& .st-note': { fontSize: '0.875rem', lineHeight: 1.7 },
  '& .MuiIconButton-root': { minWidth: 48, minHeight: 48 },
  '& .MuiButton-root': { minHeight: 44 },
  '& .MuiListItemButton-root .MuiSwitch-root, & .st-row .MuiSwitch-root': { transform: 'scale(1.35)', mr: 0.5 },
  // 切り替えの「オン」「許可する」などの文字は省き（スイッチで分かる）、項目名の幅を広く取る。
  '& .st-state': { display: 'none' },
  '& input[type="color"]': { minWidth: 44, minHeight: 44 },
} as const;

type View = 'main' | 'node' | 'language' | 'theme' | 'customTheme' | 'font' | 'startup' | 'sound' | 'fee' | 'testnetReturn' | 'disclaimer';

export default function SettingsTop({ menu }: { menu?: { anchorEl: HTMLElement | null; onClose: () => void } } = {}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  // Each language's own name, shown in its own script regardless of the app's current
  // display language (the standard "endonym" pattern - e.g. always "日本語", never a
  // translated word like "Japanese"/"日本語" depending on which language happens to be
  // active right now).
  const LANGUAGE_OPTIONS: { code: AppLanguage; label: string }[] = LANGUAGES.map(({ code, label }) => ({ code, label }));
  const language = useAppStore((s) => s.language);
  const setLanguage = useAppStore((s) => s.setLanguage);
  const themeChoice = useThemeChoice();
  // このプロファイルだけのテーマ（'' = 共通の設定に合わせる）。
  // 開いているプロファイルのテーマは、いま開いているチェーン（Symbol / NEM）ごとに持つ。選んでいなければ、
  // 以前の「プロファイル全体」の設定（あれば）、それも無ければ共通のテーマに合わせる。
  const profileThemeChain = useAppStore((s) => s.chain);
  const profileThemeChoice = useProfileThemeChoice(profileThemeChain);
  const profileAllChoice = useProfileThemeChoice('all');
  const activeProfileKey = useAppStore((s) => s.activeProfileKey);
  // The built-in themes, then every saved カスタムテーマ by name (they are made in the dialog below).
  const THEME_OPTIONS = useThemeChoices();
  const defaultFeeSpeed = useAppStore((s) => s.defaultFeeSpeed);
  const setDefaultFeeSpeed = useAppStore((s) => s.setDefaultFeeSpeed);
  const network = useAppStore((s) => s.network);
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
  // テストXYM / テストXEM の返還は、テストネットのときだけ（閲覧用のプロファイルは署名できないので出さない）。
  const watchOnly = useWatchOnly();
  // パネルの中身。busy（送金やノードの追加の途中）の間は、戻る・閉じるを止める。
  const [view, setView] = useState<View>('main');
  const phone = usePhoneLayout();
  // 接続ノード（スマホは上のバーに無いので、ここに出す）。
  const node = useNodeStatus();
  const nodeState = node.status === 'checking' ? t('settings.node_bar_checking') : node.status === 'down' ? t('settings.node_bar_down') : '';
  const leaveNode = useCallback(() => setView('main'), []);
  const [busy, setBusy] = useState(false);
  const themeCloseRef = useRef<(() => boolean) | null>(null);
  const fontScale = useAppStore((s) => s.fontScale);
  const setFontScale = useAppStore((s) => s.setFontScale);
  // 通知音のカスタム: 置く・消すたびに表示を読み直すための印と、置けなかったときの理由。
  const [, setSoundTick] = useState(0);
  const [soundError, setSoundError] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const currentLanguageLabel = LANGUAGE_OPTIONS.find((o) => o.code === language)?.label ?? '';

  const onSelectLanguage = (code: AppLanguage) => {
    setLanguage(code);
    setView('main');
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
    setView('main');
  };

  // 起動時の画面（スタート画面から始めるか、ホームへ直接入るか。ホームはチェーンも選べる）。
  const [startupTarget, setStartupTargetState] = useState<StartupTarget>(() => getStartupTarget());
  const startupLabel = (target: StartupTarget) => t(`settings.startup_${target}`);
  const onSelectStartup = (target: StartupTarget) => {
    setStartupTarget(target);
    setStartupTargetState(target);
    setView('main');
  };

  const items: SettingsItem[] = [
    ...(phone ? [{ text: t('settings.node_select'), value: nodeState || undefined, note: node.url.replace(/^https?:\/\//, ''), action: () => setView('node') }] : []),
    { text: t('settings.language_select'), value: currentLanguageLabel, action: () => setView('language') },
    // プロファイルごとのテーマ（このプロファイルを開いている間だけ）。共通のテーマの設定項目は無い（スタート画面などで選ぶ）。
    { text: t('settings.theme_profile_title'), value: profileThemeLabel, action: activeProfileKey ? () => setView('theme') : undefined },
    { text: t('settings.font_size'), value: t(`settings.font_size_${Math.round(fontScale * 100)}`), action: () => setView('font') },
    { text: t('settings.startup_title'), value: startupLabel(startupTarget), action: () => setView('startup') },
    { text: t('console.tab_diag'), action: () => { menu?.onClose(); navigate('/settings/diagnostics'); } },
    { text: t('wallet.disclaimer_title'), action: () => setView('disclaimer') },
    // Both chains listen for new transactions (Symbol: WebSocket, NEM: polling). One switch for the sounds: the new-transaction sound and the confirmed sound play together or not at all.
    { text: t('settings.live_sound'), value: t(liveSound ? 'settings.on' : 'settings.off'), checked: liveSound, action: () => setLiveSound(chain, !liveSound) },
    // Which sounds: the new Symne ones or the classic ones (the former sounds).
    { text: t('settings.live_sound_theme'), value: t(`settings.live_sound_theme_${liveSoundTheme}`), action: () => setView('sound') },
    // テストネットのときだけ：使い終わったテストXYM / テストXEM を全額返還する。
    ...(network === 'testnet' && !watchOnly ? [
      { text: t(chain === 'nem' ? 'settings.testnet_return_xem_title' : 'settings.testnet_return_xym_title'), note: t('settings.testnet_return_caption'), action: () => setView('testnetReturn') },
    ] : []),
    // The rest is Symbol only.
    ...(chain === 'symbol' ? [
      { text: t('settings.fee_default'), value: t(`send.fee_speed_${defaultFeeSpeed}`), action: () => setView('fee') },
      // Multisig accounts and signature requests exist on Symbol only.
      { text: t('settings.multisig_history'), value: t(showMultisigHistory ? 'settings.on' : 'settings.off'), hint: t('settings.multisig_history_hint'), checked: showMultisigHistory, action: () => setShowMultisigHistory(!showMultisigHistory) },
      { text: t('settings.unknown_signers'), value: t(allowUnknownSigners ? 'settings.allowed' : 'settings.denied'), hint: t('settings.unknown_signers_hint'), checked: allowUnknownSigners, action: () => setAllowUnknownSigners(!allowUnknownSigners) },
    ] : []),
  ];

  const themeChain = profileThemeChain === 'nem' ? 'NEM' : 'Symbol';
  const titles: Record<View, string> = {
    main: t('common.settings'),
    node: t('settings.node_select'),
    language: t('settings.language_select'),
    theme: `${t('settings.theme_profile_title')} (${themeChain})`,
    customTheme: t('settings.profile_custom_theme_title'),
    font: t('settings.font_size'),
    startup: t('settings.startup_title'),
    sound: t('settings.live_sound_theme'),
    fee: t('settings.fee_default'),
    testnetReturn: t(chain === 'nem' ? 'settings.testnet_return_xem_title' : 'settings.testnet_return_xym_title'),
    disclaimer: t('wallet.disclaimer_title'),
  };

  const back = () => {
    if (busy) return;
    // カスタムテーマは、保存していない変更があれば先に確認する（閉じるときは、テーマの一覧へ戻る）。
    if (view === 'customTheme' && themeCloseRef.current) themeCloseRef.current();
    else setView('main');
  };
  // ノードの画面は、自分で「戻る」を受ける。
  useBackClose(view !== 'main' && view !== 'node' && (!menu || menu.anchorEl !== null), back);
  const closeMenu = () => {
    if (busy) return;
    if (view === 'customTheme' && themeCloseRef.current && !themeCloseRef.current()) return; // 確認を出したので、まだ閉じない
    menu?.onClose();
  };

  const renderView = (): ReactNode => {
    switch (view) {
      case 'node':
        return <NodeMenu inline onClose={leaveNode} onBusyChange={setBusy} />;
      case 'language':
        return <ChoiceList choices={LANGUAGE_OPTIONS.map((o) => ({ key: o.code, label: o.label, selected: o.code === language, onSelect: () => onSelectLanguage(o.code) }))} />;
      case 'theme':
        return (
          <>
            <Hint>{t('settings.theme_profile_hint', { chain: themeChain })}</Hint>
            <ChoiceList
              choices={[
                { key: '', label: `${followLabel} (${fallbackThemeLabel})`, selected: profileThemeChoice === '', onSelect: () => onSelectProfileTheme('') },
                ...THEME_OPTIONS.map((o) => ({ key: o.code, label: o.label, selected: o.code === profileThemeChoice, onSelect: () => onSelectProfileTheme(o.code) })),
              ]}
            />
            <List disablePadding>
              <SettingsRow item={{ text: t('settings.profile_custom_theme_menu'), action: () => setView('customTheme') }} />
            </List>
          </>
        );
      case 'customTheme':
        return <CustomThemeDialog open inline scope="profile" profileScope={profileThemeChain} closeRequestRef={themeCloseRef} onClose={() => setView('theme')} />;
      case 'font':
        return (
          <>
            <ChoiceList choices={FONT_SCALES.map((scale) => ({ key: String(scale), label: t(`settings.font_size_${Math.round(scale * 100)}`), note: `${Math.round(scale * 100)}%`, selected: scale === fontScale, onSelect: () => setFontScale(scale) }))} />
            <Hint>{t('settings.font_size_hint')}</Hint>
          </>
        );
      case 'startup':
        return (
          <>
            <Hint>{t('settings.startup_hint')}</Hint>
            <ChoiceList choices={STARTUP_TARGETS.map((target) => ({ key: target, label: startupLabel(target), selected: target === startupTarget, onSelect: () => onSelectStartup(target) }))} />
          </>
        );
      case 'sound':
        return (
          <>
            <List disablePadding>
              {LIVE_SOUND_THEMES.map((theme: LiveSoundTheme) => (
                <Box key={theme} sx={{ display: 'flex', alignItems: 'center' }}>
                  {/* 「カスタム」を選んだときは、下で音のファイルを選べるように、この画面のままにする。 */}
                  <ListItemButton selected={theme === liveSoundTheme} sx={{ px: 2, py: 0.75 }} onClick={() => { setLiveSoundTheme(chain, theme); if (theme !== 'custom') setView('main'); }}>
                    <ListItemText primary={t(`settings.live_sound_theme_${theme}`)} slotProps={{ primary: { sx: { fontSize: '0.875rem', fontWeight: theme === liveSoundTheme ? 700 : 400 } } }} />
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
            <Box sx={{ px: 2, py: 1 }}>
              <Typography sx={{ fontSize: '0.875rem', fontWeight: 700 }}>{t('settings.custom_sound_title')}</Typography>
              <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mb: 0.5 }}>
                {t('settings.custom_sound_hint', { sec: CUSTOM_SOUND_MAX_SECONDS })}
              </Typography>
              {LIVE_SOUND_KINDS.map((kind) => {
                const has = hasCustomSound(chain, kind);
                return (
                  <Box key={kind} sx={{ display: 'flex', alignItems: 'center', gap: 0.5, py: 0.5 }}>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography sx={{ fontSize: '0.875rem' }}>{t(`settings.custom_sound_${kind}`)}</Typography>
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
            <Box sx={{ px: 2, pb: 2 }}>
              <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block' }}>{t('settings.live_sound_theme_hint')}</Typography>
            </Box>
          </>
        );
      case 'fee':
        return (
          <>
            <ChoiceList choices={FEE_SPEEDS.map((speed) => ({ key: speed, label: t(`send.fee_speed_${speed}`), selected: speed === defaultFeeSpeed, onSelect: () => { setDefaultFeeSpeed(speed); setView('main'); } }))} />
            <Hint>{t('settings.fee_default_hint')}</Hint>
            {isBelowAverageFee(defaultFeeSpeed) && <Alert severity="warning" sx={{ mx: 2, mb: 2 }}>{t('harvest.keys_fee_slow_warning')}</Alert>}
          </>
        );
      case 'testnetReturn':
        return <TestnetReturnDialog open inline onBusyChange={setBusy} onClose={() => setView('main')} />;
      case 'disclaimer':
        return <Box sx={{ p: 2 }}><DisclaimerPoints /></Box>;
      default:
        return <List disablePadding>{items.map((item) => <SettingsRow key={item.text} item={item} />)}</List>;
    }
  };

  const panel = (
    <InlineContext.Provider value={true}>
      <Box className="st-head" sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flexShrink: 0, minHeight: 52, px: 1, borderBottom: 1, borderColor: 'divider' }}>
        {view !== 'main' && (
          <IconButton size="small" aria-label={t('common.back')} title={t('common.back')} disabled={busy} onClick={back}><ArrowBackIcon fontSize="small" /></IconButton>
        )}
        <Typography component="h2" className="st-label" sx={{ fontWeight: 700, fontSize: '0.95rem', lineHeight: 1.5, px: view === 'main' ? 1 : 0, minWidth: 0 }}>{titles[view]}</Typography>
        {/* 画面いっぱいのメニューは外側を押せないので、閉じるボタンを置く。 */}
        {phone && menu && (
          <IconButton aria-label={t('common.close')} disabled={busy} onClick={closeMenu} sx={{ ml: 'auto' }}><CloseIcon /></IconButton>
        )}
      </Box>
      {/* key: 中身を切り替えたら、一番上から見せる。 */}
      <Box key={view} sx={{ flex: 1, minHeight: 0, overflowY: 'auto', overscrollBehavior: 'contain' }}>{renderView()}</Box>
    </InlineContext.Provider>
  );

  // 文字サイズは body の zoom。大きさは zoom の値で割って指定し、見た目の大きさを変えない。
  const fixed = (length: string) => `calc((${length}) / ${fontScale})`;

  // 出す位置は、開いたときのボタンの下で固定する。文字サイズを変えるとボタンは動くが、パネルは動かさない。
  // （MUI の自動の位置合わせは body の zoom を考えないので、位置もここで決める。）
  const anchorEl = menu?.anchorEl ?? null;
  const [position, setPosition] = useState({ top: 60, right: 16 });
  useLayoutEffect(() => {
    if (!anchorEl) return undefined;
    const rect = anchorEl.getBoundingClientRect();
    const place = () => {
      const viewport = document.documentElement.clientWidth;
      const width = Math.min(PANEL_WIDTH, window.innerWidth - 32);
      setPosition({ top: rect.bottom, right: Math.max(8, Math.min(viewport - rect.right, viewport - width - 8)) });
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [anchorEl]);

  return (
    <>
      {menu ? (
        <Popover
          anchorEl={menu.anchorEl}
          open={menu.anchorEl !== null}
          onClose={closeMenu}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
          transformOrigin={{ vertical: 'top', horizontal: 'right' }}
          slotProps={{
            transition: { onExited: () => setView('main') },
            paper: {
              'aria-label': t('common.settings'),
              role: 'dialog',
              sx: phone ? {
                ...phoneSx,
                width: fixed('100vw'), height: fixed(`100dvh - ${position.top}px`), m: 0, borderRadius: 0,
                maxWidth: 'none', maxHeight: 'none', display: 'flex', flexDirection: 'column', overflow: 'hidden',
                top: `${fixed(`${position.top}px`)} !important`, left: '0 !important',
              } : {
                width: fixed(`min(${PANEL_WIDTH}px, 100vw - 32px)`),
                height: fixed(`min(${PANEL_HEIGHT}px, 100dvh - 112px)`),
                maxWidth: 'none', maxHeight: 'none', display: 'flex',
                top: `${fixed(`${position.top}px`)} !important`, right: `${fixed(`${position.right}px`)} !important`, left: 'auto !important', flexDirection: 'column', overflow: 'hidden',
              },
            },
          }}
        >
          {panel}
        </Popover>
      ) : (
        <Box
          sx={phone ? {
            ...phoneSx,
            // 上のバーと下のナビゲーションの間をすべて使う。
            width: '100%', height: `calc(${100 / fontScale}dvh - var(--node-bar-height, 0px) - var(--bottom-nav-height, 0px))`,
            display: 'flex', flexDirection: 'column', overflow: 'hidden', bgcolor: 'background.paper',
          } : {
            width: fixed(`min(${PANEL_WIDTH}px, 100vw - 24px)`),
            height: `max(360px, min(${PANEL_HEIGHT / fontScale}px, calc(${100 / fontScale}dvh - var(--node-bar-height, 0px) - var(--bottom-nav-height, 0px) - 32px)))`,
            mx: 'auto', my: 1.5, display: 'flex', flexDirection: 'column', overflow: 'hidden',
            bgcolor: 'background.paper', border: 1, borderColor: 'divider', borderRadius: '16px',
          }}
        >
          {panel}
        </Box>
      )}
      <ErrorSnackbar message={errorMessage} onClose={() => setErrorMessage('')} />
    </>
  );
}
