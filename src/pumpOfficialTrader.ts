/**
 * Pump.fun官方SDK交易器
 * 使用 @pump-fun/pump-sdk 进行链上交易
 */

import {
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  LAMPORTS_PER_SOL,
  ComputeBudgetProgram,
} from '@solana/web3.js';
import { TOKEN_PROGRAM_ID } from '@solana/spl-token';
import { BN } from 'bn.js';
import {
  OnlinePumpSdk,
  PumpSdk,
  getBuyTokenAmountFromSolAmount,
  getSellSolAmountFromTokenAmount,
} from '@pump-fun/pump-sdk';
import { logger } from './logger';
import { BotConfig } from './config';
import { getDynamicPriorityFee, formatPriorityFee } from './utils/priorityFee';

// Token-2022 Program ID
const TOKEN_2022_PROGRAM_ID = new PublicKey('TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb');

export class PumpOfficialTrader {
  private connection: Connection;
  private keypair: Keypair;
  private config: BotConfig;
  private onlineSdk: OnlinePumpSdk;
  private pumpSdk: PumpSdk;

  constructor(connection: Connection, keypair: Keypair, config: BotConfig) {
    this.connection = connection;
    this.keypair = keypair;
    this.config = config;
    this.onlineSdk = new OnlinePumpSdk(connection);
    this.pumpSdk = new PumpSdk();
    logger.info('Pump官方SDK交易器初始化成功');
  }

  /**
   * 检查代币是否为pump.fun代币
   */
  isPumpFunToken(tokenMint: string): boolean {
    return tokenMint.endsWith('pump');
  }

  /**
   * 检测代币使用的 Token Program
   * 返回 TOKEN_PROGRAM_ID 或 TOKEN_2022_PROGRAM_ID
   */
  private async detectTokenProgram(mint: PublicKey): Promise<PublicKey> {
    try {
      const mintInfo = await this.connection.getAccountInfo(mint);
      if (!mintInfo) {
        logger.warn(`无法获取 mint 账户信息，使用默认 Token Program`);
        return TOKEN_PROGRAM_ID;
      }

      // 检查 mint 账户的所有者
      if (mintInfo.owner.equals(TOKEN_2022_PROGRAM_ID)) {
        logger.debug(`代币使用 Token-2022 Program`);
        return TOKEN_2022_PROGRAM_ID;
      } else if (mintInfo.owner.equals(TOKEN_PROGRAM_ID)) {
        logger.debug(`代币使用旧版 Token Program`);
        return TOKEN_PROGRAM_ID;
      }

      logger.warn(`未知的 Token Program: ${mintInfo.owner.toString()}，使用默认`);
      return TOKEN_PROGRAM_ID;
    } catch (error) {
      logger.error(`检测 Token Program 失败: ${error}`);
      return TOKEN_PROGRAM_ID;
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
      logger.info(`使用Pump官方SDK买入: ${tokenMint}`);
      logger.debug(`金额: ${solAmount.toFixed(4)} SOL, 滑点: ${slippageBps} bps`);

      const mint = new PublicKey(tokenMint);
      const user = this.keypair.publicKey;

      // 检测代币使用的 Token Program
      const tokenProgram = await this.detectTokenProgram(mint);
      logger.info(`使用 Token Program: ${tokenProgram.toString()}`);

      // 获取全局配置和买入状态
      const global = await this.onlineSdk.fetchGlobal();
      const buyState = await this.onlineSdk.fetchBuyState(mint, user);

      // 计算SOL金额（转换为BN）
      const solAmountBN = new BN(Math.floor(solAmount * LAMPORTS_PER_SOL));

      // 计算预期获得的代币数量
      const tokenAmount = getBuyTokenAmountFromSolAmount({
        global,
        feeConfig: null,
        mintSupply: buyState.bondingCurve.tokenTotalSupply,
        bondingCurve: buyState.bondingCurve,
        amount: solAmountBN,
      });

      logger.debug(`预期获得代币数量: ${tokenAmount.toString()}`);

      // 获取动态优先费
      const dynamicPriorityFee = await getDynamicPriorityFee(
        this.connection,
        this.keypair.publicKey
      );
      logger.info(`💰 动态优先费: ${formatPriorityFee(dynamicPriorityFee)}`);

      // 构建买入指令
      const instructions = await this.pumpSdk.buyInstructions({
        global,
        bondingCurveAccountInfo: buyState.bondingCurveAccountInfo,
        bondingCurve: buyState.bondingCurve,
        associatedUserAccountInfo: buyState.associatedUserAccountInfo,
        mint,
        user,
        solAmount: solAmountBN,
        amount: tokenAmount,
        slippage: slippageBps,
        tokenProgram,
      });

      // 创建交易
      const transaction = new Transaction();

      // 添加 Compute Budget 指令（设置优先费）
      transaction.add(
        ComputeBudgetProgram.setComputeUnitPrice({
          microLamports: dynamicPriorityFee / 1000, // 转换为 micro-lamports
        })
      );

      // 添加 Pump.fun 买入指令
      instructions.forEach(ix => transaction.add(ix));

      // 获取最新blockhash
      const { blockhash } = await this.connection.getLatestBlockhash();
      transaction.recentBlockhash = blockhash;
      transaction.feePayer = this.keypair.publicKey;

      // 签名并发送
      const signature = await this.connection.sendTransaction(transaction, [
        this.keypair,
      ], {
        skipPreflight: false,
        maxRetries: 3,
        preflightCommitment: 'confirmed',
      });

      logger.info(`Pump交易已发送: ${signature}`);

      // 等待确认
      const confirmation = await this.connection.confirmTransaction(
        signature,
        'confirmed'
      );

      if (confirmation.value.err) {
        throw new Error(
          `交易失败: ${JSON.stringify(confirmation.value.err)}`
        );
      }

      logger.info(`✅ Pump买入成功: ${signature}`);
      return signature;
    } catch (error: any) {
      logger.error(`Pump官方SDK买入失败: ${error.message}`);

      // 详细错误分析
      if (error.message?.includes('BondingCurveComplete') ||
          error.message?.includes('Curve is complete')) {
        logger.warn('💡 代币已迁移到Raydium，应该使用Jupiter');
      } else if (error.message?.includes('insufficient')) {
        logger.error('❌ 余额不足');
      } else if (error.message?.includes('slippage')) {
        logger.error('❌ 滑点过大');
      } else if (error.message?.includes('AccountNotFoundError')) {
        logger.error('❌ 代币账户不存在，可能不是pump.fun代币');
      } else if (error.message?.includes('incorrect program id')) {
        logger.error('❌ 程序ID错误，SDK版本可能不匹配');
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
      logger.info(`使用Pump官方SDK卖出: ${tokenMint}`);
      logger.debug(`数量: ${tokenAmount.toFixed(4)}, 滑点: ${slippageBps} bps`);

      const mint = new PublicKey(tokenMint);
      const user = this.keypair.publicKey;

      // 检测代币使用的 Token Program
      const tokenProgram = await this.detectTokenProgram(mint);
      logger.info(`使用 Token Program: ${tokenProgram.toString()}`);

      // 获取全局配置和卖出状态
      const global = await this.onlineSdk.fetchGlobal();
      const sellState = await this.onlineSdk.fetchSellState(mint, user);

      // 计算代币数量（转换为BN，假设6位小数）
      const tokenAmountBN = new BN(Math.floor(tokenAmount * 1e6));

      // 计算预期获得的SOL数量
      const solAmount = getSellSolAmountFromTokenAmount({
        global,
        feeConfig: null,
        mintSupply: sellState.bondingCurve.tokenTotalSupply,
        bondingCurve: sellState.bondingCurve,
        amount: tokenAmountBN,
      });

      const expectedSol = solAmount.toNumber() / LAMPORTS_PER_SOL;
      logger.debug(`预期获得SOL: ${expectedSol.toFixed(4)}`);

      // 获取动态优先费
      const dynamicPriorityFee = await getDynamicPriorityFee(
        this.connection,
        this.keypair.publicKey
      );
      logger.info(`💰 动态优先费: ${formatPriorityFee(dynamicPriorityFee)}`);

      // 构建卖出指令
      const instructions = await this.pumpSdk.sellInstructions({
        global,
        bondingCurveAccountInfo: sellState.bondingCurveAccountInfo,
        bondingCurve: sellState.bondingCurve,
        mint,
        user,
        amount: tokenAmountBN,
        solAmount,
        slippage: slippageBps,
        tokenProgram,
        mayhemMode: false,
      });

      // 创建交易
      const transaction = new Transaction();

      // 添加 Compute Budget 指令（设置优先费）
      transaction.add(
        ComputeBudgetProgram.setComputeUnitPrice({
          microLamports: dynamicPriorityFee / 1000, // 转换为 micro-lamports
        })
      );

      // 添加 Pump.fun 卖出指令
      instructions.forEach(ix => transaction.add(ix));

      // 获取最新blockhash
      const { blockhash } = await this.connection.getLatestBlockhash();
      transaction.recentBlockhash = blockhash;
      transaction.feePayer = this.keypair.publicKey;

      // 签名并发送
      const signature = await this.connection.sendTransaction(transaction, [
        this.keypair,
      ], {
        skipPreflight: false,
        maxRetries: 3,
        preflightCommitment: 'confirmed',
      });

      logger.info(`Pump卖出交易已发送: ${signature}`);

      // 等待确认
      const confirmation = await this.connection.confirmTransaction(
        signature,
        'confirmed'
      );

      if (confirmation.value.err) {
        throw new Error(
          `交易失败: ${JSON.stringify(confirmation.value.err)}`
        );
      }

      logger.info(`✅ Pump卖出成功: ${signature}`);
      return signature;
    } catch (error: any) {
      logger.error(`Pump官方SDK卖出失败: ${error.message}`);

      // 详细错误分析
      if (error.message?.includes('BondingCurveComplete') ||
          error.message?.includes('Curve is complete')) {
        logger.warn('💡 代币已迁移到Raydium，应该使用Jupiter');
      } else if (error.message?.includes('AccountNotFoundError')) {
        logger.error('❌ 代币账户不存在，可能不是pump.fun代币');
      } else if (error.message?.includes('incorrect program id')) {
        logger.error('❌ 程序ID错误，SDK版本可能不匹配');
      }

      return null;
    }
  }
}
