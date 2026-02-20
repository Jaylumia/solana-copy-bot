#!/bin/bash

#############################################
# Solana 跟单Bot - 清理旧Bot并部署新Bot
# 使用方法: bash clean-and-deploy.sh
#############################################

set -e  # 遇到错误立即退出

echo "╔════════════════════════════════════════╗"
echo "║  Solana 跟单Bot - 清理部署脚本         ║"
echo "╚════════════════════════════════════════╝"
echo ""

# 颜色定义
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

#############################################
# 配置区域 - 请根据实际情况修改
#############################################

# 旧bot的路径（请修改为你的实际路径）
OLD_BOT_PATH=""  # 例如: /root/solana-bot 或 /home/ubuntu/bot

# 新bot的部署路径
NEW_BOT_PATH="$HOME/solana-copy-bot"  # ubuntu用户路径: /home/ubuntu/solana-copy-bot

# 是否使用PM2管理进程
USE_PM2=true

#############################################

# 检查是否为root用户
if [ "$EUID" -ne 0 ]; then
    echo -e "${YELLOW}提示: 建议使用root用户运行此脚本${NC}"
    echo "如果遇到权限问题，请使用: sudo bash clean-and-deploy.sh"
    echo ""
fi

# 步骤1: 检测系统类型
echo "📋 步骤 1/7: 检测系统类型"
echo "----------------------------------------"

if [ -f /etc/os-release ]; then
    . /etc/os-release
    OS=$NAME
    VERSION=$VERSION_ID
    echo -e "${GREEN}✓ 系统类型: $OS $VERSION${NC}"
else
    echo -e "${YELLOW}⚠ 无法检测系统类型，使用通用命令${NC}"
    OS="Unknown"
fi

# 检测包管理器
if command -v apt &> /dev/null; then
    PKG_MANAGER="apt"
    echo -e "${GREEN}✓ 包管理器: apt${NC}"
elif command -v yum &> /dev/null; then
    PKG_MANAGER="yum"
    echo -e "${GREEN}✓ 包管理器: yum${NC}"
else
    PKG_MANAGER="unknown"
    echo -e "${YELLOW}⚠ 未检测到包管理器${NC}"
fi

echo ""

# 步骤2: 停止并清理旧bot
echo "🗑️  步骤 2/7: 清理旧Bot"
echo "----------------------------------------"

if [ -z "$OLD_BOT_PATH" ]; then
    # 如果没有指定路径，搜索可能的bot位置
    echo -e "${YELLOW}未指定旧bot路径，搜索中...${NC}"

    POSSIBLE_PATHS=(
        "$HOME/solana-bot"
        "$HOME/solana-copy-bot"
        "$HOME/bot"
        "$HOME/trading-bot"
        "/home/ubuntu/solana-bot"
        "/home/ubuntu/solana-copy-bot"
        "/home/ubuntu/bot"
        "/home/ubuntu/trading-bot"
    )

    for path in "${POSSIBLE_PATHS[@]}"; do
        if [ -d "$path" ]; then
            echo -e "${YELLOW}发现可能的bot目录: $path${NC}"
            read -p "是否清理此目录? (y/n): " confirm
            if [ "$confirm" = "y" ]; then
                OLD_BOT_PATH="$path"
                break
            fi
        fi
    done
fi

if [ -n "$OLD_BOT_PATH" ] && [ -d "$OLD_BOT_PATH" ]; then
    echo -e "${YELLOW}清理旧bot: $OLD_BOT_PATH${NC}"

    # 停止PM2进程
    if [ "$USE_PM2" = true ] && command -v pm2 &> /dev/null; then
        echo "停止PM2进程..."
        pm2 stop all 2>/dev/null || true
        pm2 delete all 2>/dev/null || true
    fi

    # 停止可能的node进程
    echo "停止运行中的bot进程..."
    pkill -f "node.*bot" || true
    pkill -f "ts-node.*index" || true

    # 等待进程完全停止
    sleep 3

    # 备份配置文件（如果存在）
    if [ -f "$OLD_BOT_PATH/config.json" ]; then
        BACKUP_DIR="$HOME/bot-backup-$(date +%Y%m%d-%H%M%S)"
        echo -e "${GREEN}备份配置文件到: $BACKUP_DIR${NC}"
        mkdir -p "$BACKUP_DIR"
        cp "$OLD_BOT_PATH/config.json" "$BACKUP_DIR/" 2>/dev/null || true
    fi

    # 删除旧bot目录
    echo "删除旧bot目录..."
    rm -rf "$OLD_BOT_PATH"
    echo -e "${GREEN}✓ 旧bot已清理${NC}"
else
    echo -e "${YELLOW}⚠ 未找到旧bot或路径为空，跳过清理${NC}"
fi

echo ""

# 步骤3: 安装依赖
echo "📦 步骤 3/7: 安装系统依赖"
echo "----------------------------------------"

if [ "$PKG_MANAGER" = "apt" ]; then
    echo "更新apt源..."
    apt update -qq

    echo "安装Node.js和npm..."
    apt install -y nodejs npm curl git

    # 安装PM2（如果需要）
    if [ "$USE_PM2" = true ]; then
        echo "安装PM2进程管理器..."
        npm install -g pm2
    fi
elif [ "$PKG_MANAGER" = "yum" ]; then
    echo "安装Node.js和npm..."
    yum install -y nodejs npm curl git

    if [ "$USE_PM2" = true ]; then
        echo "安装PM2进程管理器..."
        npm install -g pm2
    fi
else
    echo -e "${YELLOW}⚠ 跳过系统依赖安装（请手动安装Node.js和npm）${NC}"
fi

echo -e "${GREEN}✓ 依赖安装完成${NC}"
echo ""

# 步骤4: 安装TypeScript和ts-node
echo "🔧 步骤 4/7: 安装TypeScript编译工具"
echo "----------------------------------------"

npm install -g typescript ts-node
echo -e "${GREEN}✓ TypeScript工具安装完成${NC}"
echo ""

# 步骤5: 上传新bot（如果还没上传）
echo "📤 步骤 5/7: 准备新Bot文件"
echo "----------------------------------------"

if [ ! -d "$NEW_BOT_PATH" ]; then
    echo -e "${YELLOW}⚠ 新bot目录不存在: $NEW_BOT_PATH${NC}"
    echo "请先上传bot文件到服务器："
    echo ""
    echo "在本地运行："
    echo "  scp -r solana-copy-bot/ user@your-server:$HOME/"
    echo ""
    echo "或者使用rsync："
    echo "  rsync -avz solana-copy-bot/ user@your-server:$HOME/solana-copy-bot/"
    echo ""
    exit 1
else
    echo -e "${GREEN}✓ Bot目录已存在: $NEW_BOT_PATH${NC}"
fi

echo ""

# 步骤6: 安装npm依赖
echo "📚 步骤 6/7: 安装NPM依赖"
echo "----------------------------------------"

cd "$NEW_BOT_PATH"
echo "进入目录: $NEW_BOT_PATH"
echo "运行: npm install..."

npm install --production

echo -e "${GREEN}✓ NPM依赖安装完成${NC}"
echo ""

# 步骤7: 配置并启动bot
echo "🚀 步骤 7/7: 配置并启动Bot"
echo "----------------------------------------"

# 检查配置文件
if [ ! -f "$NEW_BOT_PATH/config.json" ]; then
    echo -e "${RED}✗ 配置文件不存在: config.json${NC}"
    echo "请先创建配置文件！"
    exit 1
fi

echo -e "${GREEN}✓ 配置文件存在${NC}"

# 构建TypeScript
echo "编译TypeScript代码..."
npm run build

if [ "$USE_PM2" = true ] && command -v pm2 &> /dev/null; then
    echo "使用PM2启动bot..."
    pm2 start "$NEW_BOT_PATH/src/index.ts" --name solana-copy-bot --interpreter ts-node
    pm2 save
    echo -e "${GREEN}✓ Bot已通过PM2启动${NC}"
    echo ""
    echo "有用的PM2命令："
    echo "  查看日志: pm2 logs solana-copy-bot"
    echo "  查看状态: pm2 status"
    echo "  停止bot: pm2 stop solana-copy-bot"
    echo "  重启bot: pm2 restart solana-copy-bot"
else
    echo "使用nohup后台启动bot..."
    nohup npm run dev > "$NEW_BOT_PATH/bot.log" 2>&1 &
    echo -e "${GREEN}✓ Bot已启动${NC}"
    echo ""
    echo "查看日志: tail -f $NEW_BOT_PATH/bot.log"
    echo "停止bot: pkill -f 'ts-node.*index.ts'"
fi

echo ""
echo "╔════════════════════════════════════════╗"
echo "║         ✨ 部署完成！                  ║"
echo "╚════════════════════════════════════════╝"
echo ""
echo "部署路径: $NEW_BOT_PATH"
echo ""

# 检查bot状态
sleep 3
if [ "$USE_PM2" = true ] && command -v pm2 &> /dev/null; then
    pm2 status
fi
