const encoder = new TextEncoder();

/**
 * 文字数ではなくバイト数（UTF-8）に上限がある入力欄用。入力された文字が上限を超えるときは、超える分を受け付けない
 * （1 文字ずつ打つと上限で止まり、長い文字列を貼り付けると入る分だけ入る）。文字の途中（サロゲートペア）では切らない。
 */
export function clampToBytes(text: string, maxBytes: number): string {
  if (encoder.encode(text).length <= maxBytes) return text;
  let out = '';
  let used = 0;
  for (const ch of text) {
    const n = encoder.encode(ch).length;
    if (used + n > maxBytes) break;
    out += ch;
    used += n;
  }
  return out;
}
