import { useEffect, useState } from 'react';
import { Alert, Box, Button, CircularProgress, Dialog, FormControlLabel, IconButton, List, ListItem, ListItemButton, ListItemText, Popover, Radio, Switch, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import RefreshIcon from '@mui/icons-material/Refresh';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutlined';
import { useTranslation } from 'react-i18next';
import TextField from './TextField';
import MobileBackBar from './MobileBackBar';
import { useBackClose } from '../hooks/useBackClose';
import { useAppStore } from '../store/appStore';
import { useChainSwitcher } from './useChainSwitcher';
import { diagnoseSymbolNodes, testNode } from '../lib/symbol/api';
import type { NodeDiagnosis } from '../lib/symbol/api';
import { fetchNodeDirectory } from '../lib/symbol/nodeDirectory';
import { recheckNodeStatus, useNodeStatus } from '../hooks/useNodeStatus';
import { getProfilePurpose } from '../lib/profilePurpose';
import { checkNemNode, diagnoseNemNodes, isHttpsUrl } from '../lib/nem/api';
import { nemNetworkOf } from '../lib/nem/network';
import { MijinReadFailure, detectNodeNetwork, normalizeNodeUrl } from '../lib/symbol/mijin';
import { isAllowedNodeUrl } from '../lib/nodePolicy';
import { CHAINS } from '../lib/chain';
import { NETWORKS } from '../lib/symbol/constants';

const boxSx = { border: 1, borderColor: 'divider', borderRadius: 2 } as const;
const host = (url: string) => url.replace(/^https?:\/\//, '');

type Candidate = { url: string; ok: boolean; detail: string };

interface Props {
  /** 渡さなければポップアップで出す。 */
  anchorEl?: HTMLElement;
  onClose: () => void;
  /** 設定パネルの中に出す（ポップアップにしない。見出しと「戻る」はパネル側が出す）。 */
  inline?: boolean;
  /** ノードを追加している間（この間は閉じない）を知らせる。 */
  onBusyChange?: (busy: boolean) => void;
}

// ノードの選択パネル：接続中のノード、ノードの追加と削除、ノードの一覧、自動切り替え。
// 上のバーの「接続ノード」では下に出し（anchorEl あり）、設定からはポップアップで出す（anchorEl なし）。
export default function NodeMenu({ anchorEl, onClose, inline = false, onBusyChange }: Props) {
  const { t } = useTranslation();
  const chain = useAppStore((s) => s.chain);
  const network = useAppStore((s) => s.network);
  const symbolPicked = useAppStore((s) => s.customNodes[s.network]);
  const symbolList = useAppStore((s) => s.symbolNodeLists?.[s.network]);
  const nemPicked = useAppStore((s) => s.nemCustomNodes[nemNetworkOf(s.network)]);
  const mijinParams = useAppStore((s) => s.mijinParams);
  const setCustomNode = useAppStore((s) => s.setCustomNode);
  const setNemNode = useAppStore((s) => s.setNemCustomNode);
  const addNode = useAppStore((s) => s.addSymbolNode);
  const adoptNode = useAppStore((s) => s.adoptNode);
  const removeNode = useAppStore((s) => s.removeSymbolNode);
  const autoSwitch = useAppStore((s) => s.autoSwitchNode);
  const setAutoSwitch = useAppStore((s) => s.setAutoSwitchNode);
  const setMijinParams = useAppStore((s) => s.setMijinParams);
  const savedMijin = useAppStore((s) => s.symbolNodeLists?.mijin);
  // 用途が決まったプロファイル（DAOなど）と、閲覧用などのプロファイルは、ネットワークを切り替えられない。
  const profileKey = useAppStore((s) => s.activeProfileKey);
  const { viewOnly } = useChainSwitcher();
  const locked = viewOnly || !!(profileKey && getProfilePurpose(profileKey)?.purpose);
  const node = useNodeStatus();
  const [reload, setReload] = useState(0);
  const [notice, setNotice] = useState('');
  const [explorer, setExplorer] = useState(mijinParams?.explorer ?? '');

  const [candidates, setCandidates] = useState<Candidate[] | null>(null);
  const [partial, setPartial] = useState(false);
  const [query, setQuery] = useState('');
  const [testing, setTesting] = useState('');
  const [tests, setTests] = useState<Record<string, NodeDiagnosis>>({});
  const [input, setInput] = useState('');
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setCandidates(null);
    setPartial(false);
    setError('');
    const fromProbe = async (): Promise<Candidate[]> => (await (chain === 'nem' ? diagnoseNemNodes() : diagnoseSymbolNodes()))
      .map((d) => ({ url: d.url, ok: d.ok, detail: d.ok ? d.detail : '' }))
      .sort((a, b) => Number(b.ok) - Number(a.ok));
    // Symbol は NodeWatch の全ノード。取れないときだけ、これまでの候補（少数）を調べて出す。
    const load = chain === 'symbol'
      ? fetchNodeDirectory(network)
        .then((list) => list.map((d) => ({ url: d.url, ok: d.healthy, detail: '' })))
        .catch(() => { if (!cancelled) setPartial(true); return fromProbe(); })
      : fromProbe();
    load
      .then((list) => { if (!cancelled) setCandidates(list); })
      .catch(() => { if (!cancelled) setCandidates([]); });
    return () => { cancelled = true; };
  }, [chain, network, reload]);

  // 登録したノードも、開いたときと確かめ直すときに調べる。
  useEffect(() => {
    let cancelled = false;
    setTests({});
    if (chain === 'symbol') {
      (symbolList ?? []).filter(isAllowedNodeUrl).forEach((url) => {
        void testNode(url, network).then((d) => { if (!cancelled) setTests((prev) => ({ ...prev, [url]: d })); });
      });
    }
    return () => { cancelled = true; };
  }, [chain, network, symbolList, reload]);

  const picked = chain === 'nem' ? nemPicked ?? '' : symbolPicked && isAllowedNodeUrl(symbolPicked) ? symbolPicked : '';
  const saved = chain === 'nem' ? [] : symbolList ?? [];
  // mijin には自動選択も公開ノードも無い。
  const isMijin = chain === 'symbol' && network === 'mijin';
  const nodes = Array.from(new Set([picked, ...saved, ...(isMijin ? [] : (candidates ?? []).map((d) => d.url))].filter((url) => url && isAllowedNodeUrl(url))));
  const shown = nodes.filter((url) => host(url).toLowerCase().includes(query.trim().toLowerCase()));
  const choices = isMijin || query.trim() ? shown : ['', ...shown];

  const apply = (url: string) => {
    if (chain === 'nem') setNemNode(nemNetworkOf(network), url);
    else setCustomNode(network, url);
  };
  // 一覧の情報は外の調査結果なので、選ぶ前にこの端末からつないで確かめる（NEM は一覧を作るときに確かめている）。
  const select = async (url: string) => {
    setError('');
    if (!url || chain === 'nem') { apply(url); return; }
    setTesting(url);
    const result = await testNode(url, network);
    setTesting('');
    setTests((prev) => ({ ...prev, [url]: result }));
    if (result.ok) apply(url);
    else setError(`${host(url)}: ${t('settings.snode_ng')}`);
  };

  const resultOf = (url: string) => tests[url] ?? candidates?.find((d) => d.url === url);
  const needsSetup = isMijin && !mijinParams;
  const saveExplorer = () => { if (mijinParams) setMijinParams({ ...mijinParams, explorer: explorer.trim().replace(/\/+$/, '') }); };

  // 追加: 応答とネットワークを確かめてから、そのノードを選ぶ。
  const add = async (raw: string) => {
    const url = normalizeNodeUrl(raw);
    if (!/^https?:\/\/[^\s/]+/i.test(url)) { setError(t('settings.node_invalid_url')); return; }
    if (chain === 'nem' && !isHttpsUrl(url)) { setError(t('settings.node_https_only')); return; }
    if (chain === 'symbol' && !isAllowedNodeUrl(url)) { setError(t('settings.node_http_local_only')); return; }
    setAdding(true);
    setError('');
    setNotice('');
    try {
      if (chain === 'nem') {
        if (!(await checkNemNode(url, network))) {
          setError(t('settings.node_check_failed', { chain: CHAINS.nem.name, network: NETWORKS[network].label }));
          return;
        }
        setNemNode(nemNetworkOf(network), url);
      } else {
        const detected = await detectNodeNetwork(url, mijinParams?.explorer ?? '');
        const sameChain = detected.network === network
          && (detected.network !== 'mijin' || (mijinParams !== null && detected.params.generationHash === mijinParams.generationHash && detected.params.networkByte === mijinParams.networkByte));
        if (sameChain) {
          addNode(network, url);
          setCustomNode(network, url);
        } else if (locked) {
          setError(t('settings.node_network_locked'));
          return;
        } else {
          adoptNode(detected, url);
          setNotice(t(`settings.node_switched_${detected.network}`));
        }
      }
      setInput('');
    } catch (e) {
      setError(t(`settings.mijin_err_${e instanceof MijinReadFailure ? e.code : 'unreachable'}`));
    } finally {
      setAdding(false);
    }
  };

  const dot = node.status === 'ok' ? 'success.main' : node.status === 'down' ? 'error.main' : 'text.disabled';

  const close = () => { if (!adding) onClose(); };
  useBackClose(true, close);
  useEffect(() => { onBusyChange?.(adding); }, [adding, onBusyChange]);
  const panel = (
    <>
      {!inline && <MobileBackBar onBack={close} />}
      <Box sx={{ p: 1.5, display: 'flex', flexDirection: 'column', gap: 1.25 }}>
        {!inline && <Typography variant="caption" sx={{ color: 'text.secondary', mb: -0.75 }}>{t('settings.node_select')}</Typography>}
        <Box sx={{ ...boxSx, display: 'flex', alignItems: 'center', gap: 1, pl: 1.5, pr: 0.5, py: 0.5 }}>
          <Box aria-hidden sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: dot, flexShrink: 0 }} />
          <Typography variant="body2" sx={{ flex: 1, minWidth: 0, fontFamily: 'monospace', wordBreak: 'break-all' }}>
            {node.url ? host(node.url) : t(node.status === 'down' ? 'settings.node_bar_down' : 'settings.node_bar_checking')}
          </Typography>
          <IconButton size="small" aria-label={t('settings.snode_test')} onClick={() => { recheckNodeStatus(); setReload((v) => v + 1); }}><RefreshIcon fontSize="small" /></IconButton>
        </Box>

        <Box component="form" onSubmit={(e) => { e.preventDefault(); void add(input); }} sx={{ display: 'flex', gap: 1 }}>
          <TextField
            fullWidth
            placeholder="https://my-node.example:3001"
            value={input}
            onChange={(e) => { setInput(e.target.value); setError(''); }}
            disabled={adding}
            slotProps={{ htmlInput: { autoComplete: 'off', autoCapitalize: 'none', spellCheck: false, 'aria-label': t('settings.snode_add_label') } }}
          />
          <Button type="submit" variant="contained" aria-label={t('settings.snode_add')} disabled={adding || input.trim() === ''} sx={{ minWidth: 48 }}>
            {adding ? <CircularProgress size={20} /> : <AddIcon />}
          </Button>
        </Box>
        {error && <Alert severity="error">{error}</Alert>}
        {notice && <Alert severity="success">{notice}</Alert>}
        {needsSetup && <Typography variant="caption" sx={{ color: 'text.secondary' }}>{t('settings.mijin_setup_required')}</Typography>}
        {isMijin && mijinParams && (
          <Box component="form" onSubmit={(e) => { e.preventDefault(); saveExplorer(); }} sx={{ display: 'flex', gap: 1, alignItems: 'flex-start' }}>
            <TextField fullWidth label={t('settings.mijin_explorer_label')} placeholder="https://" value={explorer} onChange={(e) => setExplorer(e.target.value)}
              slotProps={{ htmlInput: { autoComplete: 'off', autoCapitalize: 'none', spellCheck: false } }} />
            <Button type="submit" variant="outlined" disabled={explorer.trim().replace(/\/+$/, '') === mijinParams.explorer}>{t('settings.mijin_explorer_save')}</Button>
          </Box>
        )}

        {partial && <Alert severity="warning">{t('settings.snode_list_partial')}</Alert>}
        {nodes.length > 8 && (
          <TextField fullWidth placeholder={t('settings.snode_search', { count: nodes.length })} value={query} onChange={(e) => setQuery(e.target.value)}
            slotProps={{ htmlInput: { autoComplete: 'off', autoCapitalize: 'none', spellCheck: false, 'aria-label': t('settings.snode_search', { count: nodes.length }) } }} />
        )}

        <List dense disablePadding sx={{ ...boxSx, overflowY: 'auto', maxHeight: 'min(320px, 40vh)', flexShrink: 0 }}>
          {choices.map((url, i) => {
            const result = url ? resultOf(url) : undefined;
            const removable = chain === 'symbol' && saved.includes(url);
            return (
              <ListItem
                key={url || 'auto'}
                disablePadding
                divider={i < choices.length - 1}
                secondaryAction={removable && <IconButton size="small" edge="end" aria-label={t('settings.snode_delete')} onClick={() => removeNode(network, url)}><DeleteOutlineIcon fontSize="small" /></IconButton>}
              >
                <ListItemButton selected={url === picked} onClick={() => void select(url)} disabled={testing !== ''}>
                  {testing === url && url ? <CircularProgress size={18} sx={{ mr: 1.5 }} /> : <Radio size="small" edge="start" checked={url === picked} tabIndex={-1} disableRipple />}
                  <ListItemText
                    primary={url ? host(url) : t('settings.node_auto')}
                    secondary={result && (result.ok ? result.detail || undefined : t('settings.snode_ng'))}
                    slotProps={{ primary: { sx: { wordBreak: 'break-all', ...(url && { fontFamily: 'monospace' }), ...(result && !result.ok && { color: 'text.disabled' }) } }, secondary: { sx: { color: result?.ok ? 'success.main' : 'error.main' } } }}
                  />
                </ListItemButton>
              </ListItem>
            );
          })}
          {!isMijin && candidates === null && <Box component="li" sx={{ display: 'flex', justifyContent: 'center', py: 1 }}><CircularProgress size={18} /></Box>}
        </List>

        {/* mijin を使ったことがあれば、そのノードへ戻れるようにする。 */}
        {!isMijin && chain === 'symbol' && (savedMijin?.length ?? 0) > 0 && (
          <Box>
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>{t('settings.node_saved_mijin')}</Typography>
            {(savedMijin ?? []).filter(isAllowedNodeUrl).map((url) => (
              <Button key={url} size="small" fullWidth disabled={adding} onClick={() => void add(url)} sx={{ textTransform: 'none', wordBreak: 'break-all' }}>{host(url)}</Button>
            ))}
          </Box>
        )}

        {chain === 'symbol' && !needsSetup && (
          <Box>
            <FormControlLabel control={<Switch size="small" checked={autoSwitch} onChange={(e) => setAutoSwitch(e.target.checked)} />} label={<Typography variant="body2">{t('settings.snode_auto_switch')}</Typography>} />
            <Typography variant="caption" sx={{ display: 'block', color: 'text.secondary' }}>{t('settings.snode_auto_switch_hint')}</Typography>
          </Box>
        )}
      </Box>
    </>
  );

  if (inline) return panel;
  const width = 'min(380px, calc(100vw - 24px))';
  if (!anchorEl) return <Dialog open onClose={close} slotProps={{ paper: { sx: { width, m: 1.5 } } }}>{panel}</Dialog>;
  return (
    <Popover open anchorEl={anchorEl} onClose={close} anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }} slotProps={{ paper: { sx: { width } } }}>
      {panel}
    </Popover>
  );
}
