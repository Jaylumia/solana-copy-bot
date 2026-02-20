# ✅ 部署前检查清单

## 📋 准备工作

### 1. 密钥文件检查

- [ ] **密钥文件存在**
  ```cmd
  dir C:\Users\jay02\solana-copy-bot\lumiasol1.pem
  ```
  应该看到：lumiasol1.pem

- [ ] **密钥文件在正确位置**
  - 位置：`C:\Users\jay02\solana-copy-bot\lumiasol1.pem`
  - 如果不在，复制过去：
  ```cmd
  copy "你的密钥路径\lumiasol1.pem" C:\Users\jay02\solana-copy-bot\
  ```

### 2. 配置文件检查

- [ ] **config.json 已配置**
  ```json
  {
    "rpcUrl": "你的RPC节点",
    "privateKey": "你的私钥",
    "targetAddresses": ["BcvXND8eifmhfzJrLh9Xz4vB7UxxjeiZCHc2chrCAkex"],
    "amountMultiplier": 0.5,
    ...
  }
  ```

- [ ] **私钥正确**（Base58格式）
- [ ] **目标地址正确**
- [ ] **跟单金额合理**（建议小金额测试）

### 3. 脚本配置检查

- [ ] **upload-to-server.bat 已配置**
  - ✅ 服务器IP：63.178.122.248
  - ✅ 用户名：ubuntu
  - ✅ 密钥：lumiasol1.pem
  - ✅ 部署路径：/home/ubuntu/solana-copy-bot

---

## 🚀 部署步骤

### 步骤1：测试SSH连接

```cmd
cd C:\Users\jay02\solana-copy-bot
ssh -i lumiasol1.pem ubuntu@63.178.122.248
```

- [ ] **能够成功连接**
- [ ] **看到ubuntu@ip-xxx的提示符**

如果连接失败：
1. 检查密钥文件路径
2. 确认密钥文件名正确
3. 检查AWS安全组设置

连接成功后输入 `exit` 退出

### 步骤2：运行部署脚本

- [ ] **双击运行 `upload-to-server.bat`**
- [ ] **看到部署过程**

预期输出：
```
步骤 1/3: 清理服务器上的旧Bot
  ✓ 清理完成

步骤 2/3: 上传新Bot文件到服务器
  ✓ 上传中... (进度条)

步骤 3/3: 在服务器上安装并启动
  ✓ 安装依赖
  ✓ 编译代码
  ✓ 启动bot

✨ 部署完成！
```

### 步骤3：验证部署

```cmd
ssh -i lumiasol1.pem ubuntu@63.178.122.248
pm2 status
```

- [ ] **看到bot状态为 online**
- [ ] **CPU使用正常（0-5%）**
- [ ] **内存使用正常（50-150MB）**

```cmd
pm2 logs solana-copy-bot
```

- [ ] **看到启动日志**
- [ ] **看到 "正在运行中..."**
- [ ] **没有大量错误信息**

---

## 🔍 部署后验证

### 1. 网络诊断测试

```bash
ssh -i lumiasol1.pem ubuntu@63.178.122.248
cd /home/ubuntu/solana-copy-bot
npm run diagnose
```

- [ ] **RPC节点连接：✅**
- [ ] **Jupiter API：✅** （这个在服务器上应该成功！）
- [ ] **Solana网络：✅**
- [ ] **WebSocket连接：✅**

### 2. 配置验证

```bash
cat config.json
```

- [ ] **配置信息正确**
- [ ] **私钥安全**（不要泄露）
- [ ] **目标地址正确**

### 3. 功能测试

- [ ] **检测到新交易时能够跟单**
- [ ] **止盈止损功能正常**
- [ ] **日志输出正常**

---

## ⚠️ 常见问题排查

### 问题A：SSH连接失败

**症状：**
```
Permission denied (publickey)
```

**解决方案：**
1. 检查密钥文件路径
2. 确认密钥文件名正确（lumiasol1.pem）
3. 尝试使用完整路径：
   ```cmd
   ssh -i "C:\Users\jay02\solana-copy-bot\lumiasol1.pem" ubuntu@63.178.122.248
   ```

### 问题B：密钥权限错误（Windows）

**症状：**
```
WARNING: UNPROTECTED PRIVATE KEY FILE!
```

**解决方案：**
Windows通常不需要处理，如果出现：
1. 右键点击 lumiasol1.pem
2. 属性 → 安全
3. 禁用继承
4. 删除其他用户，只保留你的用户

### 问题C：上传失败

**症状：**
```
[错误] 文件上传失败
```

**解决方案：**
1. 检查网络连接
2. 确认服务器IP正确
3. 尝试手动上传：
   ```cmd
   scp -i lumiasol1.pem -r C:\Users\jay02\solana-copy-bot\* ubuntu@63.178.122.248:/home/ubuntu/solana-copy-bot/
   ```

### 问题D：Bot启动失败

**症状：**
```
pm2 status 显示 errored 或 stopped
```

**解决方案：**
1. 查看错误日志：
   ```bash
   pm2 logs solana-copy-bot --err
   ```
2. 检查配置文件：
   ```bash
   cat /home/ubuntu/solana-copy-bot/config.json
   ```
3. 重新安装：
   ```bash
   cd /home/ubuntu/solana-copy-bot
   rm -rf node_modules
   npm install
   pm2 restart solana-copy-bot
   ```

### 问题E：Jupiter API仍然失败

**症状：**
服务器上运行诊断，Jupiter API仍然失败

**解决方案：**
1. 检查服务器网络：
   ```bash
   curl https://quote-api.jup.ag/v6
   ```
2. 如果curl成功，说明网络正常
3. 检查防火墙设置
4. 尝试重启服务器网络服务

---

## 🎯 成功标志

看到以下所有项，说明部署完全成功：

```
✅ SSH能够正常连接
✅ PM2显示bot状态为 online
✅ 日志显示 "正在运行中..."
✅ 网络诊断显示Jupiter API连接成功
✅ 没有大量错误日志
✅ CPU和内存使用正常
```

---

## 📞 获取帮助

如果遇到问题：

1. **查看日志**
   ```bash
   pm2 logs solana-copy-bot
   ```

2. **运行诊断**
   ```bash
   npm run diagnose
   ```

3. **检查配置**
   ```bash
   cat config.json
   ```

4. **重启bot**
   ```bash
   pm2 restart solana-copy-bot
   ```

---

## 🎉 部署完成后

1. **设置开机自启**
   ```bash
   pm2 startup
   pm2 save
   ```

2. **配置告警**（可选）
   - 配置Discord webhook通知
   - 配置Telegram bot通知

3. **定期检查**
   - 每天查看日志
   - 每周查看持仓
   - 定期更新依赖

---

## ✨ 准备好了吗？

检查完以上所有项目后，就可以开始部署了！

**一键部署：双击 `upload-to-server.bat`**

🚀 祝你部署成功！
