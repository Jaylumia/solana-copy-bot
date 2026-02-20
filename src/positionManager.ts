import { logger } from './logger';

export interface Position {
  tokenMint: string;
  tokenSymbol?: string;
  buyPrice: number; // 买入价格（SOL）
  amount: number; // 持仓数量
  buyTimestamp: number;
  buySignature: string;
  originalBuyAmount: number; // 原始买入金额（SOL）
}

export class PositionManager {
  private positions: Map<string, Position> = new Map(); // tokenMint -> Position

  /**
   * 添加持仓
   */
  addPosition(position: Position): void {
    this.positions.set(position.tokenMint, position);
    logger.info(
      `添加持仓: ${position.tokenSymbol || position.tokenMint}, ` +
      `数量: ${position.amount}, 买入价: ${position.buyPrice.toFixed(6)} SOL`
    );
  }

  /**
   * 移除持仓（卖出）
   */
  removePosition(tokenMint: string, sellSignature: string): Position | null {
    const position = this.positions.get(tokenMint);
    if (position) {
      this.positions.delete(tokenMint);
      logger.info(
        `移除持仓: ${position.tokenSymbol || tokenMint}, ` +
        `卖出签名: ${sellSignature}`
      );
      return position;
    }
    return null;
  }

  /**
   * 获取持仓
   */
  getPosition(tokenMint: string): Position | null {
    return this.positions.get(tokenMint) || null;
  }

  /**
   * 获取所有持仓
   */
  getAllPositions(): Position[] {
    return Array.from(this.positions.values());
  }

  /**
   * 检查是否需要止盈
   */
  shouldTakeProfit(tokenMint: string, currentPrice: number, takeProfitRatio: number): boolean {
    const position = this.getPosition(tokenMint);
    if (!position) return false;

    const profitRatio = currentPrice / position.buyPrice;
    return profitRatio >= takeProfitRatio;
  }

  /**
   * 检查是否需要止损
   */
  shouldStopLoss(tokenMint: string, currentPrice: number, stopLossRatio: number): boolean {
    const position = this.getPosition(tokenMint);
    if (!position) return false;

    const lossRatio = currentPrice / position.buyPrice;
    return lossRatio <= stopLossRatio;
  }

  /**
   * 计算持仓盈亏
   */
  calculatePnL(tokenMint: string, currentPrice: number): { profit: number; profitPercent: number } | null {
    const position = this.getPosition(tokenMint);
    if (!position) return null;

    const profit = (currentPrice - position.buyPrice) * position.amount;
    const profitPercent = ((currentPrice - position.buyPrice) / position.buyPrice) * 100;

    return { profit, profitPercent };
  }

  /**
   * 检查是否有持仓
   */
  hasPosition(tokenMint: string): boolean {
    return this.positions.has(tokenMint);
  }

  /**
   * 清空所有持仓
   */
  clearAll(): void {
    this.positions.clear();
    logger.info('已清空所有持仓');
  }
}

