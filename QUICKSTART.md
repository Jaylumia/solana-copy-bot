# 快速启动指南

## 1. 安装依赖

```bash
npm install
```

## 2. 配置

复制配置示例文件：

```bash
cp config.example.json config.json
```

编辑 `config.json`，设置你的私钥：

```json
{
  "privateKey": "你的私钥Base58格式"
}
```

**重要**: 
- 私钥是敏感信息，不要分享给任何人
- 建议先用测试钱包，小额测试

## 3. 运行

```bash
npm run dev
```

## 4. 监控日志

Bot会输出详细的日志信息：
- 检测到的交易
- 跟单执行情况
- 持仓信息
- 止盈止损触发

## 5. 停止

按 `Ctrl+C` 停止bot

## 配置说明

### 基础配置
- `targetAddresses`: 已默认配置目标地址 `FdHEV7sRsHJch6LmnEBtzLtU28zK3Dogb9tbhXLNyyGT`
- `amountMultiplier`: 1.0 表示100%跟单，0.5表示50%跟单

### 风险控制
- `slippage`: 1.0 表示1%滑点
- `takeProfit`: 1.05 表示5%利润时止盈
- `stopLoss`: 0.95 表示5%亏损时止损

### 建议设置（小金额测试）
```json
{
  "amountMultiplier": 0.1,
  "minAmount": 0.01,
  "maxAmount": 0.5,
  "slippage": 1.0,
  "takeProfit": 1.05,
  "stopLoss": 0.95
}
```

## 注意事项

1. **先用小金额测试**: 建议从0.1 SOL开始
2. **观察日志**: 确保跟单逻辑正确
3. **检查持仓**: 定期查看持仓情况
4. **网络稳定**: 确保RPC连接稳定
5. **私钥安全**: 永远不要泄露私钥

## 常见问题

### Q: 交易失败怎么办？
A: 检查余额是否充足，滑点设置是否合理，网络是否稳定

### Q: 如何查看持仓？
A: Bot会每5分钟输出持仓信息，也可以查看日志

### Q: 止盈止损不工作？
A: 检查 `enableStopLoss` 和 `enableTakeProfit` 是否设置为 `true`

### Q: 如何调整跟单金额？
A: 修改 `amountMultiplier` 参数，例如 0.5 表示跟单50%

