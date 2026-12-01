// Ledger の送金ガード（lib/ledgerGuard.ts）: 止める条件・再確認の理由・宛先の先頭と末尾。
// Run: npx tsx dev-tests/ledger-guard.test.ts
import { addressEnds, isFirstRecipient, ledgerReviewReasons, ledgerSendBlock, recipientInputAllowed } from '../src/lib/ledgerGuard';

let fails = 0, checks = 0;
function ok(cond: boolean, what: string, extra?: unknown) { checks++; if (!cond) { fails++; console.log('FAIL:', what, extra ?? ''); } }

const base = { ledger: true, strict: false, trust: 'white' as const, extraMosaics: 0 };

// --- 止める理由
ok(ledgerSendBlock(base) === null, 'a contact, one mosaic: goes');
ok(ledgerSendBlock({ ...base, trust: 'self' }) === null, 'my own account goes');
ok(ledgerSendBlock({ ...base, trust: 'unknown' }) === null, 'an unknown recipient goes when strict is off (a warning only)');
ok(ledgerSendBlock({ ...base, strict: true, trust: 'unknown' }) === 'strict_unknown', 'strict: an unknown recipient is blocked');
ok(ledgerSendBlock({ ...base, strict: true, trust: 'white' }) === null, 'strict: a contact goes');
ok(ledgerSendBlock({ ...base, strict: true, trust: 'self' }) === null, 'strict: my own account goes');
ok(ledgerSendBlock({ ...base, extraMosaics: 1 }) === 'multi_mosaic', 'more than one mosaic is blocked');
ok(ledgerSendBlock({ ...base, extraMosaics: 1, strict: true, trust: 'unknown' }) === 'multi_mosaic', 'multi-mosaic is reported first');
ok(ledgerSendBlock({ ledger: false, strict: true, trust: 'unknown', extraMosaics: 3 }) === null, 'a profile that is not a Ledger is never limited');

// --- 初めての宛先
ok(isFirstRecipient(true, 'unknown') && !isFirstRecipient(true, 'white') && !isFirstRecipient(true, 'self') && !isFirstRecipient(false, 'unknown'), 'first recipient: Ledger + unknown only');

// --- 宛先の入力
ok(!recipientInputAllowed(true, 'alias') && !recipientInputAllowed(true, 'publicKey'), 'Ledger: no alias, no public key');
ok(recipientInputAllowed(true, 'other'), 'Ledger: an address is fine');
ok(recipientInputAllowed(false, 'alias') && recipientInputAllowed(false, 'publicKey'), 'not a Ledger: alias and public key are fine');

// --- 宛先の先頭と末尾
const ADDR = 'TAUYF7SAYE7FLPZE3Y5QDJMQ5FTJQZQXPXNJEUI';
const ends = addressEnds('TAUYF7-SAYE7F-LPZE3Y-5QDJMQ-5FTJQZ-QXPXNJ-EUI');
ok(ends.head === 'TAUYF7' && ends.tail === 'XNJEUI', 'hyphens are ignored: head 6, tail 6', ends);
ok(addressEnds(ADDR).head === ADDR.slice(0, 6) && addressEnds(ADDR).tail === ADDR.slice(-6), 'head 6 and tail 6');
ok(addressEnds('t-auy f7').head === 'TAUYF7' && addressEnds('t-auy f7').tail === '', 'a short text is all head, upper-cased, without hyphens and spaces');
ok(addressEnds(ADDR, 4).head.length === 4 && addressEnds(ADDR, 4).tail.length === 4, 'the count can be changed');

// --- 再確認の理由
ok(ledgerReviewReasons({ ledger: false, trust: 'unknown', pickedNode: 'https://x' }).length === 0, 'no review for a non-Ledger profile');
ok(ledgerReviewReasons({ ledger: true, trust: 'white', pickedNode: '' }).length === 0, 'no review for a contact on an automatic node');
ok(ledgerReviewReasons({ ledger: true, trust: 'unknown', pickedNode: '' }).join() === 'first_recipient', 'unknown recipient');
ok(ledgerReviewReasons({ ledger: true, trust: 'white', pickedNode: 'https://node.example:3001' }).join() === 'picked_node', 'a picked node');
ok(ledgerReviewReasons({ ledger: true, trust: 'unknown', pickedNode: 'https://node.example:3001' }).join() === 'first_recipient,picked_node', 'both');
ok(ledgerReviewReasons({ ledger: true, trust: 'white', pickedNode: '   ' }).length === 0, 'blank node = automatic');

console.log(`${checks - fails}/${checks} checks passed`);
if (fails > 0) process.exit(1);
