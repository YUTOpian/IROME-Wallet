import { useEffect, useState } from 'react';
import { useAppStore } from '../store/appStore';
import { checkNode, onNodeSwitched, resolveNode } from '../lib/symbol/api';
import { checkNemNode, resolveNemNode } from '../lib/nem/api';

const CHECK_INTERVAL_MS = 30_000;
const RECHECK_EVENT = 'symne:node-recheck';

/** 使っている画面すべてで、接続中のノードをすぐ確かめ直す。 */
export function recheckNodeStatus(): void {
  window.dispatchEvent(new Event(RECHECK_EVENT));
}

type State = { url: string; status: 'checking' | 'ok' | 'down' };

/** 接続中のノードと、その状態。 */
export function useNodeStatus(): State {
  const chain = useAppStore((s) => s.chain);
  const network = useAppStore((s) => s.network);
  // ノードの設定が変わったら、すぐ確かめ直す。
  const symbolNodes = useAppStore((s) => s.customNodes);
  const nemNodes = useAppStore((s) => s.nemCustomNodes);
  const mijinParams = useAppStore((s) => s.mijinParams);
  const [node, setNode] = useState<State>({ url: '', status: 'checking' });

  useEffect(() => {
    let cancelled = false;
    let run = 0; // 後から始めた確認の結果だけを使う
    const check = async () => {
      const current = ++run;
      let url = '';
      let ok = false;
      try {
        url = chain === 'nem' ? await resolveNemNode() : await resolveNode();
        ok = chain === 'nem' ? await checkNemNode(url, network) : await checkNode(url, network);
      } catch {
        ok = false;
      }
      if (!cancelled && current === run) setNode({ url, status: ok ? 'ok' : 'down' });
    };
    setNode({ url: '', status: 'checking' });
    void check();
    const again = () => { if (document.visibilityState !== 'hidden') void check(); };
    const timer = window.setInterval(again, CHECK_INTERVAL_MS);
    const offSwitched = onNodeSwitched(() => { void check(); });
    window.addEventListener('online', again);
    window.addEventListener(RECHECK_EVENT, again);
    window.addEventListener('offline', again);
    document.addEventListener('visibilitychange', again);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      offSwitched();
      window.removeEventListener('online', again);
      window.removeEventListener(RECHECK_EVENT, again);
      window.removeEventListener('offline', again);
      document.removeEventListener('visibilitychange', again);
    };
  }, [chain, network, symbolNodes, nemNodes, mijinParams]);

  return node;
}
