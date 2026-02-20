/**
 * 配置验证模块
 * 使用 Zod 进行严格的配置验证
 */

import { z } from 'zod';

// 创建logger导入
const logger = {
  info: (msg: string) => console.log(`[INFO] ${msg}`),
  error: (msg: string) => console.error(`[ERROR] ${msg}`),
  warn: (msg: string) => console.warn(`[WARN] ${msg}`),
};

/**
 * Solana 地址验证
 */
const solanaAddress = z.string().refine(
  (val) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(val),
  { message: 'Invalid Solana address format' }
);

/**
 * 基础配置 Schema
 */
const BotConfigSchema = z.object({
  // RPC 配置
  rpcUrl: z.string().url({ message: 'Invalid RPC URL' }),

  // 私钥（通过环境变量提供，这里可以是空字符串）
  privateKey: z.string().min(1, 'Private key is required').optional(),

  // 目标地址列表
  targetAddresses: z.array(solanaAddress).min(1, 'At least one target address required'),

  // 交易配置
  amountMultiplier: z.number().min(0.01, 'Amount multiplier too small').max(100, 'Amount multiplier too large').optional(), // 改为可选（不推荐使用）
  minAmount: z.number().min(0.001, 'Min amount too small').max(100, 'Min amount too large').optional(), // 固定跟单金额
  maxAmount: z.number().min(0.001, 'Max amount too small').max(100, 'Max amount too large').optional(), // 固定跟单金额
  slippage: z.number().min(0.1, 'Slippage too small').max(50, 'Slippage too large').default(3),
  maxSlippage: z.number().min(0.1, 'Max slippage too small').max(100, 'Max slippage too large').default(30),

  // 动态滑点配置
  dynamicSlippage: z.object({
    enabled: z.boolean().default(true),
    min: z.number().min(0.1).max(50).default(1.0),
    max: z.number().min(0.1).max(100).default(30.0),
    smallAmountThreshold: z.number().min(0.001).max(1).default(0.01),
    largeAmountThreshold: z.number().min(0.01).max(100).default(1.0),
  }).optional(),

  // 重试配置
  retry: z.object({
    enabled: z.boolean().default(true),
    maxBuyRetries: z.number().min(1).max(10).default(3),
    maxSellRetries: z.number().min(1).max(10).default(5),
    initialDelayMs: z.number().min(100).max(10000).default(1000),
    maxDelayMs: z.number().min(1000).max(60000).default(10000),
  }).optional(),

  // 止盈止损配置
  stopLoss: z.object({
    enabled: z.boolean().default(false),
    stopLossPercentage: z.number().min(1).max(100).default(50),
    takeProfitPercentage: z.number().min(1).max(1000).default(200),
    checkIntervalSeconds: z.number().min(10).max(300).default(30),
  }).optional(),
});

export type BotConfigSchema = z.infer<typeof BotConfigSchema>;

/**
 * 验证配置
 * @param config - 待验证的配置对象
 * @returns 验证后的配置
 * @throws 如果验证失败，抛出错误
 */
export function validateConfig(config: unknown): BotConfigSchema {
  try {
    const validated = BotConfigSchema.parse(config);
    logger.info('✅ 配置验证通过');
    return validated;
  } catch (error) {
    if (error instanceof z.ZodError) {
      const errorDetails = error.issues.map((e: any) => {
        const path = e.path.join('.');
        return `  - ${path}: ${e.message}`;
      }).join('\n');

      logger.error('❌ 配置验证失败:\n' + errorDetails);
      throw new Error(`Invalid configuration:\n${errorDetails}`);
    }
    throw error;
  }
}

/**
 * 从环境变量加载并验证私钥
 */
export function loadPrivateKeyFromEnv(): string {
  const privateKey = process.env.PRIVATE_KEY;

  if (!privateKey) {
    logger.warn('⚠️  PRIVATE_KEY 环境变量未设置，将使用 config.json');
    logger.warn('⚠️  建议使用环境变量存储私钥以提高安全性');
    return '';
  }

  // 验证私钥格式
  try {
    if (privateKey.length < 32) {
      throw new Error('Private key too short');
    }
    logger.info('✅ 从环境变量加载私钥');
    return privateKey;
  } catch (error) {
    logger.error('❌ 无效的私钥格式');
    throw error;
  }
}

/**
 * 检查配置的健康状态
 */
export function checkConfigHealth(config: BotConfigSchema): void {
  const warnings: string[] = [];

  // 检查目标地址数量
  if (config.targetAddresses.length > 10) {
    warnings.push(`监控地址过多 (${config.targetAddresses.length}个)，可能影响性能`);
  }

  // 检查滑点设置
  if (config.slippage > 10) {
    warnings.push(`默认滑点较高 (${config.slippage}%)，可能增加交易成本`);
  }

  // 检查金额倍数
  if (config.amountMultiplier && config.amountMultiplier > 10) {
    warnings.push(`金额倍数较大 (${config.amountMultiplier}x)，请确认这是预期的`);
  }

  // 检查固定金额设置
  if (config.minAmount && config.maxAmount && config.minAmount === config.maxAmount) {
    logger.info(`✅ 使用固定跟单金额: ${config.minAmount} SOL`);
  } else if (config.minAmount || config.maxAmount) {
    warnings.push(`minAmount和maxAmount不一致，将使用minAmount作为跟单金额`);
  }

  if (warnings.length > 0) {
    logger.warn('⚠️  配置健康检查警告:');
    warnings.forEach(w => logger.warn(`  - ${w}`));
  } else {
    logger.info('✅ 配置健康检查通过');
  }
}
