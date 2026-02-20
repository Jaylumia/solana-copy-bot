# Solana Copy Trading Bot (基于QuickNode最佳实践)

## ⚠️ 免责声明

**本软件仅供教育目的使用。**

加密货币交易存在极高风险，可能导致全部资金损失。使用本软件的风险完全由用户自行承担。作者不对任何资金损失负责。

**使用前请务必：**
1. 在测试网络上充分测试
2. 从小额开始
3. 了解当地法律法规
4. 咨询财务顾问

---

## 功能特性

✅ **实时监控** - 监控目标钱包的Solana交易
✅ **自动跟单** - 自动复制买入交易
✅ **QuickNode API** - 使用QuickNode Pump API执行交易
✅ **测试模式** - 默认启用测试模式，安全测试功能
✅ **安全审计** - 已通过安全审计，无已知漏洞
✅ **止盈止损** - 可选的自动止盈止损功能

---

## 安装

### 前置要求

- Node.js >= 18.0.0
- npm >= 9.0.0
- Solana钱包（已有余额）

### 安装步骤

```bash
# 1. 克隆仓库
git clone <your-repo-url>
cd solana-copy-bot

# 2. 安装依赖
npm install

# 3. 编译TypeScript
npm run build
```

---

## 配置

### 创建配置文件

创建 `config.json` 文件：

```json
{
  "rpcUrl": "https://api.mainnet-beta.solana.com",
  "privateKey": "你的Base58格式私钥",
  "targetAddresses": [
    "要跟单的目标钱包地址1",
    "要跟单的目标钱包地址2"
  ],
  "amountMultiplier": 1.0,
  "minAmount": 0.01,
  "maxAmount": 10.0,
  "enabled": true,
  "delayMs": 100,
  "slippage": 1.0,
  "transactionFee": 5000,
  "takeProfit": 1.5,
  "stopLoss": 0.7,
  "enableStopLoss": true,
  "enableTakeProfit": true,
  "onlyBuy": false,
  "onlySell": false,
  "tradingMode": "auto"
}
```

### 配置说明

| 参数 | 类型 | 说明 | 默认值 |
|------|------|------|--------|
| `rpcUrl` | string | Solana RPC端点 | - |
| `privateKey` | string | 钱包私钥（Base58） | - |
| `targetAddresses` | string[] | 要跟单的目标地址列表 | - |
| `amountMultiplier` | number | 跟单金额倍数 | 1.0 |
| `minAmount` | number | 最小跟单金额（SOL） | 0.01 |
| `maxAmount` | number | 最大跟单金额（SOL） | 10.0 |
| `enabled` | boolean | 是否启用跟单 | true |
| `delayMs` | number | 跟单延迟（毫秒） | 100 |
| `slippage` | number | 滑点容忍度（%） | 1.0 |
| `transactionFee` | number | 交易手续费（lamports） | 5000 |
| `takeProfit` | number | 止盈比例 | 1.5 |
| `stopLoss` | number | 止损比例 | 0.7 |
| `enableStopLoss` | boolean | 启用止损 | true |
| `enableTakeProfit` | boolean | 启用止盈 | true |
| `onlyBuy` | boolean | 只跟买入 | false |
| `onlySell` | boolean | 只跟卖出 | false |
| `tradingMode` | string | 交易模式 | "auto" |

---

## 使用方法

### 测试模式（推荐首次使用）

```bash
# 默认启用测试模式
npm run dev

# 或明确指定
TEST_MODE=true npm run dev
```

**测试模式特点：**
- ✅ 不会执行实际交易
- ✅ 记录所有模拟交易到日志
- ✅ 验证配置和连接
- ✅ 测试监控功能

### 实际交易模式

```bash
# ⚠️ 警告：将执行真实交易！
TEST_MODE=false npm run dev
```

⚠️ **注意：** 只有在充分测试后才使用实际交易模式！

---

## 项目结构

```
solana-copy-bot/
├── src/
│   ├── index.ts              # 主入口
│   ├── config.ts             # 配置管理
│   ├── logger.ts             # 日志系统
│   ├── quickNodeBot.ts       # 核心交易逻辑（基于QuickNode）
│   ├── pumpHybridTrader.ts   # Pump API交易器
│   ├── transactionMonitor.ts # 交易监控
│   ├── transactionParser.ts  # 交易解析
│   ├── positionManager.ts    # 持仓管理
│   └── httpClient.ts         # HTTP客户端
├── dist/                     # 编译输出
├── config.json               # 配置文件（不提交到git）
├── package.json
├── tsconfig.json
├── SECURITY_AUDIT_REPORT.md  # 安全审计报告
└── README.md
```

---

## 工作原理

### 1. 监控阶段
```
目标钱包 -> Solana RPC -> WebSocket订阅 -> 交易监控器
```

### 2. 解析阶段
```
交易数据 -> 解析器 -> 提取交易信息（类型、金额、代币）
```

### 3. 决策阶段
```
交易信息 -> 过滤条件 -> 是否跟单？
                    ├─ 金额限制
                    ├─ 交易类型过滤
                    └─ 余额检查
```

### 4. 执行阶段
```
跟单决策 -> QuickNode Pump API -> 获取交易 -> 签名 -> 发送 -> 确认
```

---

## 安全措施

### ✅ 已实现的安全特性

1. **本地签名** - 私钥永不离开本地机器
2. **测试模式** - 默认启用，防止意外资金损失
3. **交易限额** - 最小/最大金额限制
4. **余额检查** - 执行前检查账户余额
5. **防重放攻击** - 每次签名使用新的blockhash
6. **错误处理** - 完整的异常处理和日志记录
7. **审计通过** - 无已知安全漏洞

### 🔒 安全最佳实践

```bash
# 1. 使用环境变量（推荐）
export PRIVATE_KEY="your_base58_private_key"

# 2. 不要将敏感文件提交到git
git update-index --assume-unchanged config.json

# 3. 定期备份持仓数据
cp positions.json positions.backup.json

# 4. 监控日志文件
tail -f combined.log
```

---

## 日志和监控

### 日志文件

- `combined.log` - 所有日志
- `error.log` - 错误日志
- `pump_fun_swaps.json` - 交易记录

### 查看实时日志

```bash
# Linux/Mac
tail -f combined.log

# Windows PowerShell
Get-Content combined.log -Wait
```

### 查看交易记录

```bash
cat pump_fun_swaps.json | grep '"event"'
```

---

## 故障排除

### 问题：无法连接到RPC

**解决方案：**
```json
// config.json
{
  "rpcUrl": "https://api.mainnet-beta.solana.com"
  // 或使用付费RPC如 QuickNode, Helius, Alchemy
}
```

### 问题：交易失败

**可能原因：**
1. 余额不足
2. 滑点设置过低
3. 网络拥堵

**解决方案：**
```json
{
  "slippage": 2.0,  // 增加滑点
  "maxAmount": 0.05  // 减少交易金额
}
```

### 问题：监控不到交易

**检查清单：**
1. 目标地址是否正确
2. RPC端点是否稳定
3. 网络连接是否正常

```bash
# 测试RPC连接
curl -X POST https://api.mainnet-beta.solana.com \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"getHealth"}'
```

---

## 性能优化

### 使用高性能RPC

免费RPC有速率限制。建议使用：

1. **QuickNode** - [quicknode.com](https://www.quicknode.com)
2. **Helius** - [helius.dev](https://www.helius.dev)
3. **Alchemy** - [alchemy.com](https://www.alchemy.com)

### 代理配置

如果需要使用代理：

```json
// config.json
{
  "network": {
    "proxy": "http://proxy-host:port",
    "timeout": 30000
  }
}
```

---

## 开发

### 构建项目

```bash
npm run build
```

### 运行诊断

```bash
npm run diagnose
```

### 运行测试

```bash
# TODO: 添加测试
npm test
```

---

## 贡献

欢迎贡献！请遵循以下步骤：

1. Fork项目
2. 创建特性分支 (`git checkout -b feature/AmazingFeature`)
3. 提交更改 (`git commit -m 'Add some AmazingFeature'`)
4. 推送到分支 (`git push origin feature/AmazingFeature`)
5. 开启Pull Request

---

## 更新日志

### v1.0.0 (2026-01-05)

- ✅ 基于QuickNode最佳实践重写
- ✅ 安全审计通过（0个已知漏洞）
- ✅ 添加测试模式
- ✅ 改进错误处理
- ✅ 简化代码结构
- ✅ 完整的安全审计报告

---

## 许可证

ISC License

---

## 参考资料

- [QuickNode Pump.fun教程](https://www.quicknode.com/guides/solana-development/defi/pump-fun-copy-trade)
- [Solana Web3.js文档](https://solana-labs.github.io/solana-web3.js/)
- [Pump.fun官方文档](https://pump.fun)
- [安全审计报告](./SECURITY_AUDIT_REPORT.md)

---

## 支持

如有问题或建议，请：

1. 查看[安全审计报告](./SECURITY_AUDIT_REPORT.md)
2. 提交GitHub Issue
3. 查阅QuickNode文档

---

**⚠️ 再次提醒：本软件仅供教育目的。使用本软件的任何损失由用户自行承担。**

---

**Made with ❤️ based on QuickNode Best Practices**
