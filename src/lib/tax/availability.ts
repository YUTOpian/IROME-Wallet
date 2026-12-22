// 「確定申告（税計算）」を使える状態か。日本国内の確定申告向けなので、言語が日本語のときだけ。NEM / Symbol のメインネットだけ（テストネット・mijin は対象外）。
export function taxAvailable(language: string, network: string): boolean {
  return language === 'ja' && network === 'mainnet';
}
