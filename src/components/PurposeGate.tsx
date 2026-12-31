import { useEffect } from 'react';
import type { ReactElement } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { externalSigner } from '../lib/sss';
import { getProfilePurpose, PURPOSE_PATHS } from '../lib/profilePurpose';
import { useAppStore } from '../store/appStore';

// 投票・コンソール・NEMonster は、その用途で作ったプロファイルだけが開く（ウォレットのプロファイルは Home へ）。
const PURPOSE_ONLY = [PURPOSE_PATHS.voting, PURPOSE_PATHS.console, PURPOSE_PATHS.nemonster];

// ウォレット以外の用途のプロファイルは、その画面と、設定・プロファイルの画面・オフライントランザクションだけを開く。
// チェーン・ネットワークは、作ったときのもの（上のバーで切り替えたら、そのもの）にそろえる。
const COMMON = ['/settings', '/wallet/', '/offline', '/signqr', '/tax', '/signed-message', '/send/'];

export default function PurposeGate({ children }: { children: ReactElement }) {
  const { pathname } = useLocation();
  const profileKey = useAppStore((s) => s.activeProfileKey);
  const chain = useAppStore((s) => s.chain);
  const network = useAppStore((s) => s.network);
  const info = profileKey ? getProfilePurpose(profileKey) : null;
  const common = COMMON.some((p) => pathname.startsWith(p));
  const mismatch = info !== null && !common && (chain !== info.chain || network !== info.network);

  useEffect(() => {
    if (!mismatch || !info) return;
    const app = useAppStore.getState();
    app.setNetwork(info.network);
    app.setChain(info.chain);
  }, [mismatch, info]);

  if (common) return children;
  // Kusabit Wallet は機能選択画面から開くので、用途を持たないプロファイルでも通す。
  if (!info) return externalSigner() !== 'kusabit' && PURPOSE_ONLY.some((p) => pathname === p || pathname.startsWith(`${p}/`)) ? <Navigate to="/top" replace /> : children;
  const home = PURPOSE_PATHS[info.purpose];
  if (pathname !== home && !pathname.startsWith(`${home}/`)) return <Navigate to={home} replace />;
  return mismatch ? <></> : children;
}
