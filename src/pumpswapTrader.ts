/**
 * PumpSwap直接交易器
 * 使用pumpportal.fun的API进行交易，提高速度
 */

import {
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  TransactionInstruction,
  SystemProgram,
  LAMPORTS_PER_SOL,
  VersionedTransaction,
  sendAndConfirmTransaction,
} from '@solana/web3.js';
import { logger } from './logger';
import { BotConfig } from './config';

// PumpSwap程序相关常量
const PUMPSWAP_PROGRAM_ID = new PublicKey('6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P');
const PUMPFUN_PLATFORM_FEE_ACCOUNT = new PublicKey('CebN5wgW4TcEsMuvjjQjF9PdeJ8JxrpW5UMD9C2pNJ1');
const SOL_MINT = new PublicKey('So11111111111111111111111111111111111111112');
const WSOL_MINT = new PublicKey('So11111111111111111111111111111111111111112');

/**
 * PumpSwap交易器类
 */
export class PumpSwapTrader {
  private connection: Connection;
  private keypair: Keypair;
  private config: BotConfig;

  constructor(connection: Connection, keypair: Keypair, config: BotConfig) {
    this.connection = connection;
    this.keypair = keypair;
    this.config = config;
  }

  /**
   * 检查代币是否为pump.fun代币
   */
  isPumpFunToken(tokenMint: string): boolean {
    return tokenMint.endsWith('pump');
  }

  /**
   * 执行PumpSwap买入交易（使用pumpportal.fun API）
   */
  async executeBuy(
    tokenMint: string,
    solAmount: number,
    slippageBps: number
  ): Promise<string | null> {
    try {
      logger.info(`使用PumpSwap直接买入: ${tokenMint}`);
      logger.debug(`金额: ${solAmount.toFixed(4)} SOL, 滑点: ${slippageBps} bps`);

      // 使用pumpportal.fun的API
      const url = 'https://pumpportal.fun/api/trade-local';

      // 转换为整数lamports和整数百分比
      const amountLamports = Math.floor(solAmount * LAMPORTS_PER_SOL);
      const slippagePercent = Math.round(slippageBps / 100); // 转换为整数百分比
      const priorityFeeLamports = Math.floor(0.0005 * LAMPORTS_PER_SOL); // 0.0005 SOL转lamports

      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'buy',
          mint: tokenMint,
          amount: amountLamports,
          denominatedInSol: 'true',
          slippage: slippagePercent,
          priorityFee: priorityFeeLamports,
          pool: 'pump',
          publicKey: this.keypair.publicKey.toBase58(),
        }),
      });

      if (!response.ok) {
        const errBody = await response.text();
        throw new Error(`API返回错误: ${response.status} - ${errBody}`);
      }

      const data = await response.arrayBuffer();

      // 检查返回数据长度
      if (data.byteLength < 100) {
        const text = Buffer.from(data).toString();
        throw new Error(`返回数据异常 (太短): ${text}`);
      }

      // 反序列化交易
      const transaction = VersionedTransaction.deserialize(new Uint8Array(data));

      // 获取最新的blockhash
      const { blockhash } = await this.connection.getLatestBlockhash('confirmed');
      transaction.message.recentBlockhash = blockhash;

      // 签名
      transaction.sign([this.keypair]);

      // 发送交易
      const signature = await this.connection.sendTransaction(transaction, {
        skipPreflight: false,
        maxRetries: 3,
      });

      logger.info(`PumpSwap交易已发送: ${signature}`);

      // 等待确认
      const confirmation = await this.connection.confirmTransaction(signature, 'confirmed');

      if (confirmation.value.err) {
        throw new Error(`交易失败: ${JSON.stringify(confirmation.value.err)}`);
      }

      logger.info(`PumpSwap交易已确认: ${signature}`);
      return signature;
    } catch (error: any) {
      logger.error('PumpSwap买入失败:', error.message);

      // 如果PumpSwap失败，提供详细错误信息
      if (error.message?.includes('insufficient')) {
        logger.error('余额不足，无法完成交易');
      } else if (error.message?.includes('slippage')) {
        logger.error('滑点过大，交易失败');
      }

      return null;
    }
  }

  /**
   * 执行PumpSwap卖出交易（使用pumpportal.fun API）
   */
  async executeSell(
    tokenMint: string,
    tokenAmount: number,
    slippageBps: number
  ): Promise<string | null> {
    try {
      logger.info(`使用PumpSwap直接卖出: ${tokenMint}`);
      logger.debug(`数量: ${tokenAmount.toFixed(4)}, 滑点: ${slippageBps} bps`);

      // 使用pumpportal.fun的API
      const url = 'https://pumpportal.fun/api/trade-local';

      // 转换为整数token数量和整数百分比
      const amountTokens = Math.floor(tokenAmount * 1e6); // 假设6位小数
      const slippagePercent = Math.round(slippageBps / 100); // 转换为整数百分比

      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'sell',
          mint: tokenMint,
          amount: amountTokens,
          denominatedInSol: 'false',
          slippage: slippagePercent,
          priorityFee: 0.0005,
          pool: 'auto',
          publicKey: this.keypair.publicKey.toBase58(),
        }),
      });

      if (!response.ok) {
        const errBody = await response.text();
        throw new Error(`API返回错误: ${response.status} - ${errBody}`);
      }

      const data = await response.arrayBuffer();

      // 检查返回数据长度
      if (data.byteLength < 100) {
        const text = Buffer.from(data).toString();
        throw new Error(`返回数据异常 (太短): ${text}`);
      }

      // 反序列化交易
      const transaction = VersionedTransaction.deserialize(new Uint8Array(data));

      // 获取最新的blockhash
      const { blockhash } = await this.connection.getLatestBlockhash('confirmed');
      transaction.message.recentBlockhash = blockhash;

      // 签名
      transaction.sign([this.keypair]);

      // 发送交易
      const signature = await this.connection.sendTransaction(transaction, {
        skipPreflight: false,
        maxRetries: 3,
      });

      logger.info(`PumpSwap卖出交易已发送: ${signature}`);

      // 等待确认
      const confirmation = await this.connection.confirmTransaction(signature, 'confirmed');

      if (confirmation.value.err) {
        throw new Error(`交易失败: ${JSON.stringify(confirmation.value.err)}`);
      }

      logger.info(`PumpSwap卖出交易已确认: ${signature}`);
      return signature;
    } catch (error: any) {
      logger.error('PumpSwap卖出失败:', error.message);
      return null;
    }
  }

  /**
   * 获取动态优先级费用
   */
  private async getPriorityFee(): Promise<number> {
    if (!this.config.priorityFee) {
      return 0;
    }

    if (!this.config.priorityFee.dynamic) {
      return this.config.priorityFee.base;
    }

    try {
      // 获取最近的费用信息
      const fees = await this.connection.getRecentPrioritizationFees();

      if (fees && fees.length > 0) {
        // 取中位数作为参考
        const sortedFees = fees
          .map(f => f.prioritizationFee)
          .sort((a, b) => a - b);
        const medianFee = sortedFees[Math.floor(fees.length / 2)];

        // 在基础费用和最大费用之间
        const adjustedFee = Math.max(
          this.config.priorityFee.base,
          Math.min(medianFee + this.config.priorityFee.base, this.config.priorityFee.max)
        );

        logger.debug(`动态优先级费用: ${adjustedFee} micro lamports`);
        return adjustedFee;
      }
    } catch (error) {
      logger.debug('获取动态费用失败，使用基础费用');
    }

    return this.config.priorityFee?.base || 0;
  }

  /**
   * 获取代币的bonding curve状态
   */
  async getBondingCurveStatus(tokenMint: string): Promise<{
    onBondingCurve: boolean;
    migrated: boolean;
    complete: boolean;
  } | null> {
    try {
      const tokenMintPubkey = new PublicKey(tokenMint);

      // 尝试获取bonding curve账户
      const [bondingCurveAccount] = await PublicKey.findProgramAddress(
        [Buffer.from('bonding-curve'), tokenMintPubkey.toBuffer()],
        PUMPSWAP_PROGRAM_ID
      );

      const accountInfo = await this.connection.getAccountInfo(bondingCurveAccount);

      if (!accountInfo) {
        // 可能已经迁移到Raydium
        return {
          onBondingCurve: false,
          migrated: true,
          complete: false,
        };
      }

      // 解析账户数据（这里需要根据实际的数据结构解析）
      // 简化实现：假设账户存在意味着还在bonding curve上

      return {
        onBondingCurve: true,
        migrated: false,
        complete: false,
      };
    } catch (error) {
      logger.debug(`检查bonding curve状态失败: ${error}`);
      return null;
    }
  }

  /**
   * 计算预期买入价格（考虑滑点）
   */
  async getEstimatedBuyAmount(
    tokenMint: string,
    solAmount: number
  ): Promise<number> {
    try {
      // 获取bonding curve状态
      const status = await this.getBondingCurveStatus(tokenMint);

      if (!status || !status.onBondingCurve) {
        // 不在bonding curve上，无法估算
        return 0;
      }

      // 简化实现：pump.fun的bonding curve遵循特定的公式
      // 实际实现需要查询bonding curve账户数据并计算

      // 这里返回一个保守的估算
      return solAmount * 0.95; // 假设5%的滑点
    } catch (error) {
      logger.debug('估算买入数量失败:', error);
      return 0;
    }
  }
}
