// BIP39 mnemonic + SLIP-0010 (ed25519) derivation as used by Symbol wallets.
//   path: m/44'/4343'/<account>'/0'/0'   (4343 = Symbol's registered SLIP-44 coin type)
//   公式Symbolウォレットのテストネットは、同じ形でコイン種別だけ 1 を使う（m/44'/1'/<account>'/0'/0'）。
import { generateMnemonic, validateMnemonic, mnemonicToSeedSync } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english.js';
import { hmac } from '@noble/hashes/hmac.js';
import { sha512 } from '@noble/hashes/sha2.js';
import { bytesToHex, keyPairFromPrivateKey } from './crypto';
import { SIP3939_WORDLIST } from './sip3939Wordlist';
import type { SymbolKeyPair } from './crypto';

const HARDENED = 0x80000000;

export function slip10Ed25519(seed: Uint8Array, path: number[]): Uint8Array {
  let digest = hmac(sha512, new TextEncoder().encode('ed25519 seed'), seed);
  let key = digest.slice(0, 32);
  let chain = digest.slice(32);
  for (const index of path) {
    const data = new Uint8Array(37);
    data[0] = 0;
    data.set(key, 1);
    new DataView(data.buffer).setUint32(33, (index | HARDENED) >>> 0, false);
    digest = hmac(sha512, chain, data);
    key = digest.slice(0, 32);
    chain = digest.slice(32);
  }
  return key;
}

/** Symbol メインネットの BIP44 コイン種別。 */
export const SYMBOL_MAINNET_COIN_TYPE = 4343;
/** 公式Symbolウォレットがテストネットで使うコイン種別（SLIP-44 のテストネット共通値）。 */
export const SYMBOL_TESTNET_COIN_TYPE = 1;

export function symbolPath(index = 0, coinType: number = SYMBOL_MAINNET_COIN_TYPE): string {
  return `m/44'/${coinType}'/${index}'/0'/0'`;
}

// 1つのプロファイル（=1つのニーモニック）を作るときに、あらかじめ導出しておくアカウント数
// （インデックス 0〜N-1）。ウォレット切り替え画面は、パスワードを求めずにこの中から選ぶだけ。
export const PROFILE_ACCOUNT_COUNT = 10;

/**
 * ニーモニックの方式（=使う単語リスト）。
 *   'bip39'    : BIP-39 英語（既定。Symbol / NEM の公式ウォレットと互換）
 *   'sip3939'  : SIP-3939 日本語ワードリスト（2048語）。チェックサムとシード導出はBIP-39と同じ手順。
 * 方式は保存しない。フレーズの単語を見れば決まる（ひらがな = SIP-3939、英単語 = BIP-39）ので、
 * 既存のプロファイルや復元の保存形式はそのまま使える。
 */
export type MnemonicKind = 'bip39' | 'sip3939';

const SIP3939_WORDSET = new Set(SIP3939_WORDLIST);

function wordlistOf(kind: MnemonicKind): string[] {
  return kind === 'sip3939' ? SIP3939_WORDLIST : wordlist;
}

export class MnemonicHelper {
  /** New random 24-word phrase (Symbol's official wallets use 24 words / 256 bits). */
  static generate(kind: MnemonicKind = 'bip39'): string {
    return generateMnemonic(wordlistOf(kind), 256);
  }

  /** 空白（全角を含む）を半角スペース1つにそろえ、前後を除く。単語は小文字にする（ひらがなはそのまま）。 */
  static normalize(phrase: string): string {
    return phrase.trim().toLowerCase().replace(/\s+/g, ' ');
  }

  /** フレーズの方式。全単語がSIP-3939リストにあれば 'sip3939'、それ以外は 'bip39'。 */
  static detectKind(phrase: string): MnemonicKind {
    const words = MnemonicHelper.normalize(phrase).split(' ').filter((w) => w.length > 0);
    return words.length > 0 && words.every((w) => SIP3939_WORDSET.has(w)) ? 'sip3939' : 'bip39';
  }

  static isValid(phrase: string): boolean {
    const normalized = MnemonicHelper.normalize(phrase);
    return validateMnemonic(normalized, wordlistOf(MnemonicHelper.detectKind(normalized)));
  }

  /**
   * 忘れた単語を1つだけ探す。`words` は全体の単語（長さは 12 / 15 / 18 / 21 / 24）で、`position`（0始まり）の単語は無視する。
   * その位置に各単語を入れて、BIP-39 のチェックサムが合うものだけを返す（24語なら8bit なので平均8個ほど、12語なら4bit なので128個ほど）。
   * 方式（BIP-39 / SIP-3939）は、ほかの単語から判定する。ほかの単語にリストにないものがあれば空。
   */
  static findMissingWord(words: string[], position: number): string[] {
    if (![12, 15, 18, 21, 24].includes(words.length) || position < 0 || position >= words.length) return [];
    const others = words.map((w, i) => (i === position ? null : w.trim().toLowerCase()));
    const rest = others.filter((w): w is string => w !== null);
    if (rest.some((w) => w.length === 0 || !(wordlist.includes(w) || SIP3939_WORDSET.has(w)))) return [];
    const kind: MnemonicKind = rest.every((w) => SIP3939_WORDSET.has(w)) ? 'sip3939' : 'bip39';
    if (kind === 'bip39' && rest.some((w) => !wordlist.includes(w))) return [];
    const list = wordlistOf(kind);
    return list.filter((candidate) => validateMnemonic(others.map((w) => w ?? candidate).join(' '), list));
  }

  /**
   * 入力途中の語の候補（前方一致）。日本語（ひらがな）で始まっていれば SIP-3939、それ以外は BIP-39 のリストから探す。
   * 空の入力・すでに完全一致していて他に候補がない場合は空。
   */
  static suggest(prefix: string, limit = 8): string[] {
    const p = prefix.trim().toLowerCase();
    if (p.length === 0) return [];
    const list = /[^ -~]/.test(p) ? SIP3939_WORDLIST : wordlist;
    const found = list.filter((w) => w.startsWith(p)).slice(0, limit);
    return found.length === 1 && found[0] === p ? [] : found;
  }

  /** 1語がどちらかのリストの単語と完全に一致するか（候補の選択でスキップするかの判定用）。 */
  static isExactWord(word: string): boolean {
    const w = word.trim().toLowerCase();
    return w.length > 0 && (wordlist.includes(w) || SIP3939_WORDSET.has(w));
  }

  /** 入力途中の1語がどちらかのリストにあるか（空は true）。 */
  static isValidWord(word: string): boolean {
    const w = word.trim().toLowerCase();
    return w.length === 0 || wordlist.includes(w) || SIP3939_WORDSET.has(w);
  }

  static accountFromMnemonic(phrase: string, index = 0, coinType: number = SYMBOL_MAINNET_COIN_TYPE): SymbolKeyPair {
    const seed = mnemonicToSeedSync(MnemonicHelper.normalize(phrase), '');
    const priv = slip10Ed25519(seed, [44, coinType, index, 0, 0]);
    return keyPairFromPrivateKey(bytesToHex(priv));
  }

  /** Accounts 0..count-1 of one phrase (the seed is only stretched once, not once per index). */
  static accountsFromMnemonic(phrase: string, count: number, coinType: number = SYMBOL_MAINNET_COIN_TYPE): { index: number; publicKey: string; privateKey: string }[] {
    const seed = mnemonicToSeedSync(MnemonicHelper.normalize(phrase), '');
    const accounts: { index: number; publicKey: string; privateKey: string }[] = [];
    for (let index = 0; index < count; index++) {
      const account = keyPairFromPrivateKey(bytesToHex(slip10Ed25519(seed, [44, coinType, index, 0, 0])));
      accounts.push({ index, publicKey: account.publicKey, privateKey: account.privateKey });
    }
    return accounts;
  }

  static createNew(kind: MnemonicKind = 'bip39'): { phrase: string; account: SymbolKeyPair } {
    const phrase = MnemonicHelper.generate(kind);
    return { phrase, account: MnemonicHelper.accountFromMnemonic(phrase, 0) };
  }
}

export class PrivateKeyHelper {
  static normalize(privateKey: string): string {
    return privateKey.trim().replace(/^0x/i, '').toUpperCase();
  }

  static isValid(privateKey: string): boolean {
    return /^[0-9A-F]{64}$/.test(PrivateKeyHelper.normalize(privateKey));
  }

  static accountFromPrivateKey(privateKey: string): SymbolKeyPair {
    return keyPairFromPrivateKey(PrivateKeyHelper.normalize(privateKey));
  }
}
