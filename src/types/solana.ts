/**
 * Solana 相关类型定义
 * 减少代码中 `any` 的使用
 */

import { TransactionInstruction } from '@solana/web3.js';

/**
 * Token 余额信息
 */
export interface TokenBalance {
  mint: string;
  owner: string;
  uiTokenAmount: {
    amount: string;
    decimals: number;
    uiAmount: number;
    uiAmountString: string;
  };
  accountIndex?: number;
}

/**
 * Token 账户信息
 */
export interface TokenAccountInfo {
  mint: string;
  owner: string;
  amount: string;
  decimals: number;
  uiAmount: number;
  uiAmountString: string;
}

/**
 * 交易元数据
 */
export interface TransactionMeta {
  err: any;
  fee: number;
  preBalances: number[];
  postBalances: number[];
  preTokenBalances: TokenBalance[];
  postTokenBalances: TokenBalance[];
  innerInstructions?: InnerInstruction[];
  logMessages?: string[];
}

/**
 * 内部指令
 */
export interface InnerInstruction {
  index: number;
  instructions: (TransactionInstruction | ParsedInstruction | PartiallyDecodedInstruction)[];
}

/**
 * 已解析的指令
 */
export interface ParsedInstruction {
  program: string;
  programId: string;
  parsed: {
    type: string;
    info: any;
  };
}

/**
 * 部分解码的指令
 */
export interface PartiallyDecodedInstruction {
  programId: string;
  data: Buffer;
  accounts: string[];
}

/**
 * DEX 枚举
 */
export type DEX = 'jupiter' | 'raydium' | 'orca' | 'serum' | 'pumpfun' | 'unknown';

/**
 * 交易类型
 */
export type TransactionType = 'buy' | 'sell';

/**
 * 交换信息
 */
export interface SwapInfo {
  type: TransactionType;
  inputMint: string;
  outputMint: string;
  inputAmount: number;
  outputAmount: number;
  dex: DEX;
  tokenMint: string;
  solAmount: number;
  isTokenBuy: boolean;
  isTokenSell: boolean;
}

/**
 * 持仓信息
 */
export interface Position {
  tokenMint: string;
  tokenSymbol?: string;
  buyPrice: number;
  amount: number;
  buyTimestamp: number;
  buySignature: string;
  originalBuyAmount: number;
}

/**
 * 交易统计
 */
export interface TradingStats {
  totalTransactions: number;
  successfulTransactions: number;
  failedTransactions: number;
  totalVolume: number;
  totalFees: number;
}

/**
 * DEX 配置
 */
export interface DEXConfig {
  name: DEX;
  priority: number;
  enabled: boolean;
  minAmount: number;
  maxAmount: number;
}

/**
 * 滑点配置
 */
export interface SlippageConfig {
  enabled: boolean;
  min: number;
  max: number;
  strategy: 'fixed' | 'amount-based' | 'market-based' | 'auto';
}

/**
 * RPC 配置
 */
export interface RPCConfig {
  url: string;
  commitment: string;
  timeout: number;
  maxRetries: number;
}

/**
 * 网络配置
 */
export interface NetworkConfig {
  proxy?: string;
  timeout?: number;
  maxRetries?: number;
  retryDelay?: number;
}

/**
 * 优先费配置
 */
export interface PriorityFeeConfig {
  base: number;
  max: number;
  dynamic: boolean;
}
