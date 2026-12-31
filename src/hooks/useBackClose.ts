import { useEffect, useRef, useState } from 'react';

interface Watcher { onclose: (() => void) | null; destroy: () => void }

/**
 * パネルを開いている間、Android の戻るキー・戻るスワイプを「パネルを閉じる」にする。
 * CloseWatcher を使うので、ブラウザの履歴は増やさない。未対応のブラウザでは何もしない。
 */
export function useBackClose(open: boolean, onClose: () => void) {
  const latest = useRef(onClose);
  const [round, setRound] = useState(0);
  useEffect(() => { latest.current = onClose; });
  useEffect(() => {
    const Ctor = (window as unknown as { CloseWatcher?: new () => Watcher }).CloseWatcher;
    if (!open || !Ctor) return;
    let watcher: Watcher;
    try { watcher = new Ctor(); } catch { return; }
    // 閉じられない状態（ノード追加中など）なら、次の「戻る」のために作り直す。
    watcher.onclose = () => { latest.current(); setRound((n) => n + 1); };
    return () => watcher.destroy();
  }, [open, round]);
}
