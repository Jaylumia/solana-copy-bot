/**
 * 测试 Jupiter API 连接
 * 用于诊断网络连接问题
 */

const JUPITER_API = 'https://quote-api.jup.ag/v6';

async function testJupiterAPI() {
  console.log('测试 Jupiter API 连接...\n');

  // 测试1: 简单的报价请求
  const testQuoteUrl = `${JUPITER_API}/quote?` +
    `inputMint=So11111111111111111111111111111111111111112&` +
    `outputMint=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v&` +
    `amount=1000000000&` +
    `slippageBps=50`;

  console.log('测试 URL:', testQuoteUrl);
  console.log('');

  try {
    console.log('检查网络环境...');
    console.log('Node.js 版本:', process.version);
    console.log('平台:', process.platform);
    console.log('');
    
    // 检查代理设置
    const httpProxy = process.env.HTTP_PROXY || process.env.http_proxy;
    const httpsProxy = process.env.HTTPS_PROXY || process.env.https_proxy;
    if (httpProxy || httpsProxy) {
      console.log('检测到代理设置:');
      if (httpProxy) console.log('  HTTP_PROXY:', httpProxy);
      if (httpsProxy) console.log('  HTTPS_PROXY:', httpsProxy);
      console.log('');
    }
    
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000); // 30秒超时

    console.log('发送请求（30秒超时）...');
    const startTime = Date.now();
    const response = await fetch(testQuoteUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'solana-copy-bot/1.0.0',
        'Accept': 'application/json',
      },
    });
    const duration = Date.now() - startTime;
    console.log(`请求耗时: ${duration}ms`);

    clearTimeout(timeoutId);

    console.log('响应状态:', response.status, response.statusText);
    console.log('响应头:', Object.fromEntries(response.headers.entries()));

    if (!response.ok) {
      const errorText = await response.text();
      console.error('错误响应:', errorText);
      return;
    }

    const data = await response.json();
    console.log('成功！收到报价数据:');
    console.log(JSON.stringify(data, null, 2));

  } catch (error: any) {
    console.error('\n❌ 请求失败:');
    console.error('错误类型:', error.name);
    console.error('错误消息:', error.message);
    
    if (error.code) {
      console.error('错误代码:', error.code);
      
      // 常见错误代码说明
      const errorCodes: Record<string, string> = {
        'ENOTFOUND': 'DNS解析失败 - 无法解析域名',
        'ECONNREFUSED': '连接被拒绝 - 服务器可能不可用',
        'ETIMEDOUT': '连接超时 - 网络连接问题',
        'ECONNRESET': '连接被重置 - 网络不稳定',
        'EAI_AGAIN': 'DNS查询失败 - 临时DNS问题',
        'ENETUNREACH': '网络不可达 - 网络配置问题',
      };
      
      if (errorCodes[error.code]) {
        console.error('说明:', errorCodes[error.code]);
      }
    }
    
    if (error.cause) {
      console.error('原因:', error.cause);
    }
    
    if (error.name === 'AbortError') {
      console.error('请求超时（10秒）');
    }
    
    console.error('\n建议:');
    console.error('1. 检查网络连接');
    console.error('2. 检查防火墙设置');
    console.error('3. 检查代理设置（如果使用代理）');
    console.error('4. 尝试使用浏览器访问: https://quote-api.jup.ag/v6/quote?inputMint=So11111111111111111111111111111111111111112&outputMint=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v&amount=1000000000&slippageBps=50');
  }
}

// 运行测试
testJupiterAPI().catch(console.error);

