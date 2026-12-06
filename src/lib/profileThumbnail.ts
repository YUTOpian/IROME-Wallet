// プロファイルのサムネイル（プロファイル選択画面のカードに出す小さな画像）。
//
// ・既定はサムネイルなし（アイコンのまま）。プロファイルの設定から、画像のアップロード・ソーシャルメタデータの画像・
//   プロファイル内の画像付きNFT のどれかを選んで付ける。
// ・元の画像は保存しない。ブラウザが画像として読めたものを正方形に切り出して小さな PNG（大きいときは JPEG）に描き直すので、
//   SVG に仕込まれたスクリプト・EXIF（撮影場所など）・アニメーション・外部への参照は残らない。保存するのは data: の文字列だけ。
// ・置き場所は IndexedDB（ウォレット本体のデータベース lib/storage.ts とは別）。鍵は profileKey。
//   サムネイルは秘密ではない見た目の設定なので、パスワードなしで読める（プロファイル選択画面で出すため）。
import localForage from 'localforage';
import { sniffRasterMime } from './symbol/socialMetadata';

const store = localForage.createInstance({ name: 'IromeProfileThumbnails', storeName: 'thumbnails' });

/** 保存する大きさ（正方形の一辺, px）。カードに出す大きさ（最大 96px 前後）の高解像度の画面でもぼやけない値。 */
export const THUMBNAIL_SIZE = 256;
/** 保存する文字列（data:...）の長さの上限。これを超えるときは、小さくして描き直す。 */
export const THUMBNAIL_MAX_CHARS = 120_000;
/** アップロードで選べるファイルの大きさ。 */
export const THUMBNAIL_MAX_SOURCE_BYTES = 12 * 1024 * 1024;
const MAX_SOURCE_PIXELS = 64_000_000;

export type ThumbnailErrorCode = 'too_large_file' | 'decode' | 'too_big';
export class ThumbnailError extends Error {
  code: ThumbnailErrorCode;
  constructor(code: ThumbnailErrorCode) {
    super(code);
    this.code = code;
  }
}

// 保存してあったものを読むときも、形式と長さをもう一度調べる（壊れた値・想定外の値は使わない）。
const DATA_IMAGE = /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/;
const checkStored = (value: unknown): string | null =>
  typeof value === 'string' && value.length <= THUMBNAIL_MAX_CHARS * 1.5 && DATA_IMAGE.test(value) ? value : null;

// --- 保存 ----------------------------------------------------------------------------------------------

/** サムネイルを置く。置けたら true（IndexedDB が使えないときは false）。 */
export async function saveThumbnail(profileKey: string, dataUrl: string): Promise<boolean> {
  if (!profileKey || checkStored(dataUrl) === null) return false;
  try {
    await store.setItem(profileKey, dataUrl);
    return true;
  } catch (e) {
    console.warn('Failed to save the profile thumbnail', e);
    return false;
  }
}

/** 置いてあるサムネイル。無い・読めないときは null。 */
export async function loadThumbnail(profileKey: string): Promise<string | null> {
  try {
    return checkStored(await store.getItem<unknown>(profileKey));
  } catch (e) {
    console.warn('Failed to load the profile thumbnail', e);
    return null;
  }
}

/** 複数のプロファイルのサムネイルをまとめて読む（サムネイルのあるものだけが入る）。 */
export async function loadThumbnails(profileKeys: readonly string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  await Promise.all(profileKeys.map(async (key) => {
    const value = await loadThumbnail(key);
    if (value !== null) out[key] = value;
  }));
  return out;
}

export async function removeThumbnail(profileKey: string): Promise<void> {
  try {
    await store.removeItem(profileKey);
  } catch (e) {
    console.warn('Failed to remove the profile thumbnail', e);
  }
}

/** 消したプロファイルのサムネイルが残らないように、いまあるプロファイル以外を消す。 */
export async function pruneThumbnails(keepKeys: readonly string[]): Promise<void> {
  try {
    const keep = new Set(keepKeys);
    for (const key of await store.keys()) if (!keep.has(key)) await store.removeItem(key);
  } catch (e) {
    console.warn('Failed to clean the profile thumbnails', e);
  }
}

// --- 画像を、サムネイルの形に描き直す ---------------------------------------------------------------

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new ThumbnailError('decode'));
    img.src = url;
  });
}

/** 読み込んだ画像を、中央を正方形に切り出して描き直す（縦横比は保つ）。 */
function drawThumbnail(img: HTMLImageElement): string {
  const sw = img.naturalWidth;
  const sh = img.naturalHeight;
  if (sw <= 0 || sh <= 0 || sw * sh > MAX_SOURCE_PIXELS) throw new ThumbnailError(sw * sh > MAX_SOURCE_PIXELS ? 'too_large_file' : 'decode');
  const side = Math.min(sw, sh);
  const sx = Math.floor((sw - side) / 2);
  const sy = Math.floor((sh - side) / 2);
  // 元が小さい画像は、無理に大きくしない（ぼやけるだけ）。
  let size = Math.min(THUMBNAIL_SIZE, side);
  for (let round = 0; round < 6; round += 1) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new ThumbnailError('decode');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
    // 透明を残したいので、まず PNG。大きすぎるときは小さくして描き直し、それでも大きければ JPEG（透明は白になる）。
    const png = canvas.toDataURL('image/png');
    if (DATA_IMAGE.test(png) && png.length <= THUMBNAIL_MAX_CHARS) return png;
    if (round >= 2) {
      const flat = document.createElement('canvas');
      flat.width = size;
      flat.height = size;
      const flatCtx = flat.getContext('2d');
      if (!flatCtx) throw new ThumbnailError('decode');
      flatCtx.fillStyle = '#ffffff';
      flatCtx.fillRect(0, 0, size, size);
      flatCtx.imageSmoothingQuality = 'high';
      flatCtx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
      for (const q of [0.85, 0.7, 0.55]) {
        const jpeg = flat.toDataURL('image/jpeg', q);
        if (DATA_IMAGE.test(jpeg) && jpeg.length <= THUMBNAIL_MAX_CHARS) return jpeg;
      }
    }
    size = Math.max(32, Math.round(size * 0.75));
  }
  throw new ThumbnailError('too_big');
}

/**
 * 画像のファイル（Blob）から、サムネイル（data:image/png|jpeg;base64,...）を作る。
 * 先頭のバイトで画像の種類を見分け、PNG・JPEG・GIF・WebP 以外（SVG など）は受け付けない。
 */
export async function thumbnailFromBlob(blob: Blob): Promise<string> {
  if (blob.size > THUMBNAIL_MAX_SOURCE_BYTES) throw new ThumbnailError('too_large_file');
  const head = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
  const mime = sniffRasterMime(head);
  if (mime === null) throw new ThumbnailError('decode');
  const url = URL.createObjectURL(new Blob([blob], { type: mime }));
  try {
    return drawThumbnail(await loadImage(url));
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * このアプリが作った blob: の URL（ソーシャルメタデータの画像など。取得時に画像であることを確かめ済み）から、サムネイルを作る。
 * 外のサイトの URL は渡さない（canvas が汚れて読めなくなる）ので、blob: だけを受け付ける。
 */
export async function thumbnailFromBlobUrl(url: string): Promise<string> {
  if (!url.startsWith('blob:')) throw new ThumbnailError('decode');
  return drawThumbnail(await loadImage(url));
}
