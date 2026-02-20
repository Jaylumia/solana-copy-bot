import {
  Connection,
  ParsedTransactionWithMeta,
  ParsedInstruction,
  PartiallyDecodedInstruction,
} from '@solana/web3.js';
import { logger } from './logger';

// 常见DEX程序ID
const JUPITER_PROGRAM_ID = 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4';
const RAYDIUM_PROGRAM_ID = '675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8';
const ORCA_PROGRAM_ID = '9W959DqEETiGZocYWCQPaJ6sBmUzgfxXfqGeTEdp3aQP';
const SERUM_PROGRAM_ID = '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin';
const PUMP_FUN_PROGRAM_ID = 'pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA';

export interface ParsedSwapInfo {
  type: 'buy' | 'sell';
  inputMint: string;
  outputMint: string;
  inputAmount: number;
  outputAmount: number;
  dex: 'jupiter' | 'raydium' | 'orca' | 'serum' | 'pumpfun' | 'unknown';
  tokenMint: string; // 交易的代币mint地址
  solAmount: number; // SOL金额
  isTokenBuy: boolean; // 是否是用SOL买入代币
  isTokenSell: boolean; // 是否是用代币卖出换SOL
}

export class TransactionParser {
  private connection: Connection;

  constructor(connection: Connection) {
    this.connection = connection;
  }

  /**
   * 解析交易，提取交换信息
   */
  async parseSwapTransaction(
    tx: ParsedTransactionWithMeta,
    signature: string,
    targetAddress: string
  ): Promise<ParsedSwapInfo | null> {
    if (!tx.meta || tx.meta.err) {
      return null;
    }

    try {
      // 解析指令
      const instructions = tx.transaction.message.instructions;
      
      // 查找交换指令
      for (const instruction of instructions) {
        const swapInfo = this.parseInstruction(instruction, tx, targetAddress);
        if (swapInfo) {
          return swapInfo;
        }
      }

      // 检查内部指令
      if (tx.meta.innerInstructions && tx.meta.innerInstructions.length > 0) {
        for (const inner of tx.meta.innerInstructions) {
          for (const innerInst of inner.instructions) {
            const swapInfo = this.parseInstruction(innerInst, tx, targetAddress);
            if (swapInfo) {
              return swapInfo;
            }
          }
        }
      }

      return null;
    } catch (error) {
      logger.error(`解析交易失败 ${signature}:`, error);
      return null;
    }
  }

  private parseInstruction(
    instruction: ParsedInstruction | PartiallyDecodedInstruction,
    tx: ParsedTransactionWithMeta,
    targetAddress: string
  ): ParsedSwapInfo | null {
    // 检查程序ID
    // 类型保护：检查是否是ParsedInstruction
    const isParsed = 'program' in instruction;
    const programId = isParsed 
      ? (instruction as ParsedInstruction).programId.toString()
      : (instruction as PartiallyDecodedInstruction).programId.toString();

    // 解析Jupiter交易
    if (programId === JUPITER_PROGRAM_ID) {
      return this.parseJupiterSwap(instruction, tx, targetAddress);
    }

    // 解析Raydium交易
    if (programId === RAYDIUM_PROGRAM_ID) {
      return this.parseRaydiumSwap(instruction, tx, targetAddress);
    }

    // 解析Orca交易
    if (programId === ORCA_PROGRAM_ID) {
      return this.parseOrcaSwap(instruction, tx, targetAddress);
    }

    // 解析Pump.fun交易
    if (programId === PUMP_FUN_PROGRAM_ID) {
      return this.parseByTokenBalance(tx, targetAddress, 'pumpfun');
    }

    // 通过代币余额变化推断交易
    return this.parseByTokenBalance(tx, targetAddress);
  }

  private parseJupiterSwap(
    instruction: ParsedInstruction | PartiallyDecodedInstruction,
    tx: ParsedTransactionWithMeta,
    targetAddress: string
  ): ParsedSwapInfo | null {
    // Jupiter交易通常包含在innerInstructions中
    // 这里通过代币余额变化来推断
    return this.parseByTokenBalance(tx, targetAddress, 'jupiter');
  }

  private parseRaydiumSwap(
    instruction: ParsedInstruction | PartiallyDecodedInstruction,
    tx: ParsedTransactionWithMeta,
    targetAddress: string
  ): ParsedSwapInfo | null {
    return this.parseByTokenBalance(tx, targetAddress, 'raydium');
  }

  private parseOrcaSwap(
    instruction: ParsedInstruction | PartiallyDecodedInstruction,
    tx: ParsedTransactionWithMeta,
    targetAddress: string
  ): ParsedSwapInfo | null {
    return this.parseByTokenBalance(tx, targetAddress, 'orca');
  }

  /**
   * 通过代币余额变化解析交易
   */
  private parseByTokenBalance(
    tx: ParsedTransactionWithMeta,
    targetAddress: string,
    dex: 'jupiter' | 'raydium' | 'orca' | 'pumpfun' | 'unknown' = 'unknown'
  ): ParsedSwapInfo | null {
    if (!tx.meta || !tx.meta.preTokenBalances || !tx.meta.postTokenBalances) {
      return null;
    }

    const preBalances = tx.meta.preTokenBalances || [];
    const postBalances = tx.meta.postTokenBalances || [];
    const preSolBalance = tx.meta.preBalances || [];
    const postSolBalance = tx.meta.postBalances || [];

    // 找到目标地址的账户索引
    const accountKeys = tx.transaction.message.accountKeys;
    let targetIndex = -1;
    for (let i = 0; i < accountKeys.length; i++) {
      const key = accountKeys[i];
      const pubkey = typeof key === 'string' ? key : key.pubkey.toString();
      if (pubkey.toLowerCase() === targetAddress.toLowerCase()) {
        targetIndex = i;
        break;
      }
    }

    if (targetIndex === -1) {
      return null;
    }

    // 计算SOL余额变化（包括主账户和 WSOL）
    const SOL_MINT = 'So11111111111111111111111111111111111111112';

    // 主 SOL 账户变化
    const mainSolChange = (postSolBalance[targetIndex] || 0) - (preSolBalance[targetIndex] || 0);

    // WSOL 账户变化
    let wsolChange = 0;
    const targetPreTokens = preBalances.filter(
      (b: any) => b.owner === targetAddress || b.accountIndex === targetIndex
    );
    const targetPostTokens = postBalances.filter(
      (b: any) => b.owner === targetAddress || b.accountIndex === targetIndex
    );

    const wsolPre = targetPreTokens.find((t: any) => t.mint === SOL_MINT);
    const wsolPost = targetPostTokens.find((t: any) => t.mint === SOL_MINT);

    if (wsolPre && wsolPost) {
      const preAmt = parseFloat(wsolPre.uiTokenAmount.uiAmountString || '0') || 0;
      const postAmt = parseFloat(wsolPost.uiTokenAmount.uiAmountString || '0') || 0;
      wsolChange = (postAmt - preAmt) * 1e9; // 转换为 lamports
    }

    // 总的 SOL 变化 = 主账户 + WSOL
    const solChange = mainSolChange + wsolChange;
    const solAmount = Math.abs(solChange) / 1e9;

    // 查找新增的代币（买入）
    for (const postToken of targetPostTokens) {
      const preToken = targetPreTokens.find(
        (t: any) => t.mint === postToken.mint
      );

      const preAmount = preToken ? (parseFloat(preToken.uiTokenAmount.uiAmountString || '0') || 0) : 0;
      const postAmount = parseFloat(postToken.uiTokenAmount.uiAmountString || '0') || 0;
      const tokenChange = postAmount - preAmount;

      // 过滤SOL代币（SOL的mint地址是So11111111111111111111111111111111111111112）
      const SOL_MINT = 'So11111111111111111111111111111111111111112';
      if (tokenChange > 0 && solChange < 0 && postToken.mint !== SOL_MINT) {
        // 买入代币：SOL减少，代币增加（且不是SOL）
        return {
          type: 'buy',
          inputMint: SOL_MINT, // SOL
          outputMint: postToken.mint,
          inputAmount: solAmount,
          outputAmount: tokenChange,
          dex: dex,
          tokenMint: postToken.mint,
          solAmount: solAmount,
          isTokenBuy: true,
          isTokenSell: false,
        };
      }
    }

    // 查找减少的代币（卖出）
    for (const preToken of targetPreTokens) {
      const postToken = targetPostTokens.find(
        (t: any) => t.mint === preToken.mint
      );

      const preAmount = parseFloat(preToken.uiTokenAmount.uiAmountString || '0') || 0;
      const postAmount = postToken ? (parseFloat(postToken.uiTokenAmount.uiAmountString || '0') || 0) : 0;
      const tokenChange = preAmount - postAmount;

      if (tokenChange > 0 && solChange > 0) {
        // 卖出代币：代币减少，SOL增加
        return {
          type: 'sell',
          inputMint: preToken.mint,
          outputMint: 'So11111111111111111111111111111111111111112', // SOL
          inputAmount: tokenChange,
          outputAmount: solAmount,
          dex: dex,
          tokenMint: preToken.mint,
          solAmount: solAmount,
          isTokenBuy: false,
          isTokenSell: true,
        };
      }
    }

    return null;
  }
}

