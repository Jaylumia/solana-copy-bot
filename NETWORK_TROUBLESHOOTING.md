# Jupiter API 网络连接问题排查指南

## 问题症状

如果遇到以下错误：
- `fetch failed`
- `Connect Timeout Error`
- `获取Jupiter报价失败`

## 可能的原因和解决方案

### 1. 防火墙阻止连接

**检查方法：**
- 尝试在浏览器中访问：https://quote-api.jup.ag/v6/quote?inputMint=So11111111111111111111111111111111111111112&outputMint=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v&amount=1000000000&slippageBps=50

**解决方案：**
- 在防火墙中添加 Node.js 的例外
- 或者临时禁用防火墙测试

### 2. 需要配置代理

如果你在使用代理服务器，需要配置环境变量：

**Windows PowerShell:**
```powershell
$env:HTTP_PROXY="http://proxy-server:port"
$env:HTTPS_PROXY="http://proxy-server:port"
```

**Windows CMD:**
```cmd
set HTTP_PROXY=http://proxy-server:port
set HTTPS_PROXY=http://proxy-server:port
```

**Linux/Mac:**
```bash
export HTTP_PROXY=http://proxy-server:port
export HTTPS_PROXY=http://proxy-server:port
```

### 3. DNS 解析问题

**检查方法：**
```bash
nslookup quote-api.jup.ag
ping quote-api.jup.ag
```

**解决方案：**
- 更换 DNS 服务器（如使用 8.8.8.8 或 1.1.1.1）
- 检查 hosts 文件是否有异常配置

### 4. 网络连接问题

**检查方法：**
- 运行测试脚本：`npx ts-node test-jupiter-api.ts`
- 检查是否能访问其他 HTTPS 网站

**解决方案：**
- 检查网络连接
- 尝试使用移动热点测试
- 联系网络管理员

### 5. 使用 VPN

如果在中国大陆，可能需要使用 VPN 才能访问 Jupiter API。

## 测试连接

运行测试脚本：
```bash
npx ts-node test-jupiter-api.ts
```

## 临时解决方案

如果无法解决网络问题，可以考虑：
1. 使用代理服务器
2. 使用 VPN
3. 在云服务器上运行（如 AWS、阿里云等）

