import localForage from 'localforage';

// 「オフライン署名」のモザイク選択用に、オンラインのときに確認したモザイク（そのアカウントが持っていたもの）を
// 端末に覚えておく。オフラインの端末にはノードへの問い合わせができないので、モザイクIDを手で入力させる
// 代わりに、ここに覚えたものから選んでもらう。ネットワーク通貨（XYM）は覚える必要がない（常に選べる）。

export interface KnownMosaic {
  id: string; // 16-digit hex mosaic id
  symbol: string; // namespace name, or the id when none is registered
  name: string | null;
  divisibility: number;
}

// The wallet's own database is configured in lib/storage.ts; this one is separate so a problem here can never touch the wallets.
const store = localForage.createInstance({ name: 'KasaneKnownMosaics', storeName: 'known_mosaics' });

// Symbol addresses already differ per network (the network byte is part of them), but the network is part of the key anyway.
const keyOf = (network: string, address: string) => `${network}:${address.replace(/-/g, '').toUpperCase()}`;

export async function saveKnownMosaics(network: string, address: string, list: KnownMosaic[]): Promise<void> {
  try {
    await store.setItem(keyOf(network, address), list);
  } catch (e) {
    // Remembering is a convenience: never let it break the screen that asked for the balance.
    console.warn('Failed to remember the mosaics', e);
  }
}

export async function loadKnownMosaics(network: string, address: string): Promise<KnownMosaic[]> {
  try {
    const list = await store.getItem<KnownMosaic[]>(keyOf(network, address));
    if (!Array.isArray(list)) return [];
    return list.filter((m) => m && /^[0-9A-F]{16}$/.test(m.id) && Number.isInteger(m.divisibility) && m.divisibility >= 0 && m.divisibility <= 6);
  } catch (e) {
    console.warn('Failed to read the remembered mosaics', e);
    return [];
  }
}

// --- NEM ---------------------------------------------------------------------------------------------------------
// NEM (NIS1) mosaics are named "namespace:name" and are priced from their supply and divisibility, so both are kept (the
// offline screen has no node to ask). Kept in the same database as the Symbol ones, under a key of its own.

export interface KnownNemMosaic {
  id: string; // "namespace:name" (lower case)
  divisibility: number;
  supply: string; // whole units, as a decimal string (a bigint cannot be stored)
}

const nemKeyOf = (network: string, address: string) => `nem:${network}:${address.replace(/-/g, '').toUpperCase()}`;

export async function saveKnownNemMosaics(network: string, address: string, list: KnownNemMosaic[]): Promise<void> {
  try {
    await store.setItem(nemKeyOf(network, address), list);
  } catch (e) {
    console.warn('Failed to remember the NEM mosaics', e);
  }
}

export async function loadKnownNemMosaics(network: string, address: string): Promise<KnownNemMosaic[]> {
  try {
    const list = await store.getItem<KnownNemMosaic[]>(nemKeyOf(network, address));
    if (!Array.isArray(list)) return [];
    return list.filter((m) => m && typeof m.id === 'string' && /^[a-z0-9_.-]+:[a-z0-9_.-]+$/.test(m.id)
      && Number.isInteger(m.divisibility) && m.divisibility >= 0 && m.divisibility <= 6
      && typeof m.supply === 'string' && /^\d+$/.test(m.supply));
  } catch (e) {
    console.warn('Failed to read the remembered NEM mosaics', e);
    return [];
  }
}

// --- balances (for 「全額送る」 on the offline screens) ------------------------------------------------------------
// The balance seen the last time this account's balance was shown while online, as atomic units in a decimal string,
// by mosaic id (Symbol: 16-digit upper-case hex; NEM: lower-case "namespace:name"). The network currency is included.
// It may be out of date: the offline screens show it as "the balance last seen online" and the fee is taken off it.

export type KnownBalances = Record<string, bigint>;

async function saveBalances(key: string, balances: Record<string, bigint>): Promise<void> {
  try {
    const plain: Record<string, string> = {};
    for (const [id, amount] of Object.entries(balances)) plain[id] = amount.toString();
    await store.setItem(key, plain);
  } catch (e) {
    console.warn('Failed to remember the balances', e);
  }
}

async function loadBalances(key: string): Promise<KnownBalances> {
  try {
    const plain = await store.getItem<Record<string, string>>(key);
    const out: KnownBalances = {};
    if (plain === null || typeof plain !== 'object') return out;
    for (const [id, amount] of Object.entries(plain)) if (typeof amount === 'string' && /^\d+$/.test(amount)) out[id] = BigInt(amount);
    return out;
  } catch (e) {
    console.warn('Failed to read the remembered balances', e);
    return {};
  }
}

export const saveKnownBalances = (network: string, address: string, balances: Record<string, bigint>) => saveBalances(`balances:${keyOf(network, address)}`, balances);
export const loadKnownBalances = (network: string, address: string) => loadBalances(`balances:${keyOf(network, address)}`);
export const saveKnownNemBalances = (network: string, address: string, balances: Record<string, bigint>) => saveBalances(`balances:${nemKeyOf(network, address)}`, balances);
export const loadKnownNemBalances = (network: string, address: string) => loadBalances(`balances:${nemKeyOf(network, address)}`);
