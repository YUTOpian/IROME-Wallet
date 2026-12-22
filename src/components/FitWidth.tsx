import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { Box, IconButton, Typography } from '@mui/material';
import FitScreenIcon from '@mui/icons-material/FitScreen';
import ZoomInIcon from '@mui/icons-material/ZoomIn';
import ZoomOutIcon from '@mui/icons-material/ZoomOut';
import { useTranslation } from 'react-i18next';

// ツリー（マルチシグツリー・ネームスペースのツリー）を、幅に合わせて縮小し、拡大・縮小・ドラッグで動かせる枠。

// 表示幅に合わせて縮小する下限。これより小さくなる場合は読めなくなるので、自動の縮小はやめて横スクロールにする。
export const MIN_FIT_SCALE = 0.4;
// 手で拡大・縮小するときの範囲と1回の倍率。
const MIN_ZOOM = 0.2;
const MAX_ZOOM = 2;
const ZOOM_STEP = 1.25;

/**
 * Shows its children whole: when they are wider than the available space they are scaled down to fit (never enlarged).
 * Below MIN_FIT_SCALE the text would be unreadable, so it stops shrinking and the box scrolls sideways instead.
 * The +/- buttons zoom by hand (the box scrolls when the zoomed tree is wider than the space); the fit button goes back to automatic.
 */
export default function FitWidth({ children, onSize }: { children: ReactNode; onSize?: (natural: number, avail: number) => void }) {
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
