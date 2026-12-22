// 税計算（総平均法・移動平均法）の手計算との照合。Run: npx tsx dev-tests/tax-calc.test.ts
import { computeTax, jstDateKey, jstYear, taxRowsToCsv } from '../src/lib/tax/taxCalc';
import type { TaxEvent } from '../src/lib/tax/taxCalc';

let fails = 0, checks = 0;
function ok(cond: boolean, what: string, extra?: unknown) { checks++; if (!cond) { fails++; console.log('FAIL:', what, extra ?? ''); } }

const M = 1_000_000n;
const t = (iso: string) => Date.parse(`${iso}+09:00`);
const ev = (id: string, iso: string, kind: TaxEvent['kind'], xem: number, price: number | null): TaxEvent => ({ id, timeMs: t(iso), kind, qty: BigInt(Math.round(xem * 1e6)), unitPrice: price });

// 日本時間の日付・年（UTC では前日・前年になる時刻）
ok(jstDateKey(Date.parse('2025-12-31T16:00:00Z')) === '2026-01-01', 'jst date rollover');
ok(jstYear(Date.parse('2025-12-31T16:00:00Z')) === 2026, 'jst year rollover');

// --- 総平均法 -------------------------------------------------------------------------------
// 2024: 100 買い@10, 100 買い@20 → 平均15。50 売り@30 → 原価 750、収入 1500、損益 750。年末 150 個・取得価額 2250
// 2025: 収入 50@40（=2000）、100 売り@50（5000）。平均 = (2250+2000)/(150+50)=21.25 → 原価 2125、損益 2875
const evs: TaxEvent[] = [
  ev('a', '2024-03-01T12:00', 'buy', 100, 10),
  ev('b', '2024-06-01T12:00', 'buy', 100, 20),
  ev('c', '2024-09-01T12:00', 'sell', 50, 30),
  ev('d', '2025-02-01T12:00', 'income', 50, 40),
  ev('e', '2025-05-01T12:00', 'sell', 100, 50),
  ev('x', '2025-05-02T12:00', 'self', 999, 50), // 対象外は計算に入らない
];
{
  const r24 = computeTax(evs, 'total', 2024);
  ok(r24.summary.proceeds === 1500, '2024 proceeds', r24.summary);
  ok(r24.summary.costTotal === 750, '2024 cost', r24.summary);
  ok(r24.summary.gainTotal === 750, '2024 gain', r24.summary);
  ok(r24.summary.incomeTotal === 0, '2024 income');
  ok(r24.summary.endQty === 150 && r24.summary.endCost === 2250, '2024 end', r24.summary);
  ok(r24.rows.length === 3, '2024 rows (self excluded)', r24.rows.length);
  const r25 = computeTax(evs, 'total', 2025);
  ok(r25.summary.incomeTotal === 2000, '2025 income', r25.summary);
  ok(r25.summary.costTotal === 2125 && r25.summary.proceeds === 5000 && r25.summary.gainTotal === 2875, '2025 total', r25.summary);
  ok(r25.summary.miscIncome === 4875, '2025 misc', r25.summary);
  ok(r25.summary.endQty === 100 && r25.summary.endCost === 2125, '2025 end', r25.summary);
  ok(r25.years.length === 2, 'years carried');
  ok(!r25.summary.shortage && r25.summary.missingPrice === 0, 'no warnings');
}

// --- 移動平均法 -----------------------------------------------------------------------------
// 100 買い@10 → 売り 50@30（平均10 → 原価 500、損益 1000）→ 100 買い@20（保有 50@10=500 + 2000 → 150 個・平均 16.667）→ 売り 150@30（原価 2500、損益 2000）
{
  const e2: TaxEvent[] = [
    ev('a', '2024-01-10T12:00', 'buy', 100, 10),
    ev('b', '2024-02-10T12:00', 'sell', 50, 30),
    ev('c', '2024-03-10T12:00', 'buy', 100, 20),
    ev('d', '2024-04-10T12:00', 'sell', 150, 30),
  ];
  const r = computeTax(e2, 'moving', 2024);
  ok(r.rows[1].cost === 500 && r.rows[1].gain === 1000, 'moving first sale', r.rows[1]);
  ok(r.rows[3].cost === 2500 && r.rows[3].gain === 2000, 'moving second sale', r.rows[3]);
  ok(r.summary.gainTotal === 3000 && r.summary.endQty === 0 && r.summary.endCost === 0, 'moving total', r.summary);
  // 同じ並びを総平均法で: 平均 = (1000+2000)/200 = 15。使った 200 個 → 原価 3000、収入 6000、損益 3000
  const rt = computeTax(e2, 'total', 2024);
  ok(rt.summary.gainTotal === 3000 && rt.summary.costTotal === 3000, 'total on same events', rt.summary);
}

// 手数料は使った分として数える／単価なしは 0 円で数えて警告／持っている数より多く使うと警告
{
  const e3: TaxEvent[] = [
    ev('a', '2024-01-10T12:00', 'buy', 10, 100),
    ev('f', '2024-01-11T12:00', 'fee', 0.05, 100),
    ev('n', '2024-01-12T12:00', 'sell', 1, null),
    ev('z', '2024-01-13T12:00', 'sell', 50, 100),
  ];
  const r = computeTax(e3, 'moving', 2024);
  ok(r.summary.feeProceeds === 5, 'fee value', r.summary);
  ok(r.rows[1].gain === 0, 'fee at avg price has no gain', r.rows[1]);
  ok(r.summary.missingPrice === 1, 'missing price counted', r.summary);
  ok(r.summary.shortage, 'shortage flagged');
  ok(r.summary.endQty === 0, 'holdings never negative');
}

// 対象年に取引が無くても、前の年の保有が繰り越される
{
  const r = computeTax([ev('a', '2023-05-01T12:00', 'buy', 10, 100)], 'total', 2025);
  ok(r.rows.length === 0 && r.summary.endQty === 10 && r.summary.endCost === 1000, 'carry over with no rows', r.summary);
}

// CSV
{
  const r = computeTax([ev('a', '2024-01-10T12:00', 'buy', 1.5, 100)], 'total', 2024);
  const csv = taxRowsToCsv(r.rows, 'XEM');
  ok(csv.startsWith('\uFEFF日付,区分,数量(XEM)'), 'csv header with BOM');
  ok(csv.includes('2024-01-10,購入などで取得,1.500000,100,150'), 'csv row', csv);
}

void M;
console.log(fails === 0 ? `OK (${checks} checks)` : `${fails} FAILED of ${checks}`);
process.exit(fails === 0 ? 0 : 1);
