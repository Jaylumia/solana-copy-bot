# 🎯 立即开始部署到AWS服务器

## 📁 你现在拥有的文件

```
C:\Users\jay02\solana-copy-bot\
├── 📜 upload-to-server.bat          ⭐ 双击这个开始部署！
├── 📜 clean-and-deploy.sh           # 服务器端清理脚本
├── 📖 DEPLOY_AWS_GUIDE.md           # AWS详细部署指南
├── 📋 DEPLOYMENT_CHECKLIST.md       # 部署检查清单
├── 📖 SERVER_DEPLOYMENT.md          # 完整部署文档
├── 📖 QUICK_START_SERVER.md         # 快速开始指南
└── 🔑 lumiasol1.pem                 # AWS密钥文件（需要你提供）
```

---

## ⚡ 3步完成部署

### ✅ 第1步：确认密钥文件位置

**检查密钥文件是否存在：**

打开PowerShell或CMD，运行：
```cmd
dir C:\Users\jay02\solana-copy-bot\lumiasol1.pem
```

**如果存在：** ✅ 继续第2步

**如果不存在：**
找到你的 `lumiasol1.pem` 文件，复制到项目目录：
```cmd
copy "你的密钥路径\lumiasol1.pem" C:\Users\jay02\solana-copy-bot\
```

---

### ✅ 第2步：验证SSH连接

打开PowerShell，运行：
```cmd
cd C:\Users\jay02\solana-copy-bot
ssh -i lumiasol1.pem ubuntu@63.178.122.248
```

**成功标志：**
```
Welcome to Ubuntu...
ubuntu@ip-xxx:~$
```

看到这个提示符说明连接成功！

输入 `exit` 退出SSH，继续第3步。

---

### ✅ 第3步：一键部署

**双击运行：** `upload-to-server.bat`

等待脚本自动完成：
- ✅ 上传文件到服务器
- ✅ 安装依赖
- ✅ 启动bot

---

## 🔍 验证部署成功

### 方法1：使用命令行

```cmd
ssh -i lumiasol1.pem ubuntu@63.178.122.248
pm2 status
```

应该看到：
```
┌─────┬──────────────────┬─────┬─────────┬─────┐
│ id  │ name              │ mode│ status  │ cpu │
├─────┼──────────────────┼─────┼─────────┼─────┤
│ 0   │ solana-copy-bot   │ fork │ online  │ 0%  │
└─────┴──────────────────┴─────┴─────────┴─────┘
```

### 方法2：查看日志

```bash
pm2 logs solana-copy-bot
```

应该看到：
```
[INFO] === Solana 跟单Bot 启动 ===
[INFO] 连接到 RPC: ...
[INFO] 钱包地址: ...
[INFO] 正在运行中...
```

### 方法3：网络诊断

```bash
cd /home/ubuntu/solana-copy-bot
npm run diagnose
```

**重点检查：**
- ✅ Jupiter API：应该显示"连接成功"（服务器上无需代理！）
- ✅ RPC节点连接：应该成功
- ✅ Solana网络：应该正常

---

## 🎉 部署成功后的好处

### 相比本地运行：

| 特性 | 本地（需要VPN） | 服务器（AWS） |
|------|----------------|---------------|
| **Jupiter API** | ❌ 需要配置代理 | ✅ 直接访问 |
| **网络稳定性** | ⚠️ VPN断线影响 | ✅ 24/7稳定 |
| **运行时间** | ⚠️ 随本地开关机 | ✅ 全天候运行 |
| **延迟** | ⚠️ 可能较高 | ✅ 服务器网络好 |
| **维护** | ❌ 需要手动管理 | ✅ PM2自动管理 |

**最大优势：服务器在国外，Jupiter API无需任何代理配置！** 🚀

---

## 📊 常用管理命令

```bash
# SSH登录
ssh -i lumiasol1.pem ubuntu@63.178.122.248

# 查看bot状态
pm2 status

# 查看实时日志
pm2 logs solana-copy-bot

# 重启bot
pm2 restart solana-copy-bot

# 停止bot
pm2 stop solana-copy-bot

# 查看网络诊断
cd /home/ubuntu/solana-copy-bot
npm run diagnose

# 编辑配置
nano config.json

# 退出
exit
```

---

## 📞 遇到问题？

### 问题1：无法SSH连接

**检查：**
1. 密钥文件是否在项目目录
2. 密钥文件名是否正确（lumiasol1.pem）
3. 尝试手动连接测试

### 问题2：部署脚本运行失败

**解决方案：**
1. 查看错误信息
2. 检查网络连接
3. 手动上传文件：
   ```cmd
   scp -i lumiasol1.pem -r . ubuntu@63.178.122.248:/home/ubuntu/solana-copy-bot/
   ```

### 问题3：Bot启动失败

**解决方案：**
```bash
ssh -i lumiasol1.pem ubuntu@63.178.122.248

# 查看错误日志
pm2 logs solana-copy-bot --err

# 重新安装
cd /home/ubuntu/solana-copy-bot
rm -rf node_modules
npm install

# 重启
pm2 restart solana-copy-bot
```

---

## 📚 详细文档

如果需要更多信息，查看：

- **DEPLOY_AWS_GUIDE.md** - AWS详细部署指南
- **DEPLOYMENT_CHECKLIST.md** - 部署检查清单
- **SERVER_DEPLOYMENT.md** - 完整部署文档
- **QUICK_START_SERVER.md** - 快速开始指南

---

## ✨ 准备好了吗？

**确认密钥文件在项目目录，然后：**

🚀 **双击 `upload-to-server.bat` 开始部署！**

---

## 🎯 部署成功后的下一步

1. **设置开机自启**
   ```bash
   pm2 startup
   pm2 save
   ```

2. **配置定期检查**
   - 每天查看日志
   - 每周检查持仓

3. **小额测试**
   - 先用小金额测试
   - 确认跟单正常

4. **监控运行**
   - PM2监控：`pm2 monit`
   - 日志监控：`pm2 logs solana-copy-bot`

**祝你部署成功！** 🎉
