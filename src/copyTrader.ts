import {
  Connection,
  Keypair,
  PublicKey,
  VersionedTransaction,
  LAMPORTS_PER_SOL,
} from '@solana/web3.js';
import * as bs58 from 'bs58';
import { logger } from './logger';
import { BotConfig } from './config';
import { TransactionInfo } from './transactionMonitor';
import { LRUSet } from './utils/lruSet';
import { PositionManager, Position } from './positionManager';
import { ParsedSwapInfo } from './transactionParser';
import { createFetchWithProxy } from './httpClient';
import { PumpOfficialTrader } from './pumpOfficialTrader';
import { JupiterTrader } from './jupiterTrader';
import { TradingStats } from './tradingStats';

export class CopyTrader {
  private connection: Connection;
  private config: BotConfig;
  private keypair: Keypair;
  private processedSignatures: LRUSet<string> = new LRUSet<string>(10000);
  private positionManager: PositionManager;
  private jupiterTrader: JupiterTrader;
  private pumpTrader: PumpOfficialTrader;
  private tradingStats: TradingStats;
  private statsPrintInterval: NodeJS.Timeout | null = null;

  constructor(connection: Connection, config: BotConfig) {
    this.connection = connection;
    this.config = config;
    this.positionManager = new PositionManager();
    this.statsPrintInterval = null;

    // 从私钥字符串加载密钥对
    try {
      const secretKey = bs58.decode(config.privateKey);
      this.keypair = Keypair.fromSecretKey(secretKey);
      logger.info(`钱包地址: ${this.keypair.publicKey.toString()}`);
    } catch (error) {
      throw new Error(`无效的私钥: ${error}`);
    }

    // 初始化Jupiter交易器（主要交易方式，支持所有代币）
    this.jupiterTrader = new JupiterTrader(connection, this.keypair);

    // 保留Pump交易器（备用）
    this.pumpTrader = new PumpOfficialTrader(connection, this.keypair, config);

    // 初始化交易统计追踪器
    this.tradingStats = new TradingStats();
    logger.info('交易统计追踪器已初始化');

    // 每10分钟打印一次统计摘要
    this.statsPrintInterval = setInterval(() => {
      this.tradingStats.printSummary();
    }, 10 * 60 * 1000);
  }

  /**
   * Fetch with timeout support
   */
  private async fetchWithTimeout(url: string, options: RequestInit = {}, timeout: number = 30000): Promise<Response> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeout);

    try {
      const response = await fetch(url, {
        ...options,
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
      return response;
    } catch (error: any) {
      clearTimeout(timeoutId);
      if (error.name === 'AbortError') {
        throw new Error(`请求超时 (${timeout}ms)`);
      }
      throw error;
    }
  }

  /**
   * 复制交易（跟单）
   */
  async copyTransaction(txInfo: TransactionInfo): Promise<void> {
    // 检查是否已处理过此交易
    if (this.processedSignatures.has(txInfo.signature)) {
      logger.debug(`交易已处理，跳过: ${txInfo.signature}`);
      return;
    }

    // 检查配置
    if (!this.config.enabled) {
      logger.debug('跟单功能已禁用');
      return;
    }

    // 检查交易类型过滤
    if (this.config.onlyBuy && txInfo.type !== 'buy') {
      logger.debug(`跳过非买入交易: ${txInfo.type}`);
      return;
    }

    if (this.config.onlySell && txInfo.type !== 'sell') {
      logger.debug(`跳过非卖出交易: ${txInfo.type}`);
      return;
    }

    // 必须有swapInfo才能跟单
    if (!txInfo.swapInfo) {
      logger.debug(`交易无交换信息，跳过: ${txInfo.signature}`);
      return;
    }

    const swapInfo = txInfo.swapInfo;
    const SOL_MINT = 'So11111111111111111111111111111111111111112';

    // 验证：买入时，tokenMint不能是SOL
    if (txInfo.type === 'buy' && swapInfo.tokenMint === SOL_MINT) {
      logger.debug(`跳过SOL到SOL的交易: ${txInfo.signature}`);
      return;
    }

    // 验证：必须有有效的代币地址
    if (!swapInfo.tokenMint || swapInfo.tokenMint === SOL_MINT) {
      logger.debug(`无效的代币地址，跳过: ${txInfo.signature}`);
      return;
    }

    try {
      if (txInfo.type === 'buy' && swapInfo.isTokenBuy && swapInfo.tokenMint !== SOL_MINT) {
        // 跟买：用SOL买入代币
        await this.executeBuy(swapInfo, txInfo.signature, txInfo);
      } else if (txInfo.type === 'sell' && swapInfo.isTokenSell) {
        // 跟卖：卖出代币换SOL
        await this.executeSell(swapInfo, txInfo.signature);
      } else {
        logger.debug(`未知交易类型，跳过: ${txInfo.type}`);
        return;
      }

      this.processedSignatures.add(txInfo.signature);
    } catch (error) {
      logger.error(`跟单失败: ${txInfo.signature}`, error);
    }
  }

  /**
   * 执行买入（跟买）- 优化版：智能路径选择 + 重试机制
   */
  private async executeBuy(swapInfo: ParsedSwapInfo, originalSignature: string, txInfo?: TransactionInfo): Promise<void> {
    // 计算跟单金额
    let copyAmount = swapInfo.solAmount * this.config.amountMultiplier;

    // 应用最小和最大金额限制
    copyAmount = Math.max(copyAmount, this.config.minAmount);
    copyAmount = Math.min(copyAmount, this.config.maxAmount);

    // 检查余额（需要预留手续费）
    const balance = await this.connection.getBalance(this.keypair.publicKey);
    const balanceSOL = balance / LAMPORTS_PER_SOL;
    const requiredAmount = copyAmount + (this.config.transactionFee / LAMPORTS_PER_SOL) + 0.01; // 预留手续费和租金

    if (balanceSOL < requiredAmount) {
      logger.warn(
        `余额不足: ${balanceSOL.toFixed(4)} SOL < ${requiredAmount.toFixed(4)} SOL (需要: ${copyAmount.toFixed(4)} + 手续费)`
      );
      return;
    }

    logger.info(`准备跟买代币: ${swapInfo.tokenMint}`);
    logger.info(`金额: ${copyAmount.toFixed(4)} SOL`);
    logger.info(`原始交易: ${originalSignature}`);

    // 计算跟单延时
    let detectionDelay = 0;
    if (txInfo && txInfo.timestamp) {
      detectionDelay = Date.now() - (txInfo.timestamp * 1000);
      logger.info(`⏱ 跟单检测延时: ${detectionDelay}ms`);
    }

    // 延迟执行
    const executionStartTime = Date.now();
    if (this.config.delayMs > 0) {
      await this.sleep(this.config.delayMs);
    }

    try {
      const isPumpToken = swapInfo.tokenMint.endsWith('pump');

      // 计算动态滑点
      const dynamicSlippage = this.calculateDynamicSlippage(copyAmount, 'buy');
      logger.info(`📊 动态滑点: ${dynamicSlippage.toFixed(1)}% (金额: ${copyAmount.toFixed(3)} SOL)`);
      logger.info(`代币类型: ${isPumpToken ? 'pump.fun' : '其他'}`);

      // === 智能交易策略：动态路径选择 + 重试机制 ===
      let signature: string | null = null;
      const slippageBps = dynamicSlippage * 100; // 转换为基点

      // 获取推荐交易方法（基于统计数据）
      const recommendedMethod = this.tradingStats.getRecommendedMethod();
      const pumpStats = this.tradingStats.getMethodStats('pump');
      const jupiterStats = this.tradingStats.getMethodStats('jupiter');

      if (isPumpToken) {
        // Pump 代币：使用统计推荐的优先级
        logger.info(`🎯 策略: Pump代币`);
        logger.info(`📈 统计 - Pump成功率: ${pumpStats.successRate.toFixed(1)}%, Jupiter成功率: ${jupiterStats.successRate.toFixed(1)}%`);
        logger.info(`⚡ 推荐: ${recommendedMethod === 'pump' ? 'Pump API' : 'Jupiter API'} (基于历史表现)`);

        // 第一次尝试：使用推荐方法
        signature = await this.tryExecuteBuy(recommendedMethod, swapInfo.tokenMint, copyAmount, slippageBps);

        // 如果推荐方法失败，回退到另一个方法
        if (!signature) {
          const fallbackMethod = recommendedMethod === 'pump' ? 'jupiter' : 'pump';
          logger.warn(`⚠️ ${recommendedMethod === 'pump' ? 'Pump' : 'Jupiter'} API失败，回退到${fallbackMethod === 'pump' ? 'Pump' : 'Jupiter'} API`);
          signature = await this.tryExecuteBuy(fallbackMethod, swapInfo.tokenMint, copyAmount, slippageBps);
        }
      } else {
        // 非 Pump 代币：使用 Jupiter（支持所有 DEX）
        logger.info(`🎯 策略: 非Pump代币，使用Jupiter聚合器`);

        // 检查代币是否可交易
        const available = await this.jupiterTrader.checkTokenAvailable(swapInfo.tokenMint);
        if (!available) {
          logger.warn(`⚠️ 代币不可交易，跳过: ${swapInfo.tokenMint}`);
          return;
        }

        // 使用 Jupiter
        signature = await this.tryExecuteBuy('jupiter', swapInfo.tokenMint, copyAmount, slippageBps);
      }

      if (signature) {
        // 等待交易确认后再查询余额
        await this.sleep(2000); // 等待2秒确保交易已确认

        // 获取实际买入的代币数量（需要查询交易结果）
        const tokenAmount = await this.getTokenAmountAfterSwap(signature, swapInfo.tokenMint);

        if (tokenAmount > 0) {
          // 计算买入价格（SOL per token）
          const buyPrice = copyAmount / tokenAmount;

          // 添加持仓
          const position: Position = {
            tokenMint: swapInfo.tokenMint,
            buyPrice,
            amount: tokenAmount,
            buyTimestamp: Date.now() / 1000,
            buySignature: signature,
            originalBuyAmount: copyAmount,
          };

          this.positionManager.addPosition(position);

          const totalExecutionTime = Date.now() - executionStartTime;
          const buyTime = new Date().toISOString();

          logger.info(`跟买成功: ${signature}`);
          logger.info(`⏰ 买入时间: ${buyTime}`);
          logger.info(`代币数量: ${tokenAmount}, 买入价: ${buyPrice.toFixed(8)} SOL`);
          logger.info(`⏱ 总执行时间: ${totalExecutionTime}ms (检测: ${detectionDelay}ms, 交易: ${totalExecutionTime - detectionDelay}ms)`);
        }
      } else {
        logger.error(`❌ 所有交易路径均失败，跳过此交易`);
      }
    } catch (error) {
      logger.error(`跟买失败:`, error);
      throw error;
    }
  }

  /**
   * 尝试执行买入（带错误处理和日志）
   */
  private async tryExecuteBuy(
    method: 'pump' | 'jupiter',
    tokenMint: string,
    solAmount: number,
    slippageBps: number
  ): Promise<string | null> {
    const startTime = Date.now();
    let signature: string | null = null;
    let success = false;
    let errorMessage: string | undefined;

    try {
      logger.info(`🔄 尝试${method === 'pump' ? 'Pump官方API' : 'Jupiter API'}买入...`);

      if (method === 'pump') {
        signature = await this.pumpTrader.executeBuy(tokenMint, solAmount, slippageBps);
      } else {
        signature = await this.jupiterTrader.executeBuy(tokenMint, solAmount, slippageBps);
      }

      const elapsed = Date.now() - startTime;
      if (signature) {
        success = true;
        logger.info(`✅ ${method === 'pump' ? 'Pump' : 'Jupiter'}买入成功: ${signature} (${elapsed}ms)`);
      } else {
        logger.warn(`⚠️ ${method === 'pump' ? 'Pump' : 'Jupiter'}买入返回null (${elapsed}ms)`);
      }

      return signature;
    } catch (error: any) {
      const elapsed = Date.now() - startTime;
      errorMessage = error.message;
      logger.error(`❌ ${method === 'pump' ? 'Pump' : 'Jupiter'}买入失败 (${elapsed}ms): ${error.message}`);

      // 检查是否是已迁移错误
      if (error.message?.includes('BondingCurveComplete') ||
          error.message?.includes('Curve is complete')) {
        logger.warn(`💡 代币已迁移到Raydium，应该使用Jupiter`);
      }

      return null;
    } finally {
      // 记录统计数据
      const elapsed = Date.now() - startTime;
      this.tradingStats.recordTrade({
        timestamp: Date.now(),
        method,
        action: 'buy',
        success,
        executionTime: elapsed,
        error: errorMessage,
        tokenMint,
      });
    }
  }

  /**
   * 执行卖出（跟卖）- 优化版：智能路径选择 + 重试机制
   */
  private async executeSell(swapInfo: ParsedSwapInfo, originalSignature: string): Promise<void> {
    const tokenMint = swapInfo.tokenMint;

    // 检查是否有持仓
    const position = this.positionManager.getPosition(tokenMint);

    if (!position) {
      logger.warn(`没有持仓，无法跟卖: ${tokenMint}`);
      return;
    }

    // 计算卖出数量（按比例）
    let sellAmount = position.amount * this.config.amountMultiplier;

    // 如果倍数大于1，最多卖出全部持仓
    if (sellAmount > position.amount) {
      sellAmount = position.amount;
    }

    logger.info(`准备跟卖: ${tokenMint}`);
    logger.info(`数量: ${sellAmount}, 持仓: ${position.amount}`);
    logger.info(`原始交易: ${originalSignature}`);

    // 延迟执行
    const executionStartTime = Date.now();
    if (this.config.delayMs > 0) {
      await this.sleep(this.config.delayMs);
    }

    try {
      const isPumpToken = tokenMint.endsWith('pump');

      // 计算动态滑点（基于持仓价值估算）
      const positionValue = position.buyPrice * sellAmount;
      const dynamicSlippage = this.calculateDynamicSlippage(positionValue, 'sell');
      logger.info(`📊 动态滑点: ${dynamicSlippage.toFixed(1)}% (价值: ${positionValue.toFixed(3)} SOL)`);
      logger.info(`代币类型: ${isPumpToken ? 'pump.fun' : '其他'}`);

      // === 智能交易策略：动态路径选择 + 重试机制 ===
      let signature: string | null = null;
      const slippageBps = dynamicSlippage * 100; // 转换为基点

      // 获取推荐交易方法（基于统计数据）
      const recommendedMethod = this.tradingStats.getRecommendedMethod();
      const pumpStats = this.tradingStats.getMethodStats('pump');
      const jupiterStats = this.tradingStats.getMethodStats('jupiter');

      if (isPumpToken) {
        // Pump 代币：使用统计推荐的优先级
        logger.info(`🎯 策略: Pump代币`);
        logger.info(`📈 统计 - Pump成功率: ${pumpStats.successRate.toFixed(1)}%, Jupiter成功率: ${jupiterStats.successRate.toFixed(1)}%`);
        logger.info(`⚡ 推荐: ${recommendedMethod === 'pump' ? 'Pump API' : 'Jupiter API'} (基于历史表现)`);

        // 第一次尝试：使用推荐方法
        signature = await this.tryExecuteSell(recommendedMethod, tokenMint, sellAmount, slippageBps);

        // 如果推荐方法失败，回退到另一个方法
        if (!signature) {
          const fallbackMethod = recommendedMethod === 'pump' ? 'jupiter' : 'pump';
          logger.warn(`⚠️ ${recommendedMethod === 'pump' ? 'Pump' : 'Jupiter'} API失败，回退到${fallbackMethod === 'pump' ? 'Pump' : 'Jupiter'} API`);
          signature = await this.tryExecuteSell(fallbackMethod, tokenMint, sellAmount, slippageBps);
        }
      } else {
        // 非 Pump 代币：使用 Jupiter
        logger.info(`🎯 策略: 非Pump代币，使用Jupiter聚合器`);
        signature = await this.tryExecuteSell('jupiter', tokenMint, sellAmount, slippageBps);
      }

      if (signature) {
        // 获取实际卖出的SOL数量
        const solReceived = await this.getSolAmountAfterSwap(signature);

        // 计算盈亏
        const cost = position.buyPrice * sellAmount;
        const profit = solReceived - cost;
        const profitPercent = (profit / cost) * 100;

        const totalExecutionTime = Date.now() - executionStartTime;
        const sellTime = new Date().toISOString();
        const buyTime = new Date(position.buyTimestamp * 1000).toISOString();
        const holdDuration = Date.now() - position.buyTimestamp * 1000;

        logger.info(`跟卖成功: ${signature}`);
        logger.info(`⏰ 卖出时间: ${sellTime}`);
        logger.info(`⏰ 买入时间: ${buyTime}`);
        logger.info(`⏱ 持有时长: ${Math.floor(holdDuration / 60000)}分${Math.floor((holdDuration % 60000) / 1000)}秒`);
        logger.info(`收到: ${solReceived.toFixed(4)} SOL, 成本: ${cost.toFixed(4)} SOL`);
        logger.info(`盈亏: ${profit >= 0 ? '+' : ''}${profit.toFixed(4)} SOL (${profitPercent >= 0 ? '+' : ''}${profitPercent.toFixed(2)}%)`);
        logger.info(`⏱ 卖出执行时间: ${totalExecutionTime}ms`);

        // 更新持仓
        const remainingAmount = position.amount - sellAmount;
        if (remainingAmount > 0.0001) {
          // 部分卖出，更新持仓
          position.amount = remainingAmount;
          this.positionManager.addPosition(position);
        } else {
          // 全部卖出，移除持仓
          this.positionManager.removePosition(tokenMint, signature);
        }
      } else {
        logger.error(`❌ 所有交易路径均失败，跳过此交易`);
      }
    } catch (error) {
      logger.error(`跟卖失败:`, error);
      throw error;
    }
  }

  /**
   * 尝试执行卖出（带错误处理和日志）
   */
  private async tryExecuteSell(
    method: 'pump' | 'jupiter',
    tokenMint: string,
    tokenAmount: number,
    slippageBps: number
  ): Promise<string | null> {
    const startTime = Date.now();
    let signature: string | null = null;
    let success = false;
    let errorMessage: string | undefined;

    try {
      logger.info(`🔄 尝试${method === 'pump' ? 'Pump官方API' : 'Jupiter API'}卖出...`);

      if (method === 'pump') {
        signature = await this.pumpTrader.executeSell(tokenMint, tokenAmount, slippageBps);
      } else {
        signature = await this.jupiterTrader.executeSell(tokenMint, tokenAmount, slippageBps);
      }

      const elapsed = Date.now() - startTime;
      if (signature) {
        success = true;
        logger.info(`✅ ${method === 'pump' ? 'Pump' : 'Jupiter'}卖出成功: ${signature} (${elapsed}ms)`);
      } else {
        logger.warn(`⚠️ ${method === 'pump' ? 'Pump' : 'Jupiter'}卖出返回null (${elapsed}ms)`);
      }

      return signature;
    } catch (error: any) {
      const elapsed = Date.now() - startTime;
      errorMessage = error.message;
      logger.error(`❌ ${method === 'pump' ? 'Pump' : 'Jupiter'}卖出失败 (${elapsed}ms): ${error.message}`);

      // 检查是否是已迁移错误
      if (error.message?.includes('BondingCurveComplete') ||
          error.message?.includes('Curve is complete')) {
        logger.warn(`💡 代币已迁移到Raydium，应该使用Jupiter`);
      }

      return null;
    } finally {
      // 记录统计数据
      const elapsed = Date.now() - startTime;
      this.tradingStats.recordTrade({
        timestamp: Date.now(),
        method,
        action: 'sell',
        success,
        executionTime: elapsed,
        error: errorMessage,
        tokenMint,
      });
    }
  }

  /**
   * 使用Jupiter执行交换
   */
  private async executeJupiterSwap(
    inputMint: string,
    outputMint: string,
    amount: number,
    slippageBps: number
  ): Promise<string | null> {
    try {
      // 使用Jupiter Lite API（更稳定、更快）
      const JUPITER_API = 'https://lite-api.jup.ag/swap/v1';
      const slippageBpsInt = Math.round(slippageBps); // 已经是基点

      // 1. 获取报价
      const quoteUrl = `${JUPITER_API}/quote?` +
        `inputMint=${inputMint}&` +
        `outputMint=${outputMint}&` +
        `amount=${amount}&` +
        `slippageBps=${slippageBpsInt}&` +
        `onlyDirectRoutes=false`;

      logger.debug(`获取Jupiter报价: ${quoteUrl}`);

      // 直接使用fetch（带超时）
      const quoteResponse = await this.fetchWithTimeout(quoteUrl, {
        headers: {
          'Accept': 'application/json',
        },
      });

      if (!quoteResponse.ok) {
        const errorText = await quoteResponse.text();
        throw new Error(`获取报价失败: ${quoteResponse.status} ${quoteResponse.statusText} - ${errorText}`);
      }

      const quote: any = await quoteResponse.json();

      if (quote.error) {
        throw new Error(`Jupiter报价错误: ${JSON.stringify(quote.error)}`);
      }

      logger.debug(`Jupiter报价: ${JSON.stringify(quote, null, 2)}`);

      // 2. 获取交换交易
      // 计算优先级费用
      const priorityFee = this.config.priorityFee
        ? this.config.priorityFee.base
        : this.config.transactionFee;

      const swapResponse = await this.fetchWithTimeout(`${JUPITER_API}/swap`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        body: JSON.stringify({
          quoteResponse: quote,
          userPublicKey: this.keypair.publicKey.toString(),
          wrapAndUnwrapSol: true,
          dynamicComputeUnitLimit: true,
          prioritizationFeeLamports: priorityFee,
        }),
      });

      if (!swapResponse.ok) {
        const errorText = await swapResponse.text();
        throw new Error(`构建交换交易失败: ${swapResponse.status} ${swapResponse.statusText} - ${errorText}`);
      }

      const swapData: any = await swapResponse.json();

      if (swapData.error) {
        throw new Error(`Jupiter交换错误: ${JSON.stringify(swapData.error)}`);
      }

      const swapTransaction = swapData.swapTransaction;

      if (!swapTransaction) {
        throw new Error(`Jupiter返回空交易，响应: ${JSON.stringify(swapData)}`);
      }

      // 3. 反序列化交易
      const swapTransactionBuf = Buffer.from(swapTransaction, 'base64');
      const transaction = VersionedTransaction.deserialize(swapTransactionBuf);

      // 4. 签名交易
      transaction.sign([this.keypair]);

      // 5. 发送交易
      const signature = await this.connection.sendTransaction(transaction, {
        skipPreflight: false,
        maxRetries: 3,
      });

      logger.info(`交易已发送: ${signature}`);

      // 6. 等待确认
      const confirmation = await this.connection.confirmTransaction(signature, 'confirmed');

      if (confirmation.value.err) {
        throw new Error(`交易失败: ${JSON.stringify(confirmation.value.err)}`);
      }

      logger.info(`交易已确认: ${signature}`);
      return signature;
    } catch (error: any) {
      logger.error(`Jupiter交换失败: ${error.message || error}`);

      // 详细的错误信息
      if (error.code) {
        logger.error(`错误代码: ${error.code}`);
        // 常见的网络错误代码
        if (error.code === 'ENOTFOUND') {
          logger.error('❌ DNS解析失败，无法连接到Jupiter API服务器');
        } else if (error.code === 'ECONNREFUSED') {
          logger.error('❌ 连接被拒绝，Jupiter API服务器可能不可用');
        } else if (error.code === 'ETIMEDOUT') {
          logger.error('❌ 连接超时，请检查网络连接');
        } else if (error.code === 'ECONNRESET') {
          logger.error('❌ 连接被重置，可能是网络不稳定');
        }
      }

      if (error.cause) {
        logger.error(`错误原因: ${error.cause.message || error.cause}`);
      }

      if (error.name === 'AbortError' || error.message?.includes('aborted')) {
        logger.error('❌ 请求被中止（超时），请检查网络连接或稍后重试');
      } else if (error.message?.includes('fetch failed')) {
        logger.error('❌ 网络请求失败');
        logger.error(`  详情: ${error.message}`);
      }

      return null;
    }
  }

  /**
   * 获取交换后的代币数量
   */
  private async getTokenAmountAfterSwap(signature: string, tokenMint: string): Promise<number> {
    try {
      const tx = await this.connection.getParsedTransaction(signature, {
        maxSupportedTransactionVersion: 0,
      });

      if (!tx || !tx.meta || !tx.meta.postTokenBalances) {
        return 0;
      }

      // 查找代币余额
      const tokenBalance = tx.meta.postTokenBalances.find(
        (b: any) => b.mint === tokenMint && b.owner === this.keypair.publicKey.toString()
      );

      if (tokenBalance) {
        return parseFloat(tokenBalance.uiTokenAmount.uiAmountString || '0');
      }

      return 0;
    } catch (error) {
      logger.error(`获取代币数量失败:`, error);
      return 0;
    }
  }

  /**
   * 获取交换后的SOL数量
   */
  private async getSolAmountAfterSwap(signature: string): Promise<number> {
    try {
      const tx = await this.connection.getParsedTransaction(signature, {
        maxSupportedTransactionVersion: 0,
      });

      if (!tx || !tx.meta || !tx.meta.postBalances) {
        return 0;
      }

      // 找到我们的账户索引
      const accountKeys = tx.transaction.message.accountKeys;
      let ourIndex = -1;
      for (let i = 0; i < accountKeys.length; i++) {
        const key = accountKeys[i];
        const pubkey = typeof key === 'string' ? key : key.pubkey.toString();
        if (pubkey === this.keypair.publicKey.toString()) {
          ourIndex = i;
          break;
        }
      }

      if (ourIndex >= 0) {
        const postBalance = tx.meta.postBalances[ourIndex] || 0;
        return postBalance / LAMPORTS_PER_SOL;
      }

      return 0;
    } catch (error) {
      logger.error(`获取SOL数量失败:`, error);
      return 0;
    }
  }

  /**
   * 检查并执行止盈止损
   */
  async checkStopLossAndTakeProfit(): Promise<void> {
    if (!this.config.enableStopLoss && !this.config.enableTakeProfit) {
      return;
    }

    const positions = this.positionManager.getAllPositions();

    for (const position of positions) {
      try {
        // 获取当前代币价格（通过Jupiter报价）
        const currentPrice = await this.getTokenPrice(position.tokenMint);
        
        if (currentPrice <= 0) {
          continue;
        }

        // 检查止盈
        if (this.config.enableTakeProfit && 
            this.positionManager.shouldTakeProfit(position.tokenMint, currentPrice, this.config.takeProfit)) {
          logger.info(`触发止盈: ${position.tokenMint}, 当前价: ${currentPrice.toFixed(8)}, 买入价: ${position.buyPrice.toFixed(8)}`);
          
          // 执行卖出
          const swapInfo: ParsedSwapInfo = {
            type: 'sell',
            inputMint: position.tokenMint,
            outputMint: 'So11111111111111111111111111111111111111112',
            inputAmount: position.amount,
            outputAmount: 0,
            dex: 'unknown',
            tokenMint: position.tokenMint,
            solAmount: 0,
            isTokenBuy: false,
            isTokenSell: true,
          };

          await this.executeSell(swapInfo, 'stop-profit');
          continue;
        }

        // 检查止损
        if (this.config.enableStopLoss && 
            this.positionManager.shouldStopLoss(position.tokenMint, currentPrice, this.config.stopLoss)) {
          logger.warn(`触发止损: ${position.tokenMint}, 当前价: ${currentPrice.toFixed(8)}, 买入价: ${position.buyPrice.toFixed(8)}`);
          
          // 执行卖出
          const swapInfo: ParsedSwapInfo = {
            type: 'sell',
            inputMint: position.tokenMint,
            outputMint: 'So11111111111111111111111111111111111111112',
            inputAmount: position.amount,
            outputAmount: 0,
            dex: 'unknown',
            tokenMint: position.tokenMint,
            solAmount: 0,
            isTokenBuy: false,
            isTokenSell: true,
          };

          await this.executeSell(swapInfo, 'stop-loss');
        }
      } catch (error) {
        logger.error(`检查止盈止损失败 ${position.tokenMint}:`, error);
      }
    }
  }

  /**
   * 获取代币价格（SOL per token）
   */
  private async getTokenPrice(tokenMint: string): Promise<number> {
    try {
      const JUPITER_API = 'https://lite-api.jup.ag/swap/v1';

      // 使用1个代币获取报价
      const quoteUrl = `${JUPITER_API}/quote?` +
        `inputMint=${tokenMint}&` +
        `outputMint=So11111111111111111111111111111111111111112&` +
        `amount=1000000&` + // 假设6位小数
        `slippageBps=50`;

      const customFetch = createFetchWithProxy({
        proxy: this.config.network?.proxy,
        timeout: this.config.network?.timeout || 30000,
      });
      
      const quoteResponse = await customFetch(quoteUrl, {
        headers: {
          'User-Agent': 'solana-copy-bot/1.0.0',
          'Accept': 'application/json',
        },
      });
      if (!quoteResponse.ok) {
        return 0;
      }

      const quote: any = await quoteResponse.json();
      if (quote.error || !quote.outAmount) {
        return 0;
      }

      // 计算价格：outAmount (SOL) / inAmount (token)
      const price = parseFloat(String(quote.outAmount)) / 1e9 / 1000000;
      return price;
    } catch (error) {
      logger.debug(`获取代币价格失败 ${tokenMint}:`, error);
      return 0;
    }
  }

  /**
   * 计算动态滑点（1-3%）
   */
  private calculateDynamicSlippage(amount: number, type: 'buy' | 'sell'): number {
    // 如果没有启用动态滑点，使用固定值
    if (!this.config.dynamicSlippage || !this.config.dynamicSlippage.enabled) {
      return this.config.slippage;
    }

    const { min, max, strategy } = this.config.dynamicSlippage;

    // 策略1: 基于交易金额的动态滑点
    if (strategy === 'amount-based' || strategy === 'auto') {
      // 小额交易用低滑点，大额交易用稍高滑点
      // 0.01 SOL → 1%, 0.03 SOL → 1.5%, >0.03 SOL → 2%
      if (amount <= 0.015) {
        return min; // 1% for small amounts
      } else if (amount <= 0.025) {
        return min + 0.5; // 1.5% for medium amounts
      } else {
        return Math.min(max, min + 1); // 2% for larger amounts
      }
    }

    // 策略2: 基于市场情况的动态滑点（可扩展）
    if (strategy === 'market-based') {
      // 可以根据网络拥堵情况、代币流动性等因素调整
      // 这里暂时使用固定值
      return (min + max) / 2;
    }

    return this.config.slippage;
  }

  /**
   * 从参考交易中提取pool地址并缓存
   */
  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  async getBalance(): Promise<number> {
    const balance = await this.connection.getBalance(this.keypair.publicKey);
    return balance / LAMPORTS_PER_SOL;
  }

  getPositionManager(): PositionManager {
    return this.positionManager;
  }

  /**
   * 获取交易统计数据
   */
  getTradingStats() {
    return this.tradingStats.getAllStats();
  }

  /**
   * 打印交易统计摘要
   */
  printTradingStats(): void {
    this.tradingStats.printSummary();
  }

  /**
   * 重置交易统计数据
   */
  resetTradingStats(): void {
    this.tradingStats.reset();
  }
}
