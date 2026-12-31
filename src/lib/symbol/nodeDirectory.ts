import { getNetworkConfig } from './network';
import type { SymbolNetwork } from './constants';

export interface DirectoryNode {
  url: string;
  /** NodeWatch が調べた時点の状態。分からなければ true。 */
  healthy: boolean;
  height: number;
}

type Raw = { endpoint?: unknown; isHealthy?: unknown; height?: unknown; roles?: unknown };

/** NodeWatch の2つの一覧（ピアと API 専用）から、ブラウザで使える https の API ノードを重複なく取り出す。 */
export function toDirectory(lists: unknown[]): DirectoryNode[] {
  const found = new Map<string, DirectoryNode>();
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const n of list as Raw[]) {
      if (typeof n?.endpoint !== 'string' || !(Number(n.roles) & 2)) continue;
      const url = n.endpoint.replace(/\/+$/, '');
      if (!/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(url)) continue;
      found.set(url, { url, healthy: n.isHealthy !== false, height: Number(n.height) || 0 });
    }
  }
  return [...found.values()].sort((a, b) => Number(b.healthy) - Number(a.healthy) || a.url.localeCompare(b.url));
}

/** ネットワークの全ノードの一覧。取れなければ例外。 */
export async function fetchNodeDirectory(network: SymbolNetwork): Promise<DirectoryNode[]> {
  const peers = getNetworkConfig(network).nodeWatch;
  if (!peers) return [];
  const get = async (url: string): Promise<unknown> => {
    const res = await fetch(`${url}?only_ssl=true&limit=0`, { signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  };
  const results = await Promise.allSettled([get(peers), get(peers.replace(/peer$/, 'api'))]);
  const lists = results.flatMap((x) => (x.status === 'fulfilled' ? [x.value] : []));
  const nodes = toDirectory(lists);
  if (nodes.length === 0) throw new Error('node directory unavailable');
  return nodes;
}
