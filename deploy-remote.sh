#!/bin/bash
# 在服务器上直接执行此脚本来更新文件
# 使用方法: ssh root@167.86.105.2 "bash -s" < deploy-remote.sh

cd /root/solana-copy-bot

# 备份原文件
echo "📦 备份原文件..."
cp src/jupiterTrader.ts src/jupiterTrader.ts.backup.$(date +%Y%m%d_%H%M%S)
cp src/copyTrader.ts src/copyTrader.ts.backup.$(date +%Y%m%d_%H%M%S)

echo "✅ 备份完成"
echo ""
echo "⚠️  请手动上传以下文件："
echo ""
echo "文件1: src/jupiterTrader.ts"
echo "从: C:\\Users\\jay02\\solana-copy-bot\\src\\jupiterTrader.ts"
echo ""
echo "文件2: src/copyTrader.ts"
echo "从: C:\\Users\\jay02\\solana-copy-bot\\src\\copyTrader.ts"
echo ""
echo "上传后重启："
echo "  pm2 restart solana-copy-bot"
echo "  或"
echo "  pkill -f 'ts-node src/index.ts' && npm start"
