/**
 * 动态优先费计算工具
 * 基于 Solana 网络拥堵情况动态调整优先费
 */

import { Connection, PublicKey } from '@solana/web3.js';

const MIN_PRIORITY_FEE = 500000; // 0.0005 SOL
const MAX_PRIORITY_FEE = 2000000; // 0.002 SOL

/**
 * 获取动态优先费
 * 范围: 0.0005 SOL - 0.002 SOL
 */
export async function getDynamicPriorityFee(
  connection: Connection,
  feePayer?: PublicKey
): Promise<number> {
  try {
    // 获取最近的优先费数据
    const recentFees = await connection.getRecentPrioritizationFees({
      lockedWritableAccounts: feePayer ? [feePayer] : undefined,
    });

    if (!recentFees || recentFees.length === 0) {
      // 如果无法获取，使用最小值
      return MIN_PRIORITY_FEE;
    }

    // 取前 20 个最高优先费的平均值
    const fees = recentFees
      .map(f => f.prioritizationFee)
      .filter(fee => fee > 0)
      .sort((a, b) => b - a)
      .slice(0, 20);

    if (fees.length === 0) {
      return MIN_PRIORITY_FEE;
    }

    // 计算平均值
    const averageFee = fees.reduce((sum, fee) => sum + fee, 0) / fees.length;

    // 限制在 MIN 和 MAX 之间
    const dynamicFee = Math.min(
      Math.max(averageFee, MIN_PRIORITY_FEE),
      MAX_PRIORITY_FEE
    );

    return Math.floor(dynamicFee);
  } catch (error) {
    // 如果出错，返回最小值
    console.warn('Failed to get dynamic priority fee, using minimum:', error);
    return MIN_PRIORITY_FEE;
  }
}

/**
 * 格式化优先费为 SOL 字符串
 */
export function formatPriorityFee(lamports: number): string {
  return (lamports / 1_000_000_000).toFixed(6) + ' SOL';
}
