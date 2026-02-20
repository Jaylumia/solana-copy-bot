import {
  Connection,
  PublicKey,
  ParsedTransactionWithMeta,
  ConfirmedSignatureInfo,
} from '@solana/web3.js';
import { logger } from './logger';
import { BotConfig } from './config';
import { TransactionParser, ParsedSwapInfo } from './transactionParser';
import { LRUSet } from './utils/lruSet';

export interface TransactionInfo {
  signature: string;
  from: string;
  to: string;
  amount: number;
  type: 'buy' | 'sell' | 'unknown';
  timestamp: number;
  tokenMint?: string;
  swapInfo?: ParsedSwapInfo;
}

export class TransactionMonitor {
  private connection: Connection;
  private config: BotConfig;
  private targetAddresses: Set<string>;
  private isMonitoring: boolean = false;
  private subscriptionIds: number[] = [];
  private processedSignatures: LRUSet<string> = new LRUSet<string>(10000);
  private parser: TransactionParser;

  constructor(connection: Connection, config: BotConfig) {
    this.connection = connection;
    this.config = config;
    this.targetAddresses = new Set(config.targetAddresses.map(addr => addr.toLowerCase()));
    this.parser = new TransactionParser(connection);
  }

  async startMonitoring(
    onTransaction: (txInfo: TransactionInfo) => void
  ): Promise<void> {
    if (this.isMonitoring) {
      logger.warn('监控已经在运行中');
      return;
    }

    this.isMonitoring = true;
    logger.info(`开始监控 ${this.targetAddresses.size} 个目标地址`);

    // 为每个目标地址创建日志订阅（更实时）
    for (const address of this.config.targetAddresses) {
      try {
        const publicKey = new PublicKey(address);
        
        // 使用onLogs订阅交易日志（更实时）
        const subscriptionId = this.connection.onLogs(
          publicKey,
          async (logs, context) => {
            if (logs.err) {
              logger.debug(`交易失败: ${logs.signature}`);
              return;
            }
            
            // 获取交易详情
            await this.fetchTransactionDetails(logs.signature, address, onTransaction);
          },
          'confirmed'
        );

        this.subscriptionIds.push(subscriptionId);
        logger.info(`已订阅地址日志: ${address}`);
      } catch (error) {
        logger.error(`订阅地址失败 ${address}:`, error);
      }
    }

    // 暂时禁用轮询以避免QuickNode速率限制（只使用WebSocket订阅）
    // this.startPolling(onTransaction);
  }

  private async startPolling(
    onTransaction: (txInfo: TransactionInfo) => void
  ): Promise<void> {
    const pollInterval = 10000; // 每10秒轮询一次（避免触发QuickNode速率限制）

    const poll = async () => {
      if (!this.isMonitoring) return;

      try {
        for (const address of this.config.targetAddresses) {
          await this.fetchRecentTransactions(address, onTransaction);
        }
      } catch (error) {
        logger.error('轮询交易时出错:', error);
      }

      setTimeout(poll, pollInterval);
    };

    poll();
  }

  private async fetchTransactionDetails(
    signature: string,
    targetAddress: string,
    onTransaction: (txInfo: TransactionInfo) => void
  ): Promise<void> {
    // 避免重复处理
    if (this.processedSignatures.has(signature)) {
      return;
    }

    try {
      const tx = await this.connection.getParsedTransaction(
        signature,
        {
          maxSupportedTransactionVersion: 0,
          commitment: 'confirmed',
        }
      );

      if (!tx) {
        return;
      }

      // 使用解析器解析交换信息
      const swapInfo = await this.parser.parseSwapTransaction(tx, signature, targetAddress);
      
      if (swapInfo) {
        const txInfo: TransactionInfo = {
          signature,
          from: targetAddress,
          to: swapInfo.outputMint,
          amount: swapInfo.solAmount,
          type: swapInfo.type,
          timestamp: tx.blockTime || Date.now() / 1000,
          tokenMint: swapInfo.tokenMint,
          swapInfo,
        };

        this.processedSignatures.add(signature);
        onTransaction(txInfo);
      }
    } catch (error) {
      logger.debug(`解析交易失败 ${signature}:`, error);
    }
  }

  private async fetchRecentTransactions(
    address: string,
    onTransaction: (txInfo: TransactionInfo) => void
  ): Promise<void> {
    try {
      const publicKey = new PublicKey(address);
      
      // 获取最近的签名
      const signatures: ConfirmedSignatureInfo[] = await this.connection.getSignaturesForAddress(
        publicKey,
        { limit: 10 },
        'confirmed'
      );

      for (const sigInfo of signatures) {
        await this.fetchTransactionDetails(sigInfo.signature, address, onTransaction);
      }
    } catch (error) {
      logger.error(`获取交易失败 ${address}:`, error);
    }
  }


  stopMonitoring(): void {
    this.isMonitoring = false;
    
    // 取消所有订阅
    for (const subscriptionId of this.subscriptionIds) {
      try {
        this.connection.removeAccountChangeListener(subscriptionId);
      } catch (error) {
        logger.error(`取消订阅失败 ${subscriptionId}:`, error);
      }
    }
    
    this.subscriptionIds = [];
    logger.info('已停止监控');
  }
}

