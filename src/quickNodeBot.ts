/**
 * 基于QuickNode教程的Solana跟单Bot
 * 使用Yellowstone gRPC进行实时监控，Pump API执行交易
 */

import * as fs from 'fs';
import {
  Connection,
  Keypair,
  VersionedTransaction,
  LAMPORTS_PER_SOL,
  PublicKey,
} from '@solana/web3.js';
// @ts-ignore - bs58 doesn't have type definitions
import bs58 from 'bs58';
import { logger } from './logger';
import { BotConfig } from './config';
import { PositionManager, Position } from './positionManager';
import { ParsedSwapInfo } from './transactionParser';
import { PumpHybridTrader } from './pumpHybridTrader';
import { JupiterTrader } from './jupiterTrader';

// Pump.fun程序常量（更新为正确的程序ID）
const PUMP_FUN_PROGRAM_ID = 'pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA';
const PUMP_FUN_FEE_ACCOUNT = 'CebN5WGQ4jvEPvsVU4EoHEpgzq1VV7AbicfhtW4xC9iM';
const BUY_DISCRIMINATOR = Buffer.from([102, 6, 61, 18, 1, 218, 235, 234]);
const SELL_DISCRIMINATOR = Buffer.from([51, 230, 133, 164, 1, 127, 131, 173]);
const TOKEN_DECIMALS = 6;

interface SwapLog {
  event: string;
  txid?: string;
  error?: string;
  copiedTxid?: string;
  tokenMint?: string;
  solAmount?: number;
  amount?: number;
  whalePubkey?: string;
  timestamp: string;
}

export class QuickNodeBot {
  private connection: Connection;
  private config: BotConfig;
  private keypair: Keypair;
  private processedSignatures: Set<string> = new Set();
  private positionManager: PositionManager;
  private pumpTrader: PumpHybridTrader;
  private jupiterTrader: JupiterTrader;
  private logFile: string = 'pump_fun_swaps.json';

  // TEST_MODE: true = 模拟交易，false = 实际执行
  private TEST_MODE: boolean = true;

  // 重试配置
  private MAX_BUY_RETRIES: number = 3;
  private MAX_SELL_RETRIES: number = 5;

  constructor(connection: Connection, config: BotConfig, testMode: boolean = true) {
    this.connection = connection;
    this.config = config;
    this.positionManager = new PositionManager();
    this.TEST_MODE = testMode;

    // 从配置中读取重试设置
    if (config.retry?.enabled) {
      this.MAX_BUY_RETRIES = config.retry.maxBuyRetries;
      this.MAX_SELL_RETRIES = config.retry.maxSellRetries;
      logger.info(`重试配置: 买入最多${this.MAX_BUY_RETRIES}次, 卖出最多${this.MAX_SELL_RETRIES}次`);
    }

    // 从私钥字符串加载密钥对
    try {
      const secretKey = bs58.decode(config.privateKey);
      this.keypair = Keypair.fromSecretKey(secretKey);
      logger.info(`钱包地址: ${this.keypair.publicKey.toString()}`);
    } catch (error) {
      throw new Error(`无效的私钥: ${error}`);
    }

    // 初始化混合交易器
    this.pumpTrader = new PumpHybridTrader(connection, this.keypair, config);

    // 初始化Jupiter交易器
    this.jupiterTrader = new JupiterTrader(connection, this.keypair);

    logger.info(this.TEST_MODE ? '⚠️ TEST MODE: 模拟交易模式' : '⚠️ LIVE MODE: 实际交易模式');
  }

  /**
   * 验证环境变量
   */
  private validateEnv(): void {
    const required = ['rpcUrl', 'privateKey', 'targetAddresses'];
    for (const field of required) {
      if (!this.config[field as keyof BotConfig]) {
        throw new Error(`Missing required config: ${field}`);
      }
    }
  }

  /**
   * 从Pump API获取交易
   */
  private async fetchSwapTransaction(params: {
    wallet: string;
    type: 'BUY' | 'SELL';
    mint: string;
    inAmount: string;
    slippageBps: string;
    priorityFeeLevel?: string;
  }): Promise<{ tx: string }> {
    try {
      const METIS_ENDPOINT = 'https://public.jupiterapi.com';

      const body = JSON.stringify({
        wallet: params.wallet,
        type: params.type,
        mint: params.mint,
        inAmount: params.inAmount,
        priorityFeeLevel: params.priorityFeeLevel || 'high',
        slippageBps: params.slippageBps,
      });

      logger.debug(`Fetching swap transaction from ${METIS_ENDPOINT}/pump-fun/swap`);

      const response = await fetch(`${METIS_ENDPOINT}/pump-fun/swap`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Swap instructions fetch error: ${response.status} - ${errorText}`);
      }

      const data = await response.json() as { tx?: string };

      if (!data.tx) {
        throw new Error(`Unexpected response format: ${JSON.stringify(data)}`);
      }

      return { tx: data.tx };
    } catch (error: any) {
      logger.error('Failed to fetch swap transaction:', error.message);
      // 重新抛出错误，让上层能够识别具体错误类型
      throw error;
    }
  }

  /**
   * 签名交易
   */
  private async signTransaction(swapTransaction: string): Promise<string> {
    const transaction = VersionedTransaction.deserialize(
      Buffer.from(swapTransaction, 'base64')
    );

    const latestBlockHash = await this.connection.getLatestBlockhash();
    transaction.message.recentBlockhash = latestBlockHash.blockhash;
    transaction.sign([this.keypair]);

    const txBuffer = Buffer.from(transaction.serialize());
    return txBuffer.toString('base64');
  }

  /**
   * 发送并确认交易
   */
  private async sendAndConfirmTransaction(signedTxBase64: string): Promise<string> {
    try {
      const txid = await this.connection.sendEncodedTransaction(signedTxBase64, {
        skipPreflight: false,
      });

      logger.info(`Transaction sent: ${txid}`);

      const timeout = 30 * 1000;
      const pollInterval = 3 * 1000;
      const start = Date.now();

      while (Date.now() - start < timeout) {
        const response = await this.connection.getSignatureStatuses([txid]);

        if (!response || !response.value || response.value.length === 0) {
          await new Promise(resolve => setTimeout(resolve, pollInterval));
          continue;
        }

        const status = response.value[0];

        if (status === null) {
          await new Promise(resolve => setTimeout(resolve, pollInterval));
          continue;
        }

        if (status.err) {
          throw new Error(`Transaction failed: ${JSON.stringify(status.err)}`);
        }

        if (status.confirmationStatus &&
            (status.confirmationStatus === 'confirmed' || status.confirmationStatus === 'finalized')) {
          logger.info(`Transaction confirmed: ${txid}`);
          return txid;
        }

        await new Promise(resolve => setTimeout(resolve, pollInterval));
      }

      throw new Error(`Transaction confirmation timeout after ${timeout}ms`);
    } catch (error: any) {
      logger.error('Failed to send transaction:', error.message);
      throw error;
    }
  }

  /**
   * 记录交易日志
   */
  private logSwap(swapLog: SwapLog): void {
    try {
      const logs = fs.existsSync(this.logFile)
        ? JSON.parse(fs.readFileSync(this.logFile, 'utf-8'))
        : [];
      logs.push(swapLog);
      fs.writeFileSync(this.logFile, JSON.stringify(logs, null, 2));
      logger.debug(`Logged swap: ${swapLog.event}`);
    } catch (error) {
      logger.error('Failed to log swap:', error);
    }
  }

  /**
   * 处理巨鲸买入（带重试机制）
   */
  private async handleWhaleBuy(
    whalePubkey: string,
    tokenMint: string,
    solAmount: number,
    copiedTxid: string
  ): Promise<void> {
    // 使用配置的固定金额
    const FIXED_AMOUNT = this.config.minAmount || 0.1;
    const BUY_AMOUNT_LAMPORTS = Math.floor(FIXED_AMOUNT * LAMPORTS_PER_SOL);
    const MIN_TX_AMOUNT = LAMPORTS_PER_SOL / 10000; // 0.0001 SOL - 过滤极小交易

    if (solAmount < MIN_TX_AMOUNT) {
      logger.debug(`Transaction amount too small: ${solAmount / LAMPORTS_PER_SOL} SOL`);
      return;
    }

    logger.info(`🎯 开始跟单买入 - Token: ${tokenMint}`);
    logger.info(`💰 巨鲸交易: ${(solAmount / LAMPORTS_PER_SOL).toFixed(4)} SOL`);
    logger.info(`💰 固定跟单: ${FIXED_AMOUNT.toFixed(4)} SOL`);

    // 计算动态滑点（基于固定金额）
    const slippageBps = this.calculateDynamicSlippage(FIXED_AMOUNT);
    logger.info(`📊 动态滑点: ${slippageBps / 100}%`);

    // 使用带重试的买入逻辑
    const { txid, success } = await this.executeBuyWithRetry(
      tokenMint,
      solAmount,
      copiedTxid,
      whalePubkey,
      this.MAX_BUY_RETRIES,
      slippageBps
    );

    if (success && txid) {
      this.logSwap({
        event: 'COPY_BUY',
        txid,
        copiedTxid,
        tokenMint,
        solAmount: BUY_AMOUNT_LAMPORTS, // 记录实际跟单金额
        whalePubkey,
        timestamp: new Date().toISOString(),
      });

      // 如果不是测试模式，添加到持仓
      if (!this.TEST_MODE && txid !== 'Simulated-TxID') {
        // 等待交易确认
        await this.sleep(2000);

        const tokenAmount = await this.getTokenAmountAfterSwap(txid, tokenMint);
        if (tokenAmount > 0) {
          const buyPrice = FIXED_AMOUNT / tokenAmount;

          const position: Position = {
            tokenMint,
            buyPrice,
            amount: tokenAmount,
            buyTimestamp: Date.now() / 1000,
            buySignature: txid,
            originalBuyAmount: FIXED_AMOUNT,
          };

          this.positionManager.addPosition(position);
          logger.info(`✅ 持仓已添加: ${tokenAmount} 代币，单价: ${buyPrice.toFixed(8)} SOL`);
        }
      }
    }
  }

  /**
   * 处理巨鲸卖出（带重试机制）
   */
  private async handleWhaleSell(
    whalePubkey: string,
    tokenMint: string,
    tokenAmount: number,
    copiedTxid: string
  ): Promise<void> {
    try {
      // 检查是否有持仓
      const position = this.positionManager.getPosition(tokenMint);

      if (!position) {
        logger.warn(`没有持仓 ${tokenMint}，跳过卖出`);
        return;
      }

      const SELL_AMOUNT_RATIO = 1.0; // 卖出100%持仓
      const sellAmount = position.amount * SELL_AMOUNT_RATIO;

      logger.info(`🎯 开始跟单卖出 - Token: ${tokenMint}`);
      logger.info(`   持仓数量: ${position.amount}`);
      logger.info(`   卖出数量: ${sellAmount}`);
      logger.info(`   买入价: ${position.buyPrice.toFixed(8)} SOL`);
      logger.info(`   原始交易: ${copiedTxid}`);

      // 计算动态滑点（基于持仓的SOL价值）
      const positionValue = position.amount * position.buyPrice;
      const slippageBps = this.calculateDynamicSlippage(positionValue);
      logger.info(`📊 动态滑点: ${slippageBps / 100}%`);

      // 使用带重试的卖出逻辑
      const { txid, success } = await this.executeSellWithRetry(
        tokenMint,
        sellAmount,
        slippageBps,
        copiedTxid,
        whalePubkey,
        this.MAX_SELL_RETRIES
      );

      if (success && txid) {
        this.logSwap({
          event: 'COPY_SELL',
          txid,
          copiedTxid,
          tokenMint,
          amount: sellAmount,
          whalePubkey,
          timestamp: new Date().toISOString(),
        });

        // 移除持仓
        this.positionManager.removePosition(tokenMint, txid);
        logger.info(`✅ 持仓已移除: ${tokenMint}`);
      }
    } catch (error: any) {
      logger.error('Error in handleWhaleSell:', error);

      this.logSwap({
        event: 'COPY_SELL_ERROR',
        error: error.message || JSON.stringify(error),
        copiedTxid,
        tokenMint,
        timestamp: new Date().toISOString(),
      });
    }
  }

  /**
   * 获取交易后的代币数量
   */
  private async getTokenAmountAfterSwap(signature: string, tokenMint: string): Promise<number> {
    try {
      const tx = await this.connection.getParsedTransaction(signature, {
        maxSupportedTransactionVersion: 0,
      });

      if (!tx || !tx.meta || !tx.meta.postTokenBalances) {
        return 0;
      }

      const tokenBalance = tx.meta.postTokenBalances.find(
        (b: any) => b.mint === tokenMint && b.owner === this.keypair.publicKey.toString()
      );

      if (tokenBalance) {
        return parseFloat(tokenBalance.uiTokenAmount.uiAmountString || '0');
      }

      return 0;
    } catch (error) {
      logger.error('Failed to get token amount:', error);
      return 0;
    }
  }

  /**
   * 解析U64整数
   */
  private parseU64(data: Buffer, offset: number): number {
    const slice = data.slice(offset, offset + 8);
    const dataView = new DataView(
      slice.buffer,
      slice.byteOffset,
      slice.byteLength
    );
    return Number(dataView.getBigUint64(0, true));
  }

  /**
   * 获取指令数据
   */
  private getInstructionData(instructionData: Buffer): { amount: number; solAmount: number } {
    const amount = this.parseU64(instructionData, 8);
    const solAmount = this.parseU64(instructionData, 16);
    return { amount, solAmount };
  }

  /**
   * 延迟函数
   */
  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * 计算动态滑点（基于交易金额）
   */
  private calculateDynamicSlippage(solAmount: number): number {
    if (!this.config.dynamicSlippage?.enabled) {
      // 如果未启用动态滑点，使用配置的固定值
      return Math.floor(this.config.slippage * 100);
    }

    // 基于交易金额计算滑点：金额越小，滑点越小
    const minSlippage = this.config.dynamicSlippage.min; // 1%
    const maxSlippage = this.config.dynamicSlippage.max; // 3%

    // 金额越大，滑点越接近最大值
    // 0.001 SOL -> minSlippage (1%)
    // 0.03 SOL -> maxSlippage (3%)
    const normalizedAmount = (solAmount - 0.001) / (0.03 - 0.001); // 归一化到 0-1
    const clampedAmount = Math.max(0, Math.min(1, normalizedAmount));
    const dynamicSlippage = minSlippage + (maxSlippage - minSlippage) * clampedAmount;

    return Math.floor(dynamicSlippage * 100); // 转换为 bps
  }

  /**
   * 计算退避延迟
   */
  private calculateBackoff(attempt: number): number {
    const maxBackoff = this.config.retry?.maxBackoffMs || 10000;
    const strategy = this.config.retry?.backoffStrategy || 'exponential';

    let backoff: number;
    switch (strategy) {
      case 'exponential':
        backoff = Math.min(Math.pow(2, attempt) * 1000, maxBackoff);
        break;
      case 'linear':
        backoff = Math.min(attempt * 1000, maxBackoff);
        break;
      case 'fixed':
        backoff = 1000;
        break;
      default:
        backoff = Math.min(Math.pow(2, attempt) * 1000, maxBackoff);
    }

    return backoff;
  }

  /**
   * 带重试的买入逻辑
   */
  private async executeBuyWithRetry(
    tokenMint: string,
    solAmount: number,
    copiedTxid: string,
    whalePubkey: string,
    maxRetries: number = this.MAX_BUY_RETRIES,
    slippageBps: number = 200
  ): Promise<{ txid: string; success: boolean }> {
    // 使用固定跟单金额（从配置的minAmount或maxAmount）
    const fixedAmount = this.config.minAmount || 0.1; // 默认 0.1 SOL
    const finalAmountLamports = Math.floor(fixedAmount * LAMPORTS_PER_SOL);
    const inAmount = finalAmountLamports.toString();

    logger.info(`💰 巨鲸交易: ${(solAmount / LAMPORTS_PER_SOL).toFixed(4)} SOL`);
    logger.info(`💰 跟单金额: ${fixedAmount.toFixed(4)} SOL (固定金额)`);

    let useJupiterFallback = false; // 是否使用Jupiter fallback

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        logger.info(`🔄 买入尝试 ${attempt}/${maxRetries} - Token: ${tokenMint}, 滑点: ${slippageBps / 100}%`);

        let txid: string;

        // 如果检测到Curve is complete，使用Jupiter标准API
        if (useJupiterFallback) {
          logger.info(`🔄 使用Jupiter标准API (Curve complete fallback)`);
          const jupiterTxid = await this.jupiterTrader.executeBuy(
            tokenMint,
            finalAmountLamports / LAMPORTS_PER_SOL,
            slippageBps
          );

          if (!jupiterTxid) {
            throw new Error('Jupiter返回空交易ID');
          }
          txid = jupiterTxid;
        } else {
          // 首次尝试使用Pump.fun API
          const response = await this.fetchSwapTransaction({
            wallet: this.keypair.publicKey.toString(),
            type: 'BUY',
            mint: tokenMint,
            inAmount,
            slippageBps: slippageBps.toString(),
            priorityFeeLevel: 'high',
          });

          const { tx } = response;
          const signedTransaction = await this.signTransaction(tx);

          txid = 'Simulated-TxID';
          if (!this.TEST_MODE) {
            txid = await this.sendAndConfirmTransaction(signedTransaction);
          }
        }

        logger.info(`✅ 买入成功 (尝试 ${attempt}/${maxRetries}) - TxID: ${txid}`);

        return { txid, success: true };
      } catch (error: any) {
        logger.warn(`❌ 买入失败 (尝试 ${attempt}/${maxRetries}): ${error.message}`);

        // 检测"Curve is complete"错误，切换到Jupiter
        if (error.message?.includes('Curve is complete') && !useJupiterFallback) {
          logger.warn('⚠️  检测到代币已迁移到Raydium，切换到Jupiter标准API...');
          useJupiterFallback = true;
          // 重置attempt，给Jupiter新的尝试机会
          attempt = 0;
          continue;
        }

        if (attempt < maxRetries) {
          const backoff = this.calculateBackoff(attempt);
          logger.info(`⏳ 等待 ${backoff / 1000}秒 后重试...`);
          await this.sleep(backoff);
        } else {
          logger.error(`💥 买入失败，已达最大重试次数 (${maxRetries})`);

          this.logSwap({
            event: 'COPY_BUY_ERROR',
            error: `Max retries reached: ${error.message}`,
            copiedTxid,
            tokenMint,
            timestamp: new Date().toISOString(),
          });

          return { txid: '', success: false };
        }
      }
    }

    return { txid: '', success: false };
  }

  /**
   * 带重试的卖出逻辑
   */
  private async executeSellWithRetry(
    tokenMint: string,
    sellAmount: number,
    slippageBps: number,
    copiedTxid: string,
    whalePubkey: string,
    maxRetries: number = this.MAX_SELL_RETRIES
  ): Promise<{ txid: string; success: boolean }> {
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        logger.info(`🔄 卖出尝试 ${attempt}/${maxRetries} - Token: ${tokenMint}, 滑点: ${slippageBps / 100}%`);

        const txid = await this.jupiterTrader.executeSell(
          tokenMint,
          sellAmount,
          slippageBps
        );

        if (txid) {
          logger.info(`✅ 卖出成功 (尝试 ${attempt}/${maxRetries}) - TxID: ${txid}`);
          return { txid, success: true };
        }

        throw new Error('Jupiter返回空交易ID');
      } catch (error: any) {
        logger.warn(`❌ 卖出失败 (尝试 ${attempt}/${maxRetries}): ${error.message}`);

        if (attempt < maxRetries) {
          const backoff = this.calculateBackoff(attempt);
          logger.info(`⏳ 等待 ${backoff / 1000}秒 后重试...`);
          await this.sleep(backoff);
        } else {
          logger.error(`💥 卖出失败，已达最大重试次数 (${maxRetries})`);

          this.logSwap({
            event: 'COPY_SELL_ERROR',
            error: `Max retries reached: ${error.message}`,
            copiedTxid,
            tokenMint,
            timestamp: new Date().toISOString(),
          });

          return { txid: '', success: false };
        }
      }
    }

    return { txid: '', success: false };
  }

  /**
   * 获取交易类型
   */
  private getTransactionType(instructionData: Buffer): string {
    if (!instructionData) return 'Unknown';

    if (SELL_DISCRIMINATOR.equals(instructionData.slice(0, 8))) {
      return 'SELL';
    } else if (BUY_DISCRIMINATOR.equals(instructionData.slice(0, 8))) {
      return 'BUY';
    }

    return 'Unknown';
  }

  /**
   * 检查指令是否匹配
   */
  private matchesInstructionDiscriminator(ix: any): boolean {
    if (!ix?.data) return false;
    const data = Buffer.from(ix.data);
    return (
      SELL_DISCRIMINATOR.equals(data.slice(0, 8)) ||
      BUY_DISCRIMINATOR.equals(data.slice(0, 8))
    );
  }

  /**
   * 处理交易数据（从WebSocket监控）
   */
  async handleTransaction(
    signature: string,
    transaction: any,
    whaleAddress: string
  ): Promise<void> {
    // 检查是否已处理
    if (this.processedSignatures.has(signature)) {
      return;
    }

    try {
      const message = transaction?.transaction?.message;
      const meta = transaction?.meta;

      if (!message || meta?.err) {
        return;
      }

      // 获取所有指令（包括内部指令）
      const innerInstructions = meta?.innerInstructions || [];
      const flattenedInnerInstructions = innerInstructions.flatMap(
        (ix: any) => ix.instructions || []
      );

      const allInstructions = [
        ...(message.instructions || []),
        ...flattenedInnerInstructions,
      ];

      // 查找Pump.fun指令
      const matching = allInstructions.find(this.matchesInstructionDiscriminator.bind(this));

      if (!matching) {
        return;
      }

      // 解析指令数据
      const instructionData = Buffer.from(matching.data);
      const { amount, solAmount } = this.getInstructionData(instructionData);
      const txType = this.getTransactionType(instructionData);

      const icon = txType === 'SELL' ? '📉' : txType === 'BUY' ? '🎯' : '❓';

      logger.info(`${icon} - ${txType} - TxID: ${signature}`);
      logger.info(`            Token Amount: ${amount / Math.pow(10, TOKEN_DECIMALS)}`);
      logger.info(`            SOL Amount: ${solAmount / LAMPORTS_PER_SOL}`);

      // 提取mint和user账户
      const accountKeys = message.accountKeys;
      const accountsToInclude = txType === 'BUY'
        ? [
            { name: 'mint', index: 2 },
            { name: 'user', index: 6 },
          ]
        : [
            { name: 'mint', index: 2 },
            { name: 'user', index: 6 },
          ];

      const includedAccounts: any = {};
      for (const { name, index } of accountsToInclude) {
        const accountIndex = matching.accounts[index];
        const publicKey = accountKeys[accountIndex];
        includedAccounts[name] = new PublicKey(publicKey).toBase58();
      }

      if (includedAccounts.mint) {
        logger.info(`            Mint: ${includedAccounts.mint}`);
      }
      if (includedAccounts.user) {
        logger.info(`            User: ${includedAccounts.user}`);
      }

      // 处理买入
      if (txType === 'BUY') {
        await this.handleWhaleBuy(
          includedAccounts.user,
          includedAccounts.mint,
          solAmount,
          signature
        );
      } else if (txType === 'SELL') {
        // 处理卖出
        await this.handleWhaleSell(
          includedAccounts.user,
          includedAccounts.mint,
          amount, // 代币数量
          signature
        );
      }

      this.processedSignatures.add(signature);
    } catch (error) {
      logger.error(`Error handling transaction ${signature}:`, error);
    }
  }

  /**
   * 获取钱包余额
   */
  async getBalance(): Promise<number> {
    const balance = await this.connection.getBalance(this.keypair.publicKey);
    return balance / LAMPORTS_PER_SOL;
  }

  /**
   * 获取持仓管理器
   */
  getPositionManager(): PositionManager {
    return this.positionManager;
  }

  /**
   * 设置测试模式
   */
  setTestMode(enabled: boolean): void {
    this.TEST_MODE = enabled;
    logger.info(`${enabled ? '⚠️ TEST MODE' : '⚠️ LIVE MODE'}: ${enabled ? '模拟交易' : '实际交易'}`);
  }

  /**
   * 检查是否为测试模式
   */
  isTestMode(): boolean {
    return this.TEST_MODE;
  }

  /**
   * 执行跟单买入（公共方法，供外部调用）
   */
  async executeCopyBuy(
    tokenMint: string,
    solAmount: number,
    originalTxid: string
  ): Promise<void> {
    // 调用内部处理逻辑
    await this.handleWhaleBuy(
      'whale', // 巨鲸地址（占位符）
      tokenMint,
      Math.floor(solAmount * LAMPORTS_PER_SOL), // 转换为 lamports
      originalTxid
    );
  }

  /**
   * 执行跟单卖出（公共方法，供外部调用）
   */
  async executeCopySell(
    tokenMint: string,
    tokenAmount: number,
    originalTxid: string
  ): Promise<void> {
    // 调用内部处理逻辑
    await this.handleWhaleSell(
      'whale', // 巨鲸地址（占位符）
      tokenMint,
      tokenAmount,
      originalTxid
    );
  }
}
