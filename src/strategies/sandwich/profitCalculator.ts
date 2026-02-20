/**
 * 夹子攻击利润计算器
 * 计算夹子攻击的预期利润和优化交易参数
 */

import { Connection, PublicKey } from '@solana/web3.js';
import {
  SandwichOpportunity,
  TargetTransaction,
  PriceImpact
} from './types';
import { logger } from '../../logger';

export interface ProfitCalculationResult {
  expectedProfit: bigint; // 预期利润（lamports）
  profitMargin: number; // 利润率（%）
  frontRunAmount: bigint; // 前跑交易金额
  backRunAmount: bigint; // 后跑交易金额
  optimalSlippage: number; // 最优滑点
  gasCost: bigint; // Gas 成本
  netProfit: bigint; // 净利润
  breakEvenPrice: number; // 盈亏平衡价格
  riskRewardRatio: number; // 风险收益比
}

export interface TradeParameters {
  amountIn: bigint;
  amountOutMin: bigint;
  slippage: number;
  priorityFee: number;
}

export class SandwichProfitCalculator {
  private connection: Connection;
  private readonly SOL_DECIMALS = 9;

  constructor(connection: Connection) {
    this.connection = connection;
  }

  /**
   * 计算优化的利润
   */
  async calculateOptimizedProfit(
    opportunity: SandwichOpportunity,
    priceImpact: PriceImpact
  ): Promise<ProfitCalculationResult> {
    const victimAmount = opportunity.targetTx.amountIn;

    // 1. 尝试不同的前跑金额，找到最优解
    const optimalParams = await this.findOptimalParameters(
      opportunity.targetTx,
      priceImpact
    );

    // 2. 计算详细成本
    const gasCost = await this.estimateGasCost(optimalParams);
    const totalCost = gasCost + optimalParams.frontRunAmount;

    // 3. 计算后跑收入
    const backRunRevenue = await this.calculateBackRunRevenue(
      optimalParams,
      priceImpact
    );

    // 4. 计算净利润
    const grossProfit = backRunRevenue - optimalParams.frontRunAmount;
    const netProfit = grossProfit - gasCost;

    // 5. 计算利润率
    const profitMargin = (Number(netProfit) / Number(totalCost)) * 100;

    // 6. 计算盈亏平衡点
    const breakEvenPrice = this.calculateBreakEvenPrice(
      optimalParams.frontRunAmount,
      gasCost
    );

    // 7. 计算风险收益比
    const riskRewardRatio = this.calculateRiskRewardRatio(
      netProfit,
      optimalParams.frontRunAmount
    );

    const result: ProfitCalculationResult = {
      expectedProfit: netProfit,
      profitMargin,
      frontRunAmount: optimalParams.frontRunAmount,
      backRunAmount: optimalParams.backRunAmount,
      optimalSlippage: optimalParams.slippage,
      gasCost,
      netProfit,
      breakEvenPrice,
      riskRewardRatio
    };

    logger.info('💰 利润计算结果:');
    logger.info(`   毛利润: ${grossProfit} lamports`);
    logger.info(`   Gas 成本: ${gasCost} lamports`);
    logger.info(`   净利润: ${netProfit} lamports (${Number(netProfit) / 1e9} SOL)`);
    logger.info(`   利润率: ${profitMargin.toFixed(2)}%`);
    logger.info(`   风险收益比: ${riskRewardRatio.toFixed(2)}`);

    return result;
  }

  /**
   * 寻找最优交易参数
   */
  private async findOptimalParameters(
    targetTx: TargetTransaction,
    priceImpact: PriceImpact
  ): Promise<TradeParameters & { frontRunAmount: bigint; backRunAmount: bigint }> {
    const victimAmount = Number(targetTx.amountIn);
    let bestProfit = BigInt(0);
    let bestParams: any = {};

    // 尝试不同的前跑金额比例（从 10% 到 90%）
    for (const ratio of [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]) {
      const frontRunAmount = BigInt(Math.floor(victimAmount * ratio));
      const backRunAmount = frontRunAmount;

      // 尝试不同的滑点设置
      for (const slippage of [1, 2, 3, 5, 7, 10]) {
        const profit = await this.simulateProfit(
          frontRunAmount,
          backRunAmount,
          slippage,
          priceImpact
        );

        if (profit > bestProfit) {
          bestProfit = profit;
          bestParams = {
            frontRunAmount,
            backRunAmount,
            slippage,
            priorityFee: this.calculateOptimalPriorityFee(frontRunAmount)
          };
        }
      }
    }

    return bestParams;
  }

  /**
   * 模拟利润
   */
  private async simulateProfit(
    frontRunAmount: bigint,
    backRunAmount: bigint,
    slippage: number,
    priceImpact: PriceImpact
  ): Promise<bigint> {
    // 计算前跑交易获得的代币数量
    const tokensReceived = this.calculateTokensOut(
      frontRunAmount,
      priceImpact.prePrice,
      slippage
    );

    // 计算后跑交易获得的 SOL 数量
    const solReceived = this.calculateSolOut(
      tokensReceived,
      priceImpact.postPrice,
      slippage
    );

    // 计算净利润
    const profit = solReceived - frontRunAmount;

    return profit;
  }

  /**
   * 计算输出代币数量
   */
  private calculateTokensOut(
    amountIn: bigint,
    price: number,
    slippage: number
  ): bigint {
    const amountInNumber = Number(amountIn) / 1e9;
    const tokensOut = amountInNumber / price;
    const minTokensOut = tokensOut * (1 - slippage / 100);

    return BigInt(Math.floor(minTokensOut * 1e9));
  }

  /**
   * 计算输出 SOL 数量
   */
  private calculateSolOut(
    tokensIn: bigint,
    price: number,
    slippage: number
  ): bigint {
    const tokensInNumber = Number(tokensIn) / 1e9;
    const solOut = tokensInNumber * price;
    const minSolOut = solOut * (1 - slippage / 100);

    return BigInt(Math.floor(minSolOut * 1e9));
  }

  /**
   * 估算 Gas 成本
   */
  private async estimateGasCost(params: TradeParameters): Promise<bigint> {
    // 基础交易成本
    const baseFee = 5000; // 0.0005 SOL

    // 优先费
    const priorityFee = params.priorityFee;

    // 计算单元（CU）成本
    const computeUnits = 200000; // 典型 swap 交易使用 200k CU
    const cuPrice = 0.000001; // 每 CU 的价格

    const totalCost = baseFee + priorityFee + (computeUnits * cuPrice);

    return BigInt(Math.floor(totalCost * 1e9));
  }

  /**
   * 计算后跑收入
   */
  private async calculateBackRunRevenue(
    params: TradeParameters & { frontRunAmount: bigint; backRunAmount: bigint },
    priceImpact: PriceImpact
  ): Promise<bigint> {
    // 前跑获得的代币数量
    const tokensReceived = this.calculateTokensOut(
      params.frontRunAmount,
      priceImpact.prePrice,
      params.slippage
    );

    // 后跑卖出代币获得的 SOL
    const solReceived = this.calculateSolOut(
      tokensReceived,
      priceImpact.postPrice,
      params.slippage
    );

    return solReceived;
  }

  /**
   * 计算盈亏平衡价格
   */
  private calculateBreakEvenPrice(
    investment: bigint,
    gasCost: bigint
  ): number {
    const totalCost = Number(investment + gasCost);
    const breakEvenMultiplier = 1 + (Number(gasCost) / Number(investment));

    return breakEvenMultiplier;
  }

  /**
   * 计算风险收益比
   */
  private calculateRiskRewardRatio(
    profit: bigint,
    investment: bigint
  ): number {
    const reward = Number(profit);
    const risk = Number(investment);

    if (risk === 0) {
      return 0;
    }

    return Math.abs(reward / risk);
  }

  /**
   * 计算最优优先费
   */
  private calculateOptimalPriorityFee(amount: bigint): number {
    const amountSol = Number(amount) / 1e9;

    // 根据交易金额动态设置优先费
    if (amountSol < 0.1) {
      return 100000; // 0.0001 SOL
    } else if (amountSol < 0.5) {
      return 500000; // 0.0005 SOL
    } else if (amountSol < 1) {
      return 1000000; // 0.001 SOL
    } else {
      return 2000000; // 0.002 SOL
    }
  }

  /**
   * 蒙特卡洛模拟
   * 运行多次模拟以评估利润分布
   */
  async monteCarloSimulation(
    opportunity: SandwichOpportunity,
    priceImpact: PriceImpact,
    iterations: number = 1000
  ): Promise<{
    meanProfit: bigint;
    medianProfit: bigint;
    percentile90: bigint;
    percentile10: bigint;
    winRate: number;
  }> {
    const profits: bigint[] = [];
    let wins = 0;

    for (let i = 0; i < iterations; i++) {
      // 添加随机性
      const noise = (Math.random() - 0.5) * 0.1; // ±5% 噪声
      const adjustedPriceImpact = {
        ...priceImpact,
        impactPercent: priceImpact.impactPercent * (1 + noise)
      };

      const profit = await this.simulateProfit(
        opportunity.frontRunAmount,
        opportunity.backRunAmount,
        5, // 使用 5% 滑点
        adjustedPriceImpact
      );

      profits.push(profit);

      if (profit > 0) {
        wins++;
      }
    }

    profits.sort((a, b) => Number(a - b));

    const median = profits[Math.floor(iterations / 2)];
    const percentile90 = profits[Math.floor(iterations * 0.9)];
    const percentile10 = profits[Math.floor(iterations * 0.1)];
    const mean = profits.reduce((sum, p) => sum + p, 0n) / BigInt(iterations);

    return {
      meanProfit: mean,
      medianProfit: median,
      percentile90,
      percentile10,
      winRate: wins / iterations
    };
  }
}
