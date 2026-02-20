# 代理配置指南

如果无法直接访问 Jupiter API，可以通过配置代理来解决。

## 方法 1: 在 config.json 中配置代理

编辑 `config.json` 文件，添加 `network` 配置：

```json
{
  "rpcUrl": "https://api.mainnet-beta.solana.com",
  "privateKey": "YOUR_PRIVATE_KEY",
  ...
  "network": {
    "proxy": "http://127.0.0.1:7890",
    "timeout": 30000
  }
}
```

### 常见代理地址：

- **Clash**: `http://127.0.0.1:7890`
- **V2Ray**: `http://127.0.0.1:10809`
- **Shadowsocks**: `http://127.0.0.1:1080`
- **其他代理**: 根据你的代理软件设置

## 方法 2: 使用环境变量

### Windows PowerShell:
```powershell
$env:HTTP_PROXY="http://127.0.0.1:7890"
$env:HTTPS_PROXY="http://127.0.0.1:7890"
npm run start
```

### Windows CMD:
```cmd
set HTTP_PROXY=http://127.0.0.1:7890
set HTTPS_PROXY=http://127.0.0.1:7890
npm run start
```

### Linux/Mac:
```bash
export HTTP_PROXY=http://127.0.0.1:7890
export HTTPS_PROXY=http://127.0.0.1:7890
npm run start
```

## 测试代理配置

运行高级网络诊断工具：

```bash
npx ts-node test-network-advanced.ts
```

这个工具会：
1. 测试 DNS 解析
2. 测试 TCP 连接
3. 测试 HTTP 请求
4. 显示代理配置信息

## 常见问题

### Q: 如何找到代理端口？

A: 查看你的代理软件设置：
- Clash: 通常在 `设置` -> `端口` 中查看
- V2Ray: 在配置文件中查看 `inbound.port`
- Shadowsocks: 在服务器配置中查看

### Q: 代理需要认证怎么办？

A: 在代理地址中包含用户名和密码：
```
http://username:password@proxy-server:port
```

### Q: 使用系统代理还是应用代理？

A: 
- **系统代理**: 如果代理软件设置了系统代理，可以直接使用环境变量
- **应用代理**: 如果只在代理软件中配置了应用代理，需要在 config.json 中明确指定

## 验证代理是否生效

1. 运行诊断工具：`npx ts-node test-network-advanced.ts`
2. 查看输出中的 "检测到代理设置" 部分
3. 如果 HTTP 请求成功，说明代理配置正确

