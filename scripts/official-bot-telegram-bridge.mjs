#!/usr/bin/env node
/**
 * PostYar official-bot Telegram bridge (Plan B polling).
 * Pulls updates via getUpdates (outbound-only) and re-POSTs each update to
 * the existing official-bot webhook endpoint with the secret header — zero
 * app changes. Auto-skips while a webhook is registered (no 409 conflicts),
 * so switching back to push mode later stays safe.
 */
import fs from 'node:fs';

const TOKEN = process.env.OFFICIAL_BOT_TELEGRAM_TOKEN;
const SECRET = process.env.OFFICIAL_BOT_WEBHOOK_SECRET;
const BASE = (process.env.APP_URL || 'https://postyarhub.ir').replace(/\/+$/, '');
const ENDPOINT = `${BASE}/api/v1/webhooks/official-bots/telegram`;
const STATE = '/home/postyarh/postelrobbal/run/officialbot-telegram.offset';
const DEADLINE = Date.now() + 50_000;

const log = (...a) => console.log(new Date().toISOString(), ...a);
if (!TOKEN || !SECRET) { log('FATAL: OFFICIAL_BOT_* missing in env'); process.exit(1); }

const tg = async (method, body) => {
  const r = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  });
  return r.json();
};

const wh = await tg('getWebhookInfo');
if (wh?.ok && wh.result?.url) { log('SKIP: webhook still registered — polling disabled'); process.exit(0); }

let offset = -1;
try {
  offset = parseInt(fs.readFileSync(STATE, 'utf8').trim(), 10);
  if (!Number.isFinite(offset)) offset = -1;
} catch {}

let delivered = 0;
while (Date.now() < DEADLINE) {
  let res;
  try {
    res = await tg('getUpdates', { offset, timeout: 25, allowed_updates: ['message', 'callback_query', 'channel_post'] });
  } catch (e) { log('getUpdates network error:', String(e).slice(0, 160)); break; }
  if (!res?.ok) { log('getUpdates API error:', JSON.stringify(res).slice(0, 200)); break; }
  for (const u of (res.result ?? [])) {
    try {
      const r = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': SECRET },
        body: JSON.stringify(u),
      });
      log('delivered update', u.update_id, 'HTTP', r.status);
      delivered++;
      offset = Math.max(offset, u.update_id + 1);
    } catch (e) {
      log('deliver failed', u.update_id, '— will retry next cycle');
      offset = u.update_id;
      fs.writeFileSync(STATE, String(offset));
      process.exit(0);
    }
  }
  if (offset >= 0) fs.writeFileSync(STATE, String(offset));
  if ((res.result ?? []).length === 0 && delivered > 0) break;
}
log('cycle done offset=' + offset + ' delivered=' + delivered);

