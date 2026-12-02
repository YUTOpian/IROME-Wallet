// SIP-3939 (Japanese word list) mnemonic: generate / validate / detect / derive, and BIP-39 stays the default.
// Run: npx tsx dev-tests/mnemonic-sip3939.test.ts
import { MnemonicHelper } from '../src/lib/symbol/hd';
import { SIP3939_WORDLIST } from '../src/lib/symbol/sip3939Wordlist';
import { nemAccountFromMnemonic } from '../src/lib/nem/hd';

let fails = 0, checks = 0;
function ok(cond: boolean, what: string, extra?: unknown) { checks++; if (!cond) { fails++; console.log('FAIL:', what, extra ?? ''); } }

// the list itself
ok(SIP3939_WORDLIST.length === 2048, 'list has 2048 words', SIP3939_WORDLIST.length);
ok(new Set(SIP3939_WORDLIST).size === 2048, 'words are unique');
ok(SIP3939_WORDLIST.every((w) => w === w.normalize('NFKD') && /^[ぁ-ゖー]+$/.test(w)), 'plain hiragana, NFKD-stable');
ok(SIP3939_WORDLIST[0] === 'あいさつ' && SIP3939_WORDLIST[2047] === 'われわれ', 'first / last word');

// default is BIP-39 English
const en = MnemonicHelper.generate();
ok(en.split(' ').length === 24 && MnemonicHelper.detectKind(en) === 'bip39' && MnemonicHelper.isValid(en), 'default = BIP-39 English');
ok(MnemonicHelper.generate('bip39').split(' ').every((w) => /^[a-z]+$/.test(w)), 'bip39 words are English');

// SIP-3939
const ja = MnemonicHelper.generate('sip3939');
const words = ja.split(' ');
ok(words.length === 24 && words.every((w) => SIP3939_WORDLIST.includes(w)), '24 words from the SIP-3939 list');
ok(MnemonicHelper.detectKind(ja) === 'sip3939' && MnemonicHelper.isValid(ja), 'detected + valid');
ok(MnemonicHelper.isValid(ja.replace(/ /g, '　')), 'full-width spaces are accepted');
const tampered = [...words]; tampered[23] = tampered[23] === SIP3939_WORDLIST[0] ? SIP3939_WORDLIST[1] : SIP3939_WORDLIST[0];
ok(!MnemonicHelper.isValid(tampered.join(' ')), 'checksum catches a changed word');
ok(!MnemonicHelper.isValid([...words.slice(0, 23), 'abandon'].join(' ')), 'mixed English / Japanese is rejected');
ok(MnemonicHelper.isValidWord('あいさつ') && MnemonicHelper.isValidWord('abandon') && !MnemonicHelper.isValidWord('あいさ'), 'word-level check');

// derivation: deterministic, differs from English, works for Symbol and NEM
const a1 = MnemonicHelper.accountFromMnemonic(ja, 0);
const a2 = MnemonicHelper.accountFromMnemonic(ja.replace(/ /g, '　'), 0);
ok(a1.publicKey === a2.publicKey && /^[0-9A-F]{64}$/.test(a1.publicKey), 'same phrase -> same Symbol key (space style does not matter)');
ok(MnemonicHelper.accountFromMnemonic(ja, 1).publicKey !== a1.publicKey, 'index changes key');
ok(MnemonicHelper.accountFromMnemonic(en, 0).publicKey !== a1.publicKey, 'differs from an English phrase');
ok(nemAccountFromMnemonic(ja, 0).publicKey.length > 0, 'NEM derivation works');
ok(MnemonicHelper.accountsFromMnemonic(ja, 3)[2].publicKey === MnemonicHelper.accountFromMnemonic(ja, 2).publicKey, 'batch = single');

// word suggestions while typing (import screen)
ok(MnemonicHelper.suggest('あい').includes('あいさつ') && MnemonicHelper.suggest('あい').every((w) => SIP3939_WORDLIST.includes(w) && w.startsWith('あい')), 'Japanese prefix -> SIP-3939 words');
ok(MnemonicHelper.suggest('aban').includes('abandon') && MnemonicHelper.suggest('aban').every((w) => /^[a-z]+$/.test(w)), 'ASCII prefix -> BIP-39 words');
ok(MnemonicHelper.suggest('').length === 0 && MnemonicHelper.suggest('abandon').length === 0 && MnemonicHelper.suggest('zzzz').length === 0, 'no suggestion for empty / exact / unknown');
ok(MnemonicHelper.suggest('a', 5).length === 5, 'limit applies');

// the BIP-39 English path is unchanged (well-known test vector: all-"abandon" phrase)
const vec = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';
ok(MnemonicHelper.isValid(vec) && MnemonicHelper.detectKind(vec) === 'bip39', 'BIP-39 vector still valid');

console.log(fails === 0 ? `ok (${checks} checks)` : `${fails} of ${checks} checks failed`);
if (fails) process.exit(1);
