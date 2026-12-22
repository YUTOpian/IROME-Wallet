// ネームスペースのツリーの組み立て。Run: npx tsx dev-tests/namespace-tree.test.ts
import { buildNamespaceForest, countTreeNodes } from '../src/lib/namespaceTree';

let fails = 0, checks = 0;
function ok(cond: boolean, what: string, extra?: unknown) { checks++; if (!cond) { fails++; console.log('FAIL:', what, extra ?? ''); } }

const mk = (name: string) => ({ name });

// 親子がそろっている
{
  const f = buildNamespaceForest([mk('b'), mk('a.y'), mk('a'), mk('a.x'), mk('a.x.deep')]);
  ok(f.length === 2, 'two roots', f.length);
  ok(f[0].name === 'a' && f[1].name === 'b', 'roots sorted');
  ok(f[0].children.map((c) => c.label).join() === 'x,y', 'children sorted');
  ok(f[0].children[0].children[0].name === 'a.x.deep' && f[0].children[0].children[0].depth === 3, 'grandchild');
  ok(f[0].item !== null && f[0].children[0].item !== null, 'items kept');
  ok(countTreeNodes(f) === 5, 'count', countTreeNodes(f));
}

// 親が一覧に無い → 親を補う（item = null）
{
  const f = buildNamespaceForest([mk('a.x.deep')]);
  ok(f.length === 1 && f[0].name === 'a' && f[0].item === null, 'missing root filled');
  ok(f[0].children[0].name === 'a.x' && f[0].children[0].item === null, 'missing parent filled');
  ok(f[0].children[0].children[0].item?.name === 'a.x.deep', 'leaf has item');
}

// 後から親が来ても、補った枠にデータが入る／重複は先勝ち／空の名前は無視
{
  const first = { name: 'a', tag: 1 };
  const f = buildNamespaceForest([{ name: 'a.x' }, first, { name: 'a', tag: 2 }, { name: '' }]);
  ok(f.length === 1 && (f[0].item as { tag?: number } | null)?.tag === 1, 'first wins, placeholder filled', f);
  ok(countTreeNodes(f) === 2, 'empty ignored');
}

ok(buildNamespaceForest([]).length === 0, 'empty list');

console.log(fails === 0 ? `OK (${checks} checks)` : `${fails} FAILED of ${checks}`);
process.exit(fails === 0 ? 0 : 1);
