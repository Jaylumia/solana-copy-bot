# 🚀 服务器部署 - 快速开始

## 📝 前提条件

- ✅ 有SSH访问权限的服务器
- ✅ 服务器已安装Node.js (或脚本会自动安装)
- ✅ 本地已安装OpenSSH客户端（Windows 10/11自带）

---

## ⚡ 3分钟快速部署

### 1️⃣ 编辑配置文件

打开 `upload-to-server.bat`，修改这几行：

```bat
set SERVER_USER=root              # 改成你的用户名
set SERVER_IP=123.45.67.89        # 改成你的服务器IP
set SERVER_PORT=22                # SSH端口，默认22
set BOT_PATH=/root/solana-copy-bot  # 部署路径
```

### 2️⃣ 编辑清理脚本（如果需要删除旧bot）

打开 `clean-and-deploy.sh`，第20行左右，修改旧bot路径：

```bash
# 旧bot的路径（请修改为你的实际路径）
OLD_BOT_PATH="/root/old-bot"  # 例如: /root/solana-bot 或 /home/ubuntu/bot
```

如果不确定旧bot路径，留空即可，脚本会自动搜索。

### 3️⃣ 双击运行

双击 `upload-to-server.bat`

脚本会自动完成所有步骤！

---

## 📊 部署过程

```
步骤 1/3: 清理服务器上的旧Bot
  ✓ 停止旧进程
  ✓ 删除旧文件
  ✓ 备份配置

步骤 2/3: 上传新Bot文件到服务器
  ✓ 上传中... (约1-3分钟)

步骤 3/3: 在服务器上安装并启动
  ✓ 安装依赖
  ✓ 编译代码
  ✓ 启动bot

✨ 部署完成！
```

---

## 🔍 验证部署

### 检查Bot状态

```bash
# SSH登录服务器
ssh root@your-server-ip

# 查看bot状态
pm2 status

# 查看日志
pm2 logs solana-copy-bot
```

应该看到类似输出：

```
┌─────┬───────────────────┬─────┬─────────┬─────┬──────────┬──────────┐
│ id  │ name              │ mode│ status  │ cpu │ memory   │ uptime   │
├─────┼───────────────────┼─────┼─────────┼─────┼──────────┼──────────┤
│ 0   │ solana-copy-bot   │ fork │ online  │ 0%  │ 50MB     │ 1m       │
└─────┴───────────────────┴─────┴─────────┴─────┴──────────┴──────────┘
```

---

## 🎯 首次部署检查清单

- [ ] 已编辑 `upload-to-server.bat` 配置
- [ ] 已配置旧bot路径（如果有的话）
- [ ] 已更新 `config.json` 中的私钥和目标地址
- [ ] 服务器防火墙允许SSH连接
- [ ] （可选）已配置服务器IP白名单

---

## 📝 常用命令速查

```bash
# SSH登录
ssh root@your-server-ip

# 查看bot状态
pm2 status

# 查看日志
pm2 logs solana-copy-bot

# 重启bot
pm2 restart solana-copy-bot

# 停止bot
pm2 stop solana-copy-bot

# 删除bot
pm2 delete solana-copy-bot

# 重新部署（在本地）
cd C:\Users\jay02\solana-copy-bot
upload-to-server.bat

# 运行网络诊断
cd /root/solana-copy-bot
npm run diagnose
```

---

## ⚠️ 常见问题

### Q: 找不到scp命令
**A:** Windows 10/11需要启用OpenSSH客户端：
```
设置 → 应用 → 可选功能 → 添加功能 → OpenSSH 客户端
```

### Q: SSH连接被拒绝
**A:** 检查：
- 服务器IP是否正确
- SSH端口是否正确（默认22）
- 防火墙是否允许SSH
- 服务器SSH服务是否运行

### Q: 上传很慢
**A:**
- 检查网络连接
- 删除 `node_modules` 目录后再上传
- 使用压缩包上传（高级）

### Q: Bot启动失败
**A:**
1. 查看日志：`pm2 logs solana-copy-bot`
2. 检查配置：`cat /root/solana-copy-bot/config.json`
3. 运行诊断：`npm run diagnose`

---

## 🎉 下一步

部署成功后：

1. **监控日志** - 确保bot正常运行
2. **测试交易** - 小额测试跟单功能
3. **设置开机自启** - `pm2 startup && pm2 save`
4. **配置告警** - 可选的Discord/Telegram通知

详细说明请查看 `SERVER_DEPLOYMENT.md`
