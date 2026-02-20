import { Connection } from '@solana/web3.js';
import { loadConfig, BotConfig } from './config';
import { logger, LogLevel } from './logger';
import { TransactionMonitor, TransactionInfo } from './transactionMonitor';
import { QuickNodeBot } from './quickNodeBot';
import { retryWithBackoff } from './utils/retry';

async function main() {
  logger.setLevel(LogLevel.INFO);
  logger.info('=== Solana 跟单Bot 启动 (基于QuickNode最佳实践) ===');

  // 加载配置
  const config = loadConfig();

  // 优雅关闭标志
  let isShuttingDown = false;

  if (!config.privateKey) {
    logger.error('请在 config.json 中设置 privateKey');
    process.exit(1);
  }

  if (config.targetAddresses.length === 0) {
    logger.error('请在 config.json 中设置至少一个目标地址');
    process.exit(1);
  }

  // 创建连接（使用重试机制）
  const connection = new Connection(config.rpcUrl, {
    commitment: 'confirmed',
    confirmTransactionInitialTimeout: 30000, // 30 seconds
  });

  logger.info(`连接到 RPC: ${config.rpcUrl}`);

  // 检查连接（带重试）
  try {
    const version = await retryWithBackoff(
      () => connection.getVersion(),
      { maxRetries: 5, initialDelayMs: 2000 }
    );
    logger.info(`Solana 版本: ${version['solana-core']}`);
  } catch (error) {
    logger.error('无法连接到 Solana RPC (重试失败):', error);
    process.exit(1);
  }

  // 创建QuickNode风格的Bot (启用真实交易模式)
  const TEST_MODE = false;
  const bot = new QuickNodeBot(connection, config, TEST_MODE);
  const balance = await bot.getBalance();
  logger.info(`当前余额: ${balance.toFixed(4)} SOL`);

  // 显示目标地址
  logger.info(`开始监控 ${config.targetAddresses.length} 个目标地址:`);
  config.targetAddresses.forEach((addr, index) => {
    logger.info(`  ${index + 1}. ${addr}`);
  });

  // 创建交易监控器
  const monitor = new TransactionMonitor(connection, config);

  // 启动监控
  await monitor.startMonitoring(async (txInfo: TransactionInfo) => {
    // 跳过关闭后的新交易
    if (isShuttingDown) {
      logger.debug(`关闭中，跳过交易: ${txInfo.signature}`);
      return;
    }

    logger.info(`检测到新交易: ${txInfo.signature}`);
    logger.info(`类型: ${txInfo.type}, 金额: ${txInfo.amount.toFixed(4)} SOL`);

    if (txInfo.swapInfo) {
      logger.info(`代币: ${txInfo.swapInfo.tokenMint}`);
      logger.info(`DEX: ${txInfo.swapInfo.dex}`);

      // 使用 swapInfo 直接处理交易（支持所有 DEX）
      try {
        if (txInfo.type === 'buy') {
          logger.info(`🎯 检测到买入交易，准备跟买...`);
          await bot.executeCopyBuy(
            txInfo.swapInfo.tokenMint,
            txInfo.amount,
            txInfo.signature
          );
        } else if (txInfo.type === 'sell') {
          logger.info(`📉 检测到卖出交易，准备跟卖...`);
          await bot.executeCopySell(
            txInfo.swapInfo.tokenMint,
            txInfo.swapInfo.inputAmount,
            txInfo.signature
          );
        }
      } catch (error) {
        logger.error('处理交易失败:', error);
      }

      return; // swapInfo 处理完成，直接返回
    }

    // 如果没有 swapInfo，尝试使用 handleTransaction（兼容 Pump.fun 官方指令）
    try {
      // 获取交易详情
      const txDetails = await connection.getParsedTransaction(txInfo.signature, {
        maxSupportedTransactionVersion: 0,
      });

      if (txDetails) {
        // 找到对应的目标地址
        for (const targetAddr of config.targetAddresses) {
          await bot.handleTransaction(
            txInfo.signature,
            txDetails,
            targetAddr
          );
        }
      }
    } catch (error) {
      logger.error('处理交易失败:', error);
    }
  });

  // 启动止盈止损检查（每30秒检查一次）- 仅在非测试模式下
  if (!TEST_MODE) {
    const stopLossInterval = setInterval(async () => {
      try {
        const positionManager = bot.getPositionManager();
        const positions = positionManager.getAllPositions();

        // 这里可以添加止盈止损逻辑
        // QuickNode教程中主要关注买入，卖出逻辑需要根据需求实现
        logger.debug(`止盈止损检查: ${positions.length} 个持仓`);
      } catch (error) {
        logger.error('止盈止损检查失败:', error);
      }
    }, 30000); // 30秒

    // 定期显示持仓信息（每5分钟）
    const positionInfoInterval = setInterval(() => {
      const positions = bot.getPositionManager().getAllPositions();
      if (positions.length > 0) {
        logger.info(`当前持仓数量: ${positions.length}`);
        positions.forEach(pos => {
          const buyTime = new Date(pos.buyTimestamp * 1000).toISOString();
          const holdDuration = Date.now() - pos.buyTimestamp * 1000;
          const holdTimeStr = `${Math.floor(holdDuration / 3600000)}时${Math.floor((holdDuration % 3600000) / 60000)}分`;

          logger.info(
            `  - ${pos.tokenSymbol || pos.tokenMint.substring(0, 8)}...: ` +
            `${pos.amount.toFixed(4)}, 买入价: ${pos.buyPrice.toFixed(8)} SOL`
          );
          logger.info(`    ⏰ 买入时间: ${buyTime}`);
          logger.info(`    ⏱ 持有时长: ${holdTimeStr}`);
        });
      }
    }, 300000); // 5分钟

    // 优雅关闭
    const cleanup = async () => {
      if (isShuttingDown) {
        logger.warn('关闭流程已在进行中，忽略重复信号');
        return;
      }

      isShuttingDown = true;
      logger.info('🔄 开始优雅关闭...');

      // 1. 停止监控新交易
      logger.info('⏹ 停止交易监控...');
      monitor.stopMonitoring();

      // 2. 停止定时任务
      logger.info('⏹ 停止定时任务...');
      clearInterval(stopLossInterval);
      clearInterval(positionInfoInterval);

      // 3. 显示持仓信息
      logger.info('💼 当前持仓:');
      try {
        const positions = bot.getPositionManager().getAllPositions();
        if (positions.length > 0) {
          positions.forEach(pos => {
            const buyTime = new Date(pos.buyTimestamp * 1000).toISOString();
            const holdDuration = Date.now() - pos.buyTimestamp * 1000;
            const holdTimeStr = `${Math.floor(holdDuration / 3600000)}时${Math.floor((holdDuration % 3600000) / 60000)}分`;
            logger.info(
              `  - ${pos.tokenSymbol || pos.tokenMint.substring(0, 8)}...: ` +
              `${pos.amount.toFixed(4)}, 买入价: ${pos.buyPrice.toFixed(8)} SOL`
            );
            logger.info(`    ⏰ 买入时间: ${buyTime}, 持有时长: ${holdTimeStr}`);
          });
        } else {
          logger.info('  (无持仓)');
        }
      } catch (error) {
        logger.error('获取持仓信息失败:', error);
      }

      // 4. 显示余额
      try {
        const finalBalance = await bot.getBalance();
        logger.info(`💰 最终余额: ${finalBalance.toFixed(4)} SOL`);
      } catch (error) {
        logger.error('获取余额失败:', error);
      }

      logger.info('✅ 清理完成，程序即将退出');

      // 等待一小段时间确保所有异步操作完成
      await new Promise(resolve => setTimeout(resolve, 1000));

      process.exit(0);
    };

    process.on('SIGINT', cleanup);
    process.on('SIGTERM', cleanup);
  }

  logger.info('跟单Bot正在运行中...');
  if (TEST_MODE) {
    logger.warn('⚠️ 测试模式：不会执行实际交易，只会记录日志');
  } else {
    logger.warn('⚠️ 实际交易模式：所有交易将真实执行');
  }
}

main().catch(error => {
  logger.error('程序异常退出:', error);
  process.exit(1);
});
