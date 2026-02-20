# 快速解决方案

## 问题诊断结果

根据网络诊断工具的结果：
- ✅ DNS解析成功（可以解析域名）
- ❌ TCP连接超时（无法连接到服务器）

**结论**: 网络连接被阻止，需要配置代理。

## 解决方案

### 方案 1: 配置代理（推荐）

#### 步骤 1: 找到你的代理端口

查看你的VPN/代理软件设置，找到HTTP代理端口：
- **Clash**: 通常是 `7890`
- **V2Ray**: 通常是 `10809` 或 `1080`
- **Shadowsocks**: 通常是 `1080`
- **其他**: 查看软件设置中的"本地端口"或"HTTP代理端口"

#### 步骤 2: 在 config.json 中添加代理配置

编辑 `config.json` 文件，添加 `network` 部分：

```json
{
  "rpcUrl": "https://api.mainnet-beta.solana.com",
  "privateKey": "YOUR_PRIVATE_KEY",
  ...
  "network": {
    "proxy": "http://127.0.0.1:7890",
    "timeout": 30000
  }
}
```

**注意**: 将 `7890` 替换为你实际的代理端口。

#### 步骤 3: 验证配置

运行诊断工具验证代理是否生效：

```bash
npx ts-node test-network-advanced.ts
```

如果看到 "✅ HTTP请求成功"，说明配置正确。

### 方案 2: 使用环境变量

如果你不想修改配置文件，可以使用环境变量：

**Windows PowerShell:**
```powershell
$env:HTTP_PROXY="http://127.0.0.1:7890"
$env:HTTPS_PROXY="http://127.0.0.1:7890"
npm run start
```

**Windows CMD:**
```cmd
set HTTP_PROXY=http://127.0.0.1:7890
set HTTPS_PROXY=http://127.0.0.1:7890
npm run start
```

### 方案 3: 使用系统代理

如果你的代理软件已经设置了系统代理，Node.js 应该会自动使用。如果不行，请使用方案1或方案2。

## 常见代理端口

| 代理软件 | 默认HTTP端口 |
|---------|------------|
| Clash | 7890 |
| Clash for Windows | 7890 |
| V2RayN | 10809 |
| Shadowsocks | 1080 |
| SSR | 1080 |

## 测试步骤

1. **确认代理软件正在运行**
2. **找到代理端口**（查看代理软件设置）
3. **配置代理**（在 config.json 或环境变量中）
4. **运行诊断工具**: `npx ts-node test-network-advanced.ts`
5. **如果成功，运行机器人**: `npm run start`

## 如果仍然失败

1. **检查代理软件是否允许本地连接**
2. **尝试使用不同的代理端口**（SOCKS5端口通常不同）
3. **检查防火墙设置**
4. **尝试使用其他代理软件**

## 需要帮助？

如果以上方案都不行，请提供以下信息：
- 使用的代理软件名称
- 代理端口号
- 运行 `npx ts-node test-network-advanced.ts` 的完整输出

