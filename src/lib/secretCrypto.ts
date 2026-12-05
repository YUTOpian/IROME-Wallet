// パスワードで暗号化して保存する値（Wallet.encryptedSecret / encryptedMnemonic / encryptedTestnetSecret /
// encryptedHarvestKeys。wallet.ts を参照）の暗号化・復号。storage.ts から切り出したもので、Wallet / Wallets の
// データモデルに依存せず、これだけで読める・テストできる。
//
// 形式（書くのは v3 だけ。v2 と CryptoJS 形式は、v3 へ移すために読めるだけ）:
//   v3 : "v3:" + log2(N) + "." + r + "." + p + ":" + base64(salt) + ":" + base64(iv) + ":" + base64(ciphertext+authTag)
//        パスワードを scrypt（メモリを食う鍵導出。GPU / ASIC での総当たりが PBKDF2 よりずっと高くつく）で伸ばし、
//        AES-256-GCM で暗号化する。コストの数値は値の中に書いてあるので、あとで上げても古い値は読める。
//        GCM の認証タグがあるので、間違ったパスワードや改ざんは必ず失敗する（「それらしい文字列に復号できたか」で判定しない）。
//   v2 : "v2:" + base64(salt) + ":" + base64(iv) + ":" + base64(ciphertext+authTag)
//        PBKDF2-HMAC-SHA256 210,000 回 + AES-256-GCM（ブラウザ標準の Web Crypto）。読むだけ。
//   旧形式 : CryptoJS.AES.encrypt(message, password).toString()
//        CryptoJS のパスフレーズ方式（EVP_BytesToKey/MD5 の鍵導出1回、AES-CBC）。読むだけ。認証タグが無いので、
//        間違ったパスワードでも「それらしい文字列」になることがある。パスワードの確認には使わない（storage.ts の verify を参照）。
//
// v2 と旧形式は、WalletsHelper の移行（decryptKey / decryptMnemonic が成功したとき、または設定のパスワード変更）で
// v3 になる。移行できないものは WalletsHelper.deleteLegacyProfiles で消せる。
// 既定のインポート（`import * as` だと、Node で動かすテストでは AES が取れず、旧形式の復号が必ず失敗する）。
import CryptoJS from 'crypto-js';
import { scryptAsync } from '@noble/hashes/scrypt.js';

export const V2_PREFIX = 'v2:';
export const V3_PREFIX = 'v3:';

/** 空でなく、現在の形式（v3:）でもない暗号文 = 更新が要る旧形式（v2 の PBKDF2、または MD5 ベースの鍵導出1回だけの CryptoJS 形式）。 */
export function isLegacyCipher(encrypted: string): boolean {
  return encrypted.length > 0 && !encrypted.startsWith(V3_PREFIX);
}

// scrypt cost for new values: N = 2^16, r = 8, p = 1 (64 MiB, roughly a second on a phone). Raise LOG2_N here
// to make guessing dearer; values already stored keep the cost they were written with.
const SCRYPT_LOG2_N = 16;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
// A stored value can name its own cost; refuse anything far above what we write so a hostile value cannot freeze the page.
const SCRYPT_MAX_LOG2_N = 20;
const SCRYPT_MAX_N_TIMES_R = 2 ** 21; // 256 MiB（メモリは 128 x N x r バイト）。書く値（2^16 x 8 = 2^19）の4倍まで
const SCRYPT_MAX_WORK = 2 ** 22;
const PBKDF2_ITERATIONS = 210000; // v2 only (read, never written). OWASP asks 600,000 for SHA-256, which is why v3 uses scrypt.
const SALT_BYTES = 16;
const IV_BYTES = 12; // recommended nonce length for AES-GCM

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  bytes.forEach((b) => { binary += String.fromCharCode(b); });
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveAesGcmKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const baseKey = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

async function deriveScryptAesKey(password: string, salt: Uint8Array, log2N: number, r: number, p: number): Promise<CryptoKey> {
  const raw = await scryptAsync(new TextEncoder().encode(password), salt, { N: 2 ** log2N, r, p, dkLen: 32 });
  try {
    return await crypto.subtle.importKey('raw', raw as BufferSource, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
  } finally {
    raw.fill(0);
  }
}

export async function encryptString(message: string, password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const key = await deriveScryptAesKey(password, salt, SCRYPT_LOG2_N, SCRYPT_R, SCRYPT_P);
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, new TextEncoder().encode(message));
  return `${V3_PREFIX}${SCRYPT_LOG2_N}.${SCRYPT_R}.${SCRYPT_P}:${bytesToBase64(salt)}:${bytesToBase64(iv)}:${bytesToBase64(new Uint8Array(ciphertext))}`;
}

export async function decryptString(encrypted: string, password: string): Promise<string | null> {
  try {
    if (encrypted.startsWith(V3_PREFIX)) {
      const [params, saltB64, ivB64, cipherB64] = encrypted.slice(V3_PREFIX.length).split(':');
      const [log2N, r, p] = (params ?? '').split('.').map(Number);
      if (!saltB64 || !ivB64 || !cipherB64 || !Number.isInteger(log2N) || !Number.isInteger(r) || !Number.isInteger(p)) {
        return null;
      }
      // log2N と r を別々に上げると 2 GiB になる（128 x 2^20 x 16）ので、メモリ（N x r）の上限も見る。
      if (log2N < 10 || log2N > SCRYPT_MAX_LOG2_N || r < 1 || r > 16 || p < 1 || p > 4 || 2 ** log2N * r > SCRYPT_MAX_N_TIMES_R || 2 ** log2N * r * p > SCRYPT_MAX_WORK) {
        return null;
      }
      const key = await deriveScryptAesKey(password, base64ToBytes(saltB64), log2N, r, p);
      // A wrong password (or tampered value) fails the GCM tag and throws - caught below, so the result is null.
      const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: base64ToBytes(ivB64) as BufferSource }, key, base64ToBytes(cipherB64) as BufferSource);
      return new TextDecoder().decode(plainBuf);
    }
    if (encrypted.startsWith(V2_PREFIX)) {
      const [saltB64, ivB64, cipherB64] = encrypted.slice(V2_PREFIX.length).split(':');
      if (!saltB64 || !ivB64 || !cipherB64) {
        return null;
      }
      const salt = base64ToBytes(saltB64);
      const iv = base64ToBytes(ivB64);
      const key = await deriveAesGcmKey(password, salt);
      // AES-GCM throws if the auth tag doesn't match (wrong password or tampered data) -
      // caught below, so a wrong PIN reliably yields null rather than garbage plaintext.
      const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, base64ToBytes(cipherB64) as BufferSource);
      return new TextDecoder().decode(plainBuf);
    }

    // Legacy format from before this change - see block comment above.
    const decrypted = CryptoJS.AES.decrypt(encrypted, password);
    const text = decrypted.toString(CryptoJS.enc.Utf8);
    return text.length > 0 ? text : null;
  } catch {
    return null;
  }
}
