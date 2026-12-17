#!/usr/bin/env node
'use strict';

/**
 * Live test script for Telegram and Bale Bot APIs.
 * Tests exact behavior of sendMediaGroup, captions, editMessageReplyMarkup, and editMessageCaption.
 */

const path = require('path');
const fs = require('fs');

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

// 1x1 valid minimal JPEG buffer
const DUMMY_JPEG = Buffer.from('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', 'base64');

async function main() {
  console.log('================================================================');
  console.log('🧪 آزمایش زنده و کالبدشکافی پروتکل Bot API در تلگرام و بله');
  console.log('================================================================\n');

  const { getDb } = require(path.join(appRoot, 'dist', 'db', 'client.js'));
  const { bots, channels } = require(path.join(appRoot, 'dist', 'db', 'schema.js'));
  const { eq, and } = require('drizzle-orm');
  const { decryptSecret } = require(path.join(appRoot, 'dist', 'security', 'encryption.js'));
  const { httpMultipartJson, httpJson } = require(path.join(appRoot, 'dist', 'core', 'http.js'));
  const db = getDb();

  const activeChannels = await db.select({
    id: channels.id,
    platform: channels.platform,
    title: channels.title,
    channelRef: channels.channelRef,
    botId: channels.botId,
    tenantId: channels.tenantId,
  }).from(channels).where(eq(channels.status, 'ACTIVE'));

  console.log(`تعداد کانال‌های فعال در سامانه: ${activeChannels.length}`);

  const liveSend = process.argv.includes('--live-send');

  for (const ch of activeChannels) {
    if (!['telegram', 'bale'].includes(ch.platform)) continue;
    console.log(`\n---------------------------------------------------------`);
    console.log(`🔎 کانال [${ch.platform}] ${ch.title} (${ch.channelRef})`);

    const [bot] = await db.select({
      id: bots.id,
      tokenEncrypted: bots.tokenEncrypted,
      username: bots.username,
    }).from(bots).where(and(eq(bots.id, ch.botId), eq(bots.status, 'ACTIVE'))).limit(1);

    if (!bot) {
      console.log('   ⚠️ ربات متصل به این کانال فعال نیست یا یافت نشد.');
      continue;
    }

    let token;
    try {
      token = decryptSecret(bot.tokenEncrypted);
      console.log(`   ✅ توکن ربات (@${bot.username || bot.id}) رمزگشایی شد.`);
    } catch (e) {
      console.log(`   ❌ خطا در رمزگشایی توکن: ${e.message}`);
      continue;
    }

    const base = ch.platform === 'telegram' ? 'https://api.telegram.org' : 'https://tapi.bale.ai';
    
    // Check getChat
    try {
      const getChatRes = await httpJson(`${base}/bot${token}/getChat`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat_id: ch.channelRef }),
      }, 10_000);
      console.log(`   ✅ getChat: دسترسی برقرار است. عنوان: "${getChatRes.data.result?.title}"`);
    } catch (e) {
      console.log(`   ⚠️ خطا در getChat: ${e.message}`);
    }

    if (!liveSend) {
      console.log('   💡 برای تست زنده ارسال آلبوم و دکمه‌ها در این کانال، دستور را با --live-send اجرا کنید.');
      continue;
    }

    console.log(`   🚀 در حال ارسال تست آزمایشی ۲ تصویر به همراه کپشن به ${ch.channelRef}...`);
    try {
      const media = [
        { type: 'photo', media: 'attach://file0', caption: '🧪 تست آزمایشی آلبوم پُست‌یار\n\nاین یک پیام آزمایشی تشخیصی است.' },
        { type: 'photo', media: 'attach://file1' },
      ];
      const fields = {
        chat_id: String(ch.channelRef),
        media: JSON.stringify(media),
      };
      const files = [
        { fieldName: 'file0', filename: 'test1.jpg', contentType: 'image/jpeg', data: DUMMY_JPEG },
        { fieldName: 'file1', filename: 'test2.jpg', contentType: 'image/jpeg', data: DUMMY_JPEG },
      ];

      const res = await httpMultipartJson(`${base}/bot${token}/sendMediaGroup`, fields, files, 20_000);
      console.log(`   ✅ sendMediaGroup موفق بود! نتیجه API:`, JSON.stringify(res.data));
      const messageIds = (res.data.result || []).map(r => r.message_id);
      console.log(`   📩 شناسه‌های پیام ثبت‌شده: ${messageIds.join(', ')}`);

      // Test editMessageReplyMarkup on the first message
      if (messageIds.length > 0) {
        console.log(`   🔘 تست اتصال دکمه شیشه‌ای (editMessageReplyMarkup) به پیام ${messageIds[0]}...`);
        try {
          const editRes = await httpJson(`${base}/bot${token}/editMessageReplyMarkup`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              chat_id: ch.channelRef,
              message_id: messageIds[0],
              reply_markup: {
                inline_keyboard: [[{ text: '🌐 مشاهده وب‌سایت', url: 'https://postyarhub.ir' }]],
              },
            }),
          }, 10_000);
          console.log(`   ✅ پاسخ اتصال دکمه:`, JSON.stringify(editRes.data));
        } catch (editErr) {
          console.log(`   ⚠️ اتصال دکمه شیشه‌ای به آلبوم پذیرفته نشد: ${editErr.message}`);
        }

        // Test editMessageCaption on the first message
        console.log(`   📝 تست ویرایش کپشن (editMessageCaption) روی پیام ${messageIds[0]}...`);
        try {
          const captionRes = await httpJson(`${base}/bot${token}/editMessageCaption`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              chat_id: ch.channelRef,
              message_id: messageIds[0],
              caption: '🧪 تست ویرایش کپشن آلبوم پُست‌یار ✅',
            }),
          }, 10_000);
          console.log(`   ✅ پاسخ ویرایش کپشن:`, JSON.stringify(captionRes.data));
        } catch (capErr) {
          console.log(`   ⚠️ ویرایش کپشن آلبوم پذیرفته نشد: ${capErr.message}`);
        }
      }
    } catch (sendErr) {
      console.log(`   ❌ خطا در sendMediaGroup: ${sendErr.message}`);
    }
  }

  console.log('\n================================================================');
  console.log('پایان آزمایش زنده.');
  console.log('================================================================');
  process.exit(0);
}

main().catch(err => {
  console.error('Fatal in test:', err);
  process.exit(1);
});
