import type { TFunction } from 'i18next';
import type { Wallet } from './wallet';

// 画面に出すアカウント名。
export function accountLabel(t: TFunction, w: Wallet): string {
  // 閲覧用：プロファイル名（アドレスに名前をつけていればそれも添える）。
  if (w.watchOnly) return w.accountName ? `${w.name} · ${w.accountName}` : w.name;
  // SSS Extension / Kusabit Wallet のアカウントはインデックスが無いが、インポートしたものではない。
  if (w.sss) return w.name;
  if (w.accountIndex === null) {
    // 秘密鍵でインポートしたアカウント。プロファイルに追加したものだけ、名前を添えて区別する。
    const addedToProfile = w.profileId !== '' && w.profileId !== w.id;
    return addedToProfile ? `${w.name} · ${w.accountName || t('wallet.account_imported')}` : w.name;
  }
  return w.accountName ? `${w.name} · ${w.accountName}` : `${w.name} #${w.accountIndex}`;
}

// 名前をつけたアカウントは、その名前だけ（プロファイル名は別に出ている）。
export function rowLabel(t: TFunction, w: Wallet): string {
  return w.accountName ? w.accountName : accountLabel(t, w);
}

// 上のバーでプロファイル名の右に出すアカウント名（プロファイル名は繰り返さない）。
export function shortAccountLabel(t: TFunction, w: Wallet): string {
  if (w.accountName) return w.accountName;
  if (w.watchOnly || w.sss) return '';
  if (w.accountIndex !== null) return `#${w.accountIndex}`;
  const addedToProfile = w.profileId !== '' && w.profileId !== w.id;
  return addedToProfile ? t('wallet.account_imported') : '';
}
