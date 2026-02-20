/**
 * 性能监控和指标收集模块
 * 用于跟踪交易性能、成功率、RPC调用等
 */

// 创建logger（避免循环依赖）
const logger = {
  info: (msg: string) => console.log(`[INFO] ${msg}`),
  warn: (msg: string) => console.warn(`[WARN] ${msg}`),
  error: (msg: string) => console.error(`[ERROR] ${msg}`),
  debug: (msg: string) => console.debug ? console.debug(msg) : console.log(`[DEBUG] ${msg}`),
};

/**
 * 性能指标数据结构
 */
interface MetricData {
  timestamp: number;
  value: number;
  labels?: Record<string, string>;
}

/**
 * 交易统计
 */
interface TransactionStats {
  total: number;
  success: number;
  failed: number;
  avgDuration: number;
  avgFee: number;
}

/**
 * 性能监控器
 */
export class PerformanceMetrics {
  private metrics = new Map<string, MetricData[]>();
  private transactionStats = new Map<string, TransactionStats>();
  private rpcCallStats = new Map<string, { count: number; totalTime: number }>();
  private readonly MAX_METRICS = 1000; // 保留最近1000条记录

  /**
   * 记录一个指标
   */
  recordMetric(name: string, value: number, labels?: Record<string, string>): void {
    if (!this.metrics.has(name)) {
      this.metrics.set(name, []);
    }

    const metrics = this.metrics.get(name)!;
    metrics.push({
      timestamp: Date.now(),
      value,
      labels,
    });

    // 限制记录数量
    if (metrics.length > this.MAX_METRICS) {
      metrics.shift();
    }
  }

  /**
   * 记录交易
   */
  recordTransaction(
    type: 'buy' | 'sell',
    success: boolean,
    duration: number,
    fee: number,
    dex?: string
  ): void {
    const key = `${type}_${dex || 'unknown'}`;

    if (!this.transactionStats.has(key)) {
      this.transactionStats.set(key, {
        total: 0,
        success: 0,
        failed: 0,
        avgDuration: 0,
        avgFee: 0,
      });
    }

    const stats = this.transactionStats.get(key)!;
    stats.total++;

    if (success) {
      stats.success++;
    } else {
      stats.failed++;
    }

    // 更新平均值
    stats.avgDuration = (stats.avgDuration * (stats.total - 1) + duration) / stats.total;
    stats.avgFee = (stats.avgFee * (stats.total - 1) + fee) / stats.total;

    // 同时记录到 metrics
    this.recordMetric(`transaction_duration_${type}`, duration, { dex: dex || 'unknown' });
    this.recordMetric(`transaction_fee_${type}`, fee, { dex: dex || 'unknown' });
  }

  /**
   * 记录RPC调用
   */
  recordRpcCall(method: string, duration: number): void {
    if (!this.rpcCallStats.has(method)) {
      this.rpcCallStats.set(method, { count: 0, totalTime: 0 });
    }

    const stats = this.rpcCallStats.get(method)!;
    stats.count++;
    stats.totalTime += duration;

    this.recordMetric(`rpc_call_duration`, duration, { method });
  }

  /**
   * 获取交易统计
   */
  getTransactionStats(type?: 'buy' | 'sell', dex?: string): TransactionStats | null {
    if (type && dex) {
      return this.transactionStats.get(`${type}_${dex}`) || null;
    }

    if (type) {
      // 聚合所有DEX的统计
      const stats: TransactionStats = {
        total: 0,
        success: 0,
        failed: 0,
        avgDuration: 0,
        avgFee: 0,
      };

      for (const [key, value] of this.transactionStats) {
        if (key.startsWith(type)) {
          stats.total += value.total;
          stats.success += value.success;
          stats.failed += value.failed;
          // 平均值需要重新计算，这里简化处理
          stats.avgDuration = Math.max(stats.avgDuration, value.avgDuration);
          stats.avgFee = Math.max(stats.avgFee, value.avgFee);
        }
      }

      return stats.total > 0 ? stats : null;
    }

    // 返回所有统计
    const allStats: TransactionStats = {
      total: 0,
      success: 0,
      failed: 0,
      avgDuration: 0,
      avgFee: 0,
    };

    for (const stats of this.transactionStats.values()) {
      allStats.total += stats.total;
      allStats.success += stats.success;
      allStats.failed += stats.failed;
      allStats.avgDuration = Math.max(allStats.avgDuration, stats.avgDuration);
      allStats.avgFee = Math.max(allStats.avgFee, stats.avgFee);
    }

    return allStats.total > 0 ? allStats : null;
  }

  /**
   * 获取成功率
   */
  getSuccessRate(type?: 'buy' | 'sell', dex?: string): number {
    const stats = this.getTransactionStats(type, dex);
    if (!stats || stats.total === 0) {
      return 0;
    }
    return (stats.success / stats.total) * 100;
  }

  /**
   * 获取RPC统计
   */
  getRpcStats(): Map<string, { count: number; avgDuration: number }> {
    const result = new Map();

    for (const [method, stats] of this.rpcCallStats) {
      result.set(method, {
        count: stats.count,
        avgDuration: stats.totalTime / stats.count,
      });
    }

    return result;
  }

  /**
   * 打印统计摘要
   */
  printSummary(): void {
    logger.info('\n==================== 性能指标摘要 ====================');

    // 交易统计
    const buyStats = this.getTransactionStats('buy');
    const sellStats = this.getTransactionStats('sell');

    if (buyStats) {
      logger.info('\n买入统计:');
      logger.info(`  总交易数: ${buyStats.total}`);
      logger.info(`  成功: ${buyStats.success}`);
      logger.info(`  失败: ${buyStats.failed}`);
      logger.info(`  成功率: ${((buyStats.success / buyStats.total) * 100).toFixed(1)}%`);
      logger.info(`  平均耗时: ${buyStats.avgDuration.toFixed(0)}ms`);
      logger.info(`  平均手续费: ${(buyStats.avgFee / 1_000_000_000).toFixed(6)} SOL`);
    }

    if (sellStats) {
      logger.info('\n卖出统计:');
      logger.info(`  总交易数: ${sellStats.total}`);
      logger.info(`  成功: ${sellStats.success}`);
      logger.info(`  失败: ${sellStats.failed}`);
      logger.info(`  成功率: ${((sellStats.success / sellStats.total) * 100).toFixed(1)}%`);
      logger.info(`  平均耗时: ${sellStats.avgDuration.toFixed(0)}ms`);
      logger.info(`  平均手续费: ${(sellStats.avgFee / 1_000_000_000).toFixed(6)} SOL`);
    }

    // RPC统计
    logger.info('\nRPC调用统计:');
    const rpcStats = this.getRpcStats();
    for (const [method, stats] of rpcStats) {
      logger.info(`  ${method}:`);
      logger.info(`    调用次数: ${stats.count}`);
      logger.info(`    平均耗时: ${stats.avgDuration.toFixed(0)}ms`);
    }

    logger.info('\n=====================================================\n');
  }

  /**
   * 清除所有统计数据
   */
  clear(): void {
    this.metrics.clear();
    this.transactionStats.clear();
    this.rpcCallStats.clear();
    logger.info('✅ 性能指标已清除');
  }
}

/**
 * 全局性能监控器实例
 */
export const metrics = new PerformanceMetrics();

/**
 * 装饰器：自动记录函数执行时间
 */
export function measurePerformance(metricName: string, labels?: Record<string, string>) {
  return function (target: any, propertyName: string, descriptor: PropertyDescriptor) {
    const method = descriptor.value;

    descriptor.value = async function (...args: any[]) {
      const start = Date.now();
      try {
        const result = await method.apply(this, args);
        const duration = Date.now() - start;
        metrics.recordMetric(metricName, duration, labels);
        return result;
      } catch (error) {
        const duration = Date.now() - start;
        metrics.recordMetric(`${metricName}_error`, duration, labels);
        throw error;
      }
    };

    return descriptor;
  };
}

/**
 * RPC调用包装器 - 自动记录RPC调用性能
 */
export function withRpcMetrics<T>(
  fn: () => Promise<T>,
  methodName: string
): Promise<T> {
  const start = Date.now();
  return fn().finally(() => {
    const duration = Date.now() - start;
    metrics.recordRpcCall(methodName, duration);
  });
}
