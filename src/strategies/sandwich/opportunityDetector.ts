/**
 * 夹子攻击机会识别器
 * 负责扫描内存池中的交易，识别有利的夹子攻击机会
 */

import { Connection, PublicKey, Transaction } from '@solana/web3.js';
import {
  SandwichOpportunity,
  TargetTransaction,
  SandwichConfig,
  PriceImpact
} from './types';
import { logger } from '../../logger';

export class SandwichOpportunityDetector {
  private connection: Connection;
  private config: SandwichConfig;
  private priceCache: Map<string, number>;
  private liquidityCache: Map<string, bigint>;

  constructor(connection: Connection, config: SandwichConfig) {
    this.connection = connection;
    this.config = config;
    this.priceCache = new Map();
    this.liquidityCache = new Map();
  }

  /**
   * 分析交易是否适合夹子攻击
   */
  async analyzeTransaction(tx: Transaction, signature: string): Promise<SandwichOpportunity | null> {
    try {
      // 1. 解析交易信息
      const targetTx = await this.parseTransaction(tx, signature);
      if (!targetTx) {
        return null;
      }

      // 2. 检查基本条件
      if (!this.meetsBasicRequirements(targetTx)) {
        logger.debug(`交易 ${signature} 不符合基本要求`);
        return null;
      }

      // 3. 估算价格影响
      const priceImpact = await this.estimatePriceImpact(targetTx);
      if (!priceImpact || priceImpact.impactPercent < 0.5) {
        logger.debug(`交易 ${signature} 价格影响太小: ${priceImpact?.impactPercent}%`);
        return null;
      }

      // 4. 计算预期利润
      const profit = await this.calculateExpectedProfit(targetTx, priceImpact);
      if (profit < this.config.minProfitLamports) {
        logger.debug(`交易 ${signature} 利润不足: ${profit} lamports`);
        return null;
      }

      // 5. 评估风险
      const riskScore = await this.assessRisk(targetTx);
      if (riskScore > this.config.maxRiskScore) {
        logger.debug(`交易 ${signature} 风险过高: ${riskScore}`);
        return null;
      }

      // 6. 计算置信度
      const confidence = await this.calculateConfidence(targetTx, priceImpact, profit);
      if (confidence < this.config.confidenceThreshold) {
        logger.debug(`交易 ${signature} 置信度不足: ${confidence}`);
        return null;
      }

      // 7. 创建机会对象
      const opportunity: SandwichOpportunity = {
        targetTx,
        expectedProfit: BigInt(profit),
        profitMargin: (profit / Number(targetTx.amountIn)) * 100,
        riskScore,
        estimatedGasCost: BigInt(this.config.maxGasPrice * 1000000),
        frontRunAmount: targetTx.amountIn / 2n, // 前跑金额为受害者的一半
        backRunAmount: targetTx.amountIn / 2n, // 后跑金额相同
        minProfitThreshold: BigInt(this.config.minProfitLamports),
        confidence
      };

      logger.info(`✅ 发现夹子攻击机会: ${signature}`);
      logger.info(`   预期利润: ${profit} lamports (${profit / 1e9} SOL)`);
      logger.info(`   利润率: ${opportunity.profitMargin.toFixed(2)}%`);
      logger.info(`   置信度: ${(confidence * 100).toFixed(1)}%`);
      logger.info(`   风险评分: ${riskScore}/100`);

      return opportunity;

    } catch (error) {
      logger.error(`分析交易失败 ${signature}:`, error);
      return null;
    }
  }

  /**
   * 解析交易信息
   */
  private async parseTransaction(tx: Transaction, signature: string): Promise<TargetTransaction | null> {
    try {
      // 提取交易中的 swap 指令
      const swapInstruction = this.extractSwapInstruction(tx);
      if (!swapInstruction) {
        return null;
      }

      // 解析 DEX 类型
      const dex = this.identifyDex(tx);
      if (!this.config.enabledDexes.includes(dex)) {
        return null;
      }

      return {
        signature,
        rawTransaction: tx,
        tokenIn: swapInstruction.tokenIn,
        tokenOut: swapInstruction.tokenOut,
        amountIn: swapInstruction.amountIn,
        amountOut: swapInstruction.amountOut,
        dex,
        timestamp: Date.now(),
        priorityFee: this.extractPriorityFee(tx),
        slippage: swapInstruction.slippage
      };
    } catch (error) {
      logger.error('解析交易失败:', error);
      return null;
    }
  }

  /**
   * 检查是否符合基本要求
   */
  private meetsBasicRequirements(tx: TargetTransaction): boolean {
    const amountSol = Number(tx.amountIn) / 1e9;

    // 检查金额范围
    if (amountSol < this.config.minVictimAmount || amountSol > this.config.maxVictimAmount) {
      return false;
    }

    // 检查滑点
    if (tx.slippage > 10) { // 滑点超过 10% 跳过
      return false;
    }

    // 检查优先费
    if (tx.priorityFee > this.config.maxGasPrice) {
      return false;
    }

    return true;
  }

  /**
   * 估算价格影响
   */
  private async estimatePriceImpact(tx: TargetTransaction): Promise<PriceImpact | null> {
    try {
      // 获取当前流动性
      const liquidity = await this.getLiquidity(tx.tokenIn, tx.tokenOut);
      if (!liquidity) {
        return null;
      }

      // 计算价格影响
      const impactPercent = (Number(tx.amountIn) / Number(liquidity)) * 100;

      // 估算前后价格
      const currentPrice = await this.getTokenPrice(tx.tokenIn, tx.tokenOut);
      if (!currentPrice) {
        return null;
      }

      const prePrice = currentPrice;
      const postPrice = prePrice * (1 + impactPercent / 100);

      return {
        prePrice,
        postPrice,
        impactPercent,
        liquidity
      };
    } catch (error) {
      logger.error('估算价格影响失败:', error);
      return null;
    }
  }

  /**
   * 计算预期利润
   */
  private async calculateExpectedProfit(
    tx: TargetTransaction,
    priceImpact: PriceImpact
  ): Promise<number> {
    // 前跑交易成本
    const frontRunCost = Number(tx.amountIn) / 2;

    // 后跑交易收入（基于价格影响）
    const priceIncrease = priceImpact.postPrice - priceImpact.prePrice;
    const backRunRevenue = frontRunCost * (priceIncrease / priceImpact.prePrice);

    // 净利润 = 后跑收入 - 前跑成本 - gas 费用
    const gasCost = this.config.maxGasPrice * 2; // 两笔交易的 gas
    const netProfit = backRunRevenue - frontRunCost - gasCost;

    return Math.max(0, netProfit * 1e9); // 转换为 lamports
  }

  /**
   * 评估风险
   */
  private async assessRisk(tx: TargetTransaction): Promise<number> {
    let riskScore = 0;

    // 因素1: 交易金额越大，风险越低（更稳定）
    const amountSol = Number(tx.amountIn) / 1e9;
    if (amountSol < 0.1) {
      riskScore += 30;
    } else if (amountSol < 0.5) {
      riskScore += 20;
    } else if (amountSol < 1) {
      riskScore += 10;
    }

    // 因素2: DEX 类型
    if (tx.dex === 'raydium') {
      riskScore += 10; // Raydium 流动性好，风险低
    } else if (tx.dex === 'jupiter') {
      riskScore += 5; // Jupiter 路由优化，风险更低
    } else if (tx.dex === 'pump') {
      riskScore += 40; // Pump.fun 风险高
    }

    // 因素3: 滑点
    if (tx.slippage > 5) {
      riskScore += 20;
    } else if (tx.slippage > 3) {
      riskScore += 10;
    }

    // 因素4: 时间（网络拥堵时风险更高）
    const hour = new Date().getHours();
    if (hour >= 0 && hour < 6) {
      riskScore -= 10; // 凌晨网络不拥堵，风险低
    } else if (hour >= 9 && hour < 17) {
      riskScore += 10; // 工作时间风险高
    }

    return Math.min(100, Math.max(0, riskScore));
  }

  /**
   * 计算置信度
   */
  private async calculateConfidence(
    tx: TargetTransaction,
    priceImpact: PriceImpact,
    profit: number
  ): Promise<number> {
    let confidence = 0.5; // 基础置信度

    // 因素1: 价格影响越大，置信度越高
    if (priceImpact.impactPercent > 2) {
      confidence += 0.2;
    } else if (priceImpact.impactPercent > 1) {
      confidence += 0.1;
    }

    // 因素2: 利润越高，置信度越高
    if (profit > this.config.minProfitLamports * 5) {
      confidence += 0.2;
    } else if (profit > this.config.minProfitLamports * 2) {
      confidence += 0.1;
    }

    // 因素3: DEX 类型
    if (tx.dex === 'jupiter' || tx.dex === 'raydium') {
      confidence += 0.1;
    }

    return Math.min(1, Math.max(0, confidence));
  }

  /**
   * 获取代币价格
   */
  private async getTokenPrice(tokenIn: PublicKey, tokenOut: PublicKey): Promise<number | null> {
    const key = `${tokenIn.toString()}-${tokenOut.toString()}`;

    if (this.priceCache.has(key)) {
      return this.priceCache.get(key)!;
    }

    // TODO: 实现实际的价格查询逻辑
    // 这里使用 Jupiter API 或其他价格源
    const price = 1.0; // 占位符
    this.priceCache.set(key, price);

    return price;
  }

  /**
   * 获取流动性
   */
  private async getLiquidity(tokenIn: PublicKey, tokenOut: PublicKey): Promise<bigint | null> {
    const key = `${tokenIn.toString()}-${tokenOut.toString()}`;

    if (this.liquidityCache.has(key)) {
      return this.liquidityCache.get(key)!;
    }

    // TODO: 实现实际的流动性查询逻辑
    // 这里需要查询对应的流动性池
    const liquidity = BigInt(100_000_000_000); // 占位符: 100 SOL
    this.liquidityCache.set(key, liquidity);

    return liquidity;
  }

  /**
   * 提取 swap 指令
   */
  private extractSwapInstruction(tx: Transaction): any {
    // TODO: 实现实际的指令提取逻辑
    // 这需要解析不同的 DEX 指令格式
    return null;
  }

  /**
   * 识别 DEX 类型
   */
  private identifyDex(tx: Transaction): string {
    // TODO: 实现 DEX 识别逻辑
    // 通过 program_id 和指令结构识别
    return 'unknown';
  }

  /**
   * 提取优先费
   */
  private extractPriorityFee(tx: Transaction): number {
    // TODO: 实现优先费提取逻辑
    return 5000; // 默认 0.0005 SOL
  }

  /**
   * 清理缓存
   */
  clearCache(): void {
    this.priceCache.clear();
    this.liquidityCache.clear();
  }
}
