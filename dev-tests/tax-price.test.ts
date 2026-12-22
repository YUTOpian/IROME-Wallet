// 価格 API の答えの読み取りと、価格のない日の扱い。Run: npx tsx dev-tests/tax-price.test.ts
import { parseBitbankCandles, parseZaifHistory, parseCoingeckoPrices, priceOn } from '../src/lib/tax/priceApi';

let fails = 0, checks = 0;
function ok(cond: boolean, what: string, extra?: unknown) { checks++; if (!cond) { fails++; console.log('FAIL:', what, extra ?? ''); } }

// Bitbank: 時刻は UTC の 00:00（日本時間の 09:00）でも、日本時間の 00:00（UTC の前日 15:00）でも、日本時間の同じ日になる
const bb = parseBitbankCandles({ success: 1, data: { candlestick: [{ type: '1day', ohlcv: [
  ['10', '12', '9', '11.5', '100', Date.UTC(2024, 0, 5)],
  ['11', '13', '10', '12.25', '100', Date.UTC(2024, 0, 5, 15) ], // = 日本時間 2024-01-06 00:00
] }] } });
ok(bb.get('2024-01-05') === 11.5, 'bitbank utc midnight', [...bb]);
ok(bb.get('2024-01-06') === 12.25, 'bitbank jst midnight', [...bb]);

// Zaif: TradingView 形式（秒）／オブジェクト形式（秒・ミリ秒）
const z1 = parseZaifHistory({ s: 'ok', t: [Date.UTC(2024, 0, 5) / 1000], c: [3.5], o: [3], h: [4], l: [2], v: [1] });
ok(z1.get('2024-01-05') === 3.5, 'zaif tradingview', [...z1]);
const z2 = parseZaifHistory({ ohlc: [{ time: Date.UTC(2024, 0, 6), close: '4.25' }, { time: Date.UTC(2024, 0, 7) / 1000, close: 5 }] });
ok(z2.get('2024-01-06') === 4.25 && z2.get('2024-01-07') === 5, 'zaif objects (ms and s)', [...z2]);
ok(parseZaifHistory(null).size === 0 && parseBitbankCandles({}).size === 0, 'garbage gives empty');

// 価格のない日は、直前の日（14 日前まで）
const m = new Map([['2024-01-05', 10]]);
ok(priceOn(m, '2024-01-05') === 10, 'exact day');
ok(priceOn(m, '2024-01-12') === 10, 'previous day fallback');
ok(priceOn(m, '2024-01-19') === 10, 'exactly 14 days back');
ok(priceOn(m, '2024-01-20') === null, 'too old gives null');
ok(priceOn(new Map(), '2024-01-05') === null, 'no data gives null');

const cg = parseCoingeckoPrices({ prices: [[Date.UTC(2024, 0, 4, 15), 0.5], [Date.UTC(2024, 0, 5, 15), 0.6], [0, 'x'], null] });
ok(cg.size === 2 && cg.get('2024-01-05') === 0.5 && cg.get('2024-01-06') === 0.6, 'coingecko prices keyed by JST date');
ok(parseCoingeckoPrices({}).size === 0 && parseCoingeckoPrices(null).size === 0, 'coingecko empty');

console.log(fails === 0 ? `OK (${checks} checks)` : `${fails} FAILED of ${checks}`);
process.exit(fails === 0 ? 0 : 1);
