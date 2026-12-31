// 税計算のアドレス入力の確認（lib/tax/addresses.ts）。通信なし。
// 実行: npx tsx dev-tests/tax-addresses.test.ts
import { parseTaxAddresses } from '../src/lib/tax/addresses';
import { addressFromPublicKey } from '../src/lib/symbol/crypto';

let failed = 0;
const check = (name: string, ok: boolean) => { console.log(`${ok ? 'ok' : 'NG'} ${name}`); if (!ok) failed += 1; };
const symbol = addressFromPublicKey('11'.repeat(32), 0x68);
const testnet = addressFromPublicKey('11'.repeat(32), 0x98);

check('空欄はエラーにしない', parseTaxAddresses('').error === '' && parseTaxAddresses('').addresses.length === 0);
check('Symbol のアドレス', parseTaxAddresses(symbol).chain === 'symbol');
check('同じアドレスは1件', parseTaxAddresses(`${symbol}\n${symbol.toLowerCase()}`).addresses.length === 1);
check('テストネットは断る', parseTaxAddresses(testnet).error !== '');
check('でたらめは断る', parseTaxAddresses('NABC').error !== '');
if (failed > 0) process.exit(1);
