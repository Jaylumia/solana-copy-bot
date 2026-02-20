# 🚀 AWS EC2 部署指南 - 你的服务器配置

## 📋 服务器信息

```
服务器类型: AWS EC2 (Ubuntu)
IP地址: 63.178.122.248
用户名: ubuntu
SSH密钥: lumiasol1.pem
```

---

## ⚡ 快速部署（3步）

### 第1步：准备密钥文件

**重要：** 确保 `lumiasol1.pem` 密钥文件在正确的位置

1. 密钥文件应该在：`C:\Users\jay02\solana-copy-bot\lumiasol1.pem`
2. 如果在其他位置，复制到项目目录：

```cmd
copy "你的密钥路径\lumiasol1.pem" C:\Users\jay02\solana-copy-bot\
```

3. 验证密钥权限（Windows会自动处理）

### 第2步：检查配置（已完成✅）

脚本已经配置好：
- ✅ 服务器IP：63.178.122.248
- ✅ 用户名：ubuntu
- ✅ 密钥文件：lumiasol1.pem
- ✅ 部署路径：/home/ubuntu/solana-copy-bot

### 第3步：运行部署

双击运行 `upload-to-server.bat`

脚本会自动：
1. ✅ 连接到AWS服务器
2. ✅ 搜索并删除旧bot
3. ✅ 上传新bot文件
4. ✅ 安装Node.js和依赖
5. ✅ 启动bot

---

## 🔍 手动连接到服务器

如果需要手动操作：

### 使用命令行

```bash
cd C:\Users\jay02\solana-copy-bot
ssh -i lumiasol1.pem ubuntu@63.178.122.248
```

### 常用服务器命令

```bash
# 查看bot状态
pm2 status

# 查看日志
pm2 logs solana-copy-bot

# 重启bot
pm2 restart solana-copy-bot

# 停止bot
pm2 stop solana-copy-bot

# 查看当前目录
pwd
# 应该显示: /home/ubuntu/solana-copy-bot

# 查看文件列表
ls -la

# 运行网络诊断
npm run diagnose

# 编辑配置文件
nano config.json
# 保存: Ctrl+O, Enter, Ctrl+X

# 退出SSH
exit
```

---

## 🗑️  清理旧Bot

如果服务器上有旧的bot需要删除，脚本会自动：

1. **搜索常见位置：**
   - `/home/ubuntu/solana-bot`
   - `/home/ubuntu/solana-copy-bot`
   - `/home/ubuntu/bot`
   - `/home/ubuntu/trading-bot`

2. **停止进程：**
   - 停止PM2管理的进程
   - 停止node进程

3. **备份配置：**
   - 自动备份config.json到 `~/bot-backup-日期时间/`

4. **删除文件：**
   - 删除旧bot目录

### 手动清理（如果需要）

```bash
# SSH登录
ssh -i lumiasol1.pem ubuntu@63.178.122.248

# 停止所有PM2进程
pm2 stop all
pm2 delete all

# 查看运行中的bot进程
ps aux | grep bot

# 停止特定进程（替换<PID>）
kill <PID>

# 删除旧bot目录（谨慎操作）
rm -rf /home/ubuntu/old-bot-path

# 查看剩余空间
df -h
```

---

## 📊 验证部署

部署完成后，运行以下命令验证：

```bash
# 1. SSH登录
ssh -i lumiasol1.pem ubuntu@63.178.122.248

# 2. 检查bot状态
pm2 status

# 应该看到：
# ┌─────┬──────────────────┬─────┬─────────┬─────┬──────────┬──────────┐
# │ id  │ name              │ mode│ status  │ cpu │ memory   │ uptime   │
# ├─────┼──────────────────┼─────┼─────────┼─────┼──────────┼──────────┤
# │ 0   │ solana-copy-bot   │ fork │ online  │ 0%  │ 50MB     │ 1m       │
# └─────┴──────────────────┴─────┴─────────┴─────┴──────────┴──────────┘

# 3. 查看日志
pm2 logs solana-copy-bot

# 应该看到：
# [INFO] === Solana 跟单Bot 启动 ===
# [INFO] 连接到 RPC: ...
# [INFO] 钱包地址: ...
# [INFO] 开始监控 1 个目标地址

# 4. 运行网络诊断（可选）
cd /home/ubuntu/solana-copy-bot
npm run diagnose

# 应该看到Jupiter API连接成功（因为服务器在国外）
```

---

## ⚙️ 配置文件位置

服务器上的配置文件：
```
/home/ubuntu/solana-copy-bot/config.json
```

### 修改配置

```bash
# SSH登录
ssh -i lumiasol1.pem ubuntu@63.178.122.248

# 编辑配置
nano /home/ubuntu/solana-copy-bot/config.json

# 修改后重启bot
pm2 restart solana-copy-bot
```

---

## 🔐 安全建议

### 1. 设置密钥权限（Linux/Mac）

如果在Linux/Mac上操作：
```bash
chmod 400 lumiasol1.pem
```

Windows会自动处理权限。

### 2. 配置AWS安全组

确保AWS安全组允许：
- **SSH (端口22)** - 你的IP地址
- **不要开放其他端口**（除非必要）

### 3. 定期更新

```bash
# SSH登录
ssh -i lumiasol1.pem ubuntu@63.178.122.248

# 更新系统
sudo apt update && sudo apt upgrade -y

# 更新Node.js依赖
cd /home/ubuntu/solana-copy-bot
npm update
```

---

## 📈 监控Bot

### 设置PM2开机自启

```bash
# SSH登录
ssh -i lumiasol1.pem ubuntu@63.178.122.248

# 设置开机自启
pm2 startup
pm2 save
```

### 监控CPU和内存

```bash
# 实时监控
pm2 monit

# 查看详细信息
pm2 show solana-copy-bot
```

### 查看历史日志

```bash
# 查看最近100行日志
pm2 logs solana-copy-bot --lines 100

# 查看错误日志
pm2 logs solana-copy-bot --err

# 清空日志
pm2 flush
```

---

## 🆘 故障排查

### 问题1：无法连接到服务器

```
解决方案：
1. 检查密钥文件位置
2. 确认密钥文件名是 lumiasol1.pem
3. 检查AWS安全组是否允许SSH（端口22）
4. 尝试手动SSH连接测试
```

### 问题2：权限被拒绝

```
解决方案：
1. 确保密钥文件在项目目录
2. Windows会自动处理.pem权限
3. 检查密钥文件是否损坏
```

### 问题3：Bot启动失败

```bash
# SSH登录查看详细错误
ssh -i lumiasol1.pem ubuntu@63.178.122.248
cd /home/ubuntu/solana-copy-bot
pm2 logs solana-copy-bot --err

# 检查配置文件
cat config.json

# 重新安装依赖
rm -rf node_modules
npm install

# 重启bot
pm2 restart solana-copy-bot
```

### 问题4：网络诊断失败

```bash
# 服务器上应该可以通过（无需代理）
cd /home/ubuntu/solana-copy-bot
npm run diagnose

# Jupiter API应该显示：✅ 连接成功
# 如果仍然失败，检查服务器网络
```

---

## 🎉 部署成功标志

看到以下内容说明部署成功：

```
✅ Bot状态: online
✅ Jupiter API: 连接成功
✅ RPC连接: 正常
✅ 正在监控目标地址
✅ 止盈止损已启动
```

恭喜！你的bot现在正在AWS服务器上24/7运行！🚀

---

## 📞 快速命令参考

```bash
# SSH登录
ssh -i lumiasol1.pem ubuntu@63.178.122.248

# 查看状态
pm2 status

# 查看日志
pm2 logs solana-copy-bot

# 重启
pm2 restart solana-copy-bot

# 网络诊断
cd /home/ubuntu/solana-copy-bot && npm run diagnose

# 退出
exit
```
