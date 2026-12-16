/** オプトイン画面の表示用：当時の画面と同じく、アドレスを 6 文字ごとのハイフン区切りにする。データやコピーにはハイフンなしを使う。 */
export function formatOptinAddress(address: string): string {
  return address.replace(/-/g, '').match(/.{1,6}/g)?.join('-') ?? '';
}
