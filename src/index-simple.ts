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

  // 定期显示持仓信息（每5分钟）
  const positionInfoInterval = setInterval(() => {
    try {
      const positionManager = trader.getPositionManager();
      const positions = positionManager.getAllPositions();

      if (positions.length > 0) {
        logger.info(`当前持仓数量: ${positions.length}`);
        positions.forEach((pos, index) => {
          logger.info(
            `  ${index + 1}. ${pos.tokenMint}: ` +
            `${pos.amount.toFixed(4)}, 买入价: ${pos.buyPrice.toFixed(8)} SOL`
          );
        });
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

  // 优雅关闭
  const cleanup = () => {
    logger.info('正在停止...');
    clearInterval(positionInfoInterval);
    clearInterval(statsInterval);
    monitor.stopMonitoring();
    process.exit(0);
  };

  process.on('SIGINT', cleanup);
  process.on('SIGTERM', cleanup);

  logger.info('跟单Bot正在运行中...');
  logger.info('止盈止损检查已启动（每30秒）');
  logger.info('按 Ctrl+C 退出');
}

main().catch((error) => {
  logger.error('Bot启动失败:', error);
  process.exit(1);
});
