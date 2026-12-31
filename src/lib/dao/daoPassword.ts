// ミッションの合言葉。合言葉もそのハッシュもチェーンに書かない。合言葉から鍵ペアを作り、
//  ・ミッションには公開鍵を書く。
//  ・申請には「会員のアドレス」への署名を書く。他の人が申請を写しても、アドレスが違うので通らない。
// 公開鍵から総当たりはできるので、短い合言葉は破られる。
import { PrivateKey, PublicKey, utils } from 'symbol-sdk';
import { KeyPair, Verifier, models } from 'symbol-sdk/symbol';

const utf8 = (s: string) => new TextEncoder().encode(s);

async function passwordKey(password: string, missionId: string): Promise<KeyPair> {
  const base = await crypto.subtle.importKey('raw', utf8(password.normalize('NFKC').trim()), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: utf8(`irome-mission:${missionId}`), iterations: 200_000 }, base, 256);
  return new KeyPair(new PrivateKey(new Uint8Array(bits)));
}

const target = (missionId: string, member: string) => utf8(`irome-mission:${missionId}:${member}`);

export const passwordPublicKey = async (password: string, missionId: string): Promise<string> =>
  (await passwordKey(password, missionId)).publicKey.toString().toUpperCase();

export const passwordProof = async (password: string, missionId: string, member: string): Promise<string> =>
  (await passwordKey(password, missionId)).sign(target(missionId, member)).toString().toUpperCase();

export function verifyProof(publicKey: string, missionId: string, member: string, proof: string): boolean {
  try {
    return new Verifier(new PublicKey(publicKey)).verify(target(missionId, member), new models.Signature(utils.hexToUint8(proof)));
  } catch {
    return false;
  }
}
