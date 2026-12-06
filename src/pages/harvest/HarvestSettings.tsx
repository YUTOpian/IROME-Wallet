import { useLiveRefresh } from '../../hooks/useLiveRefresh';
import { useCosignAccounts } from '../../hooks/useCosignAccounts';
import CosignAccountPicker from '../../components/CosignAccountPicker';
import { prettyAddress } from '../../lib/symbol/crypto';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Box, Button, CircularProgress, IconButton, MenuItem, Tab, Tabs, Tooltip, Typography } from '@mui/material';
import OptionSelect, { OptionItem } from '../../components/OptionSelect';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import RefreshIcon from '@mui/icons-material/Refresh';
import { useTranslation } from 'react-i18next';
import ErrorSnackbar from '../../components/ErrorSnackbar';
import MessageDialog from '../../components/MessageDialog';
import PasswordDialog from '../../components/PasswordDialog';
import { WalletsHelper } from '../../lib/storage';
import { SssError, sssErrorKey } from '../../lib/sss';
import { LedgerError } from '../../lib/ledger/framing';
import { ensureLedgerConnected, ledgerErrorKey, preferredLedgerLink } from '../../lib/ledger/session';
import type { KeylessSigner } from '../../lib/symbol/sssSign';
import {
  SymbolSendError, explorerAccountUrl, fetchConnectedHarvestNode, fetchHarvestNodeCandidates,
  changeHarvestKeys, changeVotingKeys, checkHarvestNode, fetchBalances, fetchHarvestNodeByUrl, fetchHarvestStatus, normalizeNodeUrl, quoteHarvestFees, resendHarvestDelegation, startHarvesting, stopHarvesting,
} from '../../lib/symbol/api';
import type { HarvestLink } from '../../lib/symbol/tx';
import type { AggregateQuote } from '../../lib/symbol/aggregateApi';
import { getDefaultFeeSpeed } from '../../lib/symbol/feeSpeed';
import { getNetworkConfig } from '../../lib/symbol/network';
import {
  changeHarvestKeysForMultisig, changeVotingKeysForMultisig, cosignatureBytes, harvestLinkItems, probeLinks, quoteMultisigLinks,
  startHarvestingForMultisig, stopHarvestingForMultisig,
} from '../../lib/symbol/harvestMultisig';
import type { CosignerWallet } from '../../lib/symbol/harvestMultisig';
import { unlinksStillMatch } from '../../lib/symbol/votingKeys';
import type { VotingLink } from '../../lib/symbol/votingKeys';
import type { FeeSpeed, HarvestNode, HarvestNodeCheck, HarvestStatus } from '../../lib/symbol/api';
import { formatAtomic } from '../../lib/symbol/amount';
import { hasBlocking, planAccountChecks, planNodeChecks } from '../../lib/symbol/harvestEligibility';
import { CURRENCY_DIVISIBILITY, CURRENCY_SYMBOL } from '../../lib/symbol/constants';
import { useAppStore } from '../../store/appStore';
import { Field, FlatSectionsContext, FormRow, SectionCard, ValueBox } from '../multisig/parts';
import EligibilityList from './EligibilityList';
import HarvestBlocksPanel from './HarvestBlocksPanel';
import { StatGrid, StatTile } from './StatTile';
import KeyLinkPanel from './KeyLinkPanel';
import ResendDelegationPanel from './ResendDelegationPanel';
import type { ResendRequest } from './ResendDelegationPanel';
import type { KeyChangeRequest } from './KeyLinkPanel';
import type { VotingChangeRequest } from './VotingKeyPanel';

type Action = 'start' | 'stop' | 'keys' | 'voting' | 'resend' | 'reveal';
type NodeMode = 'list' | 'url' | 'manual';
type MainTab = 'delegated' | 'multisig' | 'keylink' | 'stats';

// Maps the node's transaction-status codes (and local failures) to a message key + detail.
function classifyError(error: unknown): { kind: string; detail: string } {
  const code = error instanceof SymbolSendError ? error.code : '';
  const detail = error instanceof Error ? error.message : String(error);
  if (code === 'Failure_Core_Insufficient_Balance') return { kind: 'insufficient_balance', detail };
  if (code === 'Failure_Core_Future_Deadline' || code === 'Failure_Core_Past_Deadline') return { kind: 'deadline', detail };
  if (code === 'Failure_Core_Wrong_Network') return { kind: 'wrong_network', detail };
  if (code === 'Failure_Link_Already_Linked') return { kind: 'already_linked', detail };
  if (code === 'Failure_Multisig_Operation_Prohibited_By_Account') return { kind: 'prohibited', detail: code };
  if (code === 'delegation_keys_mismatch' || code === 'not_linked') return { kind: 'resend_keys', detail };
  return { kind: 'unknown', detail: code && code !== detail ? `${code}: ${detail}` : detail };
}

const shortKey = (key: string) => `${key.slice(0, 8)}…${key.slice(-8)}`;

// 「ハーベスト」: delegated (remote) harvesting settings. Shows whether the active wallet's account
// is linked to a harvesting node and lets it start or stop harvesting.
export default function HarvestSettings() {
  const { t } = useTranslation();
  const network = useAppStore((s) => s.network);
  // The account harvesting is set up for: this wallet's own account, or a multisig account it cosigns for. A multisig account cannot
  // send a transaction by itself (Failure_Multisig_Operation_Prohibited_By_Account), so its links go inside an aggregate this wallet signs.
  const accounts = useCosignAccounts();
  const { accountAddr, signer: msSigner } = accounts;
  // This wallet's own account is a multisig account: nothing can be sent from it (the picker explains).
  const cannotSendAlone = accounts.blocked;
  // For a multisig account the cosigner (this wallet) pays the fees: what it holds, and the fee / hash lock of the links.
  const [payerBalance, setPayerBalance] = useState<bigint | null>(null);
  const [msQuote, setMsQuote] = useState<AggregateQuote | null>(null);

  const [address, setAddress] = useState('');
  // SSS Extension / Ledger のアカウントは秘密鍵が端末に無い: パスワードの代わりに、拡張 / デバイスで署名する。
  const [keyless, setKeyless] = useState<KeylessSigner | null>(null);
  const [publicKey, setPublicKey] = useState('');
  const [status, setStatus] = useState<HarvestStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  // node choice
  const [connected, setConnected] = useState<HarvestNode | null>(null);
  const [candidates, setCandidates] = useState<HarvestNode[]>([]);
  const [nodesLoading, setNodesLoading] = useState(false);
  const [nodeMode, setNodeMode] = useState<NodeMode>('list');
  const [selectedKey, setSelectedKey] = useState('');
  const [manualKey, setManualKey] = useState('');
  const [urlText, setUrlText] = useState('');
  // The node found at the typed URL: its public key is read from /node/info.
  const [urlNode, setUrlNode] = useState<HarvestNode | 'loading' | { error: string } | null>(null);
  // What was found out about the chosen node (null: nothing chosen / not checkable yet).
  const [nodeCheck, setNodeCheck] = useState<HarvestNodeCheck | 'loading' | null>(null);

  // tabs: 「デリゲートハーベスティング」 / 「キーリンク」 / 「ハーベスト統計」
  const [tab, setTab] = useState<MainTab>('delegated');

  // costs
  const [startFee, setStartFee] = useState<bigint | null>(null);
  const [stopFee, setStopFee] = useState<bigint | null>(null);

  // action
  const [action, setAction] = useState<Action | null>(null);
  // キーリンク: the links (and unlinks) of the individual keys waiting for the confirmation / password.
  const [keyChange, setKeyChange] = useState<HarvestLink[] | null>(null);
  const [keyFeeSpeed, setKeyFeeSpeed] = useState<FeeSpeed>(() => useAppStore.getState().defaultFeeSpeed);
  // 投票鍵: the voting key links (and unlinks) waiting for the confirmation / password.
  const [votingChange, setVotingChange] = useState<VotingLink[] | null>(null);
  // 委任リクエストの再送: the typed keys (or "use the kept ones") waiting for the confirmation / password (held only until sent).
  const [resendKeys, setResendKeys] = useState<ResendRequest | null>(null);
  // This wallet kept the remote / VRF private keys of the start (encrypted); and the keys while they are shown to be written down.
  const [hasStoredKeys, setHasStoredKeys] = useState(false);
  const [revealed, setRevealed] = useState<{ remotePrivateKey: string; vrfPrivateKey: string; multisig?: 'bonded' | 'sent' } | null>(null);
  const [resendNonce, setResendNonce] = useState(0);
  const [showConfirm, setShowConfirm] = useState(false);
  const [showPasswordDialog, setShowPasswordDialog] = useState(false);
  const [working, setWorking] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [sendError, setSendError] = useState<{ kind: string; detail: string } | null>(null);
  const [done, setDone] = useState<{ action: Action; bonded?: boolean } | null>(null);
  // 開始したマルチシグアカウントのリモート／VRF秘密鍵（この端末には保存しない）: 完了の案内のあとで見せる。
  const [pendingReveal, setPendingReveal] = useState<{ remotePrivateKey: string; vrfPrivateKey: string; bonded: boolean } | null>(null);

  const load = useCallback(async (silent?: unknown) => {
    const quiet = silent === true;
    if (!quiet) setLoading(true);
    if (!quiet) setFailed(false);
    try {
      const wallet = await WalletsHelper.getActive();
      if (!wallet) {
        setStatus(null);
        return;
      }
      const target = accountAddr || wallet.address;
      setAddress(target);
      setPublicKey(accountAddr ? (msSigner?.publicKey ?? '') : wallet.publicKey);
      setKeyless(wallet.sss ? { kind: 'sss' } : wallet.ledger && wallet.accountIndex !== null ? { kind: 'ledger', index: wallet.accountIndex } : null);
      // The kept remote / VRF keys belong to this wallet's own account, not to a multisig account.
      setHasStoredKeys(!accountAddr && wallet.encryptedHarvestKeys !== '');
      setStatus(await fetchHarvestStatus(target));
    } catch (e) {
      console.error('Failed to load harvest status', e);
      if (!quiet) setFailed(true);
    } finally {
      if (!quiet) setLoading(false);
    }
  }, [accountAddr, msSigner]);

  // 画面を開いたまま、取引を受け取ったとき（LiveUpdates）に、静かに読み直す。
  useLiveRefresh(() => { if (!failed) void load(true); });

  // Reload when the network changes (the links belong to one network).
  useEffect(() => {
    if (accounts.ready) load();
  }, [load, network, accounts.ready]);

  // Look the typed URL up (after a short pause) to get the node's public key.
  const urlValid = normalizeNodeUrl(urlText) !== null;
  useEffect(() => {
    if (nodeMode !== 'url') return undefined;
    setUrlNode(null);
    if (!urlValid) return undefined;
    let cancelled = false;
    setUrlNode('loading');
    const timer = setTimeout(() => {
      fetchHarvestNodeByUrl(urlText)
        .then((node) => { if (!cancelled) setUrlNode(node); })
        .catch((e) => { if (!cancelled) setUrlNode({ error: e instanceof Error ? e.message : 'unreachable' }); });
    }, 600);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [urlText, urlValid, nodeMode, network]);

  // Nodes to choose from; only needed while harvesting is off.
  const needsNode = status !== null && !status.linked && !status.partial;
  useEffect(() => {
    if (!needsNode) return;
    let cancelled = false;
    setNodesLoading(true);
    (async () => {
      const [current, list] = await Promise.all([fetchConnectedHarvestNode(), fetchHarvestNodeCandidates()]);
      if (cancelled) return;
      setConnected(current);
      setCandidates(list);
      setSelectedKey((prev) => prev || current?.publicKey || list[0]?.publicKey || '');
      if (!current && list.length === 0) setNodeMode('manual');
      setNodesLoading(false);
    })();
    return () => { cancelled = true; };
  }, [needsNode, network]);

  // Transaction fees (shown before signing).
  useEffect(() => {
    let cancelled = false;
    setStartFee(null);
    setStopFee(null);
    setMsQuote(null);
    (async () => {
      try {
        if (msSigner) {
          // A multisig account: the fee of the aggregate (room for the cosignatures) and, when others must sign, the hash lock fee are paid by this wallet.
          const w = await WalletsHelper.getActive();
          if (!w) return;
          const [quote, delegation] = await Promise.all([quoteMultisigLinks(w, msSigner, 3), quoteHarvestFees(0, true)]);
          if (cancelled) return;
          const speed = getDefaultFeeSpeed();
          const links = quote.fees[speed].fee + quote.lockFees[speed];
          setMsQuote(quote);
          // The request to the node is sent right away only when no other cosigner has to sign first.
          setStartFee(quote.bonded ? links : links + (delegation.delegation?.fee ?? 0n));
          setStopFee(links);
          return;
        }
        const [start, stop] = await Promise.all([quoteHarvestFees(3, true), quoteHarvestFees(3, false)]);
        if (cancelled) return;
        setStartFee(start.links.fee + (start.delegation?.fee ?? 0n));
        setStopFee(stop.links.fee);
      } catch { /* shown as unavailable */ }
    })();
    return () => { cancelled = true; };
  }, [network, msSigner]);

  // A multisig account: what the paying wallet holds (the links' fees and the hash lock come from it, not from the multisig account).
  useEffect(() => {
    setPayerBalance(null);
    if (!msSigner) return undefined;
    let cancelled = false;
    (async () => {
      const w = await WalletsHelper.getActive();
      if (!w) return;
      const balances = await fetchBalances(w.address).catch(() => null);
      const xymBalance = balances?.find((b) => b.id === getNetworkConfig(network).currencyMosaicId);
      if (!cancelled && balances) setPayerBalance(xymBalance?.amount ?? 0n);
    })();
    return () => { cancelled = true; };
  }, [msSigner, network, status]);

  // The list shown in the picker: the node we are connected to first, then the others.
  const options = useMemo(() => {
    const rest = candidates.filter((c) => c.publicKey !== connected?.publicKey);
    return connected ? [connected, ...rest] : rest;
  }, [candidates, connected]);

  const manualValid = /^[0-9a-fA-F]{64}$/.test(manualKey.trim());
  const urlKey = urlNode !== null && typeof urlNode === 'object' && 'publicKey' in urlNode ? urlNode.publicKey : '';
  const nodeKey = nodeMode === 'manual' ? (manualValid ? manualKey.trim().toUpperCase() : '') : nodeMode === 'url' ? urlKey : selectedKey;
  // The node object behind the choice (a node picked from the list or found by URL has a REST address to ask; a typed key has none).
  const chosenNode = useMemo<HarvestNode | null>(() => {
    if (nodeKey === '') return null;
    if (nodeMode === 'url') return urlNode !== null && typeof urlNode === 'object' && 'publicKey' in urlNode ? urlNode : null;
    if (nodeMode === 'list') return options.find((n) => n.publicKey === selectedKey) ?? null;
    return null;
  }, [nodeKey, nodeMode, urlNode, options, selectedKey]);
  useEffect(() => {
    if (nodeKey === '') { setNodeCheck(null); return undefined; }
    let cancelled = false;
    setNodeCheck('loading');
    checkHarvestNode(chosenNode, nodeKey)
      .then((c) => { if (!cancelled) setNodeCheck(c); })
      .catch(() => { if (!cancelled) setNodeCheck(null); });
    return () => { cancelled = true; };
  }, [chosenNode, nodeKey, network]);
  const xym = (amount: bigint) => `${formatAtomic(amount, CURRENCY_DIVISIBILITY)} ${CURRENCY_SYMBOL}`;
  const balanceShort = status !== null && status.xymBalance < status.minBalance;
  // Starting needs the minimum balance AND enough XYM left to pay the start fee (the quote may be unavailable: then the minimum alone is checked).
  // (For a multisig account the fees come from the paying wallet, so only the minimum is asked of the account itself.)
  const startRequired = status !== null ? status.minBalance + (msSigner ? 0n : (startFee ?? 0n)) : 0n;
  const payerStartNeeds = (startFee ?? 0n) + (msQuote?.lockAmount ?? 0n);
  const payerStartShort = msSigner !== undefined && payerBalance !== null && startFee !== null && payerBalance < payerStartNeeds;
  const startShort = status !== null && (status.xymBalance < startRequired || payerStartShort);
  // The fee checks of the panels compare the status' balance with the fee: for a multisig account that is the paying wallet's balance.
  const hashLockReserve = msQuote?.bonded ? msQuote.lockAmount : 0n;
  const panelStatus: HarvestStatus | null = status !== null && msSigner && payerBalance !== null
    ? { ...status, xymBalance: payerBalance > hashLockReserve ? payerBalance - hashLockReserve : 0n }
    : status;
  // Room in the fee for the cosignatures of the other cosigners (a multisig account only).
  const extraFeeBytes = msSigner ? cosignatureBytes(harvestLinkItems(msSigner, probeLinks(1))) : 0;
  // 開始前の資格チェック: the account (balance range, importance) and the chosen node.
  const accountChecks = status === null ? [] : planAccountChecks({ balance: status.xymBalance, min: status.minBalance, max: status.maxBalance, importance: status.importance });
  const nodeChecks = nodeCheck === null || nodeCheck === 'loading' ? [] : planNodeChecks(nodeCheck);
  const checkBlocked = hasBlocking(accountChecks) || hasBlocking(nodeChecks);

  // --- start / stop ---------------------------------------------------------------------------
  const ask = (next: Action) => {
    setAction(next);
    setShowConfirm(true);
  };
  const askKeys = (request: KeyChangeRequest) => {
    setKeyChange(request.links);
    setKeyFeeSpeed(request.feeSpeed);
    ask('keys');
  };
  const askVoting = (request: VotingChangeRequest) => {
    setVotingChange(request.links);
    ask('voting');
  };
  const askResend = (request: ResendRequest) => {
    setResendKeys(request);
    ask('resend');
  };
  // Showing the kept keys needs only the password (no confirmation of a transaction).
  const askReveal = () => {
    setAction('reveal');
    setShowPasswordDialog(true);
  };

  // 確認のあと: パスワードのアカウントはパスワードを聞く。SSS はそのまま拡張に署名を頼む。
  // Ledger は、デバイスの選択がボタンを押した直後にしかできないので、ここ（押した直後）で接続する。
  const afterConfirm = async () => {
    setShowConfirm(false);
    if (keyless === null) { setShowPasswordDialog(true); return; }
    if (keyless.kind === 'ledger') {
      const link = preferredLedgerLink();
      if (link === null) { setErrorMessage(t('ledger.error_unsupported_browser')); cancelAction(); return; }
      try {
        await ensureLedgerConnected(link);
      } catch (e) {
        if (!(e instanceof LedgerError && e.kind === 'no_device')) setErrorMessage(t(ledgerErrorKey(e), { chain: 'Symbol' }));
        cancelAction();
        return;
      }
    }
    void onPassed('');
  };

  const onPassed = async (password: string) => {
    if (!action) return;
    setWorking(true);
    try {
      const wallet = await WalletsHelper.getActive();
      if (!wallet) return;
      const signer = keyless ?? undefined;
      // 秘密鍵が無いアカウントは空文字（署名する側が拡張 / デバイスに頼む）。
      const privateKey = signer ? '' : await WalletsHelper.decryptKey(wallet.id, password);
      if (privateKey == null) {
        setErrorMessage(t('wallet.invalid_key'));
        return;
      }
      if (action === 'reveal') {
        const keys = await WalletsHelper.loadHarvestKeys(wallet.id, password);
        if (!keys) {
          setErrorMessage(t('harvest.reveal_failed'));
          return;
        }
        setRevealed({ remotePrivateKey: keys.remotePrivateKey, vrfPrivateKey: keys.vrfPrivateKey });
        return;
      }
      // A multisig account: its links travel inside an aggregate that this wallet signs (the multisig account cannot send by itself).
      const ms = msSigner;
      const cosigner: CosignerWallet = { privateKey, keyless: signer, publicKey: wallet.publicKey, address: wallet.address };
      const targetAddress = ms ? ms.address : wallet.address;
      if (action === 'start' && ms) {
        const result = await startHarvestingForMultisig(cosigner, ms, nodeKey);
        // The remote / VRF private keys are not kept on this device (they belong to the multisig account): they are shown once after the notice.
        const keys = { remotePrivateKey: result.remotePrivateKey, vrfPrivateKey: result.vrfPrivateKey };
        if (result.delegationError) {
          setRevealed({ ...keys, multisig: 'sent' });
          setSendError(classifyError(result.delegationError));
        } else {
          setPendingReveal({ ...keys, bonded: result.bonded });
          setDone({ action, bonded: result.bonded });
        }
      } else if (action === 'start') {
        // The throw-away keys are kept (encrypted with this password) so the request can be sent again later.
        await startHarvesting({
          privateKey, publicKey: wallet.publicKey, nodePublicKey: nodeKey, keyless: signer,
          // パスワードが無い（SSS / Ledger）ときは、使い捨ての鍵を端末に残さない（ノードが持つ。解除は公開鍵だけで足りる）。
          keyStore: signer ? undefined : { save: (keys) => WalletsHelper.saveHarvestKeys(wallet.id, keys, password), discard: () => WalletsHelper.clearHarvestKeys(wallet.id) },
        });
        setDone({ action });
      } else if (action === 'keys') {
        if (!keyChange) return;
        // The unlink of a key must name what is linked now: check the chain once more right before signing.
        const latest = await fetchHarvestStatus(targetAddress);
        const stale = keyChange.some((l) => {
          const now = l.kind === 'remote' ? latest.remotePublicKey : l.kind === 'vrf' ? latest.vrfPublicKey : latest.nodePublicKey;
          return !l.link && now?.toUpperCase() !== l.publicKey.toUpperCase();
        });
        if (stale) {
          setStatus(latest);
          setErrorMessage(t('harvest.keys_changed'));
          return;
        }
        let bonded = false;
        if (ms) {
          bonded = (await changeHarvestKeysForMultisig(cosigner, ms, keyChange, keyFeeSpeed)).bonded;
        } else {
          await changeHarvestKeys({ privateKey, publicKey: wallet.publicKey, keyless: signer, links: keyChange, feeSpeed: keyFeeSpeed });
          // The kept private keys belong to the old remote / VRF keys: forget them when one of those changed.
          if (keyChange.some((l) => l.kind === 'remote' || l.kind === 'vrf')) await WalletsHelper.clearHarvestKeys(wallet.id);
        }
        setDone({ action, bonded });
      } else if (action === 'voting') {
        if (!votingChange) return;
        // An unlink must name the key and the epochs exactly as they are on the chain: check once more right before signing.
        const latest = await fetchHarvestStatus(targetAddress);
        if (!unlinksStillMatch(latest.votingKeys, votingChange)) {
          setStatus(latest);
          setErrorMessage(t('harvest.keys_changed'));
          return;
        }
        let bonded = false;
        if (ms) bonded = (await changeVotingKeysForMultisig(cosigner, ms, votingChange)).bonded;
        else await changeVotingKeys({ privateKey, publicKey: wallet.publicKey, keyless: signer, links: votingChange });
        setDone({ action, bonded });
      } else if (action === 'resend') {
        if (!resendKeys) return;
        // The keys must fit the keys linked on the chain now: check once more right before signing.
        const latest = await fetchHarvestStatus(targetAddress);
        let keys: { remotePrivateKey: string; vrfPrivateKey: string } | null = null;
        if (resendKeys.source === 'typed') keys = resendKeys;
        else keys = signer || ms ? null : await WalletsHelper.loadHarvestKeys(wallet.id, password);
        if (!keys) throw new SymbolSendError('delegation_keys_mismatch', 'no_keys');
        await resendHarvestDelegation({ privateKey, publicKey: wallet.publicKey, keyless: signer, remotePrivateKey: keys.remotePrivateKey, vrfPrivateKey: keys.vrfPrivateKey, status: latest });
        if (resendKeys.source === 'typed') setResendNonce((n) => n + 1); // a new panel: the typed private keys are gone from the screen
        setDone({ action });
      } else {
        // Re-read the links right before signing so exactly what is on the chain gets removed.
        const latest = await fetchHarvestStatus(targetAddress);
        let bonded = false;
        if (ms) {
          bonded = (await stopHarvestingForMultisig(cosigner, ms, latest)).bonded;
        } else {
          await stopHarvesting({ privateKey, publicKey: wallet.publicKey, keyless: signer, status: latest });
          await WalletsHelper.clearHarvestKeys(wallet.id); // nothing is linked any more: the kept keys are of no use
        }
        setDone({ action, bonded });
      }
      load();
    } catch (error) {
      if (error instanceof LedgerError) {
        // Ledger 側の理由（拒否・ロック中・アプリが開いていない・切断など）は、短いメッセージで知らせる。
        if (error.kind !== 'no_device') setErrorMessage(t(ledgerErrorKey(error), { chain: 'Symbol' }));
      } else if (error instanceof SssError) {
        setErrorMessage(t(sssErrorKey(error)));
      } else {
        setSendError(classifyError(error));
      }
    } finally {
      // The private keys of a resend are not kept once the attempt is over (the typed fields stay until the panel is renewed).
      setResendKeys(null);
      setWorking(false);
    }
  };

  // Cancelling a resend must not leave the private keys behind in memory.
  const cancelAction = () => {
    setAction(null);
    setResendKeys(null);
  };

  // The confirmation of a key change lists exactly what will be linked / unlinked.
  const keysConfirmTexts = keyChange === null ? [] : [
    ...keyChange.map((l) => t(l.link ? 'harvest.keys_line_link' : 'harvest.keys_line_unlink', { kind: t(`harvest.keys_kind_${l.kind}`), key: shortKey(l.publicKey) })),
    ...(t('harvest.keys_confirm_message', { returnObjects: true }) as string[]),
  ];

  // The confirmation of a voting key change lists exactly what will be linked / unlinked, with the epochs.
  const votingConfirmTexts = votingChange === null ? [] : [
    ...votingChange.map((l) => t(l.link ? 'harvest.voting_line_link' : 'harvest.voting_line_unlink', { key: shortKey(l.publicKey), start: l.startEpoch, end: l.endEpoch })),
    ...(t('harvest.voting_confirm_message', { returnObjects: true }) as string[]),
  ];

  // The confirmation of a resend names the node the request goes to (the keys themselves are never shown).
  const resendConfirmTexts = [
    ...(status?.nodePublicKey ? [t('harvest.resend_line_node', { key: shortKey(status.nodePublicKey) })] : []),
    ...(t('harvest.resend_confirm_message', { returnObjects: true }) as string[]),
  ];

  // 実行するアカウント (a multisig account): the confirmation names it, and says when other cosigners still have to sign.
  const multisigConfirmTexts = msSigner === undefined ? [] : [
    t('harvest.multisig_confirm_line', { address: msSigner.address }),
    ...(msSigner.selfSufficient ? [] : [t('cosign_account.bonded_notice', { lock: msQuote ? xym(msQuote.lockAmount) : '–' })]),
  ];

  const errorTitle = sendError ? t(`harvest.error_${sendError.kind}_title`) : '';
  const errorTexts = sendError
    ? (t(`harvest.error_${sendError.kind}_message`, { returnObjects: true, detail: sendError.detail }) as string[])
    : [];

  // --- rendering --------------------------------------------------------------------------------
  const stateColor = status === null ? 'text.disabled' : status.linked ? 'success.main' : status.partial ? 'warning.main' : 'error.main';
  const stateText = status === null ? '' : status.linked ? t('harvest.status_on') : status.partial ? t('harvest.status_partial') : t('harvest.status_off');

  const detailRows = status === null ? [] : [
    { label: t('harvest.balance'), value: xym(status.xymBalance) },
    { label: t('harvest.min_balance'), value: xym(status.minBalance) },
    ...(status.nodePublicKey ? [{ label: t('harvest.linked_node'), value: shortKey(status.nodePublicKey) }] : []),
    ...(status.remotePublicKey ? [{ label: t('harvest.linked_remote'), value: shortKey(status.remotePublicKey) }] : []),
  ];

  // 「委任ハーベストの設定」は自分のアカウント、「マルチシグアカウントの委任ハーベスト設定」は連署しているマルチシグアカウントの設定。
  // どちらのタブを開くかで、対象のアカウントが決まる（キーリンク／状態のタブは、いま選んでいるアカウントのまま）。
  const onTab = (v: MainTab) => {
    if (v === 'delegated' && accounts.accountAddr !== '') {
      accounts.setAccountAddr('');
      setStatus(null);
    } else if (v === 'multisig' && accounts.accountAddr === '' && accounts.signers.length > 0) {
      accounts.setAccountAddr(accounts.signers[0].address);
      setStatus(null);
    }
    setTab(v);
  };

  // 送信者: 「委任ハーベストの設定」では自分のアカウント。「マルチシグアカウントの委任ハーベスト設定」では、連署しているマルチシグアカウントから選ぶ。
  const senderRow = (
    <FormRow label={t('harvest.sender_label')} labelWidth={200}>
      {tab === 'multisig' && accounts.signers.length > 0 ? (
        <Field
          select
          ariaLabel={t('harvest.sender_label')}
          value={accounts.accountAddr}
          onChange={(e) => { accounts.setAccountAddr(e.target.value); setStatus(null); }}
          renderValue={(v) => prettyAddress(v)}
        >
          {accounts.signers.map((x) => <MenuItem key={x.address} value={x.address}>{t('cosign_account.multisig', { address: prettyAddress(x.address) })}</MenuItem>)}
        </Field>
      ) : (
        <ValueBox>{address}</ValueBox>
      )}
    </FormRow>
  );

  // 右のカード（ノードの適格性）を出すか。
  const showNodeCard = nodeChecks.length > 0 || nodeCheck === 'loading';

  const mainCard = status !== null && (
    <SectionCard sx={{ px: { xs: 2, md: 3 }, pt: 0 }}>
      {/* タブの右に「ハーベスト状況」と「XYM残高」を出す（狭い画面では、タブの下に回り込む）。 */}
      <Box sx={{ display: 'flex', flexWrap: { xs: 'wrap', md: 'nowrap' }, alignItems: 'center', justifyContent: 'space-between', columnGap: 3, borderBottom: 1, borderColor: 'divider', mb: 2 }}>
        <Tabs value={tab} onChange={(_, v: MainTab) => onTab(v)} variant="scrollable" scrollButtons="auto" sx={{ minWidth: 0, flex: '1 1 auto', maxWidth: '100%' }}>
          <Tab value="delegated" label={t('harvest.tab_delegated')} />
          <Tab value="multisig" label={t('harvest.tab_multisig')} />
          <Tab value="keylink" label={t('harvest.tab_keylink')} />
          <Tab value="stats" label={t('harvest.tab_stats')} />
        </Tabs>
        <Box sx={{ display: 'flex', alignItems: 'center', columnGap: { xs: 3, md: 4 }, py: 0.5, flexShrink: 0 }}>
          <Box>
            <Typography variant="caption" sx={{ display: 'block', color: 'text.secondary', lineHeight: 1.4 }}>{t('harvest.status_title')}</Typography>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
              <Tooltip title={t('harvest.retry')}>
                <span>
                  <IconButton color="primary" size="small" onClick={load} disabled={loading} aria-label={t('harvest.retry')}><RefreshIcon fontSize="small" /></IconButton>
                </span>
              </Tooltip>
              <Box component="span" sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: stateColor, flexShrink: 0 }} />
              <Typography sx={{ color: 'primary.main' }}>{stateText}</Typography>
            </Box>
          </Box>
          <Box sx={{ textAlign: 'right' }}>
            <Typography variant="caption" sx={{ display: 'block', color: 'text.secondary', lineHeight: 1.4 }}>{t('harvest.balance')}</Typography>
            <Typography sx={{ color: 'primary.main', fontSize: '1.25rem', lineHeight: 1.3, fontVariantNumeric: 'tabular-nums', wordBreak: 'break-all' }}>{formatAtomic(status.xymBalance, CURRENCY_DIVISIBILITY)}</Typography>
          </Box>
        </Box>
      </Box>

      {tab === 'stats' ? (
        <HarvestBlocksPanel
          status={status}
          address={address}
          publicKey={publicKey}
          statusTiles={(
            <StatGrid>
              <Box sx={{ gridColumn: '1 / -1' }}>
                <StatTile label={t('harvest.account')}><Box component="span" sx={{ fontFamily: 'monospace', wordBreak: 'break-all', fontSize: '0.95rem' }}>{address}</Box></StatTile>
              </Box>
              <StatTile label={t('harvest.balance')}>{xym(status.xymBalance)}</StatTile>
              <StatTile label={t('harvest.min_balance')}>{xym(status.minBalance)}</StatTile>
              <StatTile label={t('harvest.max_balance')}>{xym(status.maxBalance)}</StatTile>
              <StatTile label={t('harvest.status_title')}>{stateText}</StatTile>
              <StatTile label={t('harvest.voting_title')}>{status.votingKeys.length === 0 ? t('harvest.keys_not_linked') : status.votingKeys.length}</StatTile>
              {([
                [t('harvest.linked_remote'), status.remotePublicKey],
                [t('harvest.keys_kind_vrf'), status.vrfPublicKey],
                [t('harvest.linked_node'), status.nodePublicKey],
              ] as const).map(([label, key]) => (
                <Box key={label} sx={{ gridColumn: '1 / -1' }}>
                  <StatTile label={label}><Box component="span" sx={{ fontFamily: key ? 'monospace' : undefined, wordBreak: 'break-all', fontSize: '0.95rem' }}>{key ?? t('harvest.keys_not_linked')}</Box></StatTile>
                </Box>
              ))}
            </StatGrid>
          )}
          footerExtra={<Button href={explorerAccountUrl(address)} target="_blank" rel="noopener">{t('harvest.view_account')}</Button>}
        />
      ) : tab === 'multisig' && accounts.signers.length === 0 ? (
        <Alert severity="warning">{t('multisig.no_account')}</Alert>
      ) : tab === 'keylink' ? (
        <KeyLinkPanel status={panelStatus ?? status} ownPublicKey={publicKey} busy={working || cannotSendAlone} hasStored={hasStoredKeys} extraFeeBytes={extraFeeBytes} onRequest={askKeys} onVotingRequest={askVoting} onReveal={askReveal} />
      ) : (
        <>

      {needsNode && payerStartShort && <Alert severity="warning" sx={{ mb: 2 }}>{t('harvest.multisig_payer_short', { amount: xym(payerStartNeeds) })}</Alert>}
      {needsNode && startShort && !payerStartShort
        ? <Alert severity="warning" sx={{ mb: 2 }}>{t('harvest.start_balance_short', { min: xym(status.minBalance), fee: msSigner ? xym(0n) : startFee === null ? '–' : xym(startFee), total: xym(startRequired) })}</Alert>
        : !payerStartShort && balanceShort && <Alert severity="warning" sx={{ mb: 2 }}>{t('harvest.balance_short', { amount: xym(status.minBalance) })}</Alert>}
      {status.linked && <Alert severity="info" sx={{ mb: 2 }}>{t('harvest.activation_note')}</Alert>}
      {status.partial && <Alert severity="warning" sx={{ mb: 2 }}>{t('harvest.partial_note')}</Alert>}

      {needsNode && <Typography variant="body2" sx={{ lineHeight: 1.9, mb: 2 }}>{t('harvest.about')}</Typography>}
      {/* 開始前のチェック: 左に入力フォーム、右に「アカウント」と、その下に「ノードの適格性」を置く（狭い画面では アカウント → ノード → フォーム の順に縦に積む）。 */}
      {needsNode && status ? (
        <Box sx={{
          display: 'grid',
          gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))' },
          gridTemplateAreas: { xs: '"checks" "form"', md: '"form checks"' },
          columnGap: 2,
          alignItems: 'start',
        }}>
          <Box sx={{ gridArea: 'checks', minWidth: 0, display: 'flex', flexDirection: 'column' }}>
            <Box sx={{ minWidth: 0 }}>
              <EligibilityList
                title={t('harvest.check_account_title')}
                items={accountChecks}
                values={{ balance: xym(status.xymBalance), min: xym(status.minBalance), max: xym(status.maxBalance) }}
              />
            </Box>
            {showNodeCard && (
              <Box sx={{ minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                {nodeCheck === 'loading' && <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}><CircularProgress size={16} /><Typography variant="caption">{t('harvest.check_node_checking')}</Typography></Box>}
                <EligibilityList title={t('harvest.check_node_title')} items={nodeChecks} values={{}} />
              </Box>
            )}
          </Box>
          {/* 入力フォームは左の列に置く。項目名は左ではなく入力欄の上に置く（左に置くと、半分の幅の列では入力欄が狭くなりすぎるため）。 */}
          <Box sx={{ gridArea: 'form', minWidth: 0, width: '100%', maxWidth: 640 }}>
          <FlatSectionsContext.Provider value>
            {senderRow}
          <FormRow label={t('harvest.node_label')} labelWidth={200}>
            <OptionSelect
              exclusive
              fullWidth
              size="small"
              color="primary"
              value={nodeMode}
              onChange={(_, v: NodeMode | null) => { if (v) setNodeMode(v); }}
            >
              <OptionItem value="list">{t('harvest.node_from_list')}</OptionItem>
              <OptionItem value="url">{t('harvest.node_url')}</OptionItem>
              <OptionItem value="manual">{t('harvest.node_manual')}</OptionItem>
            </OptionSelect>
          </FormRow>
          <FormRow label={nodeMode === 'list' ? t('harvest.node_select') : nodeMode === 'url' ? t('harvest.node_url_label') : t('harvest.node_key_label')} top labelWidth={200}>
            {nodeMode === 'list' ? (
              nodesLoading ? (
                <Box sx={{ display: 'flex', justifyContent: 'center', py: 1 }}><CircularProgress size={22} /></Box>
              ) : options.length === 0 ? (
                <Alert severity="warning">{t('harvest.no_nodes')}</Alert>
              ) : (
                <Field select ariaLabel={t('harvest.node_select')} value={selectedKey} onChange={(e) => setSelectedKey(e.target.value)} helperText={t('harvest.node_hint')}>
                  {options.map((n) => (
                    <MenuItem key={n.publicKey} value={n.publicKey}>
                      {n.publicKey === connected?.publicKey ? `${n.name} (${t('harvest.connected')})` : n.name}
                    </MenuItem>
                  ))}
                </Field>
              )
            ) : nodeMode === 'url' ? (
              <>
                <Field
                  ariaLabel={t('harvest.node_url_label')}
                  placeholder={t('harvest.node_url_placeholder')}
                  value={urlText}
                  onChange={(e) => setUrlText(e.target.value.trim())}
                  error={urlText !== '' && !urlValid}
                  helperText={urlText !== '' && !urlValid ? t('harvest.node_url_invalid') : t('harvest.node_url_hint')}
                  htmlInput={{ inputMode: 'url', autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false }}
                />
                {urlNode === 'loading' && <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 1 }}><CircularProgress size={16} /><Typography variant="caption">{t('harvest.node_url_checking')}</Typography></Box>}
                {urlNode !== null && typeof urlNode === 'object' && 'error' in urlNode && (
                  <Alert severity="warning" sx={{ mt: 1 }}>{t(`harvest.node_url_err_${urlNode.error}`)}</Alert>
                )}
                {urlNode !== null && typeof urlNode === 'object' && 'publicKey' in urlNode && (
                  <Alert severity="success" sx={{ mt: 1, wordBreak: 'break-all' }}>
                    {urlNode.name}<br />{shortKey(urlNode.publicKey)}
                  </Alert>
                )}
              </>
            ) : (
              <Field
                ariaLabel={t('harvest.node_key_label')}
                value={manualKey}
                onChange={(e) => setManualKey(e.target.value.replace(/[^0-9a-fA-F]/g, '').slice(0, 64))}
                error={manualKey !== '' && !manualValid}
                helperText={manualKey !== '' && !manualValid ? t('harvest.node_key_invalid') : t('harvest.node_key_hint')}
                htmlInput={{ autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false }}
              />
            )}
          </FormRow>
          <FormRow label={t('harvest.tx_fee')} top labelWidth={200}>
            <Typography>{startFee === null ? t('harvest.cost_loading') : xym(startFee)}</Typography>
            <Typography variant="caption" sx={{ display: 'block', color: 'text.secondary', mt: 0.5 }}>{t('harvest.cost_hint')}</Typography>
          </FormRow>
          <Box sx={{ display: 'flex', justifyContent: { xs: 'stretch', md: 'flex-end' }, mt: 1.5 }}>
            <Button
              variant="contained"
              color="primary"
              size="large"
              fullWidth
              disabled={working || cannotSendAlone || nodeKey === '' || startShort || checkBlocked}
              onClick={() => ask('start')}
              startIcon={<LockOutlinedIcon />}
              sx={{ py: 1.25, width: { md: 'auto' }, px: { md: 4 } }}
            >
              {working ? t('harvest.starting') : t('harvest.start_button')}
            </Button>
          </Box>
          </FlatSectionsContext.Provider>
          </Box>
        </Box>
      ) : (
        <>
          <Box sx={{ maxWidth: 640 }}>{senderRow}</Box>
          <Box sx={{ maxWidth: 640 }}>
          {detailRows.map((r) => (
            <FormRow key={r.label} label={r.label}>
              <ValueBox>{r.value}</ValueBox>
            </FormRow>
          ))}
          <FormRow label={t('harvest.tx_fee')}>
            <Typography>{stopFee === null ? t('harvest.cost_loading') : xym(stopFee)}</Typography>
          </FormRow>
          <Box sx={{ display: 'flex', flexDirection: { xs: 'column', md: 'row' }, justifyContent: 'flex-end', gap: 1, mt: 1.5 }}>
            <Button href={explorerAccountUrl(address)} target="_blank" rel="noopener" sx={{ px: { md: 3 } }}>
              {t('harvest.view_account')}
            </Button>
            <Button
              variant="contained"
              color="primary"
              size="large"
              disabled={working || cannotSendAlone}
              onClick={() => ask('stop')}
              startIcon={<LockOutlinedIcon />}
              sx={{ py: 1.25, px: { md: 4 } }}
            >
              {working ? t('harvest.stopping') : t('harvest.stop_button')}
            </Button>
          </Box>
          </Box>
          {status.linked && <ResendDelegationPanel key={resendNonce} status={panelStatus ?? status} busy={working || cannotSendAlone} hasStored={hasStoredKeys} onRequest={askResend} onReveal={askReveal} />}
        </>
      )}
        </>
      )}
    </SectionCard>
  );

  return (
    <Box sx={{ minHeight: '100vh', pb: 4 }}>
      <Box sx={{ width: '100%', px: { xs: 2, md: 4 }, py: 2, boxSizing: 'border-box', textAlign: 'left' }}>
        <CosignAccountPicker alertsOnly accounts={accounts} onPick={() => setStatus(null)} lockText={msQuote ? xym(msQuote.lockAmount) : null} />
        {loading && status === null ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
            <CircularProgress size={26} />
          </Box>
        ) : failed ? (
          <Box sx={{ textAlign: 'center', py: 3 }}>
            <Typography sx={{ color: 'text.secondary', mb: 1.5 }}>{t('harvest.load_failed')}</Typography>
            <Button variant="outlined" onClick={load}>{t('harvest.retry')}</Button>
          </Box>
        ) : status === null ? (
          <Typography sx={{ color: 'text.secondary', textAlign: 'center', py: 4 }}>{t('harvest.no_wallet')}</Typography>
        ) : (
          <Box>
            <Box sx={{ minWidth: 0 }}>
              {mainCard}
            </Box>
          </Box>
        )}
      </Box>

      <MessageDialog
        open={showConfirm}
        selectable
        title={action === 'stop' ? t('harvest.stop_confirm_title') : action === 'resend' ? t('harvest.resend_confirm_title') : action === 'keys' ? t('harvest.keys_confirm_title') : action === 'voting' ? t('harvest.voting_confirm_title') : t('harvest.start_confirm_title')}
        texts={[
          ...(action === 'keys' ? keysConfirmTexts : action === 'voting' ? votingConfirmTexts : action === 'resend' ? resendConfirmTexts : t(action === 'stop' ? 'harvest.stop_confirm_message' : msSigner ? 'harvest.multisig_start_confirm_message' : 'harvest.start_confirm_message', { returnObjects: true }) as string[]),
          ...(action === 'start' || action === 'stop' || action === 'keys' || action === 'voting' ? multisigConfirmTexts : []),
          ...(keyless === null ? [] : [t(keyless.kind === 'ledger' ? 'harvest.keyless_note_ledger' : 'harvest.keyless_note_sss')]),
          ...(keyless !== null && action === 'start' ? [t('harvest.keyless_start_note')] : []),
        ]}
        onClose={() => { void afterConfirm(); }}
        onCancel={() => { setShowConfirm(false); cancelAction(); }}
      />
      <PasswordDialog
        open={showPasswordDialog}
        mode="check"
        popup
        onClose={() => { setShowPasswordDialog(false); }}
        onPass={(password) => { setShowPasswordDialog(false); onPassed(password); }}
        onCancel={cancelAction}
      />
      <MessageDialog
        open={done !== null}
        title={done?.bonded ? t('harvest.multisig_done_bonded_title') : done?.action === 'stop' ? t('harvest.done_stop_title') : done?.action === 'resend' ? t('harvest.resend_done_title') : done?.action === 'keys' ? t('harvest.keys_done_title') : done?.action === 'voting' ? t('harvest.voting_done_title') : t('harvest.done_start_title')}
        texts={t(done?.bonded ? 'harvest.multisig_done_bonded_message' : done?.action === 'stop' ? 'harvest.done_stop_message' : done?.action === 'resend' ? 'harvest.resend_done_message' : done?.action === 'keys' ? 'harvest.keys_done_message' : done?.action === 'voting' ? 'harvest.voting_done_message' : 'harvest.done_start_message', { returnObjects: true }) as string[]}
        onClose={() => {
          setDone(null);
          // The new remote / VRF private keys of a multisig account's start: shown now, since this device does not keep them.
          if (pendingReveal) { setRevealed({ remotePrivateKey: pendingReveal.remotePrivateKey, vrfPrivateKey: pendingReveal.vrfPrivateKey, multisig: pendingReveal.bonded ? 'bonded' : 'sent' }); setPendingReveal(null); }
        }}
      />
      <MessageDialog
        open={revealed !== null}
        title={t('harvest.reveal_title')}
        texts={revealed === null ? [] : [
          t('harvest.reveal_remote_line', { key: revealed.remotePrivateKey }),
          t('harvest.reveal_vrf_line', { key: revealed.vrfPrivateKey }),
          t('harvest.reveal_note'),
          ...(revealed?.multisig ? [t('harvest.multisig_keys_note')] : []),
          ...(revealed?.multisig === 'bonded' ? [t('harvest.multisig_keys_note_bonded')] : []),
        ]}
        onClose={() => setRevealed(null)}
      />
      <ErrorSnackbar message={errorMessage} onClose={() => setErrorMessage('')} />
      <MessageDialog open={sendError != null} variant="error" title={errorTitle} texts={errorTexts} onClose={() => setSendError(null)} />
    </Box>
  );
}
