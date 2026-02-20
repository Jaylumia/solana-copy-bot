/**
 * 交易统计追踪器
 * 记录交易统计数据，用于动态优化交易路径选择
 */

import * as fs from 'fs';
import * as path from 'path';
import { logger } from './logger';

export interface TradeAttempt {
  timestamp: number;
  method: 'pump' | 'jupiter';
  action: 'buy' | 'sell';
  success: boolean;
  executionTime: number; // 毫秒
  error?: string;
  tokenMint: string;
}

export interface MethodStats {
  totalAttempts: number;
  successfulAttempts: number;
  failedAttempts: number;
  successRate: number; // 0-100
  averageExecutionTime: number; // 毫秒
  lastSuccessTimestamp?: number;
  lastFailureTimestamp?: number;
}

export class TradingStats {
  private stats: {
    pump: MethodStats;
    jupiter: MethodStats;
  };
  private history: TradeAttempt[] = [];
  private statsFilePath: string;

  constructor(statsFilePath?: string) {
    this.statsFilePath = statsFilePath || path.join(process.cwd(), 'trading-stats.json');
    this.stats = {
      pump: this.createEmptyStats(),
      jupiter: this.createEmptyStats(),
    };

    // 加载历史统计数据
    this.loadFromFile();
  }

  /**
   * 创建空的统计数据
   */
  private createEmptyStats(): MethodStats {
    return {
      totalAttempts: 0,
      successfulAttempts: 0,
      failedAttempts: 0,
      successRate: 0,
      averageExecutionTime: 0,
    };
  }

  /**
   * 记录交易尝试
   */
  recordTrade(attempt: TradeAttempt): void {
    // 添加到历史记录
    this.history.push(attempt);

    // 限制历史记录大小（最多保留1000条）
    if (this.history.length > 1000) {
      this.history = this.history.slice(-1000);
    }

    // 更新统计
    const methodStats = this.stats[attempt.method];
    methodStats.totalAttempts++;

    if (attempt.success) {
      methodStats.successfulAttempts++;
      methodStats.lastSuccessTimestamp = attempt.timestamp;
    } else {
      methodStats.failedAttempts++;
      methodStats.lastFailureTimestamp = attempt.timestamp;
    }

    // 重新计算成功率和平均执行时间
    this.recalculateStats(attempt.method);

    // 保存到文件
    this.saveToFile();

    logger.debug(`记录交易: ${attempt.method} ${attempt.action} - ${attempt.success ? '成功' : '失败'} (${attempt.executionTime}ms)`);
  }

  /**
   * 重新计算统计数据
   */
  private recalculateStats(method: 'pump' | 'jupiter'): void {
    const attempts = this.history.filter(h => h.method === method);
    const stats = this.stats[method];

    if (attempts.length === 0) {
      stats.successRate = 0;
      stats.averageExecutionTime = 0;
      return;
    }

    // 计算成功率
    const successful = attempts.filter(a => a.success).length;
    stats.successRate = (successful / attempts.length) * 100;

    // 计算平均执行时间
    const totalTime = attempts.reduce((sum, a) => sum + a.executionTime, 0);
    stats.averageExecutionTime = totalTime / attempts.length;
  }

  /**
   * 获取指定方法的统计信息
   */
  getMethodStats(method: 'pump' | 'jupiter'): MethodStats {
    return { ...this.stats[method] };
  }

  /**
   * 获取所有统计信息
   */
  getAllStats() {
    return {
      pump: { ...this.stats.pump },
      jupiter: { ...this.stats.jupiter },
      history: this.history.slice(-100), // 返回最近100条记录
    };
  }

  /**
   * 获取推荐交易方法
   * 基于成功率和最近表现动态选择
   */
  getRecommendedMethod(): 'pump' | 'jupiter' {
    const pumpStats = this.stats.pump;
    const jupiterStats = this.stats.jupiter;

    // 如果没有足够的统计数据，默认使用 Jupiter（更稳定）
    if (pumpStats.totalAttempts < 5 && jupiterStats.totalAttempts < 5) {
      logger.debug('统计数据不足，使用默认推荐: Jupiter');
      return 'jupiter';
    }

    // 如果其中一个方法没有数据，返回有数据的方法
    if (pumpStats.totalAttempts === 0) return 'jupiter';
    if (jupiterStats.totalAttempts === 0) return 'pump';

    // 比较成功率（权重70%）和平均执行时间（权重30%）
    const pumpScore = this.calculateScore(pumpStats);
    const jupiterScore = this.calculateScore(jupiterStats);

    logger.debug(`方法评分 - Pump: ${pumpScore.toFixed(2)}, Jupiter: ${jupiterScore.toFixed(2)}`);

    return jupiterScore >= pumpScore ? 'jupiter' : 'pump';
  }

  /**
   * 计算方法综合评分
   * 成功率权重70%，速度权重30%
   */
  private calculateScore(stats: MethodStats): number {
    // 成功率评分（0-100）
    const successScore = stats.successRate || 0;

    // 速度评分（执行时间越短越好）
    // 假设：2秒 = 100分，10秒 = 0分
    const maxTime = 10000; // 10秒
    const minTime = 2000;  // 2秒
    let speedScore = 100 - ((stats.averageExecutionTime - minTime) / (maxTime - minTime)) * 100;
    speedScore = Math.max(0, Math.min(100, speedScore));

    // 综合评分
    return (successScore * 0.7) + (speedScore * 0.3);
  }

  /**
   * 获取最近的成功率趋势
   * 返回正值表示成功率上升，负值表示下降
   */
  getSuccessRateTrend(method: 'pump' | 'jupiter', window: number = 10): number {
    const recentAttempts = this.history
      .filter(h => h.method === method)
      .slice(-window);

    if (recentAttempts.length < 2) return 0;

    const firstHalf = recentAttempts.slice(0, Math.floor(recentAttempts.length / 2));
    const secondHalf = recentAttempts.slice(Math.floor(recentAttempts.length / 2));

    const firstHalfRate = firstHalf.filter(a => a.success).length / firstHalf.length;
    const secondHalfRate = secondHalf.filter(a => a.success).length / secondHalf.length;

    return (secondHalfRate - firstHalfRate) * 100; // 返回百分比变化
  }

  /**
   * 打印统计摘要
   */
  printSummary(): void {
    const pumpStats = this.stats.pump;
    const jupiterStats = this.stats.jupiter;

    logger.info('\n==================== 交易统计摘要 ====================');
    logger.info(`Pump API:`);
    logger.info(`  总尝试次数: ${pumpStats.totalAttempts}`);
    logger.info(`  成功次数: ${pumpStats.successfulAttempts}`);
    logger.info(`  失败次数: ${pumpStats.failedAttempts}`);
    logger.info(`  成功率: ${pumpStats.successRate.toFixed(1)}%`);
    logger.info(`  平均执行时间: ${pumpStats.averageExecutionTime.toFixed(0)}ms`);
    logger.info(`  最近趋势: ${this.getSuccessRateTrend('pump').toFixed(1)}%`);

    logger.info(`\nJupiter API:`);
    logger.info(`  总尝试次数: ${jupiterStats.totalAttempts}`);
    logger.info(`  成功次数: ${jupiterStats.successfulAttempts}`);
    logger.info(`  失败次数: ${jupiterStats.failedAttempts}`);
    logger.info(`  成功率: ${jupiterStats.successRate.toFixed(1)}%`);
    logger.info(`  平均执行时间: ${jupiterStats.averageExecutionTime.toFixed(0)}ms`);
    logger.info(`  最近趋势: ${this.getSuccessRateTrend('jupiter').toFixed(1)}%`);

    const recommended = this.getRecommendedMethod();
    logger.info(`\n推荐方法: ${recommended === 'pump' ? 'Pump API' : 'Jupiter API'}`);
    logger.info('======================================================\n');
  }

  /**
   * 保存到文件
   */
  private saveToFile(): void {
    try {
      const data = {
        stats: this.stats,
        history: this.history.slice(-500), // 只保存最近500条
        lastUpdated: Date.now(),
      };
      fs.writeFileSync(this.statsFilePath, JSON.stringify(data, null, 2));
    } catch (error) {
      logger.error('保存统计数据失败:', error);
    }
  }

  /**
   * 从文件加载
   */
  private loadFromFile(): void {
    try {
      if (!fs.existsSync(this.statsFilePath)) {
        logger.info('统计数据文件不存在，将创建新的统计文件');
        return;
      }

      const data = JSON.parse(fs.readFileSync(this.statsFilePath, 'utf-8'));
      this.stats = data.stats || this.stats;
      this.history = data.history || [];

      logger.info(`已加载 ${this.history.length} 条历史交易记录`);
    } catch (error) {
      logger.error('加载统计数据失败:', error);
      // 加载失败时使用空统计
      this.stats = {
        pump: this.createEmptyStats(),
        jupiter: this.createEmptyStats(),
      };
      this.history = [];
    }
  }

  /**
   * 重置统计数据
   */
  reset(): void {
    this.stats = {
      pump: this.createEmptyStats(),
      jupiter: this.createEmptyStats(),
    };
    this.history = [];
    this.saveToFile();
    logger.info('统计数据已重置');
  }

  /**
   * 获取历史记录数量
   */
  getHistoryCount(): number {
    return this.history.length;
  }
}
