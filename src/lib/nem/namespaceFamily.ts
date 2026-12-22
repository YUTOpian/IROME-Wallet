// 名前（"root" / "root.child"）の属するルートの下にある、すべてのネームスペース（ルート自身と、そのサブネームスペース）。
import { fetchNemOwnedNamespaces } from './api';
import type { NemOwnedNamespace } from './api';

/**
 * NIS1 には「ルートを指定してサブネームスペースを一覧する」問い合わせが無いので、持ち主（サブネームスペースを作れるのはルートの持ち主だけ）の
 * ネームスペースを読んで、そのルートの分だけに絞る。
 */
export async function fetchNemNamespaceFamily(name: string, owner: string): Promise<NemOwnedNamespace[]> {
  const root = name.split('.')[0];
  const rows = await fetchNemOwnedNamespaces(owner);
  return rows.filter((r) => r.name === root || r.name.startsWith(`${root}.`));
}
