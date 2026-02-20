/**
 * 统一错误处理模块
 * 提供自定义错误类和错误边界
 */

// 创建logger（避免循环依赖）
const logger = {
  info: (msg: string) => console.log(`[INFO] ${msg}`),
  warn: (msg: string) => console.warn(`[WARN] ${msg}`),
  error: (msg: string) => console.error(`[ERROR] ${msg}`),
  debug: (msg: string) => console.debug ? console.debug(msg) : console.log(`[DEBUG] ${msg}`),
};

/**
 * 错误代码枚举
 */
export enum ErrorCode {
  // 配置错误
  INVALID_CONFIG = 'INVALID_CONFIG',
  MISSING_PRIVATE_KEY = 'MISSING_PRIVATE_KEY',
  INVALID_PRIVATE_KEY = 'INVALID_PRIVATE_KEY',

  // 网络错误
  NETWORK_ERROR = 'NETWORK_ERROR',
  RPC_TIMEOUT = 'RPC_TIMEOUT',
  CONNECTION_FAILED = 'CONNECTION_FAILED',

  // 交易错误
  INSUFFICIENT_BALANCE = 'INSUFFICIENT_BALANCE',
  SLIPPAGE_EXCEEDED = 'SLIPPAGE_EXCEEDED',
  TRANSACTION_FAILED = 'TRANSACTION_FAILED',
  TRANSACTION_TIMEOUT = 'TRANSACTION_TIMEOUT',
  CONFIRMATION_FAILED = 'CONFIRMATION_FAILED',

  // 代币错误
  TOKEN_NOT_FOUND = 'TOKEN_NOT_FOUND',
  INVALID_TOKEN_MINT = 'INVALID_TOKEN_MINT',
  TOKEN_ACCOUNT_NOT_FOUND = 'TOKEN_ACCOUNT_NOT_FOUND',

  // DEX 错误
  JUPITER_ERROR = 'JUPITER_ERROR',
  PUMP_FUN_ERROR = 'PUMP_FUN_ERROR',
  DEX_NOT_SUPPORTED = 'DEX_NOT_SUPPORTED',

  // 未知错误
  UNKNOWN_ERROR = 'UNKNOWN_ERROR',
}

/**
 * 自定义交易错误类
 */
export class TradingError extends Error {
  constructor(
    message: string,
    public code: ErrorCode,
    public recoverable: boolean = true,
    public originalError?: Error,
    public context?: Record<string, any>
  ) {
    super(message);
    this.name = 'TradingError';

    // 保留原始错误堆栈
    if (originalError) {
      this.stack = originalError.stack;
    }
  }

  /**
   * 转换为可读的错误消息
   */
  toReadableMessage(): string {
    let msg = `[${this.code}] ${this.message}`;

    if (this.recoverable) {
      msg += ' (可恢复)';
    } else {
      msg += ' (不可恢复)';
    }

    if (this.context) {
      const contextStr = Object.entries(this.context)
        .map(([key, value]) => `${key}=${JSON.stringify(value)}`)
        .join(', ');
      msg += `\n上下文: ${contextStr}`;
    }

    return msg;
  }

  /**
   * 记录错误日志
   */
  log(): void {
    if (this.recoverable) {
      logger.warn(this.toReadableMessage());
    } else {
      logger.error(this.toReadableMessage());
    }

    if (this.originalError) {
      logger.debug(`原始错误: ${this.originalError.message}`);
      if (this.originalError.stack) {
        logger.debug(this.originalError.stack);
      }
    }
  }
}

/**
 * 配置错误
 */
export class ConfigError extends TradingError {
  constructor(message: string, context?: Record<string, any>) {
    super(message, ErrorCode.INVALID_CONFIG, false, undefined, context);
    this.name = 'ConfigError';
  }
}

/**
 * 网络错误
 */
export class NetworkError extends TradingError {
  constructor(message: string, originalError?: Error, context?: Record<string, any>) {
    super(message, ErrorCode.NETWORK_ERROR, true, originalError, context);
    this.name = 'NetworkError';
  }
}

/**
 * 交易错误
 */
export class TransactionError extends TradingError {
  constructor(
    message: string,
    code: ErrorCode = ErrorCode.TRANSACTION_FAILED,
    recoverable: boolean = true,
    originalError?: Error,
    context?: Record<string, any>
  ) {
    super(message, code, recoverable, originalError, context);
    this.name = 'TransactionError';
  }
}

/**
 * 错误边界处理器
 * 捕获并统一处理所有错误
 */
export class ErrorBoundary {
  private static errorCounts = new Map<ErrorCode, number>();

  /**
   * 处理错误
   */
  static handle(error: unknown, context?: string): TradingError {
    // 如果已经是 TradingError，直接返回
    if (error instanceof TradingError) {
      this.recordError(error.code);
      error.log();
      return error;
    }

    // 如果是标准 Error
    if (error instanceof Error) {
      const tradingError = new TradingError(
        error.message,
        ErrorCode.UNKNOWN_ERROR,
        true,
        error,
        { context }
      );
      this.recordError(ErrorCode.UNKNOWN_ERROR);
      tradingError.log();
      return tradingError;
    }

    // 如果是字符串或其他类型
    const tradingError = new TradingError(
      String(error),
      ErrorCode.UNKNOWN_ERROR,
      true,
      undefined,
      { context }
    );
    this.recordError(ErrorCode.UNKNOWN_ERROR);
    tradingError.log();
    return tradingError;
  }

  /**
   * 包装异步函数，自动处理错误
   */
  static async wrap<T>(
    fn: () => Promise<T>,
    context?: string
  ): Promise<T> {
    try {
      return await fn();
    } catch (error) {
      throw this.handle(error, context);
    }
  }

  /**
   * 记录错误统计
   */
  private static recordError(code: ErrorCode): void {
    const count = this.errorCounts.get(code) || 0;
    this.errorCounts.set(code, count + 1);

    // 每记录10个错误，输出一次统计
    if ((count + 1) % 10 === 0) {
      logger.warn('⚠️  错误统计:');
      for (const [errorCode, count] of this.errorCounts) {
        logger.warn(`  ${errorCode}: ${count} 次`);
      }
    }
  }

  /**
   * 获取错误统计
   */
  static getErrorStats(): Map<ErrorCode, number> {
    return new Map(this.errorCounts);
  }

  /**
   * 清除错误统计
   */
  static clearErrorStats(): void {
    this.errorCounts.clear();
    logger.info('✅ 错误统计已清除');
  }
}

/**
 * 辅助函数：快速创建常见错误
 */
export const Errors = {
  insufficientBalance(required: number, available: number): TradingError {
    return new TradingError(
      `余额不足: 需要 ${required} SOL，当前 ${available} SOL`,
      ErrorCode.INSUFFICIENT_BALANCE,
      false,
      undefined,
      { required, available }
    );
  },

  transactionFailed(signature: string, reason: string): TransactionError {
    return new TransactionError(
      `交易失败: ${signature} - ${reason}`,
      ErrorCode.TRANSACTION_FAILED,
      true,
      undefined,
      { signature, reason }
    );
  },

  networkError(operation: string, originalError?: Error): NetworkError {
    return new NetworkError(
      `网络错误: ${operation} 失败`,
      originalError,
      { operation }
    );
  },

  slippageExceeded(expected: number, actual: number): TradingError {
    return new TradingError(
      `滑点过大: 预期 ${expected}%，实际 ${actual}%`,
      ErrorCode.SLIPPAGE_EXCEEDED,
      true,
      undefined,
      { expected, actual }
    );
  },

  invalidTokenMint(mint: string): TradingError {
    return new TradingError(
      `无效的代币地址: ${mint}`,
      ErrorCode.INVALID_TOKEN_MINT,
      false,
      undefined,
      { mint }
    );
  },
};
