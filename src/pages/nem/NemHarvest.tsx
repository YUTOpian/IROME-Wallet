import { useLiveRefresh } from '../../hooks/useLiveRefresh';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Box, Button, CircularProgress, IconButton, MenuItem, Tab, Tabs, Tooltip, Typography } from '@mui/material';
import OptionSelect, { OptionItem } from '../../components/OptionSelect';
import RefreshIcon from '@mui/icons-material/Refresh';
import { useTranslation } from 'react-i18next';
import ErrorSnackbar from '../../components/ErrorSnackbar';
import MessageDialog from '../../components/MessageDialog';
import PasswordDialog from '../../components/PasswordDialog';
import { SymbolSendError } from '../../lib/symbol/api';
import { WalletsHelper } from '../../lib/storage';
import type { Wallet } from '../../lib/storage';
import { isHttpsUrl, nemExplorerAccountUrl } from '../../lib/nem/api';
import { nemAddressFromPublicKey } from '../../lib/nem/crypto';
import { NEM_CURRENCY_DIVISIBILITY, NEM_MIN_HARVEST_VESTED } from '../../lib/nem/constants';
import { formatAtomic } from '../../lib/symbol/amount';
import {
  cleanNemNodeUrl, deriveNemRemoteAccount, fetchNemHarvestState, fetchNemNodeSlots, fetchNemRemoteHarvestStatus,
  loadNemHarvestNode, nemHarvestNodeCandidates, saveNemHarvestNode, sendNemImportanceTransfer, startNemHarvesting,
  stopNemHarvesting,
} from '../../lib/nem/harvest';
import type { NemHarvestState, NemNodeSlots, NemRemoteHarvestStatus } from '../../lib/nem/harvest';
import { getNemNetworkConfig } from '../../lib/nem/network';
import { NEM_IMPORTANCE_TRANSFER_FEE } from '../../lib/nem/tx';
import { useAppStore } from '../../store/appStore';
import { nemXem } from './parts';
import NemHarvestBlocksPanel from './NemHarvestBlocksPanel';
import { StatGrid, StatTile } from '../harvest/StatTile';
import NemMultisigHarvest from './NemMultisigHarvest';
import { Field, FlatSectionsContext, FormRow, SectionCard, ValueBox } from '../multisig/parts';

type Action = 'activate' | 'deactivate' | 'start' | 'stop';
type NodeMode = 'list' | 'manual';
type MainTab = 'setup' | 'multisig' | 'stats';

const mono = { fontFamily: 'monospace', wordBreak: 'break-all' } as const;

// NEM 「ハーベスト」（委任ハーベスト）: 1. リモートアカウントを有効化（重要性転送）→ 2. ノードにハーベストを任せる。
// 公式 NEM Nano Wallet の「リモートアカウントの管理」と同じ流れ。
export default function NemHarvest() {
  const { t } = useTranslation();
  const network = useAppStore((s) => s.network);
  const netCfg = getNemNetworkConfig(network);

  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [state, setState] = useState<NemHarvestState | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const candidates = useMemo(() => nemHarvestNodeCandidates(), [network]);
  const [nodeMode, setNodeMode] = useState<NodeMode>('list');
  const [nodeSelect, setNodeSelect] = useState('');
  const [nodeManual, setNodeManual] = useState('');
  const [slots, setSlots] = useState<NemNodeSlots | null>(null);
  const [nodeStatus, setNodeStatus] = useState<NemRemoteHarvestStatus>('UNKNOWN');

  const [tab, setTab] = useState<MainTab>('setup');
  const [pending, setPending] = useState<Action | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [sendError, setSendError] = useState<{ kind: string; detail: string } | null>(null);
  const [done, setDone] = useState<Action | null>(null);

  const remoteAddress = wallet?.nemRemotePublicKey ? nemAddressFromPublicKey(wallet.nemRemotePublicKey, netCfg.networkByte) : '';
  const node = nodeMode === 'manual' ? cleanNemNodeUrl(nodeManual) : nodeSelect;
  const nodeValid = isHttpsUrl(node);

  const load = useCallback(async (silent?: unknown) => {
    const quiet = silent === true;
    if (!quiet) setLoading(true);
    if (!quiet) setFailed(false);
    try {
      const w = await WalletsHelper.getActive();
      setWallet(w);
      if (!w) return;
      setState(await fetchNemHarvestState(w.address));
    } catch {
      if (!quiet) setFailed(true);
    } finally {
      if (!quiet) setLoading(false);
    }
  }, []);

  // 画面を開いたまま、取引を受け取ったとき（LiveUpdates）に、静かに読み直す。
  useLiveRefresh(() => { if (!failed) void load(true); });

  useEffect(() => { void load(); }, [load, network]);

  // The node chosen last time on this wallet (or the first candidate).
  useEffect(() => {
    if (!wallet) return;
    const saved = loadNemHarvestNode(wallet.id);
    if (saved && !candidates.includes(saved)) {
      setNodeMode('manual');
      setNodeManual(saved);
    } else {
      setNodeMode('list');
      setNodeSelect(saved || candidates[0] || '');
    }
  }, [wallet, candidates]);

  // Slots and the remote account's harvesting state on the node.
  const loadNode = useCallback(async () => {
    setSlots(null);
    setNodeStatus('UNKNOWN');
    if (!nodeValid) return;
    const [s, st] = await Promise.all([
      fetchNemNodeSlots(node),
      remoteAddress ? fetchNemRemoteHarvestStatus(node, remoteAddress) : Promise.resolve('UNKNOWN' as NemRemoteHarvestStatus),
    ]);
    setSlots(s);
    setNodeStatus(st);
  }, [node, nodeValid, remoteAddress]);

  useEffect(() => {
    const timer = setTimeout(() => { void loadNode(); }, 400);
    return () => clearTimeout(timer);
  }, [loadNode]);

  const remoteStatus = state?.remoteStatus ?? 'UNKNOWN';
  const vestedShort = state !== null && state.vestedBalance < NEM_MIN_HARVEST_VESTED;
  const slotsFull = slots !== null && slots.used >= slots.max && nodeStatus !== 'UNLOCKED';
  const canActivate = remoteStatus === 'INACTIVE' && !vestedShort;
  const canDeactivate = remoteStatus === 'ACTIVE' && nodeStatus !== 'UNLOCKED';
  const canStart = remoteStatus === 'ACTIVE' && nodeValid && nodeStatus !== 'UNLOCKED' && !slotsFull;
  const canStop = remoteStatus === 'ACTIVE' && nodeValid && nodeStatus === 'UNLOCKED';

  const ask = (action: Action) => { setConfirmed(false); setPending(action); };

  const onPassed = async (password: string) => {
    const action = pending;
    setConfirmed(false);
    if (!action) return;
    setBusy(true);
    try {
      const w = await WalletsHelper.getActive();
      if (!w) return;
      const privateKey = await WalletsHelper.decryptKey(w.id, password);
      if (privateKey == null) {
        setErrorMessage(t('wallet.invalid_key'));
        return;
      }
      const remote = deriveNemRemoteAccount(privateKey, netCfg.networkByte);
      if (action === 'activate' || action === 'deactivate') {
        await sendNemImportanceTransfer({ privateKey, publicKey: w.publicKey, remotePublicKey: remote.publicKey, activate: action === 'activate' });
        if (action === 'activate') await WalletsHelper.updateAccount(w.id, { nemRemotePublicKey: remote.publicKey });
      } else {
        if (action === 'start') {
          await startNemHarvesting(node, remote.privateKey);
          saveNemHarvestNode(w.id, node);
        } else {
          await stopNemHarvesting(node, remote.privateKey);
        }
        if (!w.nemRemotePublicKey) await WalletsHelper.updateAccount(w.id, { nemRemotePublicKey: remote.publicKey });
      }
      setDone(action);
      await load();
      await loadNode();
    } catch (error) {
      const code = error instanceof SymbolSendError ? error.code.toUpperCase() : '';
      const detail = error instanceof Error ? error.message : String(error);
      let kind = 'unknown';
      if (code.includes('INSUFFICIENT_BALANCE')) kind = 'insufficient_balance';
      else if (code.includes('DEADLINE') || code.includes('TIMESTAMP')) kind = 'deadline';
      else if (code.includes('WRONG_NETWORK')) kind = 'wrong_network';
      else if (code === 'NODE_UNREACHABLE' || code === 'TIMEOUT' || code === 'NODE_NOT_HTTPS') kind = 'node';
      setSendError({ kind, detail });
    } finally {
      setBusy(false);
      setPending(null);
    }
  };

  const confirmTexts = pending ? (t(`nemharvest.confirm_${pending}_message`, { returnObjects: true }) as string[]) : [];
  const errorTitle = sendError ? t(`nemharvest.error_${sendError.kind}_title`) : '';
  const errorTexts = sendError ? (t(`nemharvest.error_${sendError.kind}_message`, { returnObjects: true, detail: sendError.detail }) as string[]) : [];

  // The status light: running / ready (green), waiting for the network (amber), not set up (red), unknown (grey).
  const running = nodeStatus === 'UNLOCKED';
  const stateColor = running || remoteStatus === 'ACTIVE' ? 'success.main'
    : remoteStatus === 'ACTIVATING' || remoteStatus === 'DEACTIVATING' ? 'warning.main'
      : remoteStatus === 'INACTIVE' ? 'error.main' : 'text.disabled';
  const remoteLabel: Record<string, string> = {
    INACTIVE: t('nemharvest.remote_inactive'),
    ACTIVATING: t('nemharvest.remote_activating'),
    ACTIVE: t('nemharvest.remote_active'),
    DEACTIVATING: t('nemharvest.remote_deactivating'),
    REMOTE: t('nemharvest.remote_remote'),
    UNKNOWN: t('nemharvest.unknown'),
  };
  const stateText = running ? t('nemharvest.node_running') : (remoteLabel[remoteStatus] ?? remoteLabel.UNKNOWN);

  if (loading && !state) {
    return <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}><CircularProgress color="primary" /></Box>;
  }

  if (!wallet) {
    return <Box sx={{ px: 3, py: 4 }}><Typography>{t('nemharvest.no_wallet')}</Typography></Box>;
  }

  const startButtonRow = (
    <Box sx={{ display: 'flex', flexDirection: { xs: 'column', md: 'row' }, justifyContent: 'flex-end', gap: 1, mt: 1.5 }}>
      <Button variant="outlined" color="primary" size="large" disabled={!canStop || busy} onClick={() => ask('stop')} sx={{ py: 1.25, px: { md: 4 } }}>{t('nemharvest.stop_button')}</Button>
      <Button variant="contained" color="primary" size="large" disabled={!canStart || busy} onClick={() => ask('start')} sx={{ py: 1.25, px: { md: 4 } }}>{t('nemharvest.start_button')}</Button>
    </Box>
  );

  const mainCard = (
    <SectionCard sx={{ px: { xs: 2, md: 3 }, pt: 0 }}>
      {/* タブの右に「ハーベストの状態」と「XEM残高」を出す（狭い画面では、タブの下に回り込む。Symbolのハーベストと同じ）。 */}
      <Box sx={{ display: 'flex', flexWrap: { xs: 'wrap', md: 'nowrap' }, alignItems: 'center', justifyContent: 'space-between', columnGap: 3, borderBottom: 1, borderColor: 'divider', mb: 2 }}>
        <Tabs value={tab} onChange={(_, v: MainTab) => setTab(v)} variant="scrollable" scrollButtons="auto" sx={{ minWidth: 0, flex: '1 1 auto', maxWidth: '100%' }}>
          <Tab value="setup" label={t('nemharvest.tab_setup')} />
          <Tab value="multisig" label={t('nemharvest.tab_multisig')} />
          <Tab value="stats" label={t('nemharvest.status_title')} />
        </Tabs>
        <Box sx={{ display: 'flex', alignItems: 'center', columnGap: { xs: 3, md: 4 }, py: 0.5, flexShrink: 0 }}>
          <Box>
            <Typography variant="caption" sx={{ display: 'block', color: 'text.secondary', lineHeight: 1.4 }}>{t('nemharvest.status_title')}</Typography>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
              <Tooltip title={t('nemharvest.reload')}>
                <span>
                  <IconButton color="primary" size="small" onClick={() => { void load(); void loadNode(); }} disabled={loading} aria-label={t('nemharvest.reload')}><RefreshIcon fontSize="small" /></IconButton>
                </span>
              </Tooltip>
              <Box component="span" sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: stateColor, flexShrink: 0 }} />
              <Typography sx={{ color: 'primary.main' }}>{stateText}</Typography>
            </Box>
          </Box>
          <Box sx={{ textAlign: 'right' }}>
            <Typography variant="caption" sx={{ display: 'block', color: 'text.secondary', lineHeight: 1.4 }}>{t('nemharvest.balance')}</Typography>
            <Typography sx={{ color: 'primary.main', fontSize: '1.25rem', lineHeight: 1.3, fontVariantNumeric: 'tabular-nums', wordBreak: 'break-all' }}>{state ? formatAtomic(state.balance, NEM_CURRENCY_DIVISIBILITY) : '–'}</Typography>
          </Box>
        </Box>
      </Box>

      {tab === 'multisig' ? (
        <NemMultisigHarvest embedded />
      ) : tab === 'stats' ? (
        <NemHarvestBlocksPanel
          address={wallet.address}
          harvestedBlocks={state?.harvestedBlocks ?? null}
          statusTiles={(
            <StatGrid>
              <Box sx={{ gridColumn: '1 / -1' }}>
                <StatTile label={t('nemharvest.account')}><Box component="span" sx={{ ...mono, fontSize: '0.95rem' }}>{wallet.address}</Box></StatTile>
              </Box>
              {state && <StatTile label={t('nemharvest.balance')}>{nemXem(state.balance)}</StatTile>}
              {state && <StatTile label={t('nemharvest.vested')}>{nemXem(state.vestedBalance)}</StatTile>}
              {state && <StatTile label={t('nemharvest.min_vested')}>{nemXem(NEM_MIN_HARVEST_VESTED)}</StatTile>}
              <StatTile label={t('nemharvest.remote_status')}>{remoteLabel[remoteStatus] ?? remoteLabel.UNKNOWN}</StatTile>
              <StatTile label={t('nemharvest.node_status')}>{running ? t('nemharvest.node_running') : nodeStatus === 'LOCKED' ? t('nemharvest.node_stopped') : t('nemharvest.unknown')}</StatTile>
              <Box sx={{ gridColumn: '1 / -1' }}>
                <StatTile label={t('nemharvest.remote_address')}>
                  <Box component="span" sx={remoteAddress ? { ...mono, fontSize: '0.95rem' } : { fontSize: '0.95rem' }}>{remoteAddress || t('nemharvest.remote_address_unknown')}</Box>
                </StatTile>
              </Box>
            </StatGrid>
          )}
          footerExtra={<Button href={nemExplorerAccountUrl(wallet.address)} target="_blank" rel="noopener">{t('nemharvest.view_account')}</Button>}
        />
      ) : (
        <FlatSectionsContext.Provider value>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))' }, columnGap: 4, rowGap: 3, alignItems: 'start' }}>
            <Box sx={{ minWidth: 0 }}>
              <Typography sx={{ fontWeight: 'bold', fontSize: '1.05rem', mb: 1.5 }}>{t('nemharvest.step1_title')}</Typography>
        <>
          {vestedShort && <Alert severity="warning" sx={{ mb: 2 }}>{t('nemharvest.vested_short', { amount: nemXem(NEM_MIN_HARVEST_VESTED) })}</Alert>}
          <Typography variant="body2" sx={{ lineHeight: 1.9, mb: 2 }}>{t('nemharvest.step1_about')}</Typography>
          <FormRow labelWidth={236} label={t('nemharvest.account')}><ValueBox>{wallet.address}</ValueBox></FormRow>
          <FormRow labelWidth={236} label={t('nemharvest.remote_address')}>
            <ValueBox>{remoteAddress || t('nemharvest.remote_address_unknown')}</ValueBox>
          </FormRow>
          <FormRow labelWidth={236} label={t('nemharvest.fee')}>
            <Typography>{nemXem(NEM_IMPORTANCE_TRANSFER_FEE)}</Typography>
          </FormRow>
          {remoteStatus === 'ACTIVATING' || remoteStatus === 'DEACTIVATING' ? (
            <Alert severity="info" sx={{ mt: 1 }}>{t('nemharvest.waiting_note')}</Alert>
          ) : remoteStatus === 'ACTIVE' ? (
            <>
              {running && <Alert severity="info" sx={{ mt: 1 }}>{t('nemharvest.deactivate_note')}</Alert>}
              <Box sx={{ display: 'flex', justifyContent: { xs: 'stretch', md: 'flex-end' }, mt: 1.5 }}>
                <Button variant="outlined" color="primary" size="large" fullWidth disabled={!canDeactivate || busy} onClick={() => ask('deactivate')} sx={{ py: 1.25, width: { md: 'auto' }, px: { md: 4 } }}>
                  {t('nemharvest.deactivate_button')}
                </Button>
              </Box>
            </>
          ) : (
            <Box sx={{ display: 'flex', justifyContent: { xs: 'stretch', md: 'flex-end' }, mt: 1.5 }}>
              <Button variant="contained" color="primary" size="large" fullWidth disabled={!canActivate || busy} onClick={() => ask('activate')} sx={{ py: 1.25, width: { md: 'auto' }, px: { md: 4 } }}>
                {t('nemharvest.activate_button')}
              </Button>
            </Box>
          )}
        </>
            </Box>
            <Box sx={{ minWidth: 0, borderLeft: { md: 1 }, borderTop: { xs: 1, md: 0 }, borderColor: 'divider', pl: { md: 4 }, pt: { xs: 3, md: 0 } }}>
              <Typography sx={{ fontWeight: 'bold', fontSize: '1.05rem', mb: 1.5 }}>{t('nemharvest.step2_title')}</Typography>
        <>
          <Typography variant="body2" sx={{ lineHeight: 1.9, mb: 2 }}>{t('nemharvest.step2_about')}</Typography>
          {remoteStatus !== 'ACTIVE' && <Alert severity="info" sx={{ mb: 2 }}>{t('nemharvest.need_active')}</Alert>}

          <FormRow labelWidth={236} label={t('nemharvest.node_label')}>
            <OptionSelect exclusive fullWidth size="small" color="primary" value={nodeMode} onChange={(_, v: NodeMode | null) => { if (v) setNodeMode(v); }}>
              <OptionItem value="list">{t('nemharvest.node_from_list')}</OptionItem>
              <OptionItem value="manual">{t('nemharvest.node_manual')}</OptionItem>
            </OptionSelect>
          </FormRow>
          <FormRow labelWidth={236} label={nodeMode === 'list' ? t('nemharvest.node_select') : t('nemharvest.node_url_label')} top>
            {nodeMode === 'list' ? (
              candidates.length === 0 ? (
                <Alert severity="warning">{t('nemharvest.no_nodes')}</Alert>
              ) : (
                <Field select ariaLabel={t('nemharvest.node_select')} value={candidates.includes(nodeSelect) ? nodeSelect : ''} onChange={(e) => setNodeSelect(e.target.value)} helperText={t('nemharvest.node_hint')}>
                  {candidates.map((c) => <MenuItem key={c} value={c} sx={mono}>{c}</MenuItem>)}
                </Field>
              )
            ) : (
              <Field
                ariaLabel={t('nemharvest.node_url_label')}
                value={nodeManual}
                onChange={(e) => setNodeManual(e.target.value)}
                error={nodeManual !== '' && !nodeValid}
                helperText={nodeManual !== '' && !nodeValid ? t('nemharvest.node_url_invalid') : t('nemharvest.node_url_hint')}
                htmlInput={{ inputMode: 'url', autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false }}
              />
            )}
          </FormRow>
          {slots && (
            <FormRow labelWidth={236} label={t('nemharvest.node_status')}>
              <Typography sx={{ color: slotsFull ? 'warning.main' : 'text.primary' }}>
                {slotsFull ? t('nemharvest.slots_full') : t('nemharvest.slots', { free: Math.max(slots.max - slots.used, 0), max: slots.max })}
              </Typography>
            </FormRow>
          )}
          {startButtonRow}
          {busy && <Typography variant="body2" sx={{ mt: 1.5, textAlign: 'center' }}>{t('nemharvest.working')}</Typography>}
        </>
            </Box>
          </Box>
        </FlatSectionsContext.Provider>
      )}
    </SectionCard>
  );

  return (
    <Box sx={{ minHeight: '100vh', pb: 4 }}>
      <Box sx={{ width: '100%', px: { xs: 2, md: 4 }, py: 2, boxSizing: 'border-box', textAlign: 'left' }}>
        {failed && (
          <Alert severity="warning" sx={{ mb: 2 }} action={<Button color="inherit" size="small" onClick={() => void load()}>{t('nemharvest.retry')}</Button>}>
            {t('nemharvest.load_failed')}
          </Alert>
        )}

        {mainCard}
      </Box>

      <MessageDialog
        open={pending !== null && !confirmed}
        title={pending ? t(`nemharvest.confirm_${pending}_title`) : ''}
        texts={confirmTexts}
        selectable
        onClose={() => setConfirmed(true)}
        onCancel={() => setPending(null)}
      />
      <PasswordDialog open={pending !== null && confirmed} mode="check" popup onClose={() => { setConfirmed(false); setPending(null); }} onPass={onPassed} />
      <MessageDialog
        open={done !== null}
        title={done ? t(`nemharvest.done_${done}_title`) : ''}
        texts={done ? (t(`nemharvest.done_${done}_message`, { returnObjects: true }) as string[]) : []}
        onClose={() => setDone(null)}
      />
      <MessageDialog open={sendError != null} title={errorTitle} texts={errorTexts} variant="error" onClose={() => setSendError(null)} />
      <ErrorSnackbar message={errorMessage} onClose={() => setErrorMessage('')} />
    </Box>
  );
}
