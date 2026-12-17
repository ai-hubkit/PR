#!/usr/bin/env node
'use strict';

/**
 * Deep Forensic & Diagnostic Tool for PostYar Multi-Channel & Album Delivery.
 * Inspects database records, worker logs, running processes, and cron jobs.
 */

const path = require('path');
const fs = require('fs');
const { execSync } = require('child_process');

// Load environment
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

async function main() {
  console.log('================================================================');
  console.log('🔬 ممیزی عمیق و کالبدشکافی ریشه‌ای سامانه ارسال پُست‌یار');
  console.log('================================================================\n');

  // 1. Process & System Inspection
  console.log('--- [۱] وضعیت پروسه‌های نود و ورکر سرور ---');
  try {
    const ps = execSync('ps -u "$(id -u)" -o pid,ppid,%cpu,%mem,etime,command | grep -E "node|worker|passenger" | grep -v grep || true', { encoding: 'utf8' });
    console.log(ps.trim() || 'هیچ پروسه فعالی یافت نشد.');
  } catch (err) {
    console.log('خطا در اجرای ps:', err.message);
  }

  // 2. Crontab
  console.log('\n--- [۲] کرون‌جاب‌های زمانبندی سرور (crontab -l) ---');
  try {
    const cron = execSync('crontab -l 2>/dev/null || true', { encoding: 'utf8' });
    console.log(cron.trim() || 'هیچ کرون‌جابی ثبت نشده است.');
  } catch (err) {
    console.log('خطا در بررسی crontab:', err.message);
  }

  // 3. Database Deep Inspection
  console.log('\n--- [۳] بررسی دقیق آخرین پست‌ها و تارگت‌ها در دیتابیس ---');
  try {
    const { getDb } = require(path.join(appRoot, 'dist', 'db', 'client.js'));
    const { posts, postTargets, channels } = require(path.join(appRoot, 'dist', 'db', 'schema.js'));
    const { desc, eq } = require('drizzle-orm');
    const db = getDb();

    const recentPosts = await db.select().from(posts).orderBy(desc(posts.createdAt)).limit(5);

    for (const p of recentPosts) {
      console.log(`\n📌 پست [${p.id}] - "${p.title || '(بدون عنوان)'}"`);
      console.log(`   وضعیت کلی: ${p.state} | زمان ایجاد: ${p.createdAt} | طول متن: ${p.body ? p.body.length : 0} کاراکتر`);
      console.log(`   mediaId (تک‌رسانه): ${p.mediaId || 'ندارد'}`);
      console.log(`   mediaIds_json (نوع: ${typeof p.mediaIds}): ${JSON.stringify(p.mediaIds)}`);
      console.log(`   parseMode: ${p.parseMode}`);
      console.log(`   buttonsJson: ${JSON.stringify(p.buttonsJson || {})}`);
      console.log(`   نمونه ابتدای متن: ${(p.body || '').slice(0, 120)}...`);

      const targets = await db.select({
        id: postTargets.id,
        platform: channels.platform,
        channelTitle: channels.title,
        channelRef: channels.channelRef,
        state: postTargets.state,
        attempts: postTargets.attempts,
        providerMessageId: postTargets.providerMessageId,
        errorCode: postTargets.errorCode,
        errorMessage: postTargets.errorMessage,
        sentAt: postTargets.sentAt,
      })
      .from(postTargets)
      .innerJoin(channels, eq(channels.id, postTargets.channelId))
      .where(eq(postTargets.postId, p.id));

      console.log('   اهداف کانال‌ها:');
      for (const t of targets) {
        console.log(`      - [${t.platform}] ${t.channelTitle} (${t.channelRef}): وضعیت=${t.state} | تلاش=${t.attempts} | پیام مقصد=${t.providerMessageId || 'ندارد'} ${t.errorMessage ? '| خطا=' + t.errorMessage : ''}`);
      }
    }

    // 4. Search worker log for the latest post ID
    if (recentPosts.length > 0) {
      const latestId = recentPosts[0].id;
      console.log(`\n--- [۴] لاگ‌های ورکر برای آخرین پست [${latestId}] ---`);
      const logPath = path.join(__dirname, '..', 'logs', 'worker.log');
      if (fs.existsSync(logPath)) {
        try {
          const logContent = fs.readFileSync(logPath, 'utf8');
          const lines = logContent.split('\n').filter(line => line.includes(latestId));
          if (lines.length > 0) {
            lines.slice(-30).forEach(l => console.log('   ' + l));
          } else {
            console.log(`   هیچ رکوردی برای پست ${latestId} در فایل لاگ فعلی یافت نشد. آخرین لاگ‌های خطا:`);
            const errLines = logContent.split('\n').filter(line => line.includes('"level":40') || line.includes('"level":50'));
            errLines.slice(-10).forEach(l => console.log('   ' + l));
          }
        } catch (e) {
          console.log('خطا در خواندن لاگ:', e.message);
        }
      }
    }
  } catch (err) {
    console.error('خطا در استعلام دیتابیس:', err);
  }

  console.log('\n================================================================');
  console.log('پایان گزارش کالبدشکافی.');
  console.log('================================================================');
}

main().catch(err => {
  console.error('Fatal:', err);
  process.exit(1);
});
