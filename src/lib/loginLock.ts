// ログイン後の「パスワード入力済み」の記録（メモリ上だけ）。
// パスワードは、プロファイルを選ぶたびに求める（WalletSelect）。選ばずに直接開いた画面（起動時の画面がホーム画面のとき、URLの直接入力、ログアウト後の「戻る」など）は、
// 開いた画面の上に LoginPasswordGate がポップアップで求める。入力済みかどうかはメモリ上だけで持つので、ページを読み込み直す（=アプリを開き直す）と、また求める。
// 以前あった「ログインのたびにパスワードを求める」の設定（プロファイルごとのオン／オフ）は廃止した。
const unlocked = new Set<string>();

export function isLoginUnlocked(profileKey: string): boolean {
  return unlocked.has(profileKey);
}

export function markLoginUnlocked(profileKey: string): void {
  unlocked.add(profileKey);
}

// ログアウトしたとき、すべてのプロファイルの「パスワード入力済み」を消す。ログアウト後は、どのプロファイルも、また開くときにパスワードを求める
// （作った・取り込んだばかりのプロファイルも同じ。ログアウト前の記録が残って、パスワードなしで開けてしまわないように）。
export function lockAllLogins(): void {
  unlocked.clear();
}

// 旧設定が localStorage に残したキーの接頭辞。プロファイルを削除したときに、残りを消すために使う。
export const LOGIN_PASSWORD_KEY_PREFIX = 'kasane.loginPassword.';
