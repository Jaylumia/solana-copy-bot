/**
 * 夹子攻击回测引擎
 * 使用历史数据验证夹子攻击策略的有效性
 */

import { Connection, PublicKey, ParsedTransactionWithMeta } from '@solana/web3.js';
import {
  SandwichOpportunity,
  SandwichConfig,
  SandwichResult,
  SimulationResult
} from './types';
import { SandwichOpportunityDetector } from './opportunityDetector';
import { SandwichProfitCalculator, ProfitCalculationResult } from './profitCalculator';
import { logger } from '../../logger';

export interface BacktestConfig {
  startTime: number; // 开始时间戳
  endTime: number; // 结束时间戳
  sampleSize: number; // 采样数量
  minProfitThreshold: number; // 最小利润阈值
}

export interface BacktestResult {
  totalTrades: number;
  successfulTrades: number;
  failedTrades: number;
  totalProfit: bigint;
  totalLoss: bigint;
  netProfit: bigint;
  averageProfit: bigint;
  winRate: number;
  profitFactor: number;
  maxDrawdown: bigint;
  sharpeRatio: number;
  opportunities: OpportunityAnalysis[];
  executionTime: number;
}

export interface OpportunityAnalysis {
  signature: string;
  timestamp: number;
  expectedProfit: bigint;
  actualProfit?: bigint;
  success: boolean;
  executionTime: number;
  error?: string;
}

export class SandwichBacktester {
  private connection: Connection;
  private detector: SandwichOpportunityDetector;
  private calculator: SandwichProfitCalculator;
  private config: SandwichConfig;

  constructor(
    connection: Connection,
    config: SandwichConfig
  ) {
    this.connection = connection;
    this.config = config;
    this.detector = new SandwichOpportunityDetector(connection, config);
    this.calculator = new SandwichProfitCalculator(connection);
  }

  /**
   * 运行回测
   */
  async runBacktest(backtestConfig: BacktestConfig): Promise<BacktestResult> {
    logger.info('🚀 开始夹子攻击回测...');
    logger.info(`   时间范围: ${new Date(backtestConfig.startTime).toISOString()} - ${new Date(backtestConfig.endTime).toISOString()}`);
    logger.info(`   采样数量: ${backtestConfig.sampleSize}`);

    const startTime = Date.now();
    const opportunities: OpportunityAnalysis[] = [];
    let totalProfit = 0n;
    let totalLoss = 0n;
    let successfulTrades = 0;
    let failedTrades = 0;

    // 1. 获取历史交易
    const transactions = await this.getHistoricalTransactions(backtestConfig);
    logger.info(`📊 找到 ${transactions.length} 笔历史交易`);

    // 2. 分析每笔交易
    for (let i = 0; i < transactions.length; i++) {
      const tx = transactions[i];

      logger.info(`\n[${i + 1}/${transactions.length}] 分析交易: ${tx.signature}`);

      // 2.1 检测机会
      const opportunity = await this.detector.analyzeTransaction(
        tx.transaction,
        tx.signature
      );

      if (!opportunity) {
        continue;
      }

      // 2.2 模拟执行
      const result = await this.simulateExecution(opportunity);

      const analysis: OpportunityAnalysis = {
        signature: tx.signature,
        timestamp: tx.blockTime || Date.now(),
        expectedProfit: opportunity.expectedProfit,
        actualProfit: result.profit,
        success: result.success,
        executionTime: result.executionTime,
        error: result.error
      };

      opportunities.push(analysis);

      // 2.3 统计结果
      if (result.success && result.profit > 0n) {
        totalProfit += result.profit;
        successfulTrades++;
      } else {
        totalLoss += result.profit;
        failedTrades++;
      }

      logger.info(`   结果: ${result.success ? '✅ 成功' : '❌ 失败'}`);
      logger.info(`   利润: ${result.profit} lamports (${Number(result.profit) / 1e9} SOL)`);
    }

    // 3. 计算统计数据
    const netProfit = totalProfit + totalLoss; // totalLoss 是负数
    const winRate = (successfulTrades / opportunities.length) * 100;
    const averageProfit = opportunities.length > 0
      ? (netProfit / BigInt(opportunities.length))
      : 0n;

    const profitFactor = totalLoss !== 0n
      ? Number(totalProfit) / Math.abs(Number(totalLoss))
      : 0;

    const maxDrawdown = this.calculateMaxDrawdown(opportunities);
    const sharpeRatio = this.calculateSharpeRatio(opportunities);

    const executionTime = Date.now() - startTime;

    const result: BacktestResult = {
      totalTrades: opportunities.length,
      successfulTrades,
      failedTrades,
      totalProfit,
      totalLoss,
      netProfit,
      averageProfit,
      winRate,
      profitFactor,
      maxDrawdown,
      sharpeRatio,
      opportunities,
      executionTime
    };

    // 4. 打印报告
    this.printBacktestReport(result);

    return result;
  }

  /**
   * 获取历史交易
   */
  private async getHistoricalTransactions(
    config: BacktestConfig
  ): Promise<Array<{ signature: string; transaction: any; blockTime?: number }>> {
    const transactions: Array<{ signature: string; transaction: any; blockTime?: number }> = [];

    // TODO: 实现实际的历史交易获取逻辑
    // 这里需要查询 RPC 获取历史签名和交易详情
    // 可以使用 getSignaturesForAddress 和 getTransaction

    logger.warn('⚠️  历史交易获取功能待实现');
    logger.warn('   需要集成实际的 RPC 查询逻辑');

    return transactions;
  }

  /**
   * 模拟执行
   */
  private async simulateExecution(
    opportunity: SandwichOpportunity
  ): Promise<SimulationResult> {
    const startTime = Date.now();

    try {
      // 1. 获取价格影响
      const priceImpact = await this.detector['estimatePriceImpact'](opportunity.targetTx);
      if (!priceImpact) {
        return {
          success: false,
          profit: 0n,
          gasUsed: 0,
          executionTime: Date.now() - startTime,
          error: '无法估算价格影响'
        };
      }

      // 2. 计算利润
      const profitResult = await this.calculator.calculateOptimizedProfit(
        opportunity,
        priceImpact
      );

      // 3. 模拟执行（添加随机性）
      const randomFactor = 0.8 + Math.random() * 0.4; // 0.8 - 1.2
      const simulatedProfit = profitResult.netProfit * BigInt(Math.floor(randomFactor * 100)) / 100n;

      // 4. 模拟 gas 使用
      const gasUsed = 200000 + Math.floor(Math.random() * 50000);

      return {
        success: simulatedProfit > 0n,
        profit: simulatedProfit,
        gasUsed,
        executionTime: Date.now() - startTime
      };

    } catch (error) {
      logger.error('模拟执行失败:', error);
      return {
        success: false,
        profit: 0n,
        gasUsed: 0,
        executionTime: Date.now() - startTime,
        error: error instanceof Error ? error.message : String(error)
      };
    }
  }

  /**
   * 计算最大回撤
   */
  private calculateMaxDrawdown(opportunities: OpportunityAnalysis[]): bigint {
    let maxDrawdown = 0n;
    let peak = 0n;
    let current = 0n;

    for (const opp of opportunities) {
      if (opp.actualProfit) {
        current += opp.actualProfit;

        if (current > peak) {
          peak = current;
        }

        const drawdown = peak - current;
        if (drawdown > maxDrawdown) {
          maxDrawdown = drawdown;
        }
      }
    }

    return maxDrawdown;
  }

  /**
   * 计算 Sharpe 比率
   */
  private calculateSharpeRatio(opportunities: OpportunityAnalysis[]): number {
    if (opportunities.length < 2) {
      return 0;
    }

    const profits = opportunities
      .map(o => Number(o.actualProfit || 0n) / 1e9)
      .filter(p => p !== 0);

    if (profits.length === 0) {
      return 0;
    }

    const mean = profits.reduce((sum, p) => sum + p, 0) / profits.length;
    const variance = profits.reduce((sum, p) => sum + Math.pow(p - mean, 2), 0) / profits.length;
    const stdDev = Math.sqrt(variance);

    if (stdDev === 0) {
      return 0;
    }

    // 假设无风险利率为 0
    return mean / stdDev * Math.sqrt(252); // 年化
  }

  /**
   * 打印回测报告
   */
  private printBacktestReport(result: BacktestResult): void {
    logger.info('\n' + '='.repeat(60));
    logger.info('📊 夹子攻击回测报告');
    logger.info('='.repeat(60));

    logger.info('\n📈 总体统计:');
    logger.info(`   总交易数: ${result.totalTrades}`);
    logger.info(`   成功交易: ${result.successfulTrades} (${result.winRate.toFixed(2)}%)`);
    logger.info(`   失败交易: ${result.failedTrades}`);

    logger.info('\n💰 盈亏统计:');
    logger.info(`   总盈利: ${result.totalProfit} lamports (${Number(result.totalProfit) / 1e9} SOL)`);
    logger.info(`   总亏损: ${result.totalLoss} lamports (${Number(result.totalLoss) / 1e9} SOL)`);
    logger.info(`   净利润: ${result.netProfit} lamports (${Number(result.netProfit) / 1e9} SOL)`);
    logger.info(`   平均利润: ${result.averageProfit} lamports (${Number(result.averageProfit) / 1e9} SOL)`);

    logger.info('\n📊 风险指标:');
    logger.info(`   利润因子: ${result.profitFactor.toFixed(2)}`);
    logger.info(`   最大回撤: ${result.maxDrawdown} lamports (${Number(result.maxDrawdown) / 1e9} SOL)`);
    logger.info(`   Sharpe 比率: ${result.sharpeRatio.toFixed(2)}`);

    logger.info('\n⏱ 执行统计:');
    logger.info(`   执行时间: ${result.executionTime}ms`);

    // 打印前 10 个机会
    if (result.opportunities.length > 0) {
      logger.info('\n🎯 顶级机会 (前 10):');
      const topOpportunities = result.opportunities
        .filter(o => o.actualProfit && o.actualProfit > 0n)
        .sort((a, b) => Number((b.actualProfit || 0n) - (a.actualProfit || 0n)))
        .slice(0, 10);

      topOpportunities.forEach((opp, index) => {
        logger.info(`   ${index + 1}. ${opp.signature.substring(0, 8)}...`);
        logger.info(`      预期: ${Number(opp.expectedProfit) / 1e9} SOL`);
        logger.info(`      实际: ${Number(opp.actualProfit || 0n) / 1e9} SOL`);
      });
    }

    logger.info('\n' + '='.repeat(60));
  }

  /**
   * 导出回测结果
   */
  exportResults(result: BacktestResult, filename: string): void {
    const fs = require('fs');
    const data = JSON.stringify(result, (key, value) =>
      typeof value === 'bigint' ? value.toString() : value, 2
    );

    fs.writeFileSync(filename, data, 'utf-8');
    logger.info(`✅ 回测结果已导出到: ${filename}`);
  }
}
