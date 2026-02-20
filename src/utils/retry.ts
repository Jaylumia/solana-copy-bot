/**
 * Retry utility with exponential backoff
 * Prevents RPC failures from causing immediate errors
 */

export interface RetryOptions {
  maxRetries: number;
  initialDelayMs: number;
  maxDelayMs: number;
  backoffMultiplier: number;
}

const DEFAULT_RETRY_OPTIONS: RetryOptions = {
  maxRetries: 3,
  initialDelayMs: 1000,
  maxDelayMs: 10000,
  backoffMultiplier: 2,
};

/**
 * Sleep for a specified number of milliseconds
 */
function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Retry a function with exponential backoff
 * @param fn - The async function to retry
 * @param options - Retry configuration options
 * @returns The result of the successful function call
 * @throws The last error if all retries fail
 */
export async function retryWithBackoff<T>(
  fn: () => Promise<T>,
  options: Partial<RetryOptions> = {}
): Promise<T> {
  const config: RetryOptions = { ...DEFAULT_RETRY_OPTIONS, ...options };
  let lastError: Error;
  let delay = config.initialDelayMs;

  for (let attempt = 0; attempt <= config.maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error as Error;

      // If this is the last attempt, don't wait
      if (attempt === config.maxRetries) {
        break;
      }

      // Log retry attempt
      const delaySeconds = (delay / 1000).toFixed(1);
      console.warn(`操作失败，${delaySeconds}秒后重试 (${attempt + 1}/${config.maxRetries}): ${lastError.message}`);

      // Wait before retrying
      await sleep(delay);

      // Calculate next delay with exponential backoff
      delay = Math.min(delay * config.backoffMultiplier, config.maxDelayMs);
    }
  }

  throw lastError!;
}

/**
 * Check if an error is retryable
 * Network errors and timeouts are retryable
 */
export function isRetryableError(error: any): boolean {
  if (!error) return false;

  // Retry on network errors
  if (error.code === 'ETIMEDOUT' ||
      error.code === 'ECONNRESET' ||
      error.code === 'ECONNREFUSED' ||
      error.code === 'ENOTFOUND') {
    return true;
  }

  // Retry on timeout errors
  if (error.message?.includes('timeout') || error.message?.includes('timed out')) {
    return true;
  }

  // Retry on specific RPC errors
  if (error.message?.includes('503') ||
      error.message?.includes('502') ||
      error.message?.includes('504') ||
      error.message?.includes('429')) {
    return true;
  }

  return false;
}

/**
 * Retry a function only on retryable errors
 */
export async function retryIfRetryable<T>(
  fn: () => Promise<T>,
  options: Partial<RetryOptions> = {}
): Promise<T> {
  const config: RetryOptions = { ...DEFAULT_RETRY_OPTIONS, ...options };
  let lastError: Error;
  let delay = config.initialDelayMs;

  for (let attempt = 0; attempt <= config.maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error as Error;

      // If this is the last attempt or error is not retryable
      if (attempt === config.maxRetries || !isRetryableError(error)) {
        break;
      }

      // Log retry attempt
      const delaySeconds = (delay / 1000).toFixed(1);
      console.warn(`网络错误，${delaySeconds}秒后重试 (${attempt + 1}/${config.maxRetries}): ${lastError.message}`);

      // Wait before retrying
      await sleep(delay);

      // Calculate next delay with exponential backoff
      delay = Math.min(delay * config.backoffMultiplier, config.maxDelayMs);
    }
  }

  throw lastError!;
}
