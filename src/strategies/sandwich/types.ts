/**
 * 夹子攻击策略类型定义
 */

import { PublicKey, Transaction } from '@solana/web3.js';

/**
 * 目标交易信息
 */
export interface TargetTransaction {
  signature: string;
  rawTransaction: Transaction;
  tokenIn: PublicKey;
  tokenOut: PublicKey;
  amountIn: bigint;
  amountOut: bigint; // 预期输出（预估）
  dex: string;
  timestamp: number;
  priorityFee: number;
  slippage: number;
}

/**
 * 夹子攻击机会
 */
export interface SandwichOpportunity {
  targetTx: TargetTransaction;
  expectedProfit: bigint; // 预期利润（lamports）
  profitMargin: number; // 利润率（百分比）
  riskScore: number; // 风险评分 0-100
  estimatedGasCost: bigint; // 预估 gas 成本
  frontRunAmount: bigint; // 前跑交易金额
  backRunAmount: bigint; // 后跑交易金额
  minProfitThreshold: bigint; // 最小利润阈值
  confidence: number; // 机会置信度 0-1
}

/**
 * 夹子攻击执行结果
 */
export interface SandwichResult {
  success: boolean;
  frontRunTxSignature?: string;
  victimTxSignature?: string;
  backRunTxSignature?: string;
  bundleSignature?: string;
  actualProfit?: bigint;
  error?: string;
}

/**
 * 夹子攻击配置
 */
export interface SandwichConfig {
  minProfitLamports: number; // 最小利润（lamports）
  maxRiskScore: number; // 最大风险评分
  minVictimAmount: number; // 最小受害者金额（SOL）
  maxVictimAmount: number; // 最大受害者金额（SOL）
  frontRunSlippage: number; // 前跑滑点（%）
  backRunSlippage: number; // 后跑滑点（%）
  maxGasPrice: number; // 最大 gas 价格
  confidenceThreshold: number; // 置信度阈值
  enabledDexes: string[]; // 启用的 DEX
}

/**
 * 价格影响估算
 */
export interface PriceImpact {
  prePrice: number;
  postPrice: number;
  impactPercent: number;
  liquidity: bigint;
}

/**
 * 模拟结果
 */
export interface SimulationResult {
  success: boolean;
  profit: bigint;
  gasUsed: number;
  executionTime: number;
  error?: string;
}
