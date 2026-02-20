/**
 * 混合交易器：使用QuickNode Pump API
 * 基于QuickNode教程的简化实现
 */

import {
  Connection,
  Keypair,
  VersionedTransaction,
} from '@solana/web3.js';
import { logger } from './logger';
import { BotConfig } from './config';
import { createFetchWithProxy } from './httpClient';

// Pump.fun API端点（QuickNode Metis或公共端点）
const PUMP_FUN_API = 'https://public.jupiterapi.com';

/**
 * Pump交易器类 - 基于QuickNode最佳实践
 */
export class PumpHybridTrader {
  private connection: Connection;
  private keypair: Keypair;
  private config: BotConfig;
  private apiEndpoint: string;

  constructor(connection: Connection, keypair: Keypair, config: BotConfig) {
    this.connection = connection;
    this.keypair = keypair;
    this.config = config;
    this.apiEndpoint = PUMP_FUN_API;
    logger.info('Pump交易器初始化成功（基于QuickNode API）');
  }

  /**
   * 检查代币是否为pump.fun代币
   */
  isPumpFunToken(tokenMint: string): boolean {
    return tokenMint.endsWith('pump');
  }

  /**
   * 执行买入
   */
  async executeBuy(
    tokenMint: string,
    solAmount: number,
    slippageBps: number
  ): Promise<string | null> {
    try {
      logger.info(`使用Pump API买入: ${tokenMint}`);
      logger.debug(`金额: ${solAmount.toFixed(4)} SOL, 滑点: ${slippageBps} bps`);

      // 转换为lamports
      const inAmount = Math.floor(solAmount * 1e9).toString();

      // 调用Pump.fun API获取交易
      const swapTransaction = await this.fetchSwapTransaction({
        wallet: this.keypair.publicKey.toBase58(),
        type: 'BUY',
        mint: tokenMint,
        inAmount,
        slippageBps: slippageBps.toString(),
      });

      if (!swapTransaction) {
        logger.error('API返回空交易');
        return null;
      }

      // 签名交易
      const signedTransaction = await this.signTransaction(swapTransaction);

      // 发送并确认交易
      const txid = await this.sendAndConfirmTransaction(signedTransaction);

      logger.info(`✅ 买入成功: ${txid}`);
      return txid;
    } catch (error: any) {
      logger.error('Pump API买入失败:', error.message);
      return null;
    }
  }

  /**
   * 执行卖出
   */
  async executeSell(
    tokenMint: string,
    tokenAmount: number,
    slippageBps: number
  ): Promise<string | null> {
    try {
      logger.info(`使用Pump API卖出: ${tokenMint}`);
      logger.debug(`数量: ${tokenAmount.toFixed(4)}, 滑点: ${slippageBps} bps`);

      // 转换代币数量（假设6位小数）
      const inAmount = Math.floor(tokenAmount * 1e6).toString();

      // 调用Pump.fun API获取交易
      const swapTransaction = await this.fetchSwapTransaction({
        wallet: this.keypair.publicKey.toBase58(),
        type: 'SELL',
        mint: tokenMint,
        inAmount,
        slippageBps: slippageBps.toString(),
      });

      if (!swapTransaction) {
        logger.error('API返回空交易');
        return null;
      }

      // 签名交易
      const signedTransaction = await this.signTransaction(swapTransaction);

      // 发送并确认交易
      const txid = await this.sendAndConfirmTransaction(signedTransaction);

      logger.info(`✅ 卖出成功: ${txid}`);
      return txid;
    } catch (error: any) {
      logger.error('Pump API卖出失败:', error.message);
      return null;
    }
  }

  /**
   * 调用Pump.fun API获取交易
   */
  private async fetchSwapTransaction(params: {
    wallet: string;
    type: 'BUY' | 'SELL';
    mint: string;
    inAmount: string;
    slippageBps: string;
    priorityFeeLevel?: string;
  }): Promise<string | null> {
    try {
      logger.debug('调用Pump API...');

      const fetchWithProxy = createFetchWithProxy();

      const response = await fetchWithProxy(`${this.apiEndpoint}/pump-fun/swap`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          wallet: params.wallet,
          type: params.type,
          mint: params.mint,
          inAmount: params.inAmount,
          slippageBps: params.slippageBps,
          priorityFeeLevel: params.priorityFeeLevel || 'high',
        }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`API请求失败: ${response.status} - ${errorText}`);
      }

      const data = await response.json() as { tx?: string };

      if (!data.tx) {
        logger.error('API响应格式错误:', JSON.stringify(data));
        return null;
      }

      logger.debug('API返回交易成功');
      return data.tx;
    } catch (error: any) {
      logger.error('调用Pump API失败:', error.message);
      throw error;
    }
  }

  /**
   * 签名交易
   */
  private async signTransaction(swapTransaction: string): Promise<string> {
    // 反序列化交易
    const transaction = VersionedTransaction.deserialize(
      Buffer.from(swapTransaction, 'base64')
    );

    // 获取最新的blockhash
    const latestBlockHash = await this.connection.getLatestBlockhash();
    transaction.message.recentBlockhash = latestBlockHash.blockhash;

    // 签名
    transaction.sign([this.keypair]);

    // 序列化回base64
    const txBuffer = Buffer.from(transaction.serialize());
    return txBuffer.toString('base64');
  }

  /**
   * 发送并确认交易
   */
  private async sendAndConfirmTransaction(signedTxBase64: string): Promise<string> {
    try {
      // 发送交易
      const txid = await this.connection.sendEncodedTransaction(signedTxBase64, {
        skipPreflight: false,
      });

      logger.info(`交易已发送: ${txid}`);

      // 等待确认
      const timeout = 30 * 1000; // 30秒超时
      const pollInterval = 3 * 1000; // 每3秒检查一次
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
          throw new Error(`交易失败: ${JSON.stringify(status.err)}`);
        }

        if (status.confirmationStatus &&
            (status.confirmationStatus === 'confirmed' || status.confirmationStatus === 'finalized')) {
          return txid;
        }

        await new Promise(resolve => setTimeout(resolve, pollInterval));
      }

      throw new Error(`交易确认超时: ${timeout}ms`);
    } catch (error: any) {
      logger.error('发送交易失败:', error.message);
      throw error;
    }
  }
}
