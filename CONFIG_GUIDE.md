# 配置指南 - 私钥和RPC节点设置

## 一、如何获取私钥（Base58格式）

### 方法1：从Phantom钱包导出

1. 打开Phantom钱包
2. 点击右上角设置（齿轮图标）
3. 进入 **安全与隐私** (Security & Privacy)
4. 点击 **显示私钥** (Show Private Key)
5. 输入密码确认
6. 复制私钥（已经是Base58格式，直接使用）

### 方法2：从Solflare钱包导出

1. 打开Solflare钱包
2. 进入设置
3. 选择 **导出私钥** (Export Private Key)
4. 输入密码确认
5. 复制私钥

### 方法3：从命令行钱包导出

如果你使用Solana CLI创建的钱包：

```bash
# 导出私钥（Base58格式）
solana-keygen pubkey ~/.config/solana/id.json
```

或者查看密钥文件：

```bash
# Windows路径示例
type %USERPROFILE%\.config\solana\id.json
```

**注意**：密钥文件是一个JSON数组，需要使用工具转换为Base58格式。

### 私钥格式说明

- 必须是 **Base58编码** 的字符串
- 通常是一串较长的字符（约88个字符）
- 示例格式：`5Kd3N...（省略）...XYZ` 或 `AbC123...（省略）...xyz`

⚠️ **重要安全提示**：
- 私钥是敏感信息，**永远不要分享给任何人**
- 不要将私钥提交到Git仓库
- 建议使用专门的跟单钱包，不要使用主钱包
- 先用小额测试，确认无误后再增加金额

## 二、RPC节点配置

### 免费公共RPC节点（可用但有限制）

```json
{
  "rpcUrl": "https://api.mainnet-beta.solana.com"
}
```

**缺点**：
- 速率限制（每秒请求数有限）
- 可能不稳定
- 不适合高频交易

### 推荐的免费/付费RPC服务

#### 1. QuickNode（推荐，有免费额度）
```json
{
  "rpcUrl": "https://your-endpoint.solana-mainnet.quiknode.pro/YOUR_API_KEY/"
}
```
- 注册：https://www.quicknode.com/
- 提供免费额度，然后按使用付费
- 稳定可靠

#### 2. Alchemy
```json
{
  "rpcUrl": "https://solana-mainnet.g.alchemy.com/v2/YOUR_API_KEY"
}
```
- 注册：https://www.alchemy.com/
- 有免费套餐

#### 3. Helius
```json
{
  "rpcUrl": "https://mainnet.helius-rpc.com/?api-key=YOUR_API_KEY"
}
```
- 注册：https://www.helius.dev/
- 专门优化Solana

#### 4. Ankr（免费公共节点）
```json
{
  "rpcUrl": "https://rpc.ankr.com/solana"
}
```
- 免费但可能有速率限制

#### 5. 其他免费节点
```json
{
  "rpcUrl": "https://solana-api.projectserum.com"
}
```

### 如何选择RPC节点

1. **测试阶段**：使用免费公共节点即可
2. **正式运行**：建议使用付费RPC服务（QuickNode、Alchemy等）
3. **自己搭建**：如果有资源，可以运行自己的Solana节点

## 三、完整配置示例

### 示例1：使用免费RPC + 测试配置（推荐新手）

```json
{
  "rpcUrl": "https://api.mainnet-beta.solana.com",
  "privateKey": "你的Base58私钥",
  "targetAddresses": [
    "FdHEV7sRsHJch6LmnEBtzLtU28zK3Dogb9tbhXLNyyGT"
  ],
  "amountMultiplier": 0.1,
  "minAmount": 0.01,
  "maxAmount": 0.5,
  "enabled": true,
  "delayMs": 100,
  "slippage": 1.0,
  "transactionFee": 5000,
  "takeProfit": 1.05,
  "stopLoss": 0.95,
  "enableStopLoss": true,
  "enableTakeProfit": true,
  "onlyBuy": false,
  "onlySell": false
}
```

**说明**：
- `amountMultiplier: 0.1` - 只跟单10%，降低风险
- `maxAmount: 0.5` - 最大跟单0.5 SOL
- 其他参数保持默认

### 示例2：使用付费RPC + 正式配置

```json
{
  "rpcUrl": "https://your-endpoint.solana-mainnet.quiknode.pro/YOUR_API_KEY/",
  "privateKey": "你的Base58私钥",
  "targetAddresses": [
    "FdHEV7sRsHJch6LmnEBtzLtU28zK3Dogb9tbhXLNyyGT"
  ],
  "amountMultiplier": 1.0,
  "minAmount": 0.01,
  "maxAmount": 10.0,
  "enabled": true,
  "delayMs": 50,
  "slippage": 0.5,
  "transactionFee": 10000,
  "takeProfit": 1.1,
  "stopLoss": 0.9,
  "enableStopLoss": true,
  "enableTakeProfit": true,
  "onlyBuy": false,
  "onlySell": false
}
```

## 四、如何编辑配置文件

### Windows系统

1. **使用记事本**：
   - 右键点击 `config.json`
   - 选择"打开方式" → "记事本"
   - 编辑并保存

2. **使用VS Code**（推荐）：
   - 右键点击 `config.json`
   - 选择"打开方式" → "Visual Studio Code"
   - 编辑并保存（Ctrl+S）

3. **使用命令行**：
   ```powershell
   notepad config.json
   ```

### 配置检查清单

编辑完成后，确保：

- ✅ `privateKey` 已替换为你的实际私钥（Base58格式）
- ✅ `rpcUrl` 已设置为可用的RPC节点
- ✅ JSON格式正确（注意逗号、引号等）
- ✅ 金额设置合理（建议先用小金额测试）
- ✅ 止盈止损已启用（`enableStopLoss` 和 `enableTakeProfit` 为 `true`）

## 五、常见问题

### Q: 私钥格式不对怎么办？

A: 确保私钥是Base58格式。如果是从钱包导出，通常已经是正确格式。如果是从JSON文件导出，可能需要转换。

### Q: RPC连接失败怎么办？

A: 
1. 检查网络连接
2. 尝试更换其他RPC节点
3. 如果是付费RPC，检查API密钥是否正确
4. 检查RPC URL格式是否正确

### Q: 如何测试配置是否正确？

A: 运行 `npm run dev`，如果看到以下信息说明配置正确：
```
[INFO] === Solana 跟单Bot 启动 ===
[INFO] 连接到 RPC: ...
[INFO] Solana 版本: ...
[INFO] 钱包地址: ...
[INFO] 当前余额: ... SOL
```

### Q: 可以用测试网吗？

A: 虽然代码支持，但根据你的需求，建议直接在主网用小金额测试。如果要使用测试网，需要：
1. 修改 `rpcUrl` 为测试网RPC（如 `https://api.devnet.solana.com`）
2. 使用测试网钱包和测试SOL

## 六、安全建议

1. **使用专门的钱包**：不要使用主钱包，创建专门的跟单钱包
2. **小额测试**：先用0.1-0.5 SOL测试，确认无误后逐步增加
3. **定期检查**：定期查看持仓和盈亏情况
4. **备份配置**：保存配置文件的备份（但不要包含私钥）
5. **监控日志**：密切关注日志输出，及时发现异常

