#!/bin/bash

# Ubuntu 部署脚本
# 使用方法: bash deploy-to-ubuntu.sh

set -e

echo "═══════════════════════════════════════════════════"
echo "   Solana Copy Bot - Ubuntu 部署脚本"
echo "═══════════════════════════════════════════════════"
echo ""

# 检查 Node.js
echo "📦 检查 Node.js..."
if ! command -v node &> /dev/null; then
    echo "❌ Node.js 未安装"
    echo "请先安装 Node.js:"
    echo "  curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -"
    echo "  sudo apt install -y nodejs"
    exit 1
fi

NODE_VERSION=$(node --version)
echo "✅ Node.js 已安装: $NODE_VERSION"

# 检查 npm
echo ""
echo "📦 检查 npm..."
if ! command -v npm &> /dev/null; then
    echo "❌ npm 未安装"
    exit 1
fi

NPM_VERSION=$(npm --version)
echo "✅ npm 已安装: $NPM_VERSION"

# 检查配置文件
echo ""
echo "📝 检查配置文件..."
if [ ! -f "config.json" ]; then
    echo "⚠️  config.json 不存在，从示例创建..."
    if [ -f "config.example.json" ]; then
        cp config.example.json config.json
        echo "✅ 已创建 config.json，请编辑配置"
    else
        echo "❌ config.example.json 也不存在"
        exit 1
    fi
else
    echo "✅ config.json 存在"
fi

# 安装依赖
echo ""
echo "📦 安装项目依赖..."
if [ ! -d "node_modules" ]; then
    echo "正在安装依赖（这可能需要几分钟）..."
    npm install
    echo "✅ 依赖安装完成"
else
    echo "⚠️  node_modules 已存在，跳过安装"
    echo "如需重新安装，请运行: rm -rf node_modules && npm install"
fi

# 检查 TypeScript
echo ""
echo "🔍 检查 TypeScript..."
if ! npx tsc --version &> /dev/null; then
    echo "⚠️  TypeScript 未安装，正在安装..."
    npm install --save-dev typescript
fi
TSC_VERSION=$(npx tsc --version)
echo "✅ TypeScript: $TSC_VERSION"

# 测试编译
echo ""
echo "🔨 测试 TypeScript 编译..."
if npx tsc --noEmit; then
    echo "✅ TypeScript 编译检查通过"
else
    echo "⚠️  TypeScript 编译有警告，但可以继续"
fi

# 显示配置提示
echo ""
echo "═══════════════════════════════════════════════════"
echo "   部署准备完成！"
echo "═══════════════════════════════════════════════════"
echo ""
echo "📋 下一步："
echo ""
echo "1. 编辑配置文件:"
echo "   nano config.json"
echo ""
echo "2. 配置以下重要项："
echo "   - privateKey: 你的钱包私钥"
echo "   - rpcUrl: Solana RPC 节点"
echo "   - targetAddresses: 要跟单的地址"
echo "   - network.proxy: 如果需要代理"
echo ""
echo "3. 测试网络连接:"
echo "   npx ts-node test-network-advanced.ts"
echo ""
echo "4. 运行应用:"
echo "   npm run start"
echo ""
echo "5. 或使用 PM2 后台运行:"
echo "   npm install -g pm2"
echo "   pm2 start npm --name 'solana-copy-bot' -- run start"
echo ""
echo "═══════════════════════════════════════════════════"

