# Ubuntu 部署指南

## ✅ 好消息：代码无需修改！

这个项目使用 Node.js 标准库，完全跨平台，**不需要修改任何代码**。

## 📋 部署步骤

### 1. 安装 Node.js 和 npm

#### 方法 1: 使用 NodeSource（推荐）

```bash
# 更新系统
sudo apt update
sudo apt upgrade -y

# 安装 Node.js 20.x（LTS版本）
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs

# 验证安装
node --version
npm --version
```

#### 方法 2: 使用 nvm（Node Version Manager）

```bash
# 安装 nvm
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.39.0/install.sh | bash

# 重新加载 shell 配置
source ~/.bashrc

# 安装 Node.js
nvm install 20
nvm use 20

# 验证
node --version
npm --version
```

### 2. 上传代码到 Ubuntu 服务器

#### 方法 1: 使用 Git（推荐）

```bash
# 在 Ubuntu 上克隆仓库
git clone <your-repo-url> solana-copy-bot
cd solana-copy-bot
```

#### 方法 2: 使用 SCP 从 Windows 上传

在 Windows PowerShell 中：

```powershell
# 压缩项目（排除 node_modules）
Compress-Archive -Path C:\Users\jay02\solana-copy-bot\* -DestinationPath solana-copy-bot.zip -Exclude node_modules

# 上传到 Ubuntu（替换为你的服务器信息）
scp solana-copy-bot.zip user@your-server-ip:/home/user/
```

在 Ubuntu 上：

```bash
# 解压
unzip solana-copy-bot.zip -d solana-copy-bot
cd solana-copy-bot
```

#### 方法 3: 使用 SFTP 工具

使用 FileZilla、WinSCP 等工具上传整个项目文件夹。

### 3. 安装项目依赖

```bash
cd solana-copy-bot
npm install
```

### 4. 配置项目

```bash
# 复制配置示例
cp config.example.json config.json

# 编辑配置文件
nano config.json
# 或使用 vim
# vim config.json
```

**重要配置项：**
- `privateKey`: 你的钱包私钥（Base58格式）
- `rpcUrl`: Solana RPC 节点地址
- `targetAddresses`: 要跟单的目标地址
- `network.proxy`: 如果需要代理，配置代理地址

### 5. 测试网络连接

```bash
# 测试 Jupiter API 连接
npx ts-node test-network-advanced.ts
```

如果连接失败，可能需要配置代理（见下方）。

### 6. 运行项目

#### 开发模式（前台运行）

```bash
npm run start
# 或
npm run dev
```

#### 生产模式（后台运行，使用 PM2）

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

## 🔧 常见配置

### 配置代理（如果需要）

编辑 `config.json`：

```json
{
  ...
  "network": {
    "proxy": "http://127.0.0.1:7890",
    "timeout": 30000
  }
}
```

或使用环境变量：

```bash
export HTTP_PROXY=http://127.0.0.1:7890
export HTTPS_PROXY=http://127.0.0.1:7890
npm run start
```

### 配置防火墙（如果需要）

```bash
# 如果使用 UFW
sudo ufw allow 22/tcp  # SSH
# 不需要开放其他端口，因为这是客户端应用
```

## 📝 文件结构

```
solana-copy-bot/
├── src/                    # 源代码（无需修改）
│   ├── config.ts
│   ├── copyTrader.ts
│   ├── httpClient.ts
│   ├── index.ts
│   └── ...
├── config.json            # 配置文件（需要配置）
├── package.json
├── tsconfig.json
└── node_modules/          # 依赖（npm install 后生成）
```

## 🐛 故障排除

### 问题 1: npm install 失败

```bash
# 清除缓存
npm cache clean --force

# 删除 node_modules 和 package-lock.json
rm -rf node_modules package-lock.json

# 重新安装
npm install
```

### 问题 2: 权限错误

```bash
# 如果遇到权限问题，不要使用 sudo npm install
# 而是修复 npm 权限
mkdir ~/.npm-global
npm config set prefix '~/.npm-global'
echo 'export PATH=~/.npm-global/bin:$PATH' >> ~/.bashrc
source ~/.bashrc
```

### 问题 3: TypeScript 编译错误

```bash
# 确保安装了所有依赖
npm install

# 检查 TypeScript 版本
npx tsc --version
```

### 问题 4: 网络连接问题

```bash
# 运行网络诊断
npx ts-node test-network-advanced.ts

# 如果失败，配置代理（见上方）
```

## 🔐 安全建议

1. **保护私钥**：确保 `config.json` 文件权限正确
   ```bash
   chmod 600 config.json
   ```

2. **不要提交私钥**：确保 `.gitignore` 包含 `config.json`
   ```bash
   echo "config.json" >> .gitignore
   ```

3. **使用环境变量**（可选）：
   ```bash
   export SOLANA_PRIVATE_KEY="your-private-key"
   ```
   然后在代码中读取环境变量。

## 📊 监控和日志

### 使用 PM2 监控

```bash
# 实时监控
pm2 monit

# 查看日志
pm2 logs solana-copy-bot --lines 100

# 重启应用
pm2 restart solana-copy-bot
```

### 查看系统资源

```bash
# CPU 和内存使用
top
# 或
htop

# 磁盘使用
df -h
```

## ✅ 验证部署

1. ✅ Node.js 和 npm 已安装
2. ✅ 项目依赖已安装（`npm install` 成功）
3. ✅ 配置文件已设置（`config.json` 存在且配置正确）
4. ✅ 网络连接正常（`test-network-advanced.ts` 通过）
5. ✅ 应用可以启动（`npm run start` 无错误）

## 🚀 下一步

部署完成后，你可以：
- 使用 PM2 让应用在后台运行
- 设置开机自启
- 配置日志轮转
- 监控应用状态

祝部署顺利！🎉

