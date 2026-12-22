import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Alert, Box, CircularProgress, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import NamespaceTree from './NamespaceTree';
import type { NamespaceTreeEntry } from './NamespaceTree';
import { explorerNamespaceUrl } from '../lib/symbol/api';
import type { OwnedNamespace } from '../lib/symbol/api';
import { fetchSymbolNamespaceFamily } from '../lib/symbol/namespaceFamily';
import { nemExplorerNamespaceUrl } from '../lib/nem/api';
import type { NemOwnedNamespace } from '../lib/nem/api';
import { fetchNemNamespaceFamily } from '../lib/nem/namespaceFamily';

// Symbol と NEM のネームスペースの行（保有一覧・検索の結果）を、NamespaceTree に載せる形にして描く。

const shorten = (s: string) => (s.length > 18 ? `${s.slice(0, 8)}…${s.slice(-6)}` : s);

/** Symbol: ルートには期限、エイリアスがあればその行。 */
export function SymbolNamespaceTree({ rows, highlight = '' }: { rows: readonly OwnedNamespace[]; highlight?: string }) {
  const { t, i18n } = useTranslation();
  const entries = useMemo<NamespaceTreeEntry[]>(() => rows.map((r) => {
    const lines: string[] = [];
    if (r.depth === 1) {
      lines.push(t('namespace.tree_expires', {
        date: r.eternal || r.expiresAtMs === null ? t('namespace.eternal') : new Date(r.expiresAtMs).toLocaleDateString(i18n.language),
      }));
    }
    if (r.aliasType !== 'none' && r.alias !== '') {
      lines.push(`${r.aliasType === 'mosaic' ? t('namespace.alias_mosaic') : t('namespace.alias_address')}: ${shorten(r.alias)}`);
    }
    return { name: r.name, expired: r.expired, lines, href: explorerNamespaceUrl(r.name) };
  }), [rows, t, i18n.language]);
  return <NamespaceTree entries={entries} highlight={highlight} />;
}

/** NEM: ルートには（おおよその）期限。 */
export function NemNamespaceTree({ rows, highlight = '' }: { rows: readonly NemOwnedNamespace[]; highlight?: string }) {
  const { t, i18n } = useTranslation();
  const entries = useMemo<NamespaceTreeEntry[]>(() => rows.map((r) => ({
    name: r.name,
    expired: r.expired,
    lines: r.depth === 1 ? [t('namespace.tree_expires', { date: new Date(r.expiresAtMs).toLocaleDateString(i18n.language) })] : [],
    href: nemExplorerNamespaceUrl(r.name),
  })), [rows, t, i18n.language]);
  return <NamespaceTree entries={entries} highlight={highlight} />;
}

type Load<T> = { state: 'loading' } | { state: 'failed' } | { state: 'done'; rows: T[] };

/** 検索した名前のルートの下を読んで、ツリーにする（Symbol）。名前が変われば読み直す。 */
export function SymbolFamilyTree({ name }: { name: string }) {
  const [load, setLoad] = useState<Load<OwnedNamespace>>({ state: 'loading' });
  useEffect(() => {
    let cancelled = false;
    setLoad({ state: 'loading' });
    fetchSymbolNamespaceFamily(name)
      .then((rows) => { if (!cancelled) setLoad({ state: 'done', rows }); })
      .catch((e) => { console.error('Failed to load the namespace tree', e); if (!cancelled) setLoad({ state: 'failed' }); });
    return () => { cancelled = true; };
  }, [name]);
  return <FamilyBody load={load}>{(rows) => <SymbolNamespaceTree rows={rows} highlight={name} />}</FamilyBody>;
}

/** 同じく NEM。NIS1 は持ち主のネームスペースから絞るので、持ち主のアドレスも渡す。 */
export function NemFamilyTree({ name, owner }: { name: string; owner: string }) {
  const [load, setLoad] = useState<Load<NemOwnedNamespace>>({ state: 'loading' });
  useEffect(() => {
    let cancelled = false;
    setLoad({ state: 'loading' });
    fetchNemNamespaceFamily(name, owner)
      .then((rows) => { if (!cancelled) setLoad({ state: 'done', rows }); })
      .catch((e) => { console.error('Failed to load the namespace tree', e); if (!cancelled) setLoad({ state: 'failed' }); });
    return () => { cancelled = true; };
  }, [name, owner]);
  return <FamilyBody load={load}>{(rows) => <NemNamespaceTree rows={rows} highlight={name} />}</FamilyBody>;
}

function FamilyBody<T extends { name: string }>({ load, children }: { load: Load<T>; children: (rows: T[]) => ReactNode }) {
  const { t } = useTranslation();
  if (load.state === 'loading') {
    return <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 1.5, color: 'text.secondary' }}><CircularProgress size={18} /><Typography variant="body2">{t('namespace.tree_loading')}</Typography></Box>;
  }
  if (load.state === 'failed') return <Alert severity="warning">{t('namespace.tree_failed')}</Alert>;
  if (load.rows.length === 0) return <Alert severity="info">{t('namespace.tree_failed')}</Alert>;
  const onlyRoot = load.rows.length === 1;
  return (
    <>
      {children(load.rows)}
      {onlyRoot && <Typography variant="caption" sx={{ display: 'block', color: 'text.secondary', mt: 1 }}>{t('namespace.tree_alone')}</Typography>}
    </>
  );
}
