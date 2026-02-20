#!/usr/bin/env python3
# -*- coding: utf-8 -*-

import sys

# Read the file
with open('/home/ubuntu/solana-copy-bot/src/copyTrader.ts', 'r') as f:
    content = f.read()

# Step 1: Add fast trading detection
old_code1 = '''    // 检查是否有持仓
    const position = this.positionManager.getPosition(tokenMint);

    if (!position) {
      logger.warn(`没有持仓，无法跟卖: ${tokenMint}`);
      return;
    }'''

new_code1 = '''    // 检查是否有持仓
    const position = this.positionManager.getPosition(tokenMint);

    if (!position) {
      logger.warn(`没有持仓，无法跟卖: ${tokenMint}`);
      return;
    }

    // === Fast trading detection ===
    const currentTime = Date.now();
    const buyTime = position.buyTimestamp * 1000;
    const holdDurationMs = currentTime - buyTime;
    const holdDurationSeconds = holdDurationMs / 1000;

    const fastTradingThreshold = this.config.fastTrading?.threshold || 60;
    const isFastTrading = holdDurationSeconds < fastTradingThreshold;

    if (isFastTrading) {
      logger.warn("Fast trading detected!");
      logger.warn(`Hold time: ${holdDurationSeconds.toFixed(1)}s (threshold: ${fastTradingThreshold}s)`);
      logger.warn("Executing immediate sell to minimize loss!");
      logger.warn(`Token: ${tokenMint}`);
    } else {
      logger.info(`Normal trade, hold time: ${holdDurationSeconds.toFixed(1)}s`);
    }'''

content = content.replace(old_code1, new_code1)

# Step 2: Add retry logic
old_code2 = '''      // === 智能交易策略：动态路径选择 + 重试机制 ===
      let signature: string | null = null;
      const slippageBps = dynamicSlippage * 100; // 转换为基点

      // 获取推荐交易方法（基于统计数据）
      const recommendedMethod = this.tradingStats.getRecommendedMethod();
      const pumpStats = this.tradingStats.getMethodStats('pump');
      const jupiterStats = this.tradingStats.getMethodStats('jupiter');

      if (isPumpToken) {
        // Pump 代币：使用统计推荐的优先级
        logger.info(`🎯 策略: Pump代币`);
        logger.info(`📈 统计 - Pump成功率: ${pumpStats.successRate.toFixed(1)}%, Jupiter成功率: ${jupiterStats.successRate.toFixed(1)}%`);
        logger.info(`⚡ 推荐: ${recommendedMethod === 'pump' ? 'Pump API' : 'Jupiter API'} (基于历史表现)`);

        // 第一次尝试：使用推荐方法
        signature = await this.tryExecuteSell(recommendedMethod, tokenMint, sellAmount, slippageBps);

        // 如果推荐方法失败，回退到另一个方法
        if (!signature) {
          const fallbackMethod = recommendedMethod === 'pump' ? 'jupiter' : 'pump';
          logger.warn(`⚠️ ${recommendedMethod === 'pump' ? 'Pump' : 'Jupiter'} API失败，回退到${fallbackMethod === 'pump' ? 'Pump' : 'Jupiter'} API`);
          signature = await this.tryExecuteSell(fallbackMethod, tokenMint, sellAmount, slippageBps);
        }
      } else {
        // 非 Pump 代币：使用 Jupiter
        logger.info(`🎯 策略: 非Pump代币，使用Jupiter聚合器`);
        signature = await this.tryExecuteSell('jupiter', tokenMint, sellAmount, slippageBps);
      }'''

new_code2 = '''      // === Smart trading strategy with retry ===
      let signature: string | null = null;
      const slippageBps = dynamicSlippage * 100;

      // Retry configuration
      const maxRetries = 3;
      const retryDelayMs = 2500;

      const recommendedMethod = this.tradingStats.getRecommendedMethod();
      const pumpStats = this.tradingStats.getMethodStats('pump');
      const jupiterStats = this.tradingStats.getMethodStats('jupiter');

      // === Retry loop ===
      for (let attempt = 1; attempt <= maxRetries; attempt++) {
        logger.info(`Attempt ${attempt}/${maxRetries} to sell`);

        if (isPumpToken) {
          if (attempt === 1) {
            logger.info("Strategy: Pump token");
            logger.info(`Stats - Pump: ${pumpStats.successRate.toFixed(1)}%, Jupiter: ${jupiterStats.successRate.toFixed(1)}%`);
          }

          signature = await this.tryExecuteSell(recommendedMethod, tokenMint, sellAmount, slippageBps);

          if (!signature) {
            const fallbackMethod = recommendedMethod === 'pump' ? 'jupiter' : 'pump';
            signature = await this.tryExecuteSell(fallbackMethod, tokenMint, sellAmount, slippageBps);
          }
        } else {
          if (attempt === 1) {
            logger.info("Strategy: Non-pump token, using Jupiter");
          }
          signature = await this.tryExecuteSell('jupiter', tokenMint, sellAmount, slippageBps);
        }

        if (signature) {
          if (attempt > 1) {
            logger.info(`Success on attempt ${attempt}!`);
          }
          break;
        }

        if (attempt < maxRetries) {
          logger.warn(`Attempt ${attempt} failed, retrying in ${retryDelayMs/1000}s...`);
          await this.sleep(retryDelayMs);
        } else {
          logger.error(`Failed after ${maxRetries} attempts, giving up`);
        }
      }'''

content = content.replace(old_code2, new_code2)

# Write back
with open('/home/ubuntu/solana-copy-bot/src/copyTrader.ts', 'w') as f:
    f.write(content)

print('SUCCESS: Fast trading detection and retry logic added')
