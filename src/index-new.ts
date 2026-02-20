import { Connection } from '@solana/web3.js';
import { loadConfig, BotConfig } from './config';
import { logger, LogLevel } from './logger';
import { TransactionMonitor, TransactionInfo } from './transactionMonitor';
import { CopyTrader } from './copyTrader';

async function main() {
  logger.setLevel(LogLevel.INFO);
  logger.info('=== Solana 跟单Bot 启动 ===');

  // 加载配置
  const config = loadConfig();

  if (!config.privateKey) {
    logger.error('请在 config.json 中设置 privateKey');
    process.exit(1);
  }

  if (config.targetAddresses.length === 0) {
    logger.error('请在 config.json 中设置至少一个目标地址');
    process.exit(1);
  }

  // 创建连接
  const connection = new Connection(config.rpcUrl, 'confirmed');
  logger.info(`连接到 RPC: ${config.rpcUrl}`);

  // 检查连接
  try {
    const version = await connection.getVersion();
    logger.info(`Solana 版本: ${version['solana-core']}`);
  } catch (error) {
    logger.error('无法连接到 Solana RPC:', error);
    process.exit(1);
  }

  // 创建CopyTrader（带交易统计功能）
  const trader = new CopyTrader(connection, config);
  const balance = await trader.getBalance();
  logger.info(`当前余额: ${balance.toFixed(4)} SOL`);

  // 显示目标地址
  logger.info(`开始监控 ${config.targetAddresses.length} 个目标地址`);
  config.targetAddresses.forEach((addr, index) => {
    logger.info(`  ${index + 1}. ${addr}`);
  });

  // 创建交易监控器
  const monitor = new TransactionMonitor(connection, config);

  // 启动监控
  await monitor.startMonitoring(async (txInfo: TransactionInfo) => {
    try {
      // 使用 CopyTrader 处理交易
      await trader.copyTransaction(txInfo);
    } catch (error) {
      logger.error('处理交易失败:', error);
    }
  });

  // 启动止盈止损检查（每30秒检查一次）
  const stopLossInterval = setInterval(async () => {
    try {
      const positionManager = trader.getPositionManager();
      const positions = positionManager.getAllPositions();

      for (const position of positions) {
        // 获取当前价格
        const currentPrice = await positionManager.getCurrentPrice(
          connection,
          position.tokenMint
        );

        if (currentPrice === 0) {
          continue;
        }

        // 检查止盈
        if (config.enableTakeProfit &&
            positionManager.shouldTakeProfit(position.tokenMint, currentPrice, config.takeProfit)) {
          logger.info(`触发止盈: ${position.tokenMint}, 当前价: ${currentPrice.toFixed(8)}, 买入价: ${position.buyPrice.toFixed(8)}`);

          // 执行卖出
          const swapInfo = {
            type: 'sell' as const,
            inputMint: position.tokenMint,
            outputMint: 'So11111111111111111111111111111111111111112',
            inputAmount: position.amount,
            outputAmount: 0,
            dex: 'unknown',
            tokenMint: position.tokenMint,
            solAmount: 0,
            isTokenBuy: false,
            isTokenSell: true,
          };

          await trader.executeSell(swapInfo, 'stop-profit');
          continue;
        }

        // 检查止损
        if (config.enableStopLoss &&
            positionManager.shouldStopLoss(position.tokenMint, currentPrice, config.stopLoss)) {
          logger.warn(`触发止损: ${position.tokenMint}, 当前价: ${currentPrice.toFixed(8)}, 买入价: ${position.buyPrice.toFixed(8)}`);

          // 执行卖出
          const swapInfo = {
            type: 'sell' as const,
            inputMint: position.tokenMint,
            outputMint: 'So11111111111111111111111111111111111111112',
            inputAmount: position.amount,
            outputAmount: 0,
            dex: 'unknown',
            tokenMint: position.tokenMint,
            solAmount: 0,
            isTokenBuy: false,
            isTokenSell: true,
          };

          await trader.executeSell(swapInfo, 'stop-loss');
          continue;
        }
      }
    } catch (error) {
      logger.error('止盈止损检查失败:', error);
    }
  }, 30000); // 30秒

  // 定期显示持仓信息（每5分钟）
  const positionInfoInterval = setInterval(() => {
    try {
      const positionManager = trader.getPositionManager();
      const positions = positionManager.getAllPositions();

      if (positions.length > 0) {
        logger.info(`\n========== 当前持仓 ==========`);
        positions.forEach((pos, index) => {
          const profitPercent = ((pos.currentPrice || pos.buyPrice) - pos.buyPrice) / pos.buyPrice * 100;
          logger.info(`${index + 1}. ${pos.tokenMint}`);
          logger.info(`   数量: ${pos.amount.toFixed(2)}`);
          logger.info(`   买入价: ${pos.buyPrice.toFixed(8)} SOL`);
          logger.info(`   当前价: ${(pos.currentPrice || pos.buyPrice).toFixed(8)} SOL`);
          logger.info(`   盈亏: ${profitPercent >= 0 ? '+' : ''}${profitPercent.toFixed(2)}%`);
        });
        logger.info(`=============================\n`);
      }
    } catch (error) {
      logger.error('显示持仓信息失败:', error);
    }
  }, 5 * 60 * 1000); // 5分钟

  // 定期打印交易统计（每10分钟）
  const statsInterval = setInterval(() => {
    try {
      trader.printTradingStats();
    } catch (error) {
      logger.error('打印统计信息失败:', error);
    }
  }, 10 * 60 * 1000); // 10分钟

  // 处理退出信号
  process.on('SIGINT', () => {
    logger.info('\n收到退出信号，正在停止...');
    clearInterval(stopLossInterval);
    clearInterval(positionInfoInterval);
    clearInterval(statsInterval);
    process.exit(0);
  });

  logger.info('跟单Bot正在运行中...');
  logger.info('止盈止损检查已启动（每30秒）');
  logger.info('按 Ctrl+C 退出');
}

main().catch((error) => {
  logger.error('Bot启动失败:', error);
  process.exit(1);
});
