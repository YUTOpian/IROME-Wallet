// 税計算に使う円建ての価格（日足の終値）。NEM（XEM）は Zaif、Symbol（XYM）は Bitbank の公開 API から取る。
//  ・Zaif   : https://zaif.jp/zaif_chart_api/v1/history?symbol=XEM_JPY&resolution=D&from=<秒>&to=<秒>
//  ・Bitbank: https://public.bitbank.cc/xym_jpy/candlestick/1day/<年>   （ohlcv = [始値, 高値, 安値, 終値, 出来高, 時刻(ミリ秒)]）
// 日付は日本時間で数える。取引の日に価格が無いとき（取引所が休みの日など）は、直前の日の価格を 14 日前まで使う。
import { jstDateKey } from './taxCalc';
import type { TaxAsset } from './taxCalc';

export type PriceMap = Map<string, number>; // YYYY-MM-DD（日本時間）→ 円

const BITBANK_BASE = 'https://public.bitbank.cc';
const ZAIF_CHART = 'https://zaif.jp/zaif_chart_api/v1/history';
const COINGECKO_BASE = 'https://api.coingecko.com/api/v3';
const COINGECKO_ID: Record<TaxAsset, string> = { xem: 'nem', xym: 'symbol' };
const DAY_MS = 86_400_000;
export const PRICE_SOURCE: Record<TaxAsset, { name: string; pair: string }> = {
  xem: { name: 'Zaif', pair: 'XEM/JPY' },
  xym: { name: 'Bitbank', pair: 'XYM/JPY' },
};

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`price api ${res.status}`);
  return res.json();
}

const num = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** 時刻の単位（秒かミリ秒か）をそろえてミリ秒にする。 */
const toMs = (t: number): number => (t < 1e11 ? t * 1000 : t);

/** Bitbank の 1 年分の日足（ohlcv の配列）から、日付 → 終値。 */
export function parseBitbankCandles(json: unknown): PriceMap {
  const out: PriceMap = new Map();
  const list = (json as { data?: { candlestick?: Array<{ ohlcv?: unknown[][] }> } })?.data?.candlestick;
  for (const block of list ?? []) {
    for (const c of block.ohlcv ?? []) {
      const close = num(c[3]);
      const ts = num(c[5]);
      if (close !== null && ts !== null) out.set(jstDateKey(toMs(ts)), close);
    }
  }
  return out;
}

/**
 * Zaif のチャート API の答えから、日付 → 終値。TradingView 形式（t / c の配列）と、1 本ずつのオブジェクト（time / close）の
 * どちらの形でも読む。
 */
export function parseZaifHistory(json: unknown): PriceMap {
  const out: PriceMap = new Map();
  const j = json as { t?: unknown[]; c?: unknown[]; ohlc?: Array<Record<string, unknown>>; data?: Array<Record<string, unknown>> } | null;
  if (j && Array.isArray(j.t) && Array.isArray(j.c)) {
    j.t.forEach((t, i) => {
      const ts = num(t); const close = num(j.c![i]);
      if (ts !== null && close !== null) out.set(jstDateKey(toMs(ts)), close);
    });
    return out;
  }
  for (const c of j?.ohlc ?? j?.data ?? []) {
    const ts = num(c.time ?? c.t); const close = num(c.close ?? c.c);
    if (ts !== null && close !== null) out.set(jstDateKey(toMs(ts)), close);
  }
  return out;
}

/** CoinGecko の market_chart/range の答え（prices: [[ミリ秒, 円], ...]）から、日付 → 価格。 */
export function parseCoingeckoPrices(json: unknown): PriceMap {
  const out: PriceMap = new Map();
  const list = (json as { prices?: unknown[][] } | null)?.prices;
  for (const row of list ?? []) {
    const ts = num(row?.[0]); const price = num(row?.[1]);
    if (ts !== null && price !== null) out.set(jstDateKey(ts), price);
  }
  return out;
}

async function fetchCoingeckoYear(asset: TaxAsset, year: number): Promise<PriceMap> {
  const from = Math.floor((Date.UTC(year, 0, 1) - DAY_MS) / 1000);
  const to = Math.floor(Date.UTC(year + 1, 0, 2) / 1000);
  return parseCoingeckoPrices(await getJson(`${COINGECKO_BASE}/coins/${COINGECKO_ID[asset]}/market_chart/range?vs_currency=jpy&from=${from}&to=${to}`));
}

const cache = new Map<string, PriceMap>();
const fromFallback = new Set<string>();
/** 年ごとの、価格を取った先の名前（画面に出す）。 */
export function yearSourceName(asset: TaxAsset, year: number): string {
  return fromFallback.has(`${asset}:${year}`) ? 'CoinGecko' : PRICE_SOURCE[asset].name;
}

/** 指定した年（日本時間）の日足の終値。Symbol の XYM は Bitbank、NEM の XEM は Zaif。 */
export async function fetchYearPrices(asset: TaxAsset, year: number): Promise<PriceMap> {
  const key = `${asset}:${year}`;
  const hit = cache.get(key);
  if (hit) return hit;
  let prices: PriceMap = new Map();
  try {
    if (asset === 'xym') {
      prices = parseBitbankCandles(await getJson(`${BITBANK_BASE}/xym_jpy/candlestick/1day/${year}`));
    } else {
      // 年末の 1 日前から翌年のはじめまで（日本時間の境目をまたぐ分を落とさない）
      const from = Math.floor((Date.UTC(year, 0, 1) - DAY_MS) / 1000);
      const to = Math.floor((Date.UTC(year + 1, 0, 2)) / 1000);
      prices = parseZaifHistory(await getJson(`${ZAIF_CHART}?symbol=XEM_JPY&resolution=D&from=${from}&to=${to}`));
    }
  } catch (e) {
    console.warn(`${PRICE_SOURCE[asset].name} price request failed for ${year}`, e);
  }
  // Zaif / Bitbank から取れなかった（通信の失敗、または 1 件も無い）年は、CoinGecko の価格で代わりにする。
  if (prices.size === 0) {
    prices = await fetchCoingeckoYear(asset, year); // これも失敗したら、呼び出し側で「取れなかった年」になる
    if (prices.size > 0) fromFallback.add(key);
  }
  cache.set(key, prices);
  return prices;
}

/** 複数の年の価格を 1 つの地図にまとめる。年ごとに失敗しても、取れた年だけ入れて、取れなかった年を返す。 */
export async function fetchPricesForYears(asset: TaxAsset, years: number[]): Promise<{ prices: PriceMap; failedYears: number[]; fallbackYears: number[] }> {
  const prices: PriceMap = new Map();
  const failedYears: number[] = [];
  const fallbackYears: number[] = [];
  for (const y of years) {
    try {
      for (const [k, v] of await fetchYearPrices(asset, y)) prices.set(k, v);
      if (fromFallback.has(`${asset}:${y}`)) fallbackYears.push(y);
    } catch (e) {
      console.warn(`Failed to load ${PRICE_SOURCE[asset].name} prices for ${y}`, e);
      failedYears.push(y);
    }
  }
  return { prices, failedYears, fallbackYears };
}

/** その日（日本時間）の価格と、その価格の日付。無ければ、直前の日の価格を 14 日前まで（日付がずれる）。それでも無ければ null。 */
export function priceLookup(prices: PriceMap, dateKey: string): { price: number; date: string } | null {
  const hit = prices.get(dateKey);
  if (hit !== undefined) return { price: hit, date: dateKey };
  const base = Date.parse(`${dateKey}T00:00:00Z`);
  for (let i = 1; i <= 14; i += 1) {
    const d = new Date(base - i * DAY_MS).toISOString().slice(0, 10);
    const p = prices.get(d);
    if (p !== undefined) return { price: p, date: d };
  }
  return null;
}

export function priceOn(prices: PriceMap, dateKey: string): number | null {
  return priceLookup(prices, dateKey)?.price ?? null;
}
