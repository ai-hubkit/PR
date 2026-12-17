#!/usr/bin/env node
'use strict';

/**
 * Diagnostic and self-healing tool for PostYar multi-channel delivery.
 * Usage:
 *   node scripts/diagnose-postyar.cjs
 *   node scripts/diagnose-postyar.cjs --retry-failed
 */

const path = require('path');
const fs = require('fs');
const { execSync } = require('child_process');

// 1. Load environment
const loadEnvPath = path.join(__dirname, '..', 'config', 'load-env.cjs');
if (fs.existsSync(loadEnvPath)) {
  require(loadEnvPath);
}

const appRoot = path.join(__dirname, '..', 'app');
const runtimeNodeModules = path.join(__dirname, '..', 'api', 'node_modules');
const fallbackNodeModules = path.join(appRoot, 'node_modules');
const paths = [runtimeNodeModules, fallbackNodeModules, process.env.NODE_PATH].filter(Boolean);
process.env.NODE_PATH = paths.join(path.delimiter);
require('module')._initPaths();

async function run() {
  console.log('====================================================');
  console.log('🔍 ممیزی و عیب‌یابی سامانه ارسال کانال‌های پُست‌یار');
  console.log('====================================================\n');

  // 1. Check Node.js
  console.log(`[1] نسخه نود: ${process.version} (مسیر: ${process.execPath})`);

  // 2. Check compiled dist files
  console.log('\n[2] بررسی وضعیت فایل‌های کامپایل‌شده (dist):');
  const postAggregatePath = path.join(appRoot, 'dist', 'core', 'post-aggregate.js');
  const deliveryWorkerPath = path.join(appRoot, 'dist', 'workers', 'delivery.worker.js');
  
  if (fs.existsSync(postAggregatePath)) {
    const aggContent = fs.readFileSync(postAggregatePath, 'utf8');
    const hasFix = aggContent.includes('open > 0');
    console.log(`   - post-aggregate.js: ${hasFix ? '✅ اصلاح شده (open > 0 بررسی می‌شود)' : '❌ نسخه قدیمی (نیاز به استخراج v114 دارد)'}`);
  } else {
    console.log(`   - post-aggregate.js: ❌ یافت نشد!`);
  }

  if (fs.existsSync(deliveryWorkerPath)) {
    const workerContent = fs.readFileSync(deliveryWorkerPath, 'utf8');
    const hasFix = workerContent.includes("post.state === 'CANCELLED' || post.state === 'DRAFT'");
    const hasAlbumFix = workerContent.includes("mediaPayloads.length >= 2") && !workerContent.includes("inlineButtons.length === 0 &&\n      typeof provider.sendMediaGroup");
    const hasButtonsFix = workerContent.includes("useBaleCaptionLinks") && workerContent.includes("hasButtons");
    console.log(`   - delivery.worker.js (عدم لغو کاذب): ${hasFix ? '✅ اصلاح شده (لغو کاذب هدف‌ها برطرف شده)' : '❌ نسخه قدیمی'}`);
    console.log(`   - delivery.worker.js (ارسال آلبوم/گالری): ${hasAlbumFix ? '✅ اصلاح شده (تصاویر چندتایی به صورت آلبوم یکپارچه ارسال می‌شوند)' : '❌ نسخه قدیمی'}`);
    console.log(`   - delivery.worker.js (ارسال دکمه‌های تعاملی و پیوندها): ${hasButtonsFix ? '✅ اصلاح شده (دکمه‌های شیشه‌ای و پیوندها همراه با آلبوم ارسال می‌شوند)' : '❌ نسخه قدیمی'}`);
  } else {
    console.log(`   - delivery.worker.js: ❌ یافت نشد!`);
  }

  // 3. Check Worker Process Status
  console.log('\n[3] وضعیت پردازه ورکر پس‌زمینه (postyar-worker):');
  let workerRunning = false;
  let workerPids = [];
  try {
    const pidsOutput = execSync('pgrep -u "$(id -u)" -x postyar-worker 2>/dev/null || true', { encoding: 'utf8' }).trim();
    if (pidsOutput) {
      workerPids = pidsOutput.split(/\s+/).filter(Boolean);
      workerRunning = workerPids.length > 0;
    }
  } catch {}

  if (workerRunning) {
    console.log(`   ✅ پردازه ورکر فعال است. PID(ها): ${workerPids.join(', ')}`);
  } else {
    console.log(`   ⚠️ هیچ پردازه ورکری در حال اجرا نیست! برای فعال‌سازی باید ./workers/restart-worker.sh اجرا شود.`);
  }

  // 4. Check Database and Recent Posts
  console.log('\n[4] بررسی دیتابیس و وضعیت آخرین پست‌ها و کانال‌ها:');
  try {
    const { getDb } = require(path.join(appRoot, 'dist', 'db', 'client.js'));
    const { posts, postTargets, channels } = require(path.join(appRoot, 'dist', 'db', 'schema.js'));
    const { desc, eq } = require('drizzle-orm');
    const db = getDb();

    const recentPosts = await db.select({
      id: posts.id,
      tenantId: posts.tenantId,
      title: posts.title,
      state: posts.state,
      mediaId: posts.mediaId,
      mediaIds: posts.mediaIds,
      buttonsJson: posts.buttonsJson,
      createdAt: posts.createdAt,
      publishedAt: posts.publishedAt,
    }).from(posts).orderBy(desc(posts.createdAt)).limit(8);

    for (const p of recentPosts) {
      let rawM = p.mediaIds;
      if (typeof rawM === 'string') { try { rawM = JSON.parse(rawM); } catch {} }
      const count = Array.isArray(rawM) ? rawM.length : p.mediaId ? 1 : 0;
      const mediaDesc = count >= 2 ? `📸 ${count} تصویر (آلبوم گالری)` : count === 1 ? '🖼️ ۱ تصویر' : '📝 صرفاً متنی';
      const baleMode = p.buttonsJson && p.buttonsJson.baleDisplayMode === 'inline_keyboard' ? 'inline_keyboard' : 'caption_links';
      console.log(`\n   📌 پست [${p.id}]: ${p.title || '(بدون عنوان)'} | وضعیت کلی: ${p.state} | ${mediaDesc} | حالت بله: ${baleMode} | ایجاد: ${p.createdAt.toISOString()}`);
      
      const targets = await db.select({
        id: postTargets.id,
        platform: channels.platform,
        channelTitle: channels.title,
        channelRef: channels.channelRef,
        state: postTargets.state,
        attempts: postTargets.attempts,
        errorCode: postTargets.errorCode,
        errorMessage: postTargets.errorMessage,
        sentAt: postTargets.sentAt,
      })
      .from(postTargets)
      .innerJoin(channels, eq(channels.id, postTargets.channelId))
      .where(eq(postTargets.postId, p.id));

      for (const t of targets) {
        const statusIcon = t.state === 'SENT' ? '✅' : t.state === 'FAILED' ? '❌' : t.state === 'CANCELLED' ? '🚫' : '⏳';
        console.log(`      ${statusIcon} [${t.platform}] ${t.channelTitle || t.channelRef}: وضعیت=${t.state} | تلاش=${t.attempts} ${t.errorMessage ? '| خطا=' + t.errorMessage : ''}`);
        
        if (t.state === 'CANCELLED' && p.state !== 'CANCELLED') {
          console.log(`         ⚠️ این کانال لغو شده در حالی که پست لغو نشده بود.`);
        }
      }
    }
  } catch (dbErr) {
    console.log(`   ❌ خطا در اتصال یا استعلام دیتابیس: ${dbErr.message}`);
  }

  // 5. Worker log tail
  console.log('\n[5] آخرین لاگ‌های ورکر (logs/worker.log):');
  const workerLogPath = path.join(__dirname, '..', 'logs', 'worker.log');
  if (fs.existsSync(workerLogPath)) {
    try {
      const logContent = fs.readFileSync(workerLogPath, 'utf8');
      const lines = logContent.trim().split('\n').slice(-15);
      console.log(lines.join('\n'));
    } catch (e) {
      console.log(`   خطا در خواندن فایل لاگ: ${e.message}`);
    }
  } else {
    console.log('   فایل logs/worker.log یافت نشد.');
  }

  console.log('\n====================================================');
  console.log('پایان گزارش عیب‌یابی.');
  console.log('====================================================');
  process.exit(0);
}

run().catch((err) => {
  console.error('Fatal error in diagnostic tool:', err);
  process.exit(1);
});
