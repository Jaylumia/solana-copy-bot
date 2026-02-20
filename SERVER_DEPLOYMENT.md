# 🚀 服务器部署指南

## 快速部署（3步完成）

### 方法1：使用Windows脚本（推荐）

#### 第一步：配置服务器信息

编辑 `upload-to-server.bat`，修改以下内容：

```bat
set SERVER_USER=root           # 改为你的服务器用户名
set SERVER_IP=123.45.67.89     # 改为你的服务器IP
set SERVER_PORT=22             # SSH端口（默认22）
set BOT_PATH=/root/solana-copy-bot  # 部署路径
```

#### 第二步：运行部署脚本

双击运行 `upload-to-server.bat`

脚本会自动：
1. ✅ 停止并删除旧的bot
2. ✅ 上传新bot文件
3. ✅ 安装依赖
4. ✅ 启动bot

#### 第三步：查看日志

```bash
ssh root@your-server-ip
pm2 logs solana-copy-bot
```

---

### 方法2：手动部署

#### 第一步：上传文件

```bash
# 在本地Windows PowerShell或CMD中运行
cd C:\Users\jay02\solana-copy-bot

# 上传到服务器
scp -r ./ root@your-server-ip:/root/solana-copy-bot/
```

#### 第二步：SSH登录服务器

```bash
ssh root@your-server-ip
```

#### 第三步：运行部署脚本

```bash
cd /root/solana-copy-bot
bash clean-and-deploy.sh
```

---

## 📋 脚本功能说明

### `clean-and-deploy.sh` （服务器端脚本）

自动完成以下任务：

1. **系统检测** - 识别Linux发行版
2. **清理旧bot** - 停止进程、删除旧文件、备份配置
3. **安装依赖** - Node.js, npm, TypeScript, PM2
4. **安装bot** - npm install
5. **启动bot** - 使用PM2或nohup

**支持的系统：**
- ✅ Ubuntu / Debian
- ✅ CentOS / RHEL
- ✅ 其他Linux发行版（通用模式）

### `upload-to-server.bat` （Windows端脚本）

自动完成以下任务：

1. **上传脚本** - 上传clean-and-deploy.sh到服务器
2. **清理旧bot** - 远程执行清理脚本
3. **上传文件** - 使用rsync或scp上传bot文件
4. **安装启动** - 远程执行安装和启动

---

## 🔧 常见操作

### 查看Bot状态

```bash
ssh root@your-server-ip
pm2 status
```

### 查看实时日志

```bash
pm2 logs solana-copy-bot
# 或查看最后100行
pm2 logs solana-copy-bot --lines 100
```

### 重启Bot

```bash
pm2 restart solana-copy-bot
```

### 停止Bot

```bash
pm2 stop solana-copy-bot
```

### 删除Bot

```bash
pm2 delete solana-copy-bot
```

### 更新Bot

```bash
# 方法1: 使用PM2
cd /root/solana-copy-bot
git pull  # 如果使用git
pm2 restart solana-copy-bot

# 方法2: 重新上传
# 在本地重新运行 upload-to-server.bat
```

---

## 📁 服务器上的目录结构

```
/root/solana-copy-bot/
├── src/                    # 源代码
├── node_modules/           # 依赖包
├── config.json            # 配置文件
├── package.json           # 项目配置
├── clean-and-deploy.sh    # 部署脚本
├── bot.log                # 日志文件（如果不用PM2）
└── dist/                  # 编译后的代码
```

---

## ⚙️ 配置说明

### 修改配置

```bash
ssh root@your-server-ip
cd /root/solana-copy-bot
nano config.json  # 或使用 vi config.json
```

修改后重启：
```bash
pm2 restart solana-copy-bot
```

### 设置开机自启

```bash
pm2 startup
pm2 save
```

---

## 🔍 故障排查

### Bot无法启动

1. 检查Node.js版本
```bash
node --version  # 需要 >= 14.x
```

2. 检查配置文件
```bash
cat /root/solana-copy-bot/config.json
```

3. 查看错误日志
```bash
pm2 logs solana-copy-bot --err
```

### 网络连接问题

在服务器上运行网络诊断：
```bash
cd /root/solana-copy-bot
npm run diagnose
```

### 清理并重新部署

```bash
cd /root/solana-copy-bot
bash clean-and-deploy.sh
```

---

## 🔐 安全建议

1. **使用防火墙**
```bash
ufw allow 22    # SSH
ufw allow 80    # HTTP (如果需要)
ufw enable
```

2. **创建非root用户**（推荐）
```bash
adduser botuser
usermod -aG sudo botuser
# 然后用botuser运行bot
```

3. **定期备份**
```bash
# 备份配置文件
cp /root/solana-copy-bot/config.json ~/backup/
```

---

## 📞 获取帮助

如果遇到问题：

1. 查看日志：`pm2 logs solana-copy-bot`
2. 运行诊断：`npm run diagnose`
3. 检查配置：`cat config.json`

---

## ✨ 优势

相比本地运行，服务器部署的优势：

- ✅ **无需配置代理** - 海外服务器直接访问Jupiter API
- ✅ **24/7运行** - 不受本地电脑开关机影响
- ✅ **更稳定** - 服务器网络更稳定，延迟更低
- ✅ **易于管理** - 使用PM2或systemd管理进程
- ✅ **自动重启** - PM2自动重启崩溃的进程
