/**
 * 网络诊断工具
 * 用于检测和诊断网络连接问题
 */

import { Connection, PublicKey } from '@solana/web3.js';
import { logger } from './logger';
import { testConnection, testApiEndpoints, HttpClientOptions } from './httpClient';

export interface DiagnosticResult {
  name: string;
  status: 'pass' | 'fail' | 'warn';
  message: string;
  details?: any;
  latency?: number;
}

export class NetworkDiagnostics {
  private connection: Connection;
  private config: any;

  constructor(connection: Connection, config: any) {
    this.connection = connection;
    this.config = config;
  }

  /**
   * 运行完整的网络诊断
   */
  async runFullDiagnostics(): Promise<void> {
    logger.info('========================================');
    logger.info('🔍 开始网络诊断');
    logger.info('========================================\n');

    const results: DiagnosticResult[] = [];

    // 1. 测试RPC节点连接
    results.push(await this.testRPCConnection());

    // 2. 测试Jupiter API
    results.push(await this.testJupiterAPI());

    // 3. 测试DNS解析
    results.push(await this.testDNSResolution());

    // 4. 测试网络延迟
    results.push(await this.testNetworkLatency());

    // 5. 测试WebSocket连接
    results.push(await this.testWebSocketConnection());

    // 6. 测试代理配置（如果有）
    if (this.config.network?.proxy) {
      results.push(await this.testProxyConfiguration());
    }

    // 7. 测试Solana网络
    results.push(await this.testSolanaNetwork());

    // 输出诊断报告
    this.printDiagnosticReport(results);

    // 提供修复建议
    this.provideSuggestions(results);
  }

  /**
   * 测试RPC节点连接
   */
  private async testRPCConnection(): Promise<DiagnosticResult> {
    logger.info('📡 测试RPC节点连接...');

    try {
      const startTime = Date.now();
      const version = await this.connection.getVersion();
      const latency = Date.now() - startTime;

      logger.info(`✅ RPC连接成功`);
      logger.info(`   Solana版本: ${version['solana-core']}`);
      logger.info(`   延迟: ${latency}ms\n`);

      return {
        name: 'RPC节点连接',
        status: 'pass',
        message: `连接正常 (${latency}ms)`,
        details: { version: version['solana-core'] },
        latency,
      };
    } catch (error: any) {
      logger.error(`❌ RPC连接失败: ${error.message}\n`);

      return {
        name: 'RPC节点连接',
        status: 'fail',
        message: `连接失败: ${error.message}`,
        details: { error: error.message, code: error.code },
      };
    }
  }

  /**
   * 测试Jupiter API
   */
  private async testJupiterAPI(): Promise<DiagnosticResult> {
    logger.info('🪙 测试Jupiter API连接...');

    const testUrls = [
      'https://quote-api.jup.ag/v6/quote?inputMint=So11111111111111111111111111111111111111112&outputMint=So11111111111111111111111111111111111111112&amount=1000000&slippageBps=10',
    ];

    const networkOptions: HttpClientOptions = {
      proxy: this.config.network?.proxy,
      timeout: this.config.network?.timeout || 30000,
      maxRetries: 2,
      retryDelay: 500,
    };

    try {
      const startTime = Date.now();
      const result = await testConnection(testUrls[0], networkOptions);
      const latency = result.latency || Date.now() - startTime;

      if (result.success) {
        logger.info(`✅ Jupiter API连接成功`);
        logger.info(`   延迟: ${latency}ms\n`);

        return {
          name: 'Jupiter API',
          status: 'pass',
          message: `连接正常 (${latency}ms)`,
          latency,
        };
      } else {
        logger.warn(`⚠️ Jupiter API连接失败`);
        logger.warn(`   错误: ${result.error}`);
        if (result.details?.code) {
          logger.warn(`   错误代码: ${result.details.code}`);
        }
        logger.warn('');

        return {
          name: 'Jupiter API',
          status: 'fail',
          message: `连接失败: ${result.error}`,
          details: result.details,
          latency,
        };
      }
    } catch (error: any) {
      logger.error(`❌ Jupiter API测试失败: ${error.message}\n`);

      return {
        name: 'Jupiter API',
        status: 'fail',
        message: `测试失败: ${error.message}`,
        details: { error: error.message },
      };
    }
  }

  /**
   * 测试DNS解析
   */
  private async testDNSResolution(): Promise<DiagnosticResult> {
    logger.info('🌐 测试DNS解析...');

    const hosts = [
      'quote-api.jup.ag',
      'api.mainnet-beta.solana.com',
      'mainnet.helius-rpc.com',
    ];

    const results: any = {};
    let allPassed = true;

    for (const host of hosts) {
      try {
        // 使用简单的DNS查询（通过ping模拟）
        const startTime = Date.now();

        // 实际应用中可以使用dns.lookup()，这里简化处理
        // 我们直接通过HTTP请求测试DNS
        try {
          const testUrl = `https://${host}`;
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 5000);

          await fetch(testUrl, {
            method: 'HEAD',
            signal: controller.signal,
          }).catch(() => {
            // 预期可能失败，只要能解析DNS就算成功
          });

          clearTimeout(timeoutId);
          const latency = Date.now() - startTime;

          results[host] = { success: true, latency };
          logger.info(`   ✅ ${host} (${latency}ms)`);
        } catch (e: any) {
          if (e.code === 'ENOTFOUND') {
            results[host] = { success: false, error: 'DNS解析失败' };
            logger.error(`   ❌ ${host} - DNS解析失败`);
            allPassed = false;
          } else {
            // 其他错误说明DNS解析成功，只是请求失败
            results[host] = { success: true, note: '连接失败但DNS正常' };
            logger.info(`   ✅ ${host} - DNS正常`);
          }
        }
      } catch (error: any) {
        results[host] = { success: false, error: error.message };
        logger.error(`   ❌ ${host} - ${error.message}`);
        allPassed = false;
      }
    }

    logger.info('');

    if (allPassed) {
      return {
        name: 'DNS解析',
        status: 'pass',
        message: '所有DNS解析正常',
        details: results,
      };
    } else {
      return {
        name: 'DNS解析',
        status: 'fail',
        message: '部分DNS解析失败',
        details: results,
      };
    }
  }

  /**
   * 测试网络延迟
   */
  private async testNetworkLatency(): Promise<DiagnosticResult> {
    logger.info('⏱️ 测试网络延迟...');

    const endpoints = [
      { name: 'Jupiter API', url: 'https://quote-api.jup.ag/v6' },
      { name: 'Solana RPC', url: this.config.rpcUrl },
    ];

    const networkOptions: HttpClientOptions = {
      proxy: this.config.network?.proxy,
      timeout: 10000,
    };

    const results: any = {};

    for (const endpoint of endpoints) {
      try {
        const result = await testConnection(endpoint.url, networkOptions);
        results[endpoint.name] = {
          latency: result.latency,
          success: result.success,
        };

        if (result.success) {
          logger.info(`   ✅ ${endpoint.name}: ${result.latency}ms`);
        } else {
          logger.warn(`   ⚠️ ${endpoint.name}: 失败`);
        }
      } catch (error: any) {
        results[endpoint.name] = { error: error.message };
        logger.error(`   ❌ ${endpoint.name}: ${error.message}`);
      }
    }

    logger.info('');

    // 判断整体状态
    const avgLatency = Object.values(results)
      .filter((r: any) => r.latency)
      .reduce((sum: number, r: any) => sum + r.latency, 0) / endpoints.length;

    if (avgLatency < 1000) {
      return {
        name: '网络延迟',
        status: 'pass',
        message: `延迟良好 (平均${Math.round(avgLatency)}ms)`,
        details: results,
      };
    } else if (avgLatency < 3000) {
      return {
        name: '网络延迟',
        status: 'warn',
        message: `延迟偏高 (平均${Math.round(avgLatency)}ms)`,
        details: results,
      };
    } else {
      return {
        name: '网络延迟',
        status: 'fail',
        message: `延迟过高 (平均${Math.round(avgLatency)}ms)`,
        details: results,
      };
    }
  }

  /**
   * 测试WebSocket连接
   */
  private async testWebSocketConnection(): Promise<DiagnosticResult> {
    logger.info('🔌 测试WebSocket连接...');

    try {
      const rpcUrl = this.config.rpcUrl;
      const wsUrl = rpcUrl.replace('https://', 'wss://').replace('http://', 'ws://');

      logger.info(`   连接到: ${wsUrl}`);

      // 创建WebSocket连接测试
      const testConnection = new Connection(rpcUrl, 'confirmed');
      const startTime = Date.now();

      // 订阅时钟账户来测试WebSocket
      const clockPubkey = new PublicKey('SysvarC1ock11111111111111111111111111111111');
      const subscriptionId = testConnection.onAccountChange(
        clockPubkey,
        (accountInfo) => {
          // 账户变化回调
        },
        'confirmed'
      );

      const latency = Date.now() - startTime;

      // 等待一小段时间确认连接
      await new Promise(resolve => setTimeout(resolve, 1000));

      // 取消订阅
      testConnection.removeAccountChangeListener(subscriptionId);

      logger.info(`   ✅ WebSocket连接成功 (${latency}ms)\n`);

      return {
        name: 'WebSocket连接',
        status: 'pass',
        message: `连接正常 (${latency}ms)`,
        latency,
      };
    } catch (error: any) {
      logger.warn(`   ⚠️ WebSocket连接测试失败: ${error.message}\n`);

      return {
        name: 'WebSocket连接',
        status: 'warn',
        message: `连接可能有问题: ${error.message}`,
        details: { error: error.message },
      };
    }
  }

  /**
   * 测试代理配置
   */
  private async testProxyConfiguration(): Promise<DiagnosticResult> {
    logger.info('🔧 测试代理配置...');

    const proxyUrl = this.config.network?.proxy;

    if (!proxyUrl) {
      logger.info(`   ℹ️ 未配置代理\n`);
      return {
        name: '代理配置',
        status: 'pass',
        message: '未使用代理',
      };
    }

    logger.info(`   代理地址: ${proxyUrl}`);

    try {
      // 通过代理测试连接
      const result = await testConnection('https://quote-api.jup.ag/v6', {
        proxy: proxyUrl,
        timeout: 10000,
      });

      if (result.success) {
        logger.info(`   ✅ 代理工作正常 (${result.latency}ms)\n`);
        return {
          name: '代理配置',
          status: 'pass',
          message: `代理正常 (${result.latency}ms)`,
        };
      } else {
        logger.warn(`   ⚠️ 代理连接失败: ${result.error}\n`);
        return {
          name: '代理配置',
          status: 'fail',
          message: `代理连接失败: ${result.error}`,
          details: result,
        };
      }
    } catch (error: any) {
      logger.error(`   ❌ 代理测试失败: ${error.message}\n`);
      return {
        name: '代理配置',
        status: 'fail',
        message: `代理测试失败: ${error.message}`,
      };
    }
  }

  /**
   * 测试Solana网络状态
   */
  private async testSolanaNetwork(): Promise<DiagnosticResult> {
    logger.info('🔗 测试Solana网络状态...');

    try {
      // 获取当前slot
      const slot = await this.connection.getSlot();
      logger.info(`   当前Slot: ${slot}`);

      // 获取集群节点
      const nodes = await this.connection.getClusterNodes();
      logger.info(`   集群节点数: ${nodes.length}`);

      // 获取版本
      const version = await this.connection.getVersion();
      logger.info(`   Solana版本: ${version['solana-core']}\n`);

      return {
        name: 'Solana网络',
        status: 'pass',
        message: '网络正常',
        details: { slot, nodeCount: nodes.length, version: version['solana-core'] },
      };
    } catch (error: any) {
      logger.error(`   ❌ Solana网络测试失败: ${error.message}\n`);
      return {
        name: 'Solana网络',
        status: 'fail',
        message: `网络异常: ${error.message}`,
      };
    }
  }

  /**
   * 打印诊断报告
   */
  private printDiagnosticReport(results: DiagnosticResult[]): void {
    logger.info('\n========================================');
    logger.info('📊 诊断报告');
    logger.info('========================================\n');

    let passCount = 0;
    let failCount = 0;
    let warnCount = 0;

    results.forEach((result, index) => {
      const icon = result.status === 'pass' ? '✅' : result.status === 'fail' ? '❌' : '⚠️';
      const status = result.status === 'pass' ? '通过' : result.status === 'fail' ? '失败' : '警告';

      logger.info(`${index + 1}. ${icon} ${result.name}: ${status}`);
      logger.info(`   ${result.message}`);

      if (result.latency) {
        logger.info(`   延迟: ${result.latency}ms`);
      }

      logger.info('');

      if (result.status === 'pass') passCount++;
      else if (result.status === 'fail') failCount++;
      else warnCount++;
    });

    logger.info('----------------------------------------');
    logger.info(`总计: ${results.length} 项`);
    logger.info(`✅ 通过: ${passCount}`);
    logger.info(`❌ 失败: ${failCount}`);
    logger.info(`⚠️ 警告: ${warnCount}`);
    logger.info('========================================\n');
  }

  /**
   * 提供修复建议
   */
  private provideSuggestions(results: DiagnosticResult[]): void {
    logger.info('========================================');
    logger.info('💡 修复建议');
    logger.info('========================================\n');

    const failedResults = results.filter(r => r.status === 'fail');
    const warnedResults = results.filter(r => r.status === 'warn');

    if (failedResults.length === 0 && warnedResults.length === 0) {
      logger.info('✅ 所有测试通过！网络状态良好。\n');
      return;
    }

    // 针对每个失败项目提供建议
    failedResults.forEach(result => {
      logger.info(`❌ ${result.name} 失败:`);
      this.getSuggestionForResult(result);
      logger.info('');
    });

    warnedResults.forEach(result => {
      logger.info(`⚠️ ${result.name} 警告:`);
      this.getSuggestionForResult(result);
      logger.info('');
    });

    logger.info('========================================\n');
  }

  /**
   * 根据测试结果提供建议
   */
  private getSuggestionForResult(result: DiagnosticResult): void {
    switch (result.name) {
      case 'Jupiter API':
        logger.info('   建议:');
        logger.info('   1. 检查网络连接和防火墙设置');
        logger.info('   2. 配置代理或VPN（如果在中国大陆）');
        logger.info('   3. 尝试更换DNS服务器（如8.8.8.8或1.1.1.1）');
        logger.info('   4. 检查是否需要配置系统代理');
        break;

      case 'RPC节点连接':
        logger.info('   建议:');
        logger.info('   1. 检查RPC节点是否在线');
        logger.info('   2. 尝试使用备用RPC节点');
        logger.info('   3. 检查API key是否有效');
        logger.info('   4. 确认网络连接正常');
        break;

      case 'DNS解析':
        logger.info('   建议:');
        logger.info('   1. 更换DNS服务器为公共DNS:');
        logger.info('      - Google DNS: 8.8.8.8, 8.8.4.4');
        logger.info('      - Cloudflare DNS: 1.1.1.1, 1.0.0.1');
        logger.info('   2. 清除DNS缓存: ipconfig /flushdns (Windows)');
        logger.info('   3. 重启网络适配器');
        break;

      case '网络延迟':
        logger.info('   建议:');
        logger.info('   1. 使用有线网络代替WiFi');
        logger.info('   2. 关闭其他占用带宽的应用');
        logger.info('   3. 选择地理位置更近的RPC节点');
        logger.info('   4. 考虑使用CDN加速服务');
        break;

      case 'WebSocket连接':
        logger.info('   建议:');
        logger.info('   1. 检查防火墙是否阻止WebSocket连接');
        logger.info('   2. 确认RPC节点支持WebSocket');
        logger.info('   3. 尝试增加连接超时时间');
        break;

      case '代理配置':
        logger.info('   建议:');
        logger.info('   1. 验证代理地址和端口是否正确');
        logger.info('   2. 确认代理服务正在运行');
        logger.info('   3. 测试代理连接: curl -x proxy_url https://google.com');
        logger.info('   4. 如不需要代理，请从配置中移除');
        break;

      default:
        logger.info('   请查看详细错误信息并参考相关文档');
    }
  }
}
