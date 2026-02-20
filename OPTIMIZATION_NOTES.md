# 交易优化建议

基于巨鲸交易分析
- 买入: `3MYpcpujbBNgV1zLSn5hmMM9iikcRBnsH2Smqm3MJNXwhSXupSqdgp9J4xvdQ8Y73Jr7mtmfoeKbiwoz5n665TTh`
- 卖出: `5TtCQ3Qgjh6V7HQQDceaHv8RLAPWU8irtWrBcEBKkHMpXsSF5cYFHsNkm9D4h9kCAGj1qKRAf37mz6rdTUxLv3Ev`

## ✅ 已修复的问题

### 1. Token-2022 Program 支持 ✅
- **问题**: 代币使用 Token-2022，但代码只支持旧版 Token Program
- **修复**: `pumpOfficialTrader.ts` 中自动检测并使用正确的 Program
- **状态**: ✅ 完成

### 2. DEX 覆盖 ✅
- **问题**: 只支持 Pump.fun 官方指令，忽略 Jupiter 等其他 DEX
- **修复**: `index.ts` 中直接处理 swapInfo
- **状态**: ✅ 完成

### 3. 动态优先费 ✅ (2026-01-07 新增)

**问题**:
- 固定优先费 0.0005 SOL 太低
- 巨鲸使用 0.002-0.0025 SOL
- 网络拥堵时被插队

**实现**:
```typescript
// 文件: src/utils/priorityFee.ts
const MIN_PRIORITY_FEE = 500000;  // 0.0005 SOL
const MAX_PRIORITY_FEE = 2000000; // 0.002 SOL

async function getDynamicPriorityFee(
  connection: Connection,
  feePayer?: PublicKey
): Promise<number> {
  // 获取最近优先费数据
  const recentFees = await connection.getRecentPrioritizationFees();

  // 取前 20 个最高优先费的平均值
  const fees = recentFees
    .map(f => f.prioritizationFee)
    .filter(fee => fee > 0)
    .sort((a, b) => b - a)
    .slice(0, 20);

  const averageFee = fees.reduce((sum, fee) => sum + fee, 0) / fees.length;

  // 限制在 MIN 和 MAX 之间
  return Math.min(Math.max(averageFee, MIN_PRIORITY_FEE), MAX_PRIORITY_FEE);
}
```

**集成位置**:
1. `jupiterTrader.ts` - Jupiter API 交易
2. `pumpOfficialTrader.ts` - Pump.fun SDK 交易

**效果**:
- 自动根据网络拥堵调整优先费
- 范围: 0.0005 SOL - 0.002 SOL
- 降低被插队概率
- 提高交易确认速度

### 1. Token-2022 Program 支持
- **问题**: 代币使用 Token-2022，但代码只支持旧版 Token Program
- **修复**: `pumpOfficialTrader.ts` 中自动检测并使用正确的 Program
- **状态**: ✅ 完成

### 2. DEX 覆盖
- **问题**: 只支持 Pump.fun 官方指令，忽略 Jupiter 等其他 DEX
- **修复**: `index.ts` 中直接处理 swapInfo
- **状态**: ✅ 完成

## 🎯 待优化项

### 1. 动态优先费 ⚠️

**当前**:
```typescript
prioritizationFeeLamports: 500000 // 固定 0.0005 SOL
```

**建议**:
```typescript
// 基于网络拥堵动态调整
async function getDynamicPriorityFee(): Promise<number> {
  // 获取最近区块的优先费
  const recentFees = await connection.getRecentPrioritizationFees({
    lockedWritableAccounts: [this.keypair.publicKey],
  });

  // 取第 75 百分位数
  const fees = recentFees.map(f => f.prioritizationFee).sort((a, b) => a - b);
  const p75Index = Math.floor(fees.length * 0.75);
  const suggestedFee = fees[p75Index] || 500000;

  // 最小 0.0005 SOL，最大 0.003 SOL
  return Math.min(Math.max(suggestedFee, 500000), 3000000);
}
```

**文件**: `jupiterTrader.ts`, `quickNodeBot.ts`

### 2. Compute Unit 优化

**当前**: 200,000 CU
**实际使用**: ~98,000 CU (49%)

**建议**:
```typescript
// 根据交易类型动态设置
const COMPUTE_UNITS = {
  PUMP_BUY: 150000,
  PUMP_SELL: 140000,
  JUPITER_SWAP: 200000,
};
```

### 3. Token Account 预创建

**优化**: 在跟单前预先创建 ATA

```typescript
import { createAssociatedTokenAccountIdempotentInstruction } from '@solana/spl-token';

async function ensureTokenAccountExists(mint: PublicKey): Promise<void> {
  const ata = getAssociatedTokenAddressSync(
    mint,
    this.keypair.publicKey
  );

  try {
    // 检查账户是否存在
    await connection.getAccountInfo(ata);
  } catch {
    // 如果不存在，创建（幂等操作）
    const tx = new Transaction().add(
      createAssociatedTokenAccountIdempotentInstruction(
        this.keypair.publicKey,
        ata,
        this.keypair.publicKey,
        mint
      )
    );

    await connection.sendTransaction(tx, [this.keypair]);
  }
}
```

### 4. Address Lookup Table 支持

**优化**: 使用 ALT 减少交易大小

```typescript
// 添加常用 ALT
const LOOKUP_TABLES = [
  "FFrQMe6hxxhamd3DJgo91Siz3pawzW2bK6HtFx9qKBWz",
  // 添加更多常用 ALT
];

async function buildTransactionWithALT(instructions: TransactionInstruction[]): Promise<Transaction> {
  const tx = new Transaction();

  // 添加 lookup tables
  const lookupTables = await Promise.all(
    LOOKUP_TABLES.map(addr => connection.getAddressLookupTable(addr))
  );

  tx.instructions = instructions;
  tx.recentBlockhash = (await connection.getLatestBlockhash()).blockhash;
  tx.feePayer = this.keypair.publicKey;

  return tx;
}
```

### 5. MEV 保护 (可选)

**观察**: 巨鲸使用 Jito 进行 MEV 保护

**实现**:
```typescript
// 添加 Jito tip
const JITO_TIP_ACCOUNTS = [
  "96gYZGLnJYVFmbjzopPSU6QiEV5fGqZNyN9nmNhvrZU5",
  "HFqU5d63UN2HXV9tGHmPSnYtYkNB1ybbRBUMGc95LWp9",
];

function addJitoTip(tx: Transaction, amount: number): void {
  const tipAccount = JITO_TIP_ACCOUNTS[Math.floor(Math.random() * JITO_TIP_ACCOUNTS.length)];
  tx.add(
    SystemProgram.transfer({
      fromPubkey: this.keypair.publicKey,
      toPubkey: new PublicKey(tipAccount),
      lamports: amount,
    })
  );
}
```

## 📊 性能指标

### 当前 Bot 性能
- **优先费**: 0.0005 SOL (固定)
- **超时**: 30 秒
- **成功率**:
  - Jupiter: 66.5%
  - Pump SDK: 0% (已修复)

### 目标性能
- **优先费**: 0.0005-0.002 SOL (动态)
- **超时**: 30-60 秒 (可配置)
- **成功率目标**:
  - Jupiter: >85%
  - Pump SDK: >90%

## 🔧 实施优先级

1. **高优先级** (立即实施)
   - ✅ Token-2022 支持 (已完成)
   - ✅ DEX 覆盖 (已完成)
   - ✅ **动态优先费 (已完成)**

2. **中优先级** (本周)
   - ✅ Token Account 预创建 (已验证：无需优化)
   - 🔄 部分止盈策略

3. **低优先级** (可选)
   - Address Lookup Table 支持 (已评估：收益有限)
   - Jito MEV 保护
   - Nonce 账户支持

## 📝 监控指标

需要持续监控的指标:
- 交易确认时间
- 交易失败率
- 优先费 vs 确认速度
- 不同 DEX 的成功率
- 实际滑点 vs 预期滑点
