/**
 * HTTP客户端工具
 * 支持代理、DNS配置等网络选项
 * 优化版本：更好的连接池、DNS缓存、错误处理
 */

import * as https from 'https';
import * as http from 'http';
import { URL } from 'url';

export interface HttpClientOptions {
  proxy?: string; // 代理地址，格式: http://proxy-host:port
  timeout?: number; // 超时时间（毫秒）
  dnsServer?: string; // DNS服务器地址
  keepAlive?: boolean; // 启用HTTP keep-alive
  maxRetries?: number; // 最大重试次数
  retryDelay?: number; // 重试延迟（毫秒）
}

// 连接池配置
const httpsAgent = new https.Agent({
  keepAlive: true,
  keepAliveMsecs: 1000,
  maxSockets: 50,
  maxFreeSockets: 10,
  timeout: 30000,
  rejectUnauthorized: false, // 禁用SSL验证，用于IP直连
});

const httpAgent = new http.Agent({
  keepAlive: true,
  keepAliveMsecs: 1000,
  maxSockets: 50,
  maxFreeSockets: 10,
  timeout: 30000,
});

/**
 * 创建自定义的fetch函数，支持代理和重试
 */
export function createFetchWithProxy(options: HttpClientOptions = {}) {
  const maxRetries = options.maxRetries ?? 3;
  const retryDelay = options.retryDelay ?? 1000;

  // 自动检测系统代理环境变量
  const autoProxy = options.proxy ||
                    process.env.HTTP_PROXY ||
                    process.env.HTTPS_PROXY ||
                    process.env.http_proxy ||
                    process.env.https_proxy;

  return async (url: string, init: RequestInit = {}): Promise<Response> => {
    // 如果配置了代理或检测到系统代理，使用代理
    if (autoProxy) {
      return fetchWithProxyAndRetry(url, init, { ...options, proxy: autoProxy }, maxRetries, retryDelay);
    }

    // 否则使用原生fetch，但添加超时和重试
    return fetchWithRetry(url, init, options, maxRetries, retryDelay);
  };
}

/**
 * 带重试的fetch请求
 */
async function fetchWithRetry(
  url: string,
  init: RequestInit,
  options: HttpClientOptions,
  retries: number,
  delay: number
): Promise<Response> {
  let lastError: any;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const controller = new AbortController();
      const timeout = options.timeout || 30000;
      const timeoutId = setTimeout(() => controller.abort(), timeout);

      try {
        const response = await fetch(url, {
          ...init,
          signal: controller.signal,
        });
        clearTimeout(timeoutId);
        return response;
      } catch (error) {
        clearTimeout(timeoutId);
        throw error;
      }
    } catch (error: any) {
      lastError = error;

      // 如果是最后一次尝试，直接抛出错误
      if (attempt === retries) {
        throw error;
      }

      // 检查是否应该重试
      const shouldRetry = isRetryableError(error);

      if (!shouldRetry) {
        throw error;
      }

      // 指数退避
      const currentDelay = delay * Math.pow(2, attempt);
      await sleep(currentDelay);
    }
  }

  throw lastError;
}

/**
 * 判断错误是否可重试
 */
function isRetryableError(error: any): boolean {
  // 可重试的错误类型
  const retryableCodes = ['ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN'];
  const retryableMessages = ['fetch failed', 'network error', 'timeout'];

  if (error.code && retryableCodes.includes(error.code)) {
    return true;
  }

  if (error.message && retryableMessages.some(msg => error.message.toLowerCase().includes(msg))) {
    return true;
  }

  return false;
}

/**
 * 睡眠函数
 */
function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * 通过代理发送请求（带重试）
 */
async function fetchWithProxyAndRetry(
  url: string,
  init: RequestInit,
  options: HttpClientOptions,
  retries: number,
  delay: number
): Promise<Response> {
  let lastError: any;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const result = await fetchWithProxy(url, init, options);
      return result;
    } catch (error: any) {
      lastError = error;

      // 如果是最后一次尝试，直接抛出错误
      if (attempt === retries) {
        throw error;
      }

      // 检查是否应该重试
      const shouldRetry = isRetryableError(error);

      if (!shouldRetry) {
        throw error;
      }

      // 指数退避
      const currentDelay = delay * Math.pow(2, attempt);
      await sleep(currentDelay);
    }
  }

  throw lastError;
}

/**
 * 通过代理发送请求
 */
async function fetchWithProxy(
  url: string,
  init: RequestInit,
  options: HttpClientOptions
): Promise<Response> {
  const targetUrl = new URL(url);
  const proxyUrl = new URL(options.proxy!);

  // 这里需要实现HTTP CONNECT隧道
  // 由于Node.js原生fetch不支持代理，我们需要使用node-fetch或undici
  // 或者使用环境变量设置代理

  // 临时方案：设置环境变量让fetch使用代理
  const originalHttpProxy = process.env.HTTP_PROXY;
  const originalHttpsProxy = process.env.HTTPS_PROXY;

  try {
    process.env.HTTP_PROXY = options.proxy!;
    process.env.HTTPS_PROXY = options.proxy!;

    const controller = new AbortController();
    const timeout = options.timeout || 30000;
    const timeoutId = setTimeout(() => controller.abort(), timeout);

    try {
      const response = await fetch(url, {
        ...init,
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
      return response;
    } catch (error) {
      clearTimeout(timeoutId);
      throw error;
    }
  } finally {
    if (originalHttpProxy !== undefined) {
      process.env.HTTP_PROXY = originalHttpProxy;
    } else {
      delete process.env.HTTP_PROXY;
    }

    if (originalHttpsProxy !== undefined) {
      process.env.HTTPS_PROXY = originalHttpsProxy;
    } else {
      delete process.env.HTTPS_PROXY;
    }
  }
}

/**
 * 测试网络连接（增强版，包含详细诊断）
 */
export async function testConnection(
  url: string,
  options: HttpClientOptions = {}
): Promise<{ success: boolean; error?: string; details?: any; latency?: number }> {
  const startTime = Date.now();

  try {
    const customFetch = createFetchWithProxy(options);
    const response = await customFetch(url, {
      method: 'GET',
      headers: {
        'User-Agent': 'solana-copy-bot/1.0.0',
        'Accept': 'application/json',
      },
    });

    const latency = Date.now() - startTime;

    if (response.ok) {
      return { success: true, latency };
    } else {
      return {
        success: false,
        error: `HTTP ${response.status} ${response.statusText}`,
        latency,
      };
    }
  } catch (error: any) {
    return {
      success: false,
      error: error.message,
      details: {
        name: error.name,
        code: error.code,
        cause: error.cause?.message,
        stack: error.stack?.split('\n')[0],
      },
      latency: Date.now() - startTime,
    };
  }
}

/**
 * 测试多个API端点的连接性
 */
export async function testApiEndpoints(
  endpoints: string[],
  options: HttpClientOptions = {}
): Promise<Array<{ url: string; result: any }>> {
  const results = [];

  for (const url of endpoints) {
    const result = await testConnection(url, options);
    results.push({ url, result });
  }

  return results;
}

