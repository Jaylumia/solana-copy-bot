# 自动部署脚本到服务器
$ErrorActionPreference = "Stop"

# 服务器配置
$server = "root@167.86.105.2"
$remotePath = "/root/solana-copy-bot/src/"

# 要上传的文件
$files = @(
    "C:\Users\jay02\solana-copy-bot\src\jupiterTrader.ts",
    "C:\Users\jay02\solana-copy-bot\src\copyTrader.ts"
)

Write-Host "====================================" -ForegroundColor Cyan
Write-Host "  Solana Copy Bot 自动部署脚本" -ForegroundColor Cyan
Write-Host "====================================" -ForegroundColor Cyan
Write-Host ""

# 提示输入密码
$password = Read-Host "请输入SSH密码" -AsSecureString
$passwordBSTR = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($password)
$passwordPlain = [System.Runtime.InteropServices.Marshal]::PtrToStringAuto($passwordBSTR)

Write-Host ""
Write-Host "开始上传文件..." -ForegroundColor Yellow

# 使用plink或pscp（如果可用）或者使用expect
foreach ($file in $files) {
    $fileName = Split-Path $file -Leaf
    Write-Host "上传 $fileName..." -NoNewline

    # 使用scp命令
    $scpCmd = "scp -o StrictHostKeyChecking=no `"$file`" `"${server}:${remotePath}`""

    # 使用sshpass（如果可用）
    try {
        $result = sshpass -p $passwordPlain $scpCmd 2>&1
        if ($LASTEXITCODE -eq 0) {
            Write-Host " ✅" -ForegroundColor Green
        } else {
            Write-Host " ❌" -ForegroundColor Red
            Write-Host "  错误: $result" -ForegroundColor Red
        }
    } catch {
        Write-Host " ❌" -ForegroundColor Red
        Write-Host "  错误: $_" -ForegroundColor Red
    }
}

Write-Host ""
Write-Host "上传完成！" -ForegroundColor Green
Write-Host ""
Write-Host "请在服务器上执行以下命令重启bot：" -ForegroundColor Yellow
Write-Host "  ssh ${server}" -ForegroundColor White
Write-Host "  cd /root/solana-copy-bot" -ForegroundColor White
Write-Host "  pm2 restart solana-copy-bot" -ForegroundColor White
Write-Host "  或" -ForegroundColor White
Write-Host "  pkill -f 'ts-node src/index.ts' && npm start" -ForegroundColor White
Write-Host ""

# 清理密码
[System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordBSTR)
