import { useState } from 'react';
import type { ElementType } from 'react';
import { Box, ButtonBase, Dialog, DialogContent, DialogTitle, Typography } from '@mui/material';
import DnsOutlinedIcon from '@mui/icons-material/DnsOutlined';
import PetsOutlinedIcon from '@mui/icons-material/PetsOutlined';
import VerifiedOutlinedIcon from '@mui/icons-material/VerifiedOutlined';
import DrawOutlinedIcon from '@mui/icons-material/DrawOutlined';
import HowToVoteOutlinedIcon from '@mui/icons-material/HowToVoteOutlined';
import SwapHorizOutlinedIcon from '@mui/icons-material/SwapHorizOutlined';
import TerminalOutlinedIcon from '@mui/icons-material/TerminalOutlined';
import AccountBalanceOutlinedIcon from '@mui/icons-material/AccountBalanceOutlined';
import ReceiptLongOutlinedIcon from '@mui/icons-material/ReceiptLongOutlined';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import ChoiceCard, { choiceGridSx } from '../../components/ChoiceCard';
import { useAppStore } from '../../store/appStore';
import { taxAvailable } from '../../lib/tax/availability';
import { useNoKey, useSssProfile } from '../../hooks/useWatchOnly';

// サービスのタイル。onClick があれば、ページを開く代わりにそれを実行する（オプトインは、押すと事前／事後を選ぶポップアップが開く）。
interface Tile { icon: ElementType; title: string; desc: string; to: string; onClick?: () => void }

// 「サービス」: the NEM extras (SuperNode Program, Apostille, Signed message, NEMonster, Voting) gathered behind one menu entry, as tiles. Symbol has Apostille and NEMonster.
export default function ServiceHub() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const chain = useAppStore((st) => st.chain);
  const network = useAppStore((st) => st.network);
  const language = useAppStore((st) => st.language);
  // Symbol オプトイン: 事前オプトイン / 事後オプトイン を選ぶポップアップ
  const [optinChoiceOpen, setOptinChoiceOpen] = useState(false);
  // 閲覧用 / Ledger のプロファイルは、ほかのサービス（署名に秘密鍵が要るもの）が使えないので、アポスティーユ（監査・履歴・エクスプローラーだけ。作成は出ない）だけ出す。
  const keyless = useNoKey(true);
  // SSS Extension のプロファイルは、トランザクションの署名で足りるサービス（DNS・NEMonster・投票・DAO）と、コンソールが使える。
  // 署名付きメッセージは、文章そのものへの署名が要るので、SSS では使えない（出さない）。アポスティーユは、監査・履歴・エクスプローラーだけ使える（作成は出ない）。
  const sss = useSssProfile();
  // NEMonster is on both chains; the others are NEM only.
  const nemonsterTile = {
    icon: PetsOutlinedIcon,
    // Symbol 版は「NEMonster」の下に改行して「for Symbol」
    title: chain === 'symbol' ? `${t('home.nav_nemonster')}\nfor Symbol` : t('home.nav_nemonster'),
    desc: t('service.nemonster_desc', { context: chain === 'symbol' ? 'symbol' : undefined }),
    to: '/nemonster',
  };
  // Apostille (notarization) is on both chains; the text says which blockchain the hash goes to.
  const apostilleTile = { icon: VerifiedOutlinedIcon, title: t('home.nav_apostille'), desc: t('service.apostille_desc', { context: chain === 'symbol' ? 'symbol' : undefined }), to: '/apostille' };
  // DNS (a namespace's website and contacts) moved to the 「ネームスペース」 screen (the 「ネームスペース検索」 and 「DNS設定」 tabs).
  // 署名付きメッセージ (a text signed with an account's key) is on both chains.
  const signmsgTile = { icon: DrawOutlinedIcon, title: t('home.nav_signmsg'), desc: t('service.signmsg_desc'), to: '/signed-message' };
  // 投票 (polls written as 0-coin transfers) is on both chains, with the same mechanism.
  const votingTile = { icon: HowToVoteOutlinedIcon, title: t('home.nav_voting'), desc: t('service.voting_desc'), to: '/voting' };
  // DAO は Symbol だけ。ガバナンス投票・ポイント・特典・交換で、トランザクションの署名だけで動くので、秘密鍵のプロファイルと SSS Extension で使える（閲覧用 / Ledger には出さない）。
  const daoTile = { icon: AccountBalanceOutlinedIcon, title: t('home.nav_dao'), desc: t('service.dao_desc'), to: '/dao' };
  // コンソール (コードを打ち込んで動かす)。Symbol / NEM どちらでも（中身はチェーンに合わせて切り替わる）。
  const consoleTile = { icon: TerminalOutlinedIcon, title: t('home.nav_console'), desc: t('service.console_desc'), to: '/console' };
  // 並び順は Symbol と NEM でそろえる：アポスティーユ → 署名付きメッセージ → NEMonster → 投票 → コンソール、そのあとにチェーンだけのもの（Symbol: DAO / NEM: SuperNode・オプトイン）。
  const supernodeTile = { icon: DnsOutlinedIcon, title: t('home.nav_supernode'), desc: t('service.supernode_desc'), to: '/supernode' };
  // Symbol オプトイン（事前 = NEM Wallet 2.5.0 当時 / 事後 = 2.5.1 当時の画面）の体験。実際の送信はしない。
  // 1 枚にまとめてあり、押すとポップアップで事前オプトイン（/optin）か事後オプトイン（/post-optin）かを選ぶ。
  const optinTile: Tile = { icon: SwapHorizOutlinedIcon, title: t('home.nav_optin'), desc: t('service.optin_desc_all'), to: '/optin', onClick: () => setOptinChoiceOpen(true) };
  // オプトインは NEM メインネットだけ（テストネットでは出さない）。
  const nemTiles: Tile[] = [apostilleTile, signmsgTile, nemonsterTile, votingTile, consoleTile, supernodeTile, ...(network === 'mainnet' ? [optinTile] : [])];
  const symbolTiles: Tile[] = [apostilleTile, signmsgTile, nemonsterTile, votingTile, consoleTile, daoTile];
  // 確定申告（税計算）: 日本国内の確定申告向けなので、日本語のときの NEM / Symbol メインネットだけ。履歴を読むだけなので、閲覧用・SSS などのプロファイルにも出す。
  const taxTile: Tile[] = taxAvailable(language, network) ? [{ icon: ReceiptLongOutlinedIcon, title: t('home.nav_tax'), desc: t('service.tax_desc'), to: '/tax' }] : [];
  const baseTiles: Tile[] = keyless ? [apostilleTile]
    : sss ? (chain === 'symbol' ? [apostilleTile, nemonsterTile, votingTile, consoleTile, daoTile] : [apostilleTile, consoleTile])
    : chain === 'symbol' ? symbolTiles : nemTiles;
  const tiles: Tile[] = [...baseTiles, ...taxTile];
  return (
    <Box sx={{ minHeight: '100vh', pb: 4 }}>
      <Box sx={{ width: '100%', px: { xs: 2, md: 4 }, py: 2, boxSizing: 'border-box', textAlign: 'left' }}>
        <Typography sx={{ fontSize: '1.4rem', fontWeight: 400 }}>{t('home.nav_service')}</Typography>
        <Box sx={{ ...choiceGridSx, justifyContent: 'start', mt: 2, gridAutoRows: '1fr' }}>
          {tiles.map((s) => <ChoiceCard key={s.to} icon={s.icon} title={s.title} desc={s.desc} onClick={() => (s.onClick ? s.onClick() : navigate(s.to))} />)}
        </Box>
      </Box>
      <Dialog open={optinChoiceOpen} onClose={() => setOptinChoiceOpen(false)} fullWidth maxWidth="xs">
        <DialogTitle sx={{ fontWeight: 700, textAlign: 'center' }}>{t('service.optin_choose_title')}</DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 1.5, pb: 3 }}>
          {[
            { key: 'pre', title: t('service.optin_choose_pre'), desc: t('service.optin_desc'), to: '/optin' },
            { key: 'post', title: t('service.optin_choose_post'), desc: t('service.post_optin_desc'), to: '/post-optin' },
          ].map((o) => (
            <ButtonBase
              key={o.key}
              onClick={() => { setOptinChoiceOpen(false); navigate(o.to); }}
              sx={{
                display: 'block', width: '100%', textAlign: 'left', px: 2, py: 1.5, borderRadius: '16px', border: 2, borderStyle: 'solid',
                borderColor: (th) => th.irome.line, bgcolor: (th) => th.irome.cardBg,
                transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
                '&:hover': { borderColor: (th) => th.irome.accent, boxShadow: (th) => th.irome.cardShadowHover },
                '&:focus-visible': { boxShadow: (th) => `0 0 0 3px ${th.irome.accent}` },
              }}
            >
              <Typography sx={{ fontWeight: 700, fontSize: '1.05rem', mb: 0.5 }}>{o.title}</Typography>
              <Typography sx={{ fontSize: '0.85rem', color: 'text.secondary' }}>{o.desc}</Typography>
            </ButtonBase>
          ))}
        </DialogContent>
      </Dialog>
    </Box>
  );
}
