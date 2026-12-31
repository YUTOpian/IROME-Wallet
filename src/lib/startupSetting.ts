// 「アプリを起動したときに、どの画面から始めるか」の設定。アプリ全体で1つ（プロファイルごとではない）。
// 既定は 'select'。localStorage の kasane.startup に保存する。
//   - 'select' : プロファイル選択画面（/wallet/select。ウェルカム画面を兼ねる）から始める
//   - 'last'   : プロファイルのホーム画面（/top）へ直接入る。チェーンは前回使っていたもの
// プロファイルが1件も無いとき（はじめて開くとき）は、必ずプロファイル選択画面から始める。
// 以前の 'welcome'（スタート画面）の保存値は 'select' と同じ扱い。
export type StartupTarget = 'select' | 'last';

export const STARTUP_TARGETS: StartupTarget[] = ['select', 'last'];

const KEY = 'kasane.startup';

export function getStartupTarget(): StartupTarget {
  try {
    return localStorage.getItem(KEY) === 'last' ? 'last' : 'select';
  } catch {
    return 'select';
  }
}

export function setStartupTarget(target: StartupTarget): void {
  try {
    if (target === 'select') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, target);
  } catch {
    // localStorage が使えない環境では保存できない（常にプロファイル選択画面から始まる）。
  }
}
