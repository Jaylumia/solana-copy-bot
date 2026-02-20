/**
 * 高级网络诊断工具
 * 测试DNS解析、代理配置等
 */

import * as dns from 'dns';
import * as https from 'https';
import { URL } from 'url';

const JUPITER_API = 'https://quote-api.jup.ag/v6';
const TEST_URL = `${JUPITER_API}/quote?inputMint=So11111111111111111111111111111111111111112&outputMint=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v&amount=1000000000&slippageBps=50`;

async function testDNS(hostname: string): Promise<void> {
  console.log(`\n🔍 测试DNS解析: ${hostname}`);
  try {
    const addresses = await dns.promises.resolve4(hostname);
    console.log(`✅ DNS解析成功，找到 ${addresses.length} 个IPv4地址:`);
    addresses.forEach((addr, i) => {
      console.log(`   ${i + 1}. ${addr}`);
    });
    
    // 尝试解析IPv6
    try {
      const addresses6 = await dns.promises.resolve6(hostname);
      console.log(`✅ 找到 ${addresses6.length} 个IPv6地址`);
    } catch (e) {
      // IPv6解析失败是正常的
    }
  } catch (error: any) {
    console.error(`❌ DNS解析失败: ${error.message}`);
    console.error(`   错误代码: ${error.code}`);
    
    if (error.code === 'ENOTFOUND') {
      console.error('\n💡 建议:');
      console.error('   1. 检查网络连接');
      console.error('   2. 尝试更换DNS服务器（如 8.8.8.8 或 1.1.1.1）');
      console.error('   3. 检查hosts文件是否有异常配置');
    }
  }
}

async function testConnection(hostname: string, port: number = 443): Promise<void> {
  console.log(`\n🔌 测试TCP连接: ${hostname}:${port}`);
  return new Promise((resolve) => {
    const agent = new https.Agent();
    const socket = agent.createConnection(
      { host: hostname, port, family: 4 },
      () => {
        console.log(`✅ TCP连接成功`);
        if (socket) {
          socket.destroy();
        }
        resolve();
      }
    );
    
    if (socket) {
      socket.on('error', (error: any) => {
        console.error(`❌ TCP连接失败: ${error.message}`);
        if (error.code === 'ETIMEDOUT') {
          console.error('   连接超时，可能是防火墙阻止');
        } else if (error.code === 'ECONNREFUSED') {
          console.error('   连接被拒绝');
        } else if (error.code === 'ENETUNREACH') {
          console.error('   网络不可达');
        }
        resolve();
      });
      
      setTimeout(() => {
        if (socket) {
          socket.destroy();
        }
        console.error(`❌ TCP连接超时（5秒）`);
        resolve();
      }, 5000);
    } else {
      console.error(`❌ 无法创建socket`);
      resolve();
    }
  });
}

async function testHTTPRequest(): Promise<void> {
  console.log(`\n🌐 测试HTTP请求`);
  console.log(`URL: ${TEST_URL}`);
  
  // 检查代理设置
  const httpProxy = process.env.HTTP_PROXY || process.env.http_proxy;
  const httpsProxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  
  if (httpProxy || httpsProxy) {
    console.log(`\n📡 检测到代理设置:`);
    if (httpProxy) console.log(`   HTTP_PROXY: ${httpProxy}`);
    if (httpsProxy) console.log(`   HTTPS_PROXY: ${httpsProxy}`);
  } else {
    console.log(`\n📡 未检测到代理设置`);
  }
  
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000);
    
    console.log('发送请求（30秒超时）...');
    const startTime = Date.now();
    
    const response = await fetch(TEST_URL, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'solana-copy-bot/1.0.0',
        'Accept': 'application/json',
      },
    });
    
    clearTimeout(timeoutId);
    const duration = Date.now() - startTime;
    
    console.log(`✅ 请求成功！`);
    console.log(`   状态码: ${response.status} ${response.statusText}`);
    console.log(`   耗时: ${duration}ms`);
    
    if (response.ok) {
      const data = await response.json();
      console.log(`   收到数据: ${JSON.stringify(data).substring(0, 100)}...`);
    }
  } catch (error: any) {
    console.error(`❌ HTTP请求失败:`);
    console.error(`   错误类型: ${error.name}`);
    console.error(`   错误消息: ${error.message}`);
    
    if (error.code) {
      console.error(`   错误代码: ${error.code}`);
    }
    
    if (error.cause) {
      console.error(`   原因: ${error.cause.message || error.cause}`);
    }
    
    if (error.name === 'AbortError') {
      console.error('\n💡 请求超时，可能的原因:');
      console.error('   1. 网络连接问题');
      console.error('   2. 防火墙阻止');
      console.error('   3. 需要配置代理');
      console.error('   4. DNS解析问题');
    }
  }
}

async function main() {
  console.log('═══════════════════════════════════════════════════');
  console.log('    Jupiter API 高级网络诊断工具');
  console.log('═══════════════════════════════════════════════════');
  
  console.log('\n📋 系统信息:');
  console.log(`   Node.js版本: ${process.version}`);
  console.log(`   平台: ${process.platform}`);
  console.log(`   架构: ${process.arch}`);
  
  // 解析域名
  const hostname = new URL(JUPITER_API).hostname;
  
  // 1. 测试DNS解析
  await testDNS(hostname);
  
  // 2. 测试TCP连接
  await testConnection(hostname, 443);
  
  // 3. 测试HTTP请求
  await testHTTPRequest();
  
  console.log('\n═══════════════════════════════════════════════════');
  console.log('诊断完成');
  console.log('═══════════════════════════════════════════════════\n');
}

main().catch(console.error);

