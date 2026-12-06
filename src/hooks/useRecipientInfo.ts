import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { WalletsHelper } from '../lib/storage';
import { fetchRecipientInfo, fetchTransfersWith } from '../lib/symbol/api';
import type { RecipientInfo, SymbolTransfer } from '../lib/symbol/api';
import { fetchNemRecipientInfo, fetchNemTransfersWith } from '../lib/nem/recipient';
import { activeNetworkByte, isValidChainAddress, normalizeChainAddress } from '../lib/chainApi';
import { useAppStore } from '../store/appStore';

/**
 * 確認画面に出す「相手のアドレスの情報」（残高・モザイク・ネームスペース・自分との直近のやり取り・自分のアカウントか）を読む。
 * 送る画面（pages/top/SendForm.tsx）が入力中に読んでいるものと同じ内容を、アドレスが決まっている画面向けにまとめたもの。
 * アドレスが空・このネットワークのものでないときは何も読まず valid が false になる。
 */
export function useRecipientInfo(address: string) {
  const { t } = useTranslation();
  const network = useAppStore((s) => s.network);
  const chain = useAppStore((s) => s.chain);
  const isNem = chain === 'nem';

  const normalized = address.trim() === '' ? '' : normalizeChainAddress(address);
  const valid = normalized !== '' && isValidChainAddress(normalized, activeNetworkByte());

  const [recipient, setRecipient] = useState<RecipientInfo | null | 'loading'>(null);
  const [history, setHistory] = useState<SymbolTransfer[] | null | 'loading'>(null);
  const [ownMatch, setOwnMatch] = useState<{ active: boolean; name: string } | null>(null);

  // 自分のアカウントか（アクティブなものか、この端末の別のアカウントか）。
  useEffect(() => {
    if (!valid) { setOwnMatch(null); return undefined; }
    let cancelled = false;
    (async () => {
      try {
        const [active, all] = await Promise.all([WalletsHelper.getActive(), WalletsHelper.gets()]);
        const hit = all.find((w) => w.chain === chain && normalizeChainAddress(w.address) === normalized);
        if (cancelled) return;
        if (!hit) { setOwnMatch(null); return; }
        const name = hit.accountName || (hit.accountIndex !== null ? t('wallet.account_index', { index: hit.accountIndex }) : hit.name);
        setOwnMatch({ active: active?.id === hit.id, name });
      } catch (e) {
        console.error('Failed to check own wallets', e);
        if (!cancelled) setOwnMatch(null);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valid, normalized, network]);

  // 相手の情報。
  useEffect(() => {
    if (!valid) { setRecipient(null); return undefined; }
    let cancelled = false;
    setRecipient('loading');
    (async () => {
      try {
        const info = isNem ? await fetchNemRecipientInfo(normalized) : await fetchRecipientInfo(normalized);
        if (!cancelled) setRecipient(info);
      } catch (e) {
        console.error('Failed to load recipient info', e);
        if (!cancelled) setRecipient(null);
      }
    })();
    return () => { cancelled = true; };
  }, [valid, normalized, network, isNem]);

  // 自分との過去のやり取り（相手の公開鍵が分かってから読む）。
  const recipientKey = recipient !== null && recipient !== 'loading' ? recipient.publicKey : null;
  const settled = recipient !== 'loading';
  useEffect(() => {
    if (!valid) { setHistory(null); return undefined; }
    if (!settled) return undefined;
    let cancelled = false;
    setHistory('loading');
    (async () => {
      try {
        const wallet = await WalletsHelper.getActive();
        if (!wallet) { if (!cancelled) setHistory(null); return; }
        const list = isNem
          ? await fetchNemTransfersWith(wallet.address, normalized)
          : await fetchTransfersWith(wallet.address, wallet.publicKey, normalized, recipientKey);
        if (!cancelled) setHistory(list);
      } catch (e) {
        console.error('Failed to load history with recipient', e);
        if (!cancelled) setHistory(null);
      }
    })();
    return () => { cancelled = true; };
  }, [valid, settled, recipientKey, normalized, network, isNem]);

  return { valid, address: normalized, recipient, history, ownMatch };
}
