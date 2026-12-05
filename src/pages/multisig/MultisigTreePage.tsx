import { useLiveRefresh } from '../../hooks/useLiveRefresh';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactNode, Ref } from 'react';
import { Alert, Box, Button, Card, Chip, CircularProgress, IconButton, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import CheckIcon from '@mui/icons-material/Check';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import FitScreenIcon from '@mui/icons-material/FitScreen';
import RemoveIcon from '@mui/icons-material/Remove';
import ZoomInIcon from '@mui/icons-material/ZoomIn';
import ZoomOutIcon from '@mui/icons-material/ZoomOut';
import { useTranslation } from 'react-i18next';
import { WalletsHelper } from '../../lib/storage';
import { normalizeAddress } from '../../lib/symbol/crypto';
import { isValidNemAddress } from '../../lib/nem/crypto';
import { getNemNetworkConfig } from '../../lib/nem/network';
import { fetchNemTree } from '../../lib/nem/multisigTree';
import { fetchCosignedAccounts, fetchCosignerGraph, fetchMultisigInfo } from '../../lib/symbol/multisigApi';
import { MAX_MULTISIG_DEPTH, levelsBelow, mergeGraphs, missingSignatures, planApproval } from '../../lib/symbol/multisigTree';
import type { MultisigGraph } from '../../lib/symbol/multisigTree';
import { useAppStore } from '../../store/appStore';
import { Field, SectionCard, addressPrefix, addressProblem, mono } from './parts';
import { cardRadius } from '../../theme/cardRadius';

// 「マルチシグツリー」 (Multisig Tree): the whole multi-level multisig hierarchy around an account, drawn like a tournament bracket.
// The accounts that actually sign (ordinary accounts) are on the LEFT; every multisig account collects the signatures of its
// cosigners and moves on to the right, until the account nobody else controls (the "final") on the far right.
// Read-only, so it also works for a watch-only profile and for any address typed in.

interface Marks { target: string; wallet: string }
interface BracketCtx {
  graph: MultisigGraph;
  marks: Marks;
  /** Set to {wallet} when this wallet can sign for the bracket's top account (so each box can show how many are still missing). */
  signed: ReadonlySet<string> | null;
  /** For every multisig account: the one place (path) where it is drawn in full. Any other occurrence is a compact reference. */
  firstAt: ReadonlyMap<string, string>;
  /** NEM (NIS1): one level only, and no separate threshold for removing a cosigner (so that line is not shown). */
  nem: boolean;
}

// Bracket geometry: the width of the gap between two columns (the connector lives in it), the line, and the box.
const GAP = 28;
const LINE = 2;
const CARD_W = 184;
const LINE_COLOR = 'text.disabled';

// 表示幅に合わせて縮小する下限。これより小さくなる場合は読めなくなるので、自動の縮小はやめて横スクロールにする。
const MIN_FIT_SCALE = 0.4;
// 手で拡大・縮小するときの範囲と1回の倍率。
const MIN_ZOOM = 0.2;
const MAX_ZOOM = 2;
const ZOOM_STEP = 1.25;

/**
 * Shows its children whole: when they are wider than the available space they are scaled down to fit (never enlarged).
 * Below MIN_FIT_SCALE the text would be unreadable, so it stops shrinking and the box scrolls sideways instead.
 * The +/- buttons zoom by hand (the box scrolls when the zoomed tree is wider than the space); the fit button goes back to automatic.
 */
function FitWidth({ children, onSize }: { children: ReactNode; onSize?: (natural: number, avail: number) => void }) {
  const { t } = useTranslation();
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ avail: 0, w: 0, h: 0 });
  /** null = automatic (fit to the width); a number = the zoom the person chose. */
  const [manual, setManual] = useState<number | null>(null);
  useEffect(() => {
    const o = outer.current;
    const i = inner.current;
    if (!o || !i) return;
    const measure = () => setSize((prev) => {
      const next = { avail: o.clientWidth, w: i.offsetWidth, h: i.offsetHeight };
      return prev.avail === next.avail && prev.w === next.w && prev.h === next.h ? prev : next;
    });
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(o);
    ro.observe(i);
    return () => ro.disconnect();
  }, []);
  useEffect(() => { if (size.w > 0 && size.avail > 0) onSize?.(size.w, size.avail); }, [size, onSize]);
  const fit = size.w > 0 && size.avail > 0 ? Math.min(1, size.avail / size.w) : 1;
  const scale = manual ?? Math.max(fit, MIN_FIT_SCALE);
  const scaleRef = useRef(scale);
  scaleRef.current = scale;

  // Zoom around a point of the viewport (the centre for the buttons, the pointer for the wheel): the spot under it stays put.
  const anchor = useRef<{ px: number; py: number; cx: number; cy: number } | null>(null);
  const zoomTo = useCallback((next: number, at?: { x: number; y: number }) => {
    const o = outer.current;
    const target = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, next));
    if (o) {
      const cx = at?.x ?? o.clientWidth / 2;
      const cy = at?.y ?? o.clientHeight / 2;
      anchor.current = { px: (o.scrollLeft + cx) / scaleRef.current, py: (o.scrollTop + cy) / scaleRef.current, cx, cy };
    }
    setManual(target);
  }, []);
  useLayoutEffect(() => {
    const o = outer.current;
    const a = anchor.current;
    if (!o || !a) return;
    anchor.current = null;
    o.scrollLeft = a.px * scale - a.cx;
    o.scrollTop = a.py * scale - a.cy;
  }, [scale]);

  // Ctrl/⌘ + wheel (also a trackpad pinch) zooms at the pointer. It needs a non-passive listener to stop the page itself from zooming.
  useEffect(() => {
    const o = outer.current;
    if (!o) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const r = o.getBoundingClientRect();
      zoomTo(scaleRef.current * Math.exp(-e.deltaY * 0.01), { x: e.clientX - r.left, y: e.clientY - r.top });
    };
    o.addEventListener('wheel', onWheel, { passive: false });
    return () => o.removeEventListener('wheel', onWheel);
  }, [zoomTo]);

  // Drag with the mouse to move the tree around (touch already scrolls by itself). A click on a button is not a drag: it only starts after a few pixels.
  const drag = useRef<{ x: number; y: number; left: number; top: number; active: boolean } | null>(null);
  const [dragging, setDragging] = useState(false);
  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || !outer.current) return;
    drag.current = { x: e.clientX, y: e.clientY, left: outer.current.scrollLeft, top: outer.current.scrollTop, active: false };
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    const o = outer.current;
    if (!d || !o) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.active) {
      if (Math.hypot(dx, dy) < 4) return;
      d.active = true;
      o.setPointerCapture(e.pointerId);
      setDragging(true);
    }
    o.scrollLeft = d.left - dx;
    o.scrollTop = d.top - dy;
  };
  const endDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    if (d?.active) {
      outer.current?.releasePointerCapture(e.pointerId);
      setDragging(false);
    }
  };
  const zoom = (factor: number) => zoomTo(scale * factor);
  const btn = { border: 1, borderColor: 'divider', p: 0.5 } as const;
  return (
    <>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 0.5, mb: 0.5 }}>
        <IconButton size="small" sx={btn} aria-label={t('multisig.tree_zoom_out')} title={t('multisig.tree_zoom_out')} disabled={scale <= MIN_ZOOM + 0.001} onClick={() => zoom(1 / ZOOM_STEP)}><ZoomOutIcon sx={{ fontSize: 18 }} /></IconButton>
        <Typography variant="caption" sx={{ minWidth: 40, textAlign: 'center', color: 'text.secondary' }}>{Math.round(scale * 100)}%</Typography>
        <IconButton size="small" sx={btn} aria-label={t('multisig.tree_zoom_in')} title={t('multisig.tree_zoom_in')} disabled={scale >= MAX_ZOOM - 0.001} onClick={() => zoom(ZOOM_STEP)}><ZoomInIcon sx={{ fontSize: 18 }} /></IconButton>
        <IconButton size="small" sx={btn} aria-label={t('multisig.tree_zoom_fit')} title={t('multisig.tree_zoom_fit')} disabled={manual === null} onClick={() => setManual(null)}><FitScreenIcon sx={{ fontSize: 18 }} /></IconButton>
      </Box>
      <Box
        ref={outer}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={endDrag} onPointerCancel={endDrag}
        sx={{ overflow: 'auto', maxHeight: '75vh', pb: 1.5, cursor: dragging ? 'grabbing' : 'grab', userSelect: dragging ? 'none' : undefined }}
      >
        {/* The sizer takes the scaled size, so the page layout (and the scrollbar) follow what is actually drawn. */}
        <Box sx={{ width: size.w * scale || 'auto', height: size.h * scale || 'auto' }}>
          <Box ref={inner} sx={{ width: 'max-content', transform: `scale(${scale})`, transformOrigin: 'top left' }}>
            {children}
          </Box>
        </Box>
      </Box>
    </>
  );
}

/** 親の2列のグリッドの列の間隔（px）。MultisigTop / NemMultisigTop の gap: 2 と同じ（MUIの8px×2）。 */
const GRID_GAP = 16;

const shortAddress = (a: string) => (a.length > 14 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a);

/** Copies text. Falls back to the old execCommand route where the Clipboard API is missing or refused (insecure context, embedded browsers). */
async function writeClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to the fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

/** One account as a box of the bracket. */
function AccountBox({ ctx, address, repeated, expandable, open, hidden, onToggle }: {
  ctx: BracketCtx; address: string; repeated: boolean; expandable: boolean; open: boolean; hidden: number; onToggle: () => void;
}) {
  const { t } = useTranslation();
  const node = ctx.graph.get(address);
  const multisig = node?.isMultisig === true;
  const isTarget = address === ctx.marks.target;
  const isMe = address === ctx.marks.wallet;
  const need = ctx.signed && multisig && !repeated ? missingSignatures(ctx.graph, address, ctx.signed) : null;
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const copy = () => {
    void writeClipboard(address).then((ok) => {
      if (!ok) return;
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1500);
    });
  };
  return (
    <Box
      sx={{
        width: CARD_W, flexShrink: 0, boxSizing: 'border-box', position: 'relative', textAlign: 'left',
        px: 1, py: 0.75, borderRadius: cardRadius, border: 2,
        borderColor: isMe ? 'success.main' : multisig ? 'primary.main' : 'divider',
        bgcolor: isTarget ? 'action.selected' : (t) => t.irome.cardBg,
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, minHeight: 28 }}>
        {multisig ? (
          <>
            <Typography sx={{ fontWeight: 700, fontSize: 18, lineHeight: 1, color: 'primary.main' }}>{node!.minApproval} / {node!.cosignatories.length}</Typography>
            <Typography variant="caption" sx={{ color: 'text.secondary', lineHeight: 1.2, flex: 1, minWidth: 0 }}>
              {t('multisig.tree_card_rule', { approval: node!.minApproval, count: node!.cosignatories.length })}
            </Typography>
          </>
        ) : (
          <Typography variant="caption" sx={{ color: 'text.secondary', flex: 1 }}>{t('multisig.tree_card_signer')}</Typography>
        )}
        {expandable && (
          <IconButton size="small" onClick={onToggle} aria-label={open ? t('multisig.tree_collapse') : t('multisig.tree_expand')}
            sx={{ border: 1, borderColor: 'divider', p: 0.25 }}>
            {open ? <RemoveIcon sx={{ fontSize: 14 }} /> : <AddIcon sx={{ fontSize: 14 }} />}
          </IconButton>
        )}
      </Box>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25 }}>
        <Typography variant="body2" title={address} sx={{ ...mono, wordBreak: 'normal', fontSize: '1rem', flex: 1, minWidth: 0 }}>{shortAddress(address)}</Typography>
        <IconButton size="small" aria-label={t('multisig.tree_copy')} onClick={copy} sx={{ p: 0.25 }}>{copied ? <CheckIcon sx={{ fontSize: 14, color: 'success.main' }} /> : <ContentCopyIcon sx={{ fontSize: 14 }} />}</IconButton>
      </Box>
      {multisig && !repeated && !ctx.nem && (
        <Typography variant="caption" sx={{ display: 'block', color: 'text.secondary' }}>
          {t('multisig.tree_card_removal', { removal: node!.minRemoval })}
        </Typography>
      )}
      {(isTarget || isMe || repeated || need !== null || (multisig && !open && hidden > 0)) && (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, mt: 0.5 }}>
          {isTarget && <Chip size="small" color="primary" label={t('multisig.tree_target')} />}
          {isMe && <Chip size="small" color="success" label={t('multisig.tree_me')} />}
          {repeated && <Chip size="small" variant="outlined" color="warning" label={t('multisig.tree_repeated')} />}
          {need !== null && Number.isFinite(need) && (need === 0
            ? <Chip size="small" color="success" variant="outlined" label={`✓ ${t('multisig.tree_step_ok')}`} />
            : <Chip size="small" variant="outlined" label={t('multisig.tree_step_need', { count: need })} />)}
          {multisig && !open && hidden > 0 && <Chip size="small" variant="outlined" label={t('multisig.tree_folded', { count: hidden })} />}
        </Box>
      )}
    </Box>
  );
}

/**
 * An account and, to its left, the cosigners whose signatures it collects (each one a bracket of its own).
 * The connectors are plain borders: a short line out of every cosigner, a vertical bar joining them, and one line into this account.
 */
function Bracket({ ctx, address, path, depth, parentKey = '' }: { ctx: BracketCtx; address: string; path: ReadonlySet<string>; depth: number; parentKey?: string }) {
  const node = ctx.graph.get(address);
  const multisig = node?.isMultisig === true;
  const key = parentKey ? `${parentKey}>${address}` : address;
  const loop = path.has(address);
  // A multisig account that several branches share is drawn in full once; elsewhere it is only a small box (no duplicated subtree).
  const isFirst = ctx.firstAt.get(address) === key;
  const repeated = loop || (multisig && !isFirst);
  const expandable = multisig && !repeated;
  const [open, setOpen] = useState(depth < MAX_MULTISIG_DEPTH + 1);
  const next = useMemo(() => new Set([...path, address]), [path, address]);
  const cosigners = expandable ? node!.cosignatories : [];
  const half = `${GAP / 2}px`;
  const line = { content: '""', position: 'absolute', borderColor: LINE_COLOR } as const;

  return (
    <Box sx={{ display: 'flex', alignItems: 'center' }}>
      {expandable && open && cosigners.length > 0 && (
        <Box sx={{ display: 'flex', flexDirection: 'column', position: 'relative', '&::after': { ...line, right: 0, top: '50%', width: half, borderTop: LINE, transform: `translateY(-${LINE / 2}px)` } }}>
          {cosigners.map((c, i) => (
            <Box
              key={c}
              sx={{
                position: 'relative', display: 'flex', alignItems: 'center', py: 0.75, pr: `${GAP}px`,
                // the short line out of this cosigner...
                '&::after': { ...line, right: half, top: '50%', width: half, borderTop: LINE, transform: `translateY(-${LINE / 2}px)` },
                // ...and its piece of the vertical bar (the first one starts at its middle, the last one ends there)
                ...(cosigners.length > 1 && {
                  '&::before': { ...line, right: `${GAP / 2 - LINE / 2}px`, width: 0, borderLeft: LINE, top: i === 0 ? '50%' : 0, bottom: i === cosigners.length - 1 ? '50%' : 0 },
                }),
              }}
            >
              <Bracket ctx={ctx} address={c} path={next} depth={depth + 1} parentKey={key} />
            </Box>
          ))}
        </Box>
      )}
      <AccountBox ctx={ctx} address={address} repeated={repeated} expandable={expandable} open={open} hidden={cosigners.length} onToggle={() => setOpen((o) => !o)} />
    </Box>
  );
}

/**
 * One account (with everything below it) that several final accounts depend on: drawn once on the left,
 * with a line fanning out to each of the final accounts on the right (instead of repeating its whole subtree for each).
 */
function SharedBlock({ source, tops, contexts }: { source: string; tops: string[]; contexts: ReadonlyMap<string, BracketCtx> }) {
  const half = `${GAP / 2}px`;
  const line = { content: '""', position: 'absolute', borderColor: LINE_COLOR } as const;
  const base = contexts.get(tops[0])!;
  return (
    <Box sx={{ display: 'flex', alignItems: 'center' }}>
      <Bracket ctx={base} address={source} path={new Set()} depth={0} />
      {/* the line out of the shared account, up to the bar that joins the final accounts */}
      <Box sx={{ width: half, height: LINE, flexShrink: 0, position: 'relative', '&::after': { ...line, left: 0, right: 0, top: 0, borderTop: LINE } }} />
      <Box sx={{ display: 'flex', flexDirection: 'column' }}>
        {tops.map((a, i) => {
          const ctx = contexts.get(a)!;
          return (
            <Box
              key={a}
              sx={{
                position: 'relative', display: 'flex', alignItems: 'center', py: 0.75, pl: half,
                '&::after': { ...line, left: 0, top: '50%', width: half, borderTop: LINE, transform: `translateY(-${LINE / 2}px)` },
                ...(tops.length > 1 && {
                  '&::before': { ...line, left: `-${LINE / 2}px`, width: 0, borderLeft: LINE, top: i === 0 ? '50%' : 0, bottom: i === tops.length - 1 ? '50%' : 0 },
                }),
              }}
            >
              <AccountBox ctx={ctx} address={a} repeated={false} expandable={false} open={false} hidden={0} onToggle={() => undefined} />
            </Box>
          );
        })}
      </Box>
    </Box>
  );
}

/** Tops that are controlled only by one and the same account are drawn as one block: that account once, its outputs fanning out to the right. */
type Block = { kind: 'single'; top: string } | { kind: 'shared'; source: string; tops: string[] };

function planBlocks(graph: MultisigGraph, tops: string[]): Block[] {
  const soleCosigner = (a: string) => {
    const n = graph.get(a);
    return n?.isMultisig === true && n.cosignatories.length === 1 ? n.cosignatories[0] : null;
  };
  const bySource = new Map<string, string[]>();
  for (const a of tops) {
    const src = soleCosigner(a);
    if (src && graph.get(src)?.isMultisig === true) bySource.set(src, [...(bySource.get(src) ?? []), a]);
  }
  const blocks: Block[] = [];
  const done = new Set<string>();
  for (const a of tops) {
    if (done.has(a)) continue;
    const src = soleCosigner(a);
    const group = src ? bySource.get(src) : undefined;
    if (src && group && group.length >= 2) {
      group.forEach((g) => done.add(g));
      blocks.push({ kind: 'shared', source: src, tops: group });
    } else {
      done.add(a);
      blocks.push({ kind: 'single', top: a });
    }
  }
  return blocks;
}

/** Which place draws each multisig account in full: the first one met, going through the blocks in drawing order. */
function planFirstAt(graph: MultisigGraph, blocks: Block[]): Map<string, string> {
  const firstAt = new Map<string, string>();
  const walk = (address: string, key: string, path: Set<string>) => {
    const node = graph.get(address);
    if (!node?.isMultisig || path.has(address) || firstAt.has(address)) return;
    firstAt.set(address, key);
    path.add(address);
    for (const c of node.cosignatories) walk(c, `${key}>${c}`, path);
    path.delete(address);
  };
  for (const b of blocks) {
    if (b.kind === 'shared') {
      walk(b.source, b.source, new Set());
      for (const t of b.tops) if (!firstAt.has(t)) firstAt.set(t, t);
    } else walk(b.top, b.top, new Set());
  }
  return firstAt;
}

const nemPrefix = () => (getNemNetworkConfig().networkByte === 0x68 ? 'N' : 'T');

/** null when fine, else the i18n key suffix of the problem (NEM address: 40 characters, N or T). */
function nemAddressProblem(text: string): 'err_address_invalid' | 'err_address_network' | null {
  const a = normalizeAddress(text);
  if (!isValidNemAddress(a)) return 'err_address_invalid';
  return isValidNemAddress(a, getNemNetworkConfig().networkByte) ? null : 'err_address_network';
}

/** The tree, drawn inside the multisig management screen. `account` is the account to show ('' = this wallet's own account). */
export default function MultisigTreeView({ account, onAccountChange, wide = false, onWideChange, rootRef }: {
  account: string; onAccountChange: (account: string) => void;
  /** The element the page scrolls to when it shows a tree. */
  rootRef?: Ref<HTMLDivElement>;
  /** True while the parent shows this tree across the full width (below the management card). */
  wide?: boolean;
  /** Called with true when the tree would have to shrink below the readable size in the narrow (side-by-side) column, false when it fits there. */
  onWideChange?: (wide: boolean) => void;
}) {
  const { t } = useTranslation();
  const network = useAppStore((s) => s.network);
  // On NEM the tree is the NEM one (one level: cosigners → multisig account); on Symbol the multi-level one.
  const nem = useAppStore((s) => s.chain) === 'nem';
  const queried = account ? normalizeAddress(account) : '';

  const [wallet, setWallet] = useState('');
  const [input, setInput] = useState(queried);
  useEffect(() => { setInput(queried); }, [queried]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [target, setTarget] = useState('');
  const [tops, setTops] = useState<string[]>([]);
  const [graph, setGraph] = useState<MultisigGraph>(new Map());

  // 横に並べた狭い列では読める大きさに収まらないとき、親に「全幅で下に出して」と伝える。
  // 全幅のときは狭い列の幅が測れないので、全幅から見積もる（行き来しないよう、戻すときは少し余裕を見る）。
  const wideRef = useRef(wide);
  wideRef.current = wide;
  const narrowAvail = useRef(0);
  const onSize = useCallback((natural: number, avail: number) => {
    if (!onWideChange) return;
    if (!wideRef.current) narrowAvail.current = avail;
    const narrow = wideRef.current ? Math.max(0, (avail - 16) / 2 - 40) : narrowAvail.current;
    if (narrow <= 0) return;
    const need = natural * MIN_FIT_SCALE;
    onWideChange(wideRef.current ? need > narrow * 0.9 : need > narrow);
  }, [onWideChange]);

  const load = useCallback(async (silent?: unknown) => {
    const quiet = silent === true;
    if (!quiet) setLoading(true);
    if (!quiet) setFailed(false);
    try {
      const me = (await WalletsHelper.getActive())?.address ?? '';
      setWallet(me ? normalizeAddress(me) : '');
      const root = queried || (me ? normalizeAddress(me) : '');
      setTarget(root);
      if (!root) { setTops([]); setGraph(new Map()); return; }
      if (nem) {
        const found = await fetchNemTree(root);
        setTops(found.tops);
        setGraph(found.graph);
        return;
      }
      // Up to the accounts nobody else controls, then down from each of them.
      const above = await fetchCosignedAccounts(root);
      const top = above.filter((a) => a.info.multisigOf.length === 0 || a.level === Math.max(...above.map((x) => x.level))).map((a) => a.info.address);
      let roots = top.length > 0 ? [...new Set(top)] : [root];
      let merged = mergeGraphs(...await Promise.all(roots.map((r) => fetchCosignerGraph(r, MAX_MULTISIG_DEPTH + 1))));
      // The same whole structure whichever account it is opened from: a multisig account in the tree can also be a cosigner of
      // other accounts (siblings of the one asked for), so look upward from every multisig account found and add what is above it.
      const parentsOf = new Map<string, string[]>();
      for (let round = 0; round < 3; round++) {
        const unchecked = [...merged.values()].filter((n) => n.isMultisig && !parentsOf.has(n.address)).map((n) => n.address).slice(0, 40);
        if (unchecked.length === 0) break;
        const infos = await Promise.all(unchecked.map((a) => fetchMultisigInfo(a).catch(() => null)));
        const fresh: string[] = [];
        infos.forEach((info, i) => {
          parentsOf.set(unchecked[i], info ? info.multisigOf : []);
          for (const p of info?.multisigOf ?? []) if (!merged.has(p) && !fresh.includes(p)) fresh.push(p);
        });
        if (fresh.length === 0) continue;
        const extra = await Promise.all(fresh.map((r) => fetchCosignerGraph(r, MAX_MULTISIG_DEPTH + 1).catch(() => new Map() as MultisigGraph)));
        merged = mergeGraphs(merged, ...extra);
        roots = [...roots, ...fresh];
      }
      // The final accounts: the ones no other account in the tree sits above.
      roots = [...new Set(roots)].filter((r) => !(parentsOf.get(r) ?? []).some((p) => merged.has(p)));
      setTops(roots);
      setGraph(merged);
    } catch (e) {
      console.error('Failed to load the multisig tree', e);
      if (!quiet) setFailed(true);
    } finally {
      if (!quiet) setLoading(false);
    }
  }, [queried, nem]);

  // 画面を開いたまま、取引を受け取ったとき（LiveUpdates）に、静かに読み直す。
  useLiveRefresh(() => { if (!failed) void load(true); });

  useEffect(() => { void load(); }, [load, network]);

  const problem = input.trim() === '' ? null : (nem ? nemAddressProblem(input) : addressProblem(input));
  const show = () => onAccountChange(input.trim() === '' ? '' : normalizeAddress(input));

  const targetNode = graph.get(target);
  const isTree = tops.length > 0 && (graph.size > 1 || tops.some((a) => graph.get(a)?.isMultisig));
  const depth = Math.max(0, ...tops.map((a) => levelsBelow(graph, a)));
  const plan = target && wallet && targetNode?.isMultisig ? planApproval(graph, target, wallet) : null;
  const marks = useMemo<Marks>(() => ({ target, wallet }), [target, wallet]);
  const blocks = useMemo(() => planBlocks(graph, tops), [graph, tops]);
  const firstAt = useMemo(() => planFirstAt(graph, blocks), [graph, blocks]);
  // For each top account: can this wallet sign for it (so the boxes can show "N more needed" counting the wallet's signature)?
  const contexts = useMemo(() => {
    const m = new Map<string, BracketCtx>();
    for (const a of tops) {
      const eligible = wallet !== '' && graph.get(a)?.isMultisig === true && planApproval(graph, a, wallet).eligible;
      m.set(a, { graph, marks, signed: eligible ? new Set([wallet]) : null, firstAt, nem });
    }
    return m;
  }, [tops, graph, marks, wallet, firstAt, nem]);

  const head = (
    <>
          <Typography variant="caption" sx={{ display: 'block', color: 'text.secondary', mb: 1.5 }}>{t(nem ? 'multisig.tree_intro_nem' : 'multisig.tree_intro')}</Typography>
          {/* The field is capped so the 「表示」 button stays close to it on a wide window. */}
          <Box sx={{ display: 'flex', gap: 1, alignItems: 'flex-start', maxWidth: 640 }}>
            <Field
              ariaLabel={t('multisig.tree_account')}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              error={problem !== null}
              helperText={problem ? t(`multisig.${problem}`) : t(nem ? 'multisig.tree_input_hint_nem' : 'multisig.tree_input_hint', { prefix: nem ? nemPrefix() : addressPrefix() })}
              htmlInput={{ autoCapitalize: 'characters', autoCorrect: 'off', spellCheck: false }}
            />
            <Button variant="contained" disabled={problem !== null} onClick={show} sx={{ py: 1, flexShrink: 0 }}>{t('multisig.tree_show')}</Button>
          </Box>
    </>
  );
  const body = (
    <>
        {failed && (
          <Alert severity="warning" sx={{ mb: 2 }} action={<Button color="inherit" size="small" onClick={() => void load()}>{t('multisig.reload')}</Button>}>
            {t('multisig.load_failed')}
          </Alert>
        )}
        {loading && <Box sx={{ display: 'flex', justifyContent: 'center', py: 3 }}><CircularProgress size={24} /></Box>}

        {!loading && !failed && (
          <Card variant="outlined" sx={{ mt: 1.5, px: 2, py: 1.5 }}>
            {!target && <Typography variant="body2" sx={{ color: 'text.secondary', textAlign: 'center', py: 1.5 }}>{t('multisig.tree_no_account')}</Typography>}
            {target && !isTree && <Typography variant="body2" sx={{ color: 'text.secondary', textAlign: 'center', py: 1.5 }}>{t('multisig.tree_none')}</Typography>}
            {isTree && (
              <>
                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mb: 1 }}>
                  <Chip size="small" label={t('multisig.tree_levels', { count: depth })} />
                  <Chip size="small" label={t('multisig.tree_accounts', { count: graph.size })} />
                  {plan?.eligible && <Chip size="small" color="success" label={plan.selfSufficient ? t('multisig.tree_alone') : t('multisig.tree_others', { count: plan.others })} />}
                </Box>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mb: 1, color: 'text.secondary' }}>
                  <ArrowForwardIcon sx={{ fontSize: 16 }} />
                  <Typography variant="caption">{t(nem ? 'multisig.tree_flow_nem' : 'multisig.tree_flow')}</Typography>
                </Box>
                {/* The bracket is scaled down to fit the width so the whole tree is visible (it only scrolls sideways when it would get too small to read). */}
                <FitWidth onSize={onSize}>
                  <Box sx={{ width: 'max-content', display: 'flex', flexDirection: 'column', gap: 3 }}>
                    {blocks.map((b) => b.kind === 'single' ? (
                      <Bracket key={b.top} ctx={contexts.get(b.top)!} address={b.top} path={new Set()} depth={0} />
                    ) : (
                      <SharedBlock key={`${b.source}:${b.tops.join(',')}`} source={b.source} tops={b.tops} contexts={contexts} />
                    ))}
                  </Box>
                </FitWidth>
                <Typography variant="caption" sx={{ display: 'block', color: 'text.secondary', mt: 1 }}>{t(nem ? 'multisig.tree_legend_nem' : 'multisig.tree_legend')}</Typography>
              </>
            )}
          </Card>
        )}
    </>
  );
  const title = t('multisig.tree_title');

  // 階層が多くて右の列に収まらないとき（wide）: 見出しとアドレス入力は右の列に残し、ツリー本体は左の列の下まで全幅で広げる（L字）。
  if (wide) {
    return (
      <>
        {/* 下のカードに1pxかぶせて、つなぎ目にすき間が出ないようにする */}
        <Box ref={rootRef} sx={{ scrollMarginTop: 16, minWidth: 0, alignSelf: { lg: 'stretch' }, mb: { lg: '-1px' }, position: 'relative' }}>
          <SectionCard sx={{
            mb: 0, height: '100%', boxSizing: 'border-box',
            // 広い画面では、下のカードとつなげて1枚の枠（L字）に見せる: 下の線と角を取る。
            borderBottomWidth: { lg: 0 }, borderBottomLeftRadius: { lg: 0 }, borderBottomRightRadius: { lg: 0 },
          }}>
            <SectionCard compact sx={{ mb: 0 }} title={title}>{head}</SectionCard>
          </SectionCard>
        </Box>
        <Box sx={{ gridColumn: '1 / -1', minWidth: 0 }}>
          {/* 上の線は、見出しのカードの下（右の列の幅）だけ消して、見出しのカードと1枚につなぐ。 */}
          <SectionCard sx={{
            mb: 0, borderTopRightRadius: { lg: 0 },
            clipPath: { lg: `polygon(0 0, calc(50% + ${GRID_GAP / 2}px) 0, calc(50% + ${GRID_GAP / 2}px) 1px, 100% 1px, 100% 100%, 0 100%)` },
          }}>{body}</SectionCard>
        </Box>
      </>
    );
  }
  return (
    <Box ref={rootRef} sx={{ scrollMarginTop: 16, minWidth: 0 }}>
      <SectionCard sx={{ mb: 0 }}>
        <SectionCard compact title={title}>
          {head}
          {body}
        </SectionCard>
      </SectionCard>
    </Box>
  );
}
