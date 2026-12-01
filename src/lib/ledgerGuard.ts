// Ledger のプロファイルの送金に付ける追加のガード（資産を守るため）。画面には依存しない純粋な判定だけ。
// 1. 初めての宛先（連絡先にも自分のアカウントにも無い）… 警告と再確認。設定「Ledgerの送金先を連絡先に限る」がオンなら送れない。
// 2. 複数モザイクの同時送金 … Ledger の画面では全部を確認しきれないので、Ledger では送れない。
// 3. ネームスペース名・公開鍵での宛先 … ノードの答えを信じて宛先が決まるので、Ledger ではアドレスの直接入力だけ。
// 5. 自分で選んだノード … 警告と再確認。
// 6. 送信直前 … Ledger の画面に出る宛先と見比べるための、宛先の先頭と末尾。
import type { Trust } from './addressBook';

export type LedgerSendBlock = 'multi_mosaic' | 'strict_unknown';

export interface LedgerSendCheck {
  /** いまのプロファイルが Ledger か。Ledger でなければ、何も制限しない。 */
  ledger: boolean;
  /** 設定「Ledgerの送金先を連絡先に限る」。 */
  strict: boolean;
  /** 宛先のマイ連絡先での扱い（自分 / ホワイトリスト / ブラックリスト / 未登録）。 */
  trust: Trust;
  /** メインのモザイクのほかに、同じ送金で送るモザイクの数。 */
  extraMosaics: number;
}

/** 送金を止める理由。止めないときは null。 */
export function ledgerSendBlock(c: LedgerSendCheck): LedgerSendBlock | null {
  if (!c.ledger) return null;
  if (c.extraMosaics > 0) return 'multi_mosaic';
  if (c.strict && c.trust === 'unknown') return 'strict_unknown';
  return null;
}

/** 初めての宛先か（Ledger のときだけ、警告と再確認を求める）。自分のアカウントとホワイトリストは、そのまま通す。 */
export function isFirstRecipient(ledger: boolean, trust: Trust): boolean {
  return ledger && trust === 'unknown';
}

/** 宛先の欄に、ネームスペース名・公開鍵を使えるか。Ledger では、アドレスの直接入力だけ。 */
export function recipientInputAllowed(ledger: boolean, kind: 'alias' | 'publicKey' | 'other'): boolean {
  return !(ledger && (kind === 'alias' || kind === 'publicKey'));
}

/** デバイスの画面と見比べるための、アドレスの先頭と末尾（ハイフン・空白は除いた大文字）。短すぎるときは全部を先頭に入れる。 */
export function addressEnds(address: string, count = 6): { head: string; tail: string } {
  const plain = address.replace(/[-\s]/g, '').toUpperCase();
  if (plain.length <= count * 2) return { head: plain, tail: '' };
  return { head: plain.slice(0, count), tail: plain.slice(-count) };
}

/** 再確認（チェック）が要る理由。空なら要らない。 */
export function ledgerReviewReasons(c: { ledger: boolean; trust: Trust; pickedNode: string }): ('first_recipient' | 'picked_node')[] {
  if (!c.ledger) return [];
  const reasons: ('first_recipient' | 'picked_node')[] = [];
  if (isFirstRecipient(c.ledger, c.trust)) reasons.push('first_recipient');
  if (c.pickedNode.trim() !== '') reasons.push('picked_node');
  return reasons;
}
