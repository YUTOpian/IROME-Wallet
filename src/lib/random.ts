// 乱数まわりの共通部品（ID の生成・並べ替え）。秘密鍵・ソルトなど、安全性が要る乱数は、ここではなく crypto.getRandomValues を直接使う。

/** 配列を並べ替えた新しい配列（Fisher-Yates）。元の配列は変えない。 */
export function shuffled<T>(items: readonly T[]): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** 画面の中だけで使う目印（React の key など）。時刻 + 乱数の短い文字列。秘密には使わない。 */
export function newLocalId(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

/** 保存する項目の目印。randomUUID があればそれを、無ければ時刻 + 乱数（先頭に prefix）。 */
export function newUuid(prefix = ''): string {
  const uuid = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto?.randomUUID?.();
  return uuid ?? `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}
