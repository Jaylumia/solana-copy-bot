# Ubuntu 快速启动指南

## 📋 完整步骤

### 步骤 1: 安装 Node.js

```bash
# 更新系统包
sudo apt update

# 安装 Node.js 20.x（LTS版本）
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs

# 验证安装
node --version  # 应该显示 v20.x.x
npm --version   # 应该显示 10.x.x
```

**注意**: 如果已经安装了 Node.js，可以跳过此步骤。

### 步骤 2: 上传代码到服务器

#### 选项 A: 使用 Git（推荐）

```bash
# 克隆仓库
git clone <your-repo-url> solana-copy-bot
cd solana-copy-bot
```

#### 选项 B: 使用 SCP（从 Windows 上传）

在 Windows PowerShell 中：

```powershell
# 压缩项目（排除 node_modules）
Compress-Archive -Path C:\Users\jay02\solana-copy-bot\* -DestinationPath solana-copy-bot.zip -Exclude node_modules

# 上传到 Ubuntu（替换为你的服务器信息）
scp solana-copy-bot.zip username@your-server-ip:/home/username/
```

在 Ubuntu 上：

```bash
# 解压
unzip solana-copy-bot.zip -d solana-copy-bot
cd solana-copy-bot
```

#### 选项 C: 使用 SFTP 工具

使用 FileZilla、WinSCP 等工具上传整个项目文件夹。

### 步骤 3: 进入项目目录

```bash
cd solana-copy-bot
```

### 步骤 4: 运行部署脚本

```bash
# 给脚本添加执行权限
chmod +x deploy-to-ubuntu.sh

# 运行部署脚本
bash deploy-to-ubuntu.sh
```

**脚本会自动：**
- ✅ 检查 Node.js 和 npm
- ✅ 创建配置文件（如果不存在）
- ✅ 安装项目依赖
- ✅ 检查 TypeScript 编译

### 步骤 5: 编辑配置文件

```bash
nano config.json
```

**必须配置的项：**

```json
{
  "rpcUrl": "https://mainnet.helius-rpc.com/?api-key=YOUR_API_KEY",
  "privateKey": "YOUR_PRIVATE_KEY_BASE58",
  "targetAddresses": ["FdHEV7sRsHJch6LmnEBtzLtU28zK3Dogb9tbhXLNyyGT"],
  "amountMultiplier": 0.5,
  "minAmount": 0.01,
  "maxAmount": 0.03,
  "enabled": true,
  "delayMs": 100,
  "slippage": 1.0,
  "transactionFee": 5000,
  "network": {
    "proxy": "http://127.0.0.1:7890"
  }
}
```

**保存文件：**
- `nano`: 按 `Ctrl+X`，然后 `Y`，然后 `Enter`
- `vim`: 按 `Esc`，输入 `:wq`，按 `Enter`

### 步骤 6: 测试网络连接

```bash
# 测试 Jupiter API 连接
npx ts-node test-network-advanced.ts
```

**预期结果：**
- ✅ DNS解析成功
- ✅ TCP连接成功（或显示超时但这是正常的，取决于网络）
- ✅ HTTP请求成功（如果配置了代理）

**如果测试失败：**
- 检查代理配置是否正确
- 确认 VPN/代理软件正在运行
- 查看错误信息并参考 `NETWORK_TROUBLESHOOTING.md`

### 步骤 7: 运行应用

#### 方式 1: 前台运行（测试用）

```bash
npm run start
```

按 `Ctrl+C` 停止。

#### 方式 2: 后台运行（生产用，推荐）

```bash
# 安装 PM2
npm install -g pm2

# 启动应用
pm2 start npm --name "solana-copy-bot" -- run start

# 查看状态
pm2 status

# 查看日志
pm2 logs solana-copy-bot

# 设置开机自启
pm2 startup
pm2 save
```

## 🔍 验证部署

运行以下命令确认一切正常：

```bash
# 1. 检查 Node.js
node --version

# 2. 检查依赖
ls node_modules | head -5

# 3. 检查配置文件
cat config.json | grep -E "(privateKey|rpcUrl)" | head -2

# 4. 测试网络
npx ts-node test-network-advanced.ts

# 5. 测试编译
npx tsc --noEmit
```

## ⚠️ 常见问题

### 问题 1: npm install 很慢或失败

```bash
# 使用国内镜像（可选）
npm config set registry https://registry.npmmirror.com

# 或使用 cnpm
npm install -g cnpm --registry=https://registry.npmmirror.com
cnpm install
```

### 问题 2: 权限错误

```bash
# 不要使用 sudo npm install
# 如果遇到权限问题，修复 npm 权限：
mkdir ~/.npm-global
npm config set prefix '~/.npm-global'
echo 'export PATH=~/.npm-global/bin:$PATH' >> ~/.bashrc
source ~/.bashrc
```

### 问题 3: TypeScript 错误

```bash
# 确保安装了所有依赖
npm install

# 检查 TypeScript
npx tsc --version
```

### 问题 4: 网络连接失败

```bash
# 1. 检查代理配置
cat config.json | grep proxy

# 2. 测试代理是否工作
curl -x http://127.0.0.1:7890 https://quote-api.jup.ag/v6/quote?inputMint=So11111111111111111111111111111111111111112&outputMint=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v&amount=1000000000&slippageBps=50

# 3. 运行详细诊断
npx ts-node test-network-advanced.ts
```

## 📊 监控应用

### 使用 PM2 监控

```bash
# 实时监控
pm2 monit

# 查看日志（最后100行）
pm2 logs solana-copy-bot --lines 100

# 查看实时日志
pm2 logs solana-copy-bot --lines 0

# 重启应用
pm2 restart solana-copy-bot

# 停止应用
pm2 stop solana-copy-bot

# 删除应用
pm2 delete solana-copy-bot
```

### 查看系统资源

```bash
# CPU 和内存
htop
# 或
top

# 磁盘使用
df -h

# 网络连接
netstat -tuln | grep -E "(443|80)"
```

## 🔐 安全建议

1. **保护配置文件**
   ```bash
   chmod 600 config.json
   ```

2. **不要提交敏感信息**
   ```bash
   # 确保 .gitignore 包含 config.json
   cat .gitignore | grep config.json
   ```

3. **使用防火墙**
   ```bash
   # Ubuntu 通常使用 UFW
   sudo ufw status
   ```

## ✅ 部署检查清单

- [ ] Node.js 已安装（v20.x）
- [ ] npm 已安装（v10.x）
- [ ] 代码已上传到服务器
- [ ] 依赖已安装（`npm install` 成功）
- [ ] 配置文件已设置（`config.json` 存在且配置正确）
- [ ] 网络连接测试通过（`test-network-advanced.ts`）
- [ ] 应用可以启动（`npm run start` 无错误）
- [ ] PM2 已配置（如果使用后台运行）

## 🚀 下一步

部署完成后，你可以：

1. **监控应用运行状态**
   ```bash
   pm2 status
   pm2 logs solana-copy-bot
   ```

2. **设置日志轮转**（可选）
   ```bash
   pm2 install pm2-logrotate
   pm2 set pm2-logrotate:max_size 10M
   ```

3. **配置自动重启**（PM2 默认已启用）

4. **定期检查**
   - 查看日志是否有错误
   - 检查余额是否充足
   - 确认跟单功能正常

祝部署顺利！🎉

