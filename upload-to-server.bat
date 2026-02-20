@echo off
echo ========================================
echo Solana 跟单Bot - 服务器部署工具
echo ========================================
echo.

REM 配置区域 - 请修改为你的服务器信息
set SERVER_USER=ubuntu
set SERVER_IP=63.178.122.248
set SERVER_PORT=22
set BOT_PATH=/home/ubuntu/solana-copy-bot
set KEY_FILE= lumiasol1.pem

REM 检查是否配置了服务器
if "%SERVER_IP%"=="your-server-ip" (
    echo [错误] 请先配置服务器信息！
    echo.
    echo 编辑此文件，修改以下变量：
    echo   - SERVER_USER: 服务器用户名 (如: root, ubuntu)
    echo   - SERVER_IP: 服务器IP地址
    echo   - SERVER_PORT: SSH端口 (默认22)
    echo   - BOT_PATH: 部署路径 (如: /root/solana-copy-bot)
    echo.
    pause
    exit /b 1
)

echo [配置] 服务器: %SERVER_USER%@%SERVER_IP%
echo [配置] 部署路径: %BOT_PATH%
echo.

REM 检查是否安装了scp
where scp >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    echo [错误] 未找到scp命令！
    echo.
    echo 请先安装OpenSSH客户端：
    echo   Windows 10/11: 设置 → 应用 → 可选功能 → 添加 OpenSSH 客户端
    echo.
    pause
    exit /b 1
)

echo ========================================
echo 步骤 1/3: 清理服务器上的旧Bot
echo ========================================
echo.

echo 正在停止旧bot...
scp -i %KEY_FILE% -P %SERVER_PORT% clean-and-deploy.sh %SERVER_USER%@%SERVER_IP%:/tmp/
ssh -i %KEY_FILE% -p %SERVER_PORT% %SERVER_USER%@%SERVER_IP% "bash /tmp/clean-and-deploy.sh"

if %ERRORLEVEL% NEQ 0 (
    echo [警告] 清理过程可能出错，但继续部署...
)

echo.
echo ========================================
echo 步骤 2/3: 上传新Bot文件到服务器
echo ========================================
echo.

echo 正在上传文件（这可能需要几分钟）...
echo.

REM 使用rsync如果可用，否则使用scp
where rsync >nul 2>nul
if %ERRORLEVEL% EQU 0 (
    echo [使用rsync] 增量上传...
    rsync -avz -e "ssh -i %KEY_FILE% -p %SERVER_PORT%" --progress --exclude node_modules --exclude .git ./ %SERVER_USER%@%SERVER_IP%:%BOT_PATH%/
) else (
    echo [使用scp] 完整上传...
    scp -i %KEY_FILE% -P %SERVER_PORT% -r ./ %SERVER_USER%@%SERVER_IP%:%BOT_PATH%/
)

if %ERRORLEVEL% NEQ 0 (
    echo [错误] 文件上传失败！
    pause
    exit /b 1
)

echo.
echo [成功] 文件上传完成！
echo.

echo ========================================
echo 步骤 3/3: 在服务器上安装并启动
echo ========================================
echo.

echo 正在服务器上执行安装和启动...
ssh -i %KEY_FILE% -p %SERVER_PORT% %SERVER_USER%@%SERVER_IP% "cd %BOT_PATH% && chmod +x clean-and-deploy.sh && bash clean-and-deploy.sh"

if %ERRORLEVEL% NEQ 0 (
    echo [错误] 安装失败！
    pause
    exit /b 1
)

echo.
echo ========================================
echo ✨ 部署完成！
echo ========================================
echo.
echo 查看bot日志:
echo   ssh -i %KEY_FILE% %SERVER_USER%@%SERVER_IP%
echo   pm2 logs solana-copy-bot
echo.
echo 或（如果没用PM2）:
echo   ssh -i %KEY_FILE% %SERVER_USER%@%SERVER_IP%
echo   tail -f /home/ubuntu/solana-copy-bot/bot.log
echo.

pause
