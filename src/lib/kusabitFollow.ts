import { WalletsHelper } from './storage';
import type { Wallet } from './storage';

/**
 * Kusabit Wallet のプロファイルを使っている間に、Kusabit 側のアカウントが変わったら、そのアカウントのプロファイルを使う。
 * 切り替えたときはそのプロファイルの Symbol のアカウントを返し、何もしなければ null。
 * ほかの種類のプロファイルを使っている（またはまだ何も使っていない）ときは、何もしない。
 */
export async function followKusabitAccount(name: string, publicKey: string): Promise<Wallet | null> {
  const active = await WalletsHelper.getActiveAny();
  if (!active || !active.sss) return null;
  if (active.publicKey.toUpperCase() === publicKey.toUpperCase()) return null;
  return (await WalletsHelper.addSssProfile(name, publicKey, true)).wallet;
}
