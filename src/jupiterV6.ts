/**
 * Jupiter V6 API 交易模块
 * 使用官方推荐的V6 API进行交易
 */

import {
  Connection,
  PublicKey,
  VersionedTransaction,
  Keypair,
} from '@solana/web3.js';
import { logger } from './logger';

interface JupiterQuoteResponse {
  inputMint: string;
  inAmount: string;
  outputMint: string;
  outAmount: string;
  otherAmountThreshold: string;
  swapMode: string;
  slippageBps: number;
  platformFee: null | any;
  priceImpactPct: string;
  routePlan: Array<{
    swapInfo: {
      ammKey: string;
      label: string;
      inputMint: string;
      outputMint: string;
      inAmount: string;
      outAmount: string;
      feeAmount: string;
      feeMint: string;
    };
    percent: number;
  }>;
  contextSlot?: number;
  timeTaken?: number;
}

interface JupiterSwapResponse {
  swapTransaction: string;
  lastValidBlockHeight: number;
  setupTransaction?: string;
  contextSlot?: number;
}

/**
 * Jupiter V6 交易器
 */
export class JupiterV6Trader {
  private connection: Connection;
  private keypair: Keypair;
  private readonly JUPITER_API = 'https://quote-api.jup.ag/v6';

  constructor(connection: Connection, keypair: Keypair) {
    this.connection = connection;
    this.keypair = keypair;
  }

  /**
   * 获取报价
   */
  async getQuote(
    inputMint: string,
    outputMint: string,
    amount: number,
    slippageBps: number
  ): Promise<JupiterQuoteResponse | null> {
    try {
      const quoteUrl = `${this.JUPITER_API}/quote?` +
        `inputMint=${inputMint}&` +
        `outputMint=${outputMint}&` +
        `amount=${amount}&` +
        `slippageBps=${slippageBps}&` +
        `onlyDirectRoutes=false&` +
        `asLegacyTransaction=false`;

      logger.debug(`获取Jupiter报价: ${quoteUrl}`);

      const response = await fetch(quoteUrl);

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`获取报价失败 ${response.status}: ${errorText}`);
      }

      const quote = await response.json() as JupiterQuoteResponse;

      if (!quote || !quote.outAmount) {
        throw new Error('Jupiter返回无效报价');
      }

      logger.debug(`Jupiter报价: 输入=${quote.inAmount}, 输出=${quote.outAmount}`);
      return quote;
    } catch (error: any) {
      logger.error('获取Jupiter报价失败:', error.message);
      return null;
    }
  }

  /**
   * 执行交换
   */
  async getSwapTransaction(
    quote: JupiterQuoteResponse,
    userPublicKey: string,
    prioritizationFeeLamports: number = 100000
  ): Promise<VersionedTransaction | null> {
    try {
      const swapResponse = await fetch(`${this.JUPITER_API}/swap`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          quoteResponse: quote,
          userPublicKey: userPublicKey,
          wrapAndUnwrapSol: true,
          dynamicComputeUnitLimit: true,
          prioritizationFeeLamports: prioritizationFeeLamports,
        }),
      });

      if (!swapResponse.ok) {
        const errorText = await swapResponse.text();
        throw new Error(`构建交换交易失败 ${swapResponse.status}: ${errorText}`);
      }

      const swapData = await swapResponse.json() as JupiterSwapResponse;

      if (!swapData.swapTransaction) {
        throw new Error('Jupiter未返回交易');
      }

      // 反序列化交易
      const swapTransactionBuf = Buffer.from(swapData.swapTransaction, 'base64');
      const transaction = VersionedTransaction.deserialize(swapTransactionBuf);

      return transaction;
    } catch (error: any) {
      logger.error('获取Jupiter交换交易失败:', error.message);
      return null;
    }
  }

  /**
   * 执行买入（SOL -> Token）
   */
  async executeBuy(
    tokenMint: string,
    solAmount: number,
    slippageBps: number
  ): Promise<string | null> {
    try {
      logger.info(`使用Jupiter V6买入: ${tokenMint}`);
      logger.info(`金额: ${solAmount.toFixed(4)} SOL, 滑点: ${slippageBps} bps`);

      const SOL_MINT = 'So11111111111111111111111111111111111111112';
      const lamports = Math.floor(solAmount * 1e9);

      // 1. 获取报价
      const quote = await this.getQuote(
        SOL_MINT,
        tokenMint,
        lamports,
        slippageBps
      );

      if (!quote) {
        throw new Error('无法获取报价');
      }

      logger.info(`报价: 预期获得 ${parseInt(quote.outAmount) / 1e6} 代币`);

      // 2. 获取交换交易
      const transaction = await this.getSwapTransaction(
        quote,
        this.keypair.publicKey.toBase58(),
        100000 // 优先费
      );

      if (!transaction) {
        throw new Error('无法构建交换交易');
      }

      // 3. 获取最新的blockhash
      const { blockhash } = await this.connection.getLatestBlockhash('confirmed');
      transaction.message.recentBlockhash = blockhash;

      // 4. 签名
      transaction.sign([this.keypair]);

      // 5. 发送交易
      logger.info('发送买入交易...');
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

      logger.info(`✅ 买入成功! 交易签名: ${signature}`);
      return signature;
    } catch (error: any) {
      logger.error('Jupiter V6买入失败:', error.message);

      // 详细错误信息
      if (error.message?.includes('insufficient')) {
        logger.error('❌ 余额不足');
      } else if (error.message?.includes('slippage')) {
        logger.error('❌ 滑点过大');
      } else if (error.message?.includes('timeout')) {
        logger.error('❌ 交易超时');
      }

      return null;
    }
  }

  /**
   * 执行卖出（Token -> SOL）
   */
  async executeSell(
    tokenMint: string,
    tokenAmount: number,
    slippageBps: number
  ): Promise<string | null> {
    try {
      logger.info(`使用Jupiter V6卖出: ${tokenMint}`);
      logger.info(`数量: ${tokenAmount.toFixed(4)}, 滑点: ${slippageBps} bps`);

      const SOL_MINT = 'So11111111111111111111111111111111111111112';
      const tokenAmountRaw = Math.floor(tokenAmount * 1e6); // 假设6位小数

      // 1. 获取报价
      const quote = await this.getQuote(
        tokenMint,
        SOL_MINT,
        tokenAmountRaw,
        slippageBps
      );

      if (!quote) {
        throw new Error('无法获取报价');
      }

      logger.info(`报价: 预期获得 ${parseInt(quote.outAmount) / 1e9} SOL`);

      // 2. 获取交换交易
      const transaction = await this.getSwapTransaction(
        quote,
        this.keypair.publicKey.toBase58(),
        100000 // 优先费
      );

      if (!transaction) {
        throw new Error('无法构建交换交易');
      }

      // 3. 获取最新的blockhash
      const { blockhash } = await this.connection.getLatestBlockhash('confirmed');
      transaction.message.recentBlockhash = blockhash;

      // 4. 签名
      transaction.sign([this.keypair]);

      // 5. 发送交易
      logger.info('发送卖出交易...');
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

      logger.info(`✅ 卖出成功! 交易签名: ${signature}`);
      return signature;
    } catch (error: any) {
      logger.error('Jupiter V6卖出失败:', error.message);
      return null;
    }
  }
}
