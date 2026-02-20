/**
 * Jupiter API 相关类型定义
 */

/**
 * Jupiter 报价响应
 */
export interface JupiterQuoteResponse {
  outAmount: string;
  inAmount: string;
  routePlan: RouteStep[];
  priceImpactPct?: number;
  context?: {
    slot?: number;
    timeTaken?: number;
  };
}

/**
 * 路由步骤
 */
export interface RouteStep {
  swapInfo: SwapInfo;
  percent: number;
}

/**
 * 交换信息
 */
export interface SwapInfo {
  ammKey: string;
  label: string;
  inputMint: string;
  outputMint: string;
  inAmount: string;
  outAmount: string;
  feeAmount: string;
  feeMint: string;
  lpFee?: {
    amount: string;
    mint: string;
  };
}

/**
 * Jupiter 交换请求
 */
export interface JupiterSwapRequest {
  quoteResponse: JupiterQuoteResponse;
  userPublicKey: string;
  wrapAndUnwrapSol?: boolean;
  dynamicComputeUnitLimit?: boolean;
  prioritizationFeeLamports?: number;
  computeUnitLimit?: number;
  computeUnitPrice?: number;
}

/**
 * Jupiter 交换响应
 */
export interface JupiterSwapResponse {
  swapTransaction: string; // base64 encoded transaction
  lastValidBlockHeight: number;
  prioritizationFee?: JupiterPrioritizationFee;
  context?: {
    slot?: number;
    timeTaken?: number;
  };
}

/**
 * Jupiter 优先费
 */
export interface JupiterPrioritizationFee {
  priorityFee: number;
  estimate?: number;
}

/**
 * Jupiter API 错误响应
 */
export interface JupiterErrorResponse {
  error: string;
  code?: string;
  details?: any;
}

/**
 * Jupiter 代币信息
 */
export interface JupiterTokenInfo {
  address: string;
  chainId: number;
  decimals: number;
  name?: string;
  symbol?: string;
  logoURI?: string;
  tags?: string[];
}

/**
 * 严格类型定义，替换 `any`
 */
export type StrictJupiterQuote = Omit<JupiterQuoteResponse, 'context' | 'priceImpactPct'>;

export type StrictJupiterSwap = Omit<JupiterSwapResponse, 'context' | 'prioritizationFee'>;
