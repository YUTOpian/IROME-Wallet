import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Box, Chip, IconButton, Link as MuiLink, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import RemoveIcon from '@mui/icons-material/Remove';
import { useTranslation } from 'react-i18next';
import FitWidth from './FitWidth';
import { buildNamespaceForest, countTreeNodes } from '../lib/namespaceTree';
import type { NsTreeNode } from '../lib/namespaceTree';
import { cardRadius } from '../theme/cardRadius';

// 「ネームスペースのツリー」: ルートから、サブネームスペースが枝分かれしていく様子を、マルチシグツリーと同じトーナメント表の形で描く。
// 左がルート、右へ向かって子・孫（Symbol も NEM も、ルートの下に 2 段まで）。保有ネームスペースと、ネームスペース検索で使う。
// 見るだけの部品：何を載せるか（期限やエイリアスの文字）は呼ぶ側が entries に入れる。

export interface NamespaceTreeEntry {
  /** 完全な名前（"root.child"）。 */
  name: string;
  expired?: boolean;
  /** 名前の下に出す小さな行（期限、エイリアスなど）。 */
  lines?: string[];
  /** 名前を押したときに開くページ（エクスプローラー）。 */
  href?: string;
}

// Bracket geometry: the width of the gap between two columns (the connector lives in it), the line, and the box.
const GAP = 28;
const LINE = 2;
const CARD_W = 220;
const LINE_COLOR = 'text.disabled';

interface Ctx {
  highlight: string;
}

function NodeBox({ ctx, node, open, onToggle }: { ctx: Ctx; node: NsTreeNode<NamespaceTreeEntry>; open: boolean; onToggle: () => void }) {
  const { t } = useTranslation();
  const entry = node.item;
  const target = node.name === ctx.highlight;
  const hasChildren = node.children.length > 0;
  const label = (
    <Typography component="span" sx={{ fontWeight: 700, fontFamily: 'monospace', fontSize: '1rem', wordBreak: 'break-all' }}>{node.label}</Typography>
  );
  return (
    <Box
      title={node.name}
      sx={{
        width: CARD_W, flexShrink: 0, boxSizing: 'border-box', textAlign: 'left',
        px: 1, py: 0.75, borderRadius: cardRadius, border: 2,
        borderStyle: entry === null ? 'dashed' : 'solid',
        borderColor: entry === null ? 'divider' : node.depth === 1 ? 'primary.main' : 'divider',
        bgcolor: target ? 'action.selected' : (th) => th.irome.cardBg,
        opacity: entry?.expired ? 0.65 : 1,
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, minHeight: 28 }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          {entry?.href ? <MuiLink href={entry.href} target="_blank" rel="noopener" underline="hover">{label}</MuiLink> : label}
        </Box>
        {hasChildren && (
          <IconButton size="small" onClick={onToggle} aria-label={open ? t('namespace.tree_collapse') : t('namespace.tree_expand')}
            sx={{ border: 1, borderColor: 'divider', p: 0.25 }}>
            {open ? <RemoveIcon sx={{ fontSize: 14 }} /> : <AddIcon sx={{ fontSize: 14 }} />}
          </IconButton>
        )}
      </Box>
      {node.depth > 1 && (
        <Typography variant="caption" sx={{ display: 'block', color: 'text.secondary', fontFamily: 'monospace', wordBreak: 'break-all', lineHeight: 1.3 }}>{node.name}</Typography>
      )}
      {entry?.lines?.map((line) => (
        <Typography key={line} variant="caption" sx={{ display: 'block', color: 'text.secondary', wordBreak: 'break-all', lineHeight: 1.4 }}>{line}</Typography>
      ))}
      {(target || entry === null || entry.expired || (hasChildren && !open)) && (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, mt: 0.5 }}>
          {target && <Chip size="small" color="primary" label={t('namespace.tree_target')} />}
          {entry?.expired && <Chip size="small" color="error" variant="outlined" label={t('namespace.expired')} />}
          {entry === null && <Chip size="small" variant="outlined" label={t('namespace.tree_missing')} />}
          {hasChildren && !open && <Chip size="small" variant="outlined" label={t('namespace.tree_folded', { count: countTreeNodes(node.children) })} />}
        </Box>
      )}
    </Box>
  );
}

/**
 * A namespace and, to its right, its sub-namespaces (each one a branch of its own).
 * The connectors are plain borders: a short line out of the box, a vertical bar joining the children, and one line into every child.
 */
function Branch({ ctx, node }: { ctx: Ctx; node: NsTreeNode<NamespaceTreeEntry> }) {
  const [open, setOpen] = useState(true);
  const half = `${GAP / 2}px`;
  const line = { content: '""', position: 'absolute', borderColor: LINE_COLOR } as const;
  const kids = node.children;
  return (
    <Box sx={{ display: 'flex', alignItems: 'center' }}>
      <NodeBox ctx={ctx} node={node} open={open} onToggle={() => setOpen((o) => !o)} />
      {open && kids.length > 0 && (
        <>
          {/* the line out of this namespace, over to the bar that joins its children */}
          <Box sx={{ width: half, height: LINE, flexShrink: 0, position: 'relative', '&::after': { ...line, left: 0, right: 0, top: 0, borderTop: LINE } }} />
          <Box sx={{ display: 'flex', flexDirection: 'column' }}>
            {kids.map((c, i) => (
              <Box
                key={c.name}
                sx={{
                  position: 'relative', display: 'flex', alignItems: 'center', py: 0.75, pl: half,
                  '&::after': { ...line, left: 0, top: '50%', width: half, borderTop: LINE, transform: `translateY(-${LINE / 2}px)` },
                  ...(kids.length > 1 && {
                    '&::before': { ...line, left: `-${LINE / 2}px`, width: 0, borderLeft: LINE, top: i === 0 ? '50%' : 0, bottom: i === kids.length - 1 ? '50%' : 0 },
                  }),
                }}
              >
                <Branch ctx={ctx} node={c} />
              </Box>
            ))}
          </Box>
        </>
      )}
    </Box>
  );
}

/** ネームスペースの木（ルートが複数なら、ルートごとに上から順に並べる）。 */
export default function NamespaceTree({ entries, highlight = '', footer }: { entries: readonly NamespaceTreeEntry[]; highlight?: string; footer?: ReactNode }) {
  const { t } = useTranslation();
  const forest = useMemo(() => buildNamespaceForest(entries), [entries]);
  const ctx = useMemo<Ctx>(() => ({ highlight }), [highlight]);
  return (
    <Box>
      <Typography variant="caption" sx={{ display: 'block', color: 'text.secondary', mb: 1 }}>{t('namespace.tree_intro')}</Typography>
      <FitWidth>
        <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 1.5 }}>
          {forest.map((root) => <Branch key={root.name} ctx={ctx} node={root} />)}
        </Box>
      </FitWidth>
      {footer}
    </Box>
  );
}
