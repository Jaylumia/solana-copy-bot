/**
 * 余额缓存模块
 * 减少不必要的 RPC 调用
 */

import { Connection, PublicKey } from '@solana/web3.js';

// 创建logger（避免循环依赖）
const logger = {
  info: (msg: string) => console.log(`[INFO] ${msg}`),
  warn: (msg: string) => console.warn(`[WARN] ${msg}`),
  error: (msg: string) => console.error(`[ERROR] ${msg}`),
  debug: (msg: string) => console.debug ? console.debug(msg) : console.log(`[DEBUG] ${msg}`),
};

/**
 * 缓存条目
 */
interface CacheEntry {
  balance: number;
  timestamp: number;
}

/**
 * 余额缓存类
 */
export class BalanceCache {
  private cache = new Map<string, CacheEntry>();
  private readonly DEFAULT_TTL = 10000; // 10秒
  private ttl: number;

  constructor(ttl: number = 10000) {
    this.ttl = ttl;
    logger.info(`✅ 余额缓存初始化 (TTL: ${ttl}ms)`);
  }

  /**
   * 获取余额（带缓存）
   */
  async getBalance(
    connection: Connection,
    pubkey: PublicKey,
    forceRefresh: boolean = false
  ): Promise<number> {
    const key = pubkey.toString();
    const now = Date.now();

    // 检查缓存
    if (!forceRefresh) {
      const cached = this.cache.get(key);
      if (cached && (now - cached.timestamp) < this.ttl) {
        logger.debug(`💾 使用缓存的余额: ${key}`);
        return cached.balance;
      }
    }

    // 从RPC获取
    logger.debug(`🔄 从RPC获取余额: ${key}`);
    const balance = await connection.getBalance(pubkey);

    // 更新缓存
    this.cache.set(key, {
      balance,
      timestamp: now,
    });

    return balance;
  }

  /**
   * 批量获取余额（带缓存）
   */
  async getMultipleBalances(
    connection: Connection,
    pubkeys: PublicKey[],
    forceRefresh: boolean = false
  ): Promise<number[]> {
    const results: number[] = [];
    const keysToFetch: PublicKey[] = [];
    const now = Date.now();

    // 检查缓存
    for (let i = 0; i < pubkeys.length; i++) {
      const key = pubkeys[i].toString();
      const cached = this.cache.get(key);

      if (!forceRefresh && cached && (now - cached.timestamp) < this.ttl) {
        results[i] = cached.balance;
      } else {
        keysToFetch.push(pubkeys[i]);
      }
    }

    // 批量获取未缓存的余额
    if (keysToFetch.length > 0) {
      logger.debug(`🔄 批量获取 ${keysToFetch.length} 个余额`);
      const balances = await connection.getMultipleAccountsInfo(keysToFetch);

      for (let i = 0; i < balances.length; i++) {
        const balance = balances[i] ? balances[i]!.lamports : 0;
        const key = keysToFetch[i].toString();

        // 找到原始索引
        const originalIndex = pubkeys.findIndex(p => p.toString() === key);
        results[originalIndex] = balance;

        // 更新缓存
        this.cache.set(key, {
          balance,
          timestamp: now,
        });
      }
    }

    return results;
  }

  /**
   * 更新缓存
   */
  setBalance(pubkey: PublicKey, balance: number): void {
    const key = pubkey.toString();
    this.cache.set(key, {
      balance,
      timestamp: Date.now(),
    });
  }

  /**
   * 清除特定地址的缓存
   */
  invalidate(pubkey: PublicKey): void {
    const key = pubkey.toString();
    this.cache.delete(key);
    logger.debug(`🗑️  清除余额缓存: ${key}`);
  }

  /**
   * 清除所有缓存
   */
  clear(): void {
    const size = this.cache.size;
    this.cache.clear();
    logger.info(`🗑️  清除所有余额缓存 (${size} 条)`);
  }

  /**
   * 清理过期缓存
   */
  cleanup(): void {
    const now = Date.now();
    let cleaned = 0;

    for (const [key, entry] of this.cache) {
      if (now - entry.timestamp > this.ttl) {
        this.cache.delete(key);
        cleaned++;
      }
    }

    if (cleaned > 0) {
      logger.debug(`🧹 清理 ${cleaned} 条过期缓存`);
    }
  }

  /**
   * 获取缓存统计
   */
  getStats(): { size: number; keys: string[] } {
    return {
      size: this.cache.size,
      keys: Array.from(this.cache.keys()),
    };
  }

  /**
   * 启动定期清理任务
   */
  startPeriodicCleanup(intervalMs: number = 60000): NodeJS.Timeout {
    return setInterval(() => {
      this.cleanup();
    }, intervalMs);
  }
}

/**
 * 全局余额缓存实例
 */
export const globalBalanceCache = new BalanceCache();

/**
 * 辅助函数：获取 SOL 余额（自动转换）
 */
export async function getSolBalance(
  connection: Connection,
  pubkey: PublicKey,
  cache: BalanceCache = globalBalanceCache
): Promise<number> {
  const lamports = await cache.getBalance(connection, pubkey);
  return lamports / 1_000_000_000; // 转换为 SOL
}
