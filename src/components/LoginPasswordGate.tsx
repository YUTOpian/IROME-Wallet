import { useEffect, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { WalletsHelper } from '../lib/storage';
import { isLoginUnlocked, markLoginUnlocked } from '../lib/loginLock';
import PasswordDialog from './PasswordDialog';

// パスワードを求めない画面。スタート画面とプロファイル選択画面は、どのプロファイルも開いていない（プロファイルの名前が見えるだけ）。
// プロファイル選択では、プロファイルを選んだときに WalletSelect がパスワードを求める。
// 新しいプロファイルを作る・取り込む画面も、まだどのプロファイルも開いていない（「パスワードを忘れた」からプロファイル選択へ来て、
// 新規プロファイルを作る人が、前回のプロファイルのパスワードを求められないように）。
const UNGATED_PATHS = new Set([
  '/welcome',
  '/wallet/select',
  // パスワードが無いプロファイルに、パスワードを設定させる画面（PasswordExposureGuard が移す）。ここで求めても確認できない。
  '/wallet/password-required',
  // プロファイルの設定画面は、プロファイル選択画面からだけ入る（開く対象は、選んだプロファイル。前回のプロファイルではない）。
  // ここで求めると、起動時の画面がホーム画面のとき、選択画面へ逃げたあとに前回のプロファイルのパスワードを求められてしまう。
  // 鍵に触る操作（バックアップ・パスワード変更・公式形式の書き出し）は、それぞれの画面・ダイアログでパスワードを求める。
  '/wallet/settings',
  // 設定画面から進むバックアップの2画面も同じ。選んだプロファイルが対象で、パスワードは WalletBackupCaution が求め、WalletBackup へ渡す。
  '/wallet/backup_caution',
  '/wallet/backup',
  '/wallet/new',
  '/wallet/watch',
  // 税計算は、プロファイルを使わない（入力したアドレスの履歴を読むだけ）。
  '/tax',
  // 署名付きメッセージも同じ。署名するときに、選んだアカウントのパスワードを求める。
  '/signed-message',
  '/wallet/creation/name',
  '/wallet/creation/mnemonic',
  '/wallet/creation/accounts',
  '/wallet/creation/new',
  '/wallet/creation/end',
  '/wallet/login/import',
  '/wallet/login/accounts',
  '/wallet/login/name',
  '/wallet/login/end',
  // オフライントランザクションも、プロファイル選択画面から入る。どのプロファイルも開かずに使える（画面の中に、チェーンの切り替えとアカウントの選択がある）ので、
  // 入るときにはパスワードを求めない。署名するとき（転送・連署）は、それぞれの画面で、署名するアカウントのパスワードを求める。
  '/offline',
  '/offline/sign',
  '/offline/cosign',
  '/offline/import',
  '/offline-sign',
  // 「署名・連署QR」はオフライントランザクションの画面から開く。
  '/signqr',
]);

/**
 * プロファイルのパスワードを、まだ入力していないのに開かれた画面（プロファイル選択を通らない入り方）の上に、ポップアップで求める。
 * 通らない入り方の例: 設定「起動時の画面」がホーム画面（'last'）、画面のURLを直接開く・読み込み直す、ログアウトしたあとにブラウザの「戻る」で戻る。
 * 入力済みかどうかはメモリ上だけで持つ（loginLock）。ログアウトで消え、ページを読み込み直しても消える。
 * ポップアップの外を押す・戻る・「パスワードを忘れた／プロファイル選択へ」・入力ミスの上限のときは、プロファイル選択画面へ移る（パスワードは通らない）。
 * スタート画面・プロファイル選択画面では何も求めない（プロファイルを選ぶときに求める）。
 * 閲覧用・SSS のプロファイル（守る鍵が無い）では何もしない。
 */
export default function LoginPasswordGate({ children }: { children: ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const ungated = UNGATED_PATHS.has(location.pathname);
  // 入力が要るプロファイルのキー。要らないときは null。
  const [askKey, setAskKey] = useState<string | null>(null);

  useEffect(() => {
    if (ungated) {
      setAskKey(null);
      return;
    }
    let cancelled = false;
    (async () => {
      let next: string | null = null;
      try {
        const wallet = await WalletsHelper.getActiveAny();
        if (wallet && !wallet.keyless && !isLoginUnlocked(wallet.profileKey)) {
          next = wallet.profileKey;
        }
      } catch (e) {
        // 確認できないときに、パスワードを素通りさせない。
        console.error('LoginPasswordGate: failed to check the profile password state', e);
        next = '';
      }
      if (!cancelled) setAskKey(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [location.pathname, ungated]);

  return (
    <>
      {children}
      <PasswordDialog
        open={askKey !== null}
        mode="check"
        popup
        profileKey={askKey || undefined}
        onClose={() => {}}
        onCancel={() => navigate('/wallet/select', { replace: true })}
        cancelLabel={t('wallet.login_password_forgot')}
        onPass={() => {
          if (askKey) markLoginUnlocked(askKey);
          setAskKey(null);
        }}
      />
    </>
  );
}
