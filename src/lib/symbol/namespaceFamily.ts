// 名前（"root" / "root.child"）の属するルートの下にある、すべてのネームスペース（ルート自身と、そのサブネームスペース）。
import { fetchNamespaceFamily } from './api';
import type { OwnedNamespace } from './api';
import { namespaceIdOf } from './dnsApi';

/** 持ち主を問わず、名前のルートの下のネームスペースを読む。名前は正規化済み（小文字・"." 区切り）であること。 */
export function fetchSymbolNamespaceFamily(name: string): Promise<OwnedNamespace[]> {
  return fetchNamespaceFamily(namespaceIdOf(name.split('.')[0]));
}
