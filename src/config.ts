import * as fs from 'fs';
import * as path from 'path';
import { validateConfig, loadPrivateKeyFromEnv, checkConfigHealth } from './configValidator';
import { logger } from './logger';

export interface BotConfig {
  // Solana RPC节点
  rpcUrl: string;

  // 你的钱包私钥（Base58格式）
  privateKey: string;

  // 要跟单的目标地址列表
  targetAddresses: string[];

  // 金额倍数（例如：0.5表示跟单金额是原交易的50%）
  amountMultiplier: number;

  // 最小跟单金额（SOL）
  minAmount: number;

  // 最大跟单金额（SOL）
  maxAmount: number;

  // 是否启用自动跟单
  enabled: boolean;

  // 延迟时间（毫秒）- 在复制交易前等待的时间
  delayMs: number;

  // 交易滑点设置（百分比，例如：1表示1%）
  slippage: number;

  // 动态滑点配置（可选）
  dynamicSlippage?: {
    // 最小滑点（%）
    min: number;
    // 最大滑点（%）
    max: number;
    // 是否启用动态滑点
    enabled: boolean;
    // 滑点策略: 'amount-based' | 'market-based' | 'auto'
    strategy: 'amount-based' | 'market-based' | 'auto';
  };

  // 交易手续费（lamports，例如：5000）
  transactionFee: number;

  // 止盈比例（例如：1.05表示5%利润时止盈）
  takeProfit: number;

  // 止损比例（例如：0.95表示5%亏损时止损）
  stopLoss: number;

  // 是否启用止盈止损
  enableStopLoss: boolean;

  // 是否启用止盈
  enableTakeProfit: boolean;

  // 是否只跟单买入交易
  onlyBuy: boolean;

  // 是否只跟单卖出交易
  onlySell: boolean;

  // 交易方式选择: 'jupiter' | 'pumpswap' | 'auto'
  // - jupiter: 使用Jupiter聚合器
  // - pumpswap: 直接使用PumpSwap（更快，适合pump.fun代币）
  // - auto: 自动检测（pump代币用PumpSwap，其他用Jupiter）
  tradingMode: 'jupiter' | 'pumpswap' | 'auto';

  // 优先级费用配置（用于提高交易速度）
  priorityFee?: {
    // 基础优先级费用（micro lamports）
    base: number;
    // 最大优先级费用（micro lamports）
    max: number;
    // 根据网络拥堵动态调整
    dynamic: boolean;
  };

  // 预构建交易（缓存交易模板，加快执行速度）
  prebuildTransactions: boolean;

  // 网络配置（可选）
  network?: {
    // HTTP/HTTPS代理地址，格式: http://proxy-host:port
    proxy?: string;
    // 请求超时时间（毫秒）
    timeout?: number;
    // 最大重试次数
    maxRetries?: number;
    // 重试延迟（毫秒）
    retryDelay?: number;
  };

  // MEV防护配置（可选）
  mevProtection?: {
    enabled: boolean;
    maxPriorityFee: number;
    useJito: boolean;
  };

  // 重试配置（可选）
  retry?: {
    enabled: boolean;
    maxBuyRetries: number;
    maxSellRetries: number;
    backoffStrategy: 'exponential' | 'linear' | 'fixed';
    maxBackoffMs: number;
    increaseSlippageOnRetry: boolean;
  };
}

const CONFIG_FILE = path.join(__dirname, '../config.json');

export function loadConfig(): BotConfig {
  let config: BotConfig;

  if (fs.existsSync(CONFIG_FILE)) {
    const configData = fs.readFileSync(CONFIG_FILE, 'utf-8');
    config = JSON.parse(configData);

    // ✅ 添加配置验证
    try {
      validateConfig(config);
      // 验证通过，继续使用原始config
    } catch (error) {
      logger.error('配置验证失败，使用默认配置');
      throw error;
    }

    // ✅ 检查配置健康状态
    checkConfigHealth(config as any);
  } else {
    // 默认配置
    config = {
      rpcUrl: 'https://api.mainnet-beta.solana.com',
      privateKey: '',
      targetAddresses: ['FdHEV7sRsHJch6LmnEBtzLtU28zK3Dogb9tbhXLNyyGT'],
      amountMultiplier: 1.0,
      minAmount: 0.01,
      maxAmount: 10.0,
      enabled: true,
      delayMs: 100,
      slippage: 1.0,
      transactionFee: 5000,
      takeProfit: 1.5,
      stopLoss: 0.7,
      enableStopLoss: true,
      enableTakeProfit: true,
      onlyBuy: false,
      onlySell: false,
      tradingMode: 'auto' as const,
      priorityFee: {
        base: 10000, // 0.00001 SOL
        max: 1000000, // 0.001 SOL
        dynamic: true,
      },
      prebuildTransactions: true,
    };

    // 保存默认配置
    saveConfig(config);
  }

  // ✅ 优先从环境变量加载私钥
  const envPrivateKey = loadPrivateKeyFromEnv();
  if (envPrivateKey) {
    config.privateKey = envPrivateKey;
  }

  return config;
}

export function saveConfig(config: BotConfig): void {
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2), 'utf-8');
}

