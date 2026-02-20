/**
 * Jupiter交易器 - 优化版
 * 作为主要交易方式，支持所有pump.fun代币（包括已迁移到Raydium的）
 */

import {
  Connection,
  Keypair,
  PublicKey,
  VersionedTransaction,
  LAMPORTS_PER_SOL,
} from '@solana/web3.js';
import { logger } from './logger';
import { getDynamicPriorityFee, formatPriorityFee } from './utils/priorityFee';

// 使用最新的Jupiter API端点
const JUPITER_API = 'https://lite-api.jup.ag/swap/v1';

export class JupiterTrader {
  private connection: Connection;
  private keypair: Keypair;
  private readonly API_TIMEOUT = 30000; // 30 seconds timeout for API calls
  private readonly CONFIRMATION_TIMEOUT = 60000; // 60 seconds for transaction confirmation

  constructor(connection: Connection, keypair: Keypair) {
    this.connection = connection;
    this.keypair = keypair;
    logger.info('Jupiter交易器初始化成功');
  }

  /**
   * Fetch with timeout support
   */
  private async fetchWithTimeout(url: string, options: RequestInit = {}, timeout: number = this.API_TIMEOUT): Promise<Response> {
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
   * 执行买入交易
   */
  async executeBuy(
    tokenMint: string,
    solAmount: number,
    slippageBps: number
  ): Promise<string | null> {
    try {
      logger.info(`使用Jupiter API买入: ${tokenMint}`);
      logger.debug(`金额: ${solAmount.toFixed(4)} SOL, 滑点: ${slippageBps} bps`);

      const amountLamports = Math.floor(solAmount * LAMPORTS_PER_SOL);

      // 获取动态优先费
      const dynamicPriorityFee = await getDynamicPriorityFee(
        this.connection,
        this.keypair.publicKey
      );
      logger.info(`💰 动态优先费: ${formatPriorityFee(dynamicPriorityFee)}`);

      // 步骤1: 获取报价
      const quoteUrl = `${JUPITER_API}/quote?` +
        `inputMint=So11111111111111111111111111111111111111112&` + // SOL
        `outputMint=${tokenMint}&` +
        `amount=${amountLamports}&` +
        `slippageBps=${slippageBps}&` +
        `onlyDirectRoutes=false&` +
        `asLegacyTransaction=false`;

      const quoteResponse = await this.fetchWithTimeout(quoteUrl);

      if (!quoteResponse.ok) {
        const errorText = await quoteResponse.text();
        throw new Error(`获取报价失败: ${quoteResponse.status} - ${errorText.substring(0, 200)}`);
      }

      const quoteData: any = await quoteResponse.json();

      if (!quoteData.outAmount || parseInt(quoteData.outAmount) === 0) {
        throw new Error('无效的报价：返回金额为0');
      }

      logger.debug(`预期获得: ${(parseInt(quoteData.outAmount) / 1e6).toFixed(2)} 代币`);

      // 步骤2: 获取交易数据
      const swapUrl = `${JUPITER_API}/swap`;
      const swapResponse = await this.fetchWithTimeout(swapUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          quoteResponse: quoteData,
          userPublicKey: this.keypair.publicKey.toBase58(),
          wrapAndUnwrapSol: true,
          dynamicComputeUnitLimit: true,
          prioritizationFeeLamports: dynamicPriorityFee, // 使用动态优先费
        }),
      });

      if (!swapResponse.ok) {
        const errorText = await swapResponse.text();
        throw new Error(`获取交易失败: ${swapResponse.status} - ${errorText.substring(0, 200)}`);
      }

      const swapData: any = await swapResponse.json();

      if (!swapData.swapTransaction) {
        throw new Error('未返回交易数据');
      }

      // 步骤3: 反序列化并签名交易
      const swapTransactionBuf = Buffer.from(swapData.swapTransaction, 'base64');
      const transaction = VersionedTransaction.deserialize(swapTransactionBuf);

      // 获取最新blockhash
      const { blockhash } = await this.connection.getLatestBlockhash();
      transaction.message.recentBlockhash = blockhash;

      // 签名
      transaction.sign([this.keypair]);

      // 步骤4: 发送交易
      const signature = await this.connection.sendTransaction(transaction, {
        skipPreflight: false,
        maxRetries: 3,
        preflightCommitment: 'confirmed',
      });

      logger.info(`Jupiter交易已发送: ${signature}`);

      // 步骤5: 等待确认
      const confirmation = await this.connection.confirmTransaction(
        {
          signature,
          blockhash: transaction.message.recentBlockhash,
          lastValidBlockHeight: (await this.connection.getLatestBlockhash()).lastValidBlockHeight,
        },
        'confirmed'
      );

      if (confirmation.value.err) {
        throw new Error(`交易失败: ${JSON.stringify(confirmation.value.err)}`);
      }

      logger.info(`✅ Jupiter买入成功: ${signature}`);
      return signature;
    } catch (error: any) {
      logger.error(`Jupiter买入失败: ${error.message}`);

      // 分析错误类型
      if (error.message?.includes('insufficient')) {
        logger.error('❌ 余额不足');
      } else if (error.message?.includes('slippage')) {
        logger.error('❌ 滑点过大，尝试增加滑点');
      } else if (error.message?.includes('Could not find route')) {
        logger.error('❌ 无法找到交易路径（代币可能不可用）');
      } else if (error.message?.includes('timeout')) {
        logger.error('❌ 交易超时');
      }

      return null;
    }
  }

  /**
   * 执行卖出交易
   */
  async executeSell(
    tokenMint: string,
    tokenAmount: number,
    slippageBps: number
  ): Promise<string | null> {
    try {
      logger.info(`使用Jupiter API卖出: ${tokenMint}`);
      logger.debug(`数量: ${tokenAmount.toFixed(4)}, 滑点: ${slippageBps} bps`);

      // 假设代币有6位小数（pump.fun标准）
      const amountSmallestUnit = Math.floor(tokenAmount * 1e6);

      // 获取动态优先费
      const dynamicPriorityFee = await getDynamicPriorityFee(
        this.connection,
        this.keypair.publicKey
      );
      logger.info(`💰 动态优先费: ${formatPriorityFee(dynamicPriorityFee)}`);

      // 步骤1: 获取报价
      const quoteUrl = `${JUPITER_API}/quote?` +
        `inputMint=${tokenMint}&` +
        `outputMint=So11111111111111111111111111111111111111112&` + // SOL
        `amount=${amountSmallestUnit}&` +
        `slippageBps=${slippageBps}&` +
        `onlyDirectRoutes=false&` +
        `asLegacyTransaction=false`;

      const quoteResponse = await this.fetchWithTimeout(quoteUrl);

      if (!quoteResponse.ok) {
        const errorText = await quoteResponse.text();
        throw new Error(`获取报价失败: ${quoteResponse.status} - ${errorText.substring(0, 200)}`);
      }

      const quoteData: any = await quoteResponse.json();

      if (!quoteData.outAmount || parseInt(quoteData.outAmount) === 0) {
        throw new Error('无效的报价：返回金额为0');
      }

      const expectedSOL = parseInt(quoteData.outAmount) / LAMPORTS_PER_SOL;
      logger.debug(`预期获得: ${expectedSOL.toFixed(4)} SOL`);

      // 步骤2: 获取交易数据
      const swapUrl = `${JUPITER_API}/swap`;
      const swapResponse = await this.fetchWithTimeout(swapUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          quoteResponse: quoteData,
          userPublicKey: this.keypair.publicKey.toBase58(),
          wrapAndUnwrapSol: true,
          dynamicComputeUnitLimit: true,
          prioritizationFeeLamports: dynamicPriorityFee, // 使用动态优先费
        }),
      });

      if (!swapResponse.ok) {
        const errorText = await swapResponse.text();
        throw new Error(`获取交易失败: ${swapResponse.status} - ${errorText.substring(0, 200)}`);
      }

      const swapData: any = await swapResponse.json();

      if (!swapData.swapTransaction) {
        throw new Error('未返回交易数据');
      }

      // 步骤3: 反序列化并签名交易
      const swapTransactionBuf = Buffer.from(swapData.swapTransaction, 'base64');
      const transaction = VersionedTransaction.deserialize(swapTransactionBuf);

      // 获取最新blockhash
      const { blockhash } = await this.connection.getLatestBlockhash();
      transaction.message.recentBlockhash = blockhash;

      // 签名
      transaction.sign([this.keypair]);

      // 步骤4: 发送交易
      const signature = await this.connection.sendTransaction(transaction, {
        skipPreflight: false,
        maxRetries: 3,
        preflightCommitment: 'confirmed',
      });

      logger.info(`Jupiter卖出交易已发送: ${signature}`);

      // 步骤5: 等待确认
      const confirmation = await this.connection.confirmTransaction(
        {
          signature,
          blockhash: transaction.message.recentBlockhash,
          lastValidBlockHeight: (await this.connection.getLatestBlockhash()).lastValidBlockHeight,
        },
        'confirmed'
      );

      if (confirmation.value.err) {
        throw new Error(`交易失败: ${JSON.stringify(confirmation.value.err)}`);
      }

      logger.info(`✅ Jupiter卖出成功: ${signature}`);
      return signature;
    } catch (error: any) {
      logger.error(`Jupiter卖出失败: ${error.message}`);

      if (error.message?.includes('insufficient')) {
        logger.error('❌ 代币余额不足');
      } else if (error.message?.includes('slippage')) {
        logger.error('❌ 滑点过大');
      }

      return null;
    }
  }

  /**
   * 快速检查代币是否可交易
   */
  async checkTokenAvailable(tokenMint: string): Promise<boolean> {
    try {
      const amountLamports = LAMPORTS_PER_SOL; // 1 SOL
      const quoteUrl = `${JUPITER_API}/quote?` +
        `inputMint=So11111111111111111111111111111111111111112&` +
        `outputMint=${tokenMint}&` +
        `amount=${amountLamports}&` +
        `slippageBps=100`;

      const response = await this.fetchWithTimeout(quoteUrl);
      const data: any = await response.json();

      return data.outAmount && parseInt(data.outAmount) > 0;
    } catch {
      return false;
    }
  }
}

export interface JupiterSwapInfo {
  inputMint: string;
  outputMint: string;
  inputAmount: number;
  outputAmount: number;
  slippageBps: number;
}

