// ネームスペースのツリー（"root" → "root.child" → "root.child.grand"）を、名前の並びから組み立てる。Symbol・NEM 共通。

export interface NsTreeSource {
  /** 完全な名前（"root.child"）。 */
  name: string;
}

export interface NsTreeNode<T extends NsTreeSource> {
  /** 完全な名前。 */
  name: string;
  /** 最後の区切りだけ（"child"）。 */
  label: string;
  /** 1 = ルート。 */
  depth: number;
  /** 取得したデータ。親だけ無いとき（期限切れで一覧から外れた等）に補った親は null。 */
  item: T | null;
  children: NsTreeNode<T>[];
}

const byLabel = <T extends NsTreeSource>(a: NsTreeNode<T>, b: NsTreeNode<T>) => a.label.localeCompare(b.label);

/**
 * 名前の一覧から、ルートごとの木を作る。親が一覧に無い名前があれば、親（ルートまで）を item=null の枠で補う。
 * 同じ名前が 2 回あれば、先に出たほうを使う。ルートも子も名前順。
 */
export function buildNamespaceForest<T extends NsTreeSource>(items: readonly T[]): NsTreeNode<T>[] {
  const nodes = new Map<string, NsTreeNode<T>>();
  const roots: NsTreeNode<T>[] = [];

  const ensure = (name: string): NsTreeNode<T> => {
    const existing = nodes.get(name);
    if (existing) return existing;
    const dot = name.lastIndexOf('.');
    const node: NsTreeNode<T> = {
      name,
      label: dot < 0 ? name : name.slice(dot + 1),
      depth: name.split('.').length,
      item: null,
      children: [],
    };
    nodes.set(name, node);
    if (dot < 0) roots.push(node);
    else ensure(name.slice(0, dot)).children.push(node);
    return node;
  };

  for (const item of items) {
    if (item.name === '') continue;
    const node = ensure(item.name);
    if (node.item === null) node.item = item;
  }

  const sortAll = (list: NsTreeNode<T>[]) => {
    list.sort(byLabel);
    for (const n of list) sortAll(n.children);
  };
  sortAll(roots);
  return roots;
}

/** 木の中の名前の数（補った親も含む）。 */
export function countTreeNodes<T extends NsTreeSource>(forest: readonly NsTreeNode<T>[]): number {
  return forest.reduce((sum, n) => sum + 1 + countTreeNodes(n.children), 0);
}
