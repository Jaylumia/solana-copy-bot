#!/bin/bash
# 在服务器上执行此脚本来更新文件

cd /root/solana-copy-bot

# 备份原文件
cp src/jupiterTrader.ts src/jupiterTrader.ts.backup
cp src/copyTrader.ts src/copyTrader.ts.backup

echo "✅ 已备份原文件"
echo ""
echo "请手动上传以下文件到服务器："
echo "  1. C:\\Users\\jay02\\solana-copy-bot\\src\\jupiterTrader.ts"
echo "  2. C:\\Users\\jay02\\solana-copy-bot\\src\\copyTrader.ts"
echo ""
echo "上传后执行以下命令重启bot："
echo "  pm2 restart solana-copy-bot"
echo "  或"
echo "  pkill -f 'ts-node src/index.ts' && npm start"
