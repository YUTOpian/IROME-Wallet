// 確定申告のための暗号資産（NEM の XEM・Symbol の XYM）の税計算。画面や通信には触れない、数字の計算だけの部分。
//
// 考え方（国税庁の「暗号資産に関する税務上の取扱いについて」に沿った、いちばん一般的な形）:
//  ・ハーベストの報酬や、仕事の対価として受け取った分は、受け取った日の時価（円）が「雑所得の収入」になり、同じ額が取得価額になる。
//  ・購入などで手に入れた分は、取得した日の時価（円）が取得価額になる（収入にはならない）。
//  ・売った・支払いに使った分は、そのときの時価（円）との差が「譲渡損益」（雑所得）になる。手数料で減った分も、使った分として数える。
//  ・取得価額は、総平均法（1年の合計から平均を出す）か、移動平均法（買うたびに平均を出し直す）で出す。
//  ・自分のアカウント同士の移動は、損益に関係しないので対象外にできる。
// 金額はどちらも 1 円未満を四捨五入する。数量は最小単位（XEM・XYM とも小数 6 桁）の整数で持つ。

export type TaxAsset = 'xem' | 'xym';
/** income: 収入として取得（ハーベスト・受取） / buy: 購入などで取得 / sell: 売却・支払い / fee: 手数料 / self: 対象外（自分のアカウント間の移動など） */
export type TaxKind = 'income' | 'buy' | 'sell' | 'fee' | 'self';
export type TaxMethod = 'total' | 'moving';

export interface TaxEvent {
  /** この取引を決める印（同じ取引から同じ id になる）。区分や単価を直したときの手がかり。 */
  id: string;
  timeMs: number;
  kind: TaxKind;
  /** 最小単位（10^-6）の数量。常に正。 */
  qty: bigint;
  /** 1 XEM / 1 XYM あたりの円。分からなければ null。 */
  unitPrice: number | null;
}

export interface TaxRow {
  event: TaxEvent;
  dateKey: string; // 日本時間の日付 YYYY-MM-DD
  amount: number; // 数量（XEM / XYM）
  value: number | null; // 時価の合計（円、四捨五入）
  /** 使った分の取得価額（円）。取得（income / buy）の行では null。 */
  cost: number | null;
  /** 譲渡損益（円）= 時価 − 取得価額。使った分（sell / fee）の行だけ。 */
  gain: number | null;
  /** 使った分に当てた平均単価（円）。 */
  avgCost: number | null;
}

export interface YearSummary {
  year: number;
  /** 収入として取得した分の時価（雑所得の収入になる）。 */
  incomeTotal: number;
  /** 売却・支払い（手数料を除く）の時価。 */
  proceeds: number;
  /** 手数料として使った分の時価。 */
  feeProceeds: number;
  /** 使った分の取得価額の合計（手数料の分を含む）。 */
  costTotal: number;
  /** 譲渡損益の合計（売却・支払い + 手数料）。 */
  gainTotal: number;
  /** 雑所得の合計 = 収入として取得した分 + 譲渡損益。 */
  miscIncome: number;
  /** 年末の保有数量・取得価額・平均単価。 */
  endQty: number;
  endCost: number;
  endAvg: number;
  /** 単価が分からず、0 円として数えた行の数。 */
  missingPrice: number;
  /** 持っている数量より多く使った行があった（記録の抜け）。 */
  shortage: boolean;
}

export interface TaxResult {
  summary: YearSummary;
  rows: TaxRow[];
  /** 対象年より前の年も含めた、年ごとの結果（繰り越しの確認用）。 */
  years: YearSummary[];
}

const JST_OFFSET_MS = 9 * 3600 * 1000;

/** 日本時間の日付（YYYY-MM-DD）。 */
export function jstDateKey(ms: number): string {
  return new Date(ms + JST_OFFSET_MS).toISOString().slice(0, 10);
}

export const jstYear = (ms: number): number => Number(jstDateKey(ms).slice(0, 4));

const toAmount = (qty: bigint): number => Number(qty) / 1_000_000;
const yen = (n: number): number => Math.round(n);
const isAcquire = (k: TaxKind) => k === 'income' || k === 'buy';

interface Pool { qty: number; cost: number }

/**
 * 事業年ごとに計算して、`targetYear` の結果を返す。`events` はすべての年の分（古い年の取得が、あとの年の取得価額になる）。
 * `self`（対象外）の行は計算にも表にも入れない。
 */
export function computeTax(events: readonly TaxEvent[], method: TaxMethod, targetYear: number): TaxResult {
  const live = events.filter((e) => e.kind !== 'self' && e.qty > 0n).sort((a, b) => a.timeMs - b.timeMs);
  const byYear = new Map<number, TaxEvent[]>();
  for (const e of live) {
    const y = jstYear(e.timeMs);
    if (y > targetYear) continue;
    byYear.set(y, [...(byYear.get(y) ?? []), e]);
  }
  const yearsSorted = [...byYear.keys()].sort((a, b) => a - b);
  if (!yearsSorted.includes(targetYear)) yearsSorted.push(targetYear);

  let pool: Pool = { qty: 0, cost: 0 };
  const years: YearSummary[] = [];
  let targetRows: TaxRow[] = [];
  for (const year of yearsSorted) {
    const list = byYear.get(year) ?? [];
    const { rows, next, summary } = calcYear(list, pool, method, year);
    pool = next;
    years.push(summary);
    if (year === targetYear) targetRows = rows;
  }
  const summary = years.find((s) => s.year === targetYear)!;
  return { summary, rows: targetRows, years };
}

function calcYear(list: TaxEvent[], open: Pool, method: TaxMethod, year: number): { rows: TaxRow[]; next: Pool; summary: YearSummary } {
  const valueOf = (e: TaxEvent): number | null => (e.unitPrice === null ? null : toAmount(e.qty) * e.unitPrice);

  // 総平均法: 年のはじめの保有分 + その年に取得した分 の平均単価で、その年に使った分すべての取得価額を出す。
  let yearAvg = 0;
  let yearShortage = false;
  if (method === 'total') {
    let qty = open.qty;
    let cost = open.cost;
    let used = 0;
    for (const e of list) {
      if (isAcquire(e.kind)) { qty += toAmount(e.qty); cost += valueOf(e) ?? 0; }
      else used += toAmount(e.qty);
    }
    yearAvg = qty > 0 ? cost / qty : 0;
    yearShortage = used > qty + 1e-9;
  }

  let qty = open.qty;
  let cost = open.cost;
  let missingPrice = 0;
  let shortage = yearShortage;
  let incomeTotal = 0, proceeds = 0, feeProceeds = 0, costTotal = 0, gainTotal = 0;
  const rows: TaxRow[] = [];
  for (const e of list) {
    const amount = toAmount(e.qty);
    const raw = valueOf(e);
    if (raw === null) missingPrice += 1;
    const value = raw ?? 0;
    const dateKey = jstDateKey(e.timeMs);
    if (isAcquire(e.kind)) {
      qty += amount;
      cost += value;
      if (e.kind === 'income') incomeTotal += yen(value);
      rows.push({ event: e, dateKey, amount, value: raw === null ? null : yen(value), cost: null, gain: null, avgCost: null });
      continue;
    }
    // 使った分（売却・支払い・手数料）
    const avg = method === 'total' ? yearAvg : qty > 0 ? cost / qty : 0;
    if (method === 'moving' && amount > qty + 1e-9) shortage = true;
    const usedCost = amount * avg;
    const rowCost = yen(usedCost);
    const rowValue = yen(value);
    const gain = rowValue - rowCost;
    qty -= amount;
    cost -= usedCost;
    if (qty <= 1e-9) { qty = 0; cost = 0; }
    if (e.kind === 'fee') feeProceeds += rowValue; else proceeds += rowValue;
    costTotal += rowCost;
    gainTotal += gain;
    rows.push({ event: e, dateKey, amount, value: raw === null ? null : rowValue, cost: rowCost, gain, avgCost: avg });
  }

  const endQty = Math.max(qty, 0);
  const endCost = endQty === 0 ? 0 : Math.max(cost, 0);
  const summary: YearSummary = {
    year, incomeTotal, proceeds, feeProceeds, costTotal, gainTotal,
    miscIncome: incomeTotal + gainTotal,
    endQty, endCost: yen(endCost), endAvg: endQty > 0 ? endCost / endQty : 0,
    missingPrice, shortage,
  };
  return { rows, next: { qty: endQty, cost: endCost }, summary };
}

/** 区分の表示名。 */
export const TAX_KIND_LABEL: Record<TaxKind, string> = {
  income: '収入として取得',
  buy: '購入などで取得',
  sell: '売却・支払い',
  fee: '手数料',
  self: '対象外',
};

const csvCell = (v: string | number): string => {
  const s = String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** CSV（UTF-8、Excel で開けるよう先頭に BOM を付ける）。 */
/** その取引の所得金額（円）。収入として取得した分は、取得した時点の時価。使った分（売却・支払い・手数料）は、譲渡損益。それ以外は null。この列の合計が雑所得になる。 */
export function rowIncome(r: TaxRow): number | null {
  if (r.event.kind === 'income') return r.value;
  return r.gain;
}

export function taxRowsToCsv(rows: readonly TaxRow[], assetSymbol: string): string {
  const head = ['日付', '区分', `数量(${assetSymbol})`, '単価(円)', '金額(円)', '平均取得単価(円)', '取得価額(円)', '譲渡損益(円)', '所得金額(円)', 'トランザクション'];
  const lines = [head.map(csvCell).join(',')];
  for (const r of rows) {
    lines.push([
      r.dateKey,
      TAX_KIND_LABEL[r.event.kind],
      r.amount.toFixed(6),
      r.event.unitPrice === null ? '' : r.event.unitPrice,
      r.value === null ? '' : r.value,
      r.avgCost === null ? '' : r.avgCost.toFixed(4),
      r.cost === null ? '' : r.cost,
      r.gain === null ? '' : r.gain,
      rowIncome(r) ?? '',
      r.event.id,
    ].map(csvCell).join(','));
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}
