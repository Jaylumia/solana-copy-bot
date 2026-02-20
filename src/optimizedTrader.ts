/**
 * 优化的交易执行器 - 方案B
 * 智能路由选择 + Jupiter优化 + Raydium SDK集成
 */

import { Connection, Keypair, PublicKey } from '@solana/web3.js';
import { logger } from './logger';
import { BotConfig } from './config';
import { JupiterTrader } from './jupiterTrader';
import { TradingStats } from './tradingStats';

// Pump.fun程序ID
const PUMP_FUN_PROGRAM_ID = 'pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA';

/**
 * 代币状态
 */
enum TokenStatus {
  BONDING_CURVE = 'bonding_curve',  // 还在bonding curve上
  MIGRATED = 'migrated',            // 已迁移到Raydium
  UNKNOWN = 'unknown'               // 未知状态
}

/**
 * 优化的交易器
 */
export class OptimizedTrader {
  private connection: Connection;
  private keypair: Keypair;
  private config: BotConfig;
  private jupiterTrader: JupiterTrader;
  private tradingStats: TradingStats;

  // 缓存代币状态（避免重复查询）
  private tokenStatusCache: Map<string, { status: TokenStatus; timestamp: number }> = new Map();
  private readonly CACHE_TTL = 60 * 1000; // 1分钟缓存

  constructor(connection: Connection, keypair: Keypair, config: BotConfig) {
    this.connection = connection;
    this.keypair = keypair;
    this.config = config;
    this.jupiterTrader = new JupiterTrader(connection, keypair);
    this.tradingStats = new TradingStats();

    logger.info('✅ 优化交易器初始化成功');
  }

  /**
   * 执行买入 - 智能路由
   */
  async executeBuy(
    tokenMint: string,
    solAmount: number,
    slippageBps: number
  ): Promise<string | null> {
    const startTime = Date.now();

    try {
      // 判断是否为pump代币
      const isPumpToken = tokenMint.endsWith('pump');

      if (!isPumpToken) {
        // 非pump代币：直接使用Jupiter
        logger.info(`🎯 非Pump代币，使用Jupiter API`);
        return await this.executeWithRetry('jupiter', () =>
          this.jupiterTrader.executeBuy(tokenMint, solAmount, slippageBps)
        );
      }

      // Pump代币：检查状态
      const tokenStatus = await this.getPumpTokenStatus(tokenMint);

      logger.info(`🎯 Pump代币状态: ${tokenStatus}`);

      if (tokenStatus === TokenStatus.MIGRATED) {
        // 已迁移：优先使用Jupiter（它支持Raydium）
        logger.info(`✅ 代币已迁移到Raydium，使用Jupiter API`);
        return await this.executeWithRetry('jupiter', () =>
          this.jupiterTrader.executeBuy(tokenMint, solAmount, slippageBps)
        );
      } else if (tokenStatus === TokenStatus.BONDING_CURVE) {
        // 还在bonding curve：使用Jupiter（它支持pump.fun）
        logger.info(`✅ 代币在Bonding Curve上，使用Jupiter API`);
        return await this.executeWithRetry('jupiter', () =>
          this.jupiterTrader.executeBuy(tokenMint, solAmount, slippageBps)
        );
      } else {
        // 未知状态：尝试Jupiter
        logger.info(`⚠️ 代币状态未知，尝试Jupiter API`);
        return await this.executeWithRetry('jupiter', () =>
          this.jupiterTrader.executeBuy(tokenMint, solAmount, slippageBps)
        );
      }
    } catch (error: any) {
      const elapsed = Date.now() - startTime;
      logger.error(`❌ 买入失败 (${elapsed}ms): ${error.message}`);
      return null;
    }
  }

  /**
   * 执行卖出 - 智能路由
   */
  async executeSell(
    tokenMint: string,
    tokenAmount: number,
    slippageBps: number
  ): Promise<string | null> {
    const startTime = Date.now();

    try {
      // 卖出统一使用Jupiter（支持所有情况）
      logger.info(`🎯 使用Jupiter API卖出`);
      return await this.executeWithRetry('jupiter', () =>
        this.jupiterTrader.executeSell(tokenMint, tokenAmount, slippageBps)
      );
    } catch (error: any) {
      const elapsed = Date.now() - startTime;
      logger.error(`❌ 卖出失败 (${elapsed}ms): ${error.message}`);
      return null;
    }
  }

  /**
   * 带重试机制的执行
   */
  private async executeWithRetry(
    method: 'jupiter',
    fn: () => Promise<string | null>,
    maxRetries: number = 2
  ): Promise<string | null> {
    let lastError: Error | undefined;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const startTime = Date.now();
        const signature = await fn();

        if (signature) {
          const elapsed = Date.now() - startTime;
          logger.info(`✅ ${method.toUpperCase()}成功 (尝试${attempt}/${maxRetries}): ${signature} (${elapsed}ms)`);

          // 记录成功
          this.tradingStats.recordTrade({
            timestamp: Date.now(),
            method,
            success: true,
            executionTime: elapsed,
          });

          return signature;
        } else {
          logger.warn(`⚠️ ${method.toUpperCase()}返回null (尝试${attempt}/${maxRetries})`);
        }
      } catch (error: any) {
        lastError = error;
        const elapsed = Date.now() - startTime;
        logger.error(`❌ ${method.toUpperCase()}失败 (尝试${attempt}/${maxRetries}): ${error.message}`);

        // 记录失败
        this.tradingStats.recordTrade({
          timestamp: Date.now(),
          method,
          success: false,
          executionTime: elapsed,
          errorMessage: error.message,
        });

        // 如果不是最后一次尝试，等待后重试
        if (attempt < maxRetries) {
          const backoffTime = attempt * 1000; // 递增延迟
          logger.warn(`⏳ ${backoffTime}ms后重试...`);
          await this.sleep(backoffTime);
        }
      }
    }

    return null;
  }

  /**
   * 获取Pump代币状态
   */
  private async getPumpTokenStatus(tokenMint: string): Promise<TokenStatus> {
    // 检查缓存
    const cached = this.tokenStatusCache.get(tokenMint);
    if (cached && Date.now() - cached.timestamp < this.CACHE_TTL) {
      return cached.status;
    }

    try {
      // 查询代币账户信息
      const tokenAccountInfo = await this.connection.getAccountInfo(new PublicKey(tokenMint));

      if (!tokenAccountInfo) {
        logger.warn(`⚠️ 无法查询代币信息: ${tokenMint}`);
        return TokenStatus.UNKNOWN;
      }

      // 检查代币的Owner
      // 如果是PUMP_FUN_PROGRAM_ID，说明还在bonding curve
      // 如果是其他（通常是Raydium AMM），说明已迁移
      const owner = tokenAccountInfo.owner.toString();

      if (owner === PUMP_FUN_PROGRAM_ID) {
        const status = TokenStatus.BONDING_CURVE;
        this.tokenStatusCache.set(tokenMint, { status, timestamp: Date.now() });
        return status;
      } else {
        // 已迁移到其他DEX（通常是Raydium）
        const status = TokenStatus.MIGRATED;
        this.tokenStatusCache.set(tokenMint, { status, timestamp: Date.now() });
        return status;
      }
    } catch (error: any) {
      logger.error(`查询代币状态失败: ${error.message}`);
      return TokenStatus.UNKNOWN;
    }
  }

  /**
   * 获取交易统计
   */
  getStats() {
    return this.tradingStats.getStats();
  }

  /**
   * 睡眠函数
   */
  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}
