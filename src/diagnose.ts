/**
 * 网络诊断独立脚本
 * 运行: npm run diagnose
 * 或: ts-node src/diagnose.ts
 */

import { Connection, PublicKey } from '@solana/web3.js';
import { loadConfig } from './config';
import { NetworkDiagnostics } from './networkDiagnostics';
import { logger, LogLevel } from './logger';

async function main() {
  logger.setLevel(LogLevel.INFO);

  logger.info('\n╔════════════════════════════════════════╗');
  logger.info('║  Solana 跟单Bot - 网络诊断工具          ║');
  logger.info('╚════════════════════════════════════════╝\n');

  try {
    // 加载配置
    logger.info('📁 加载配置文件...');
    const config = loadConfig();
    logger.info('✅ 配置加载成功\n');

    // 创建连接
    logger.info('🔗 创建RPC连接...');
    const connection = new Connection(config.rpcUrl, 'confirmed');
    logger.info('✅ 连接创建成功\n');

    // 运行诊断
    const diagnostics = new NetworkDiagnostics(connection, config);
    await diagnostics.runFullDiagnostics();

    logger.info('✨ 诊断完成！\n');

    // 退出
    process.exit(0);
  } catch (error: any) {
    logger.error('❌ 诊断失败:', error);
    logger.error(`错误详情: ${error.message}`);
    if (error.stack) {
      logger.error('\n堆栈信息:');
      logger.error(error.stack);
    }
    process.exit(1);
  }
}

main();
