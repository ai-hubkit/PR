'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const HOME = os.homedir();
const SRC = path.join(HOME, 'postelrobbal/app/src');
const STAMP = 'faz3a-' + new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);

const P_ADMIN = path.join(SRC, 'modules/admin/admin.routes.ts');
const admin = fs.readFileSync(P_ADMIN, 'utf8');
const lines = admin.split('\n');

// --- locate existing webhook-register route (source of path expr + preHandler) ---
let wrIdx = -1;
lines.forEach(function (l, i) { if (l.indexOf('webhook-register') !== -1 && l.indexOf('app.post') !== -1) wrIdx = i; });
if (wrIdx === -1) { console.log('ANCHOR FAIL: webhook-register route not found'); console.log('NOTHING WRITTEN'); process.exit(1); }
console.log('ANCHOR line ' + (wrIdx + 1) + ': ' + lines[wrIdx].trim());

let pathExpr = null, preExpr = null, threeArg = false;
let m = lines[wrIdx].match(/app\.post\((.+?),\s*([^,()]+?),\s*async/);
if (m) { threeArg = true; pathExpr = m[1]; preExpr = m[2].trim(); }
else {
  m = lines[wrIdx].match(/app\.post\((.+?),\s*async/);
  if (!m) { console.log('ANCHOR FAIL: cannot parse app.post args'); console.log('NOTHING WRITTEN'); process.exit(1); }
  pathExpr = m[1];
}
let baseExpr = pathExpr.replace(/['"]\/webhook-register['"]/g, '');
if (baseExpr.indexOf('webhook-register') !== -1) baseExpr = baseExpr.replace(/\/webhook-register['"]$/, "'");
baseExpr = baseExpr.replace(/\+\s*$/, '').trim();
console.log('BASE=' + baseExpr + '  PRE=' + (threeArg ? preExpr : '(none)'));

// --- secret resolvable? (only if already imported+used in this file: compile-safe reuse) ---
let secretExpr = null;
const sm = admin.match(/await\s+resolveOfficialWebhookSecret\s*\(([^()]*)\)/);
if (sm) secretExpr = 'await resolveOfficialWebhookSecret(' + sm[1] + ')';
console.log('SECRET=' + (secretExpr ? 'reused (' + secretExpr.slice(0, 60) + '...)' : 'not resolvable here - registering without ?st'));

// --- createHash import if missing ---
let working = lines.slice();
if (admin.indexOf('createHash') === -1) {
  let lastImp = -1;
  working.forEach(function (l, i) { if (/^import /.test(l)) lastImp = i; });
  if (lastImp === -1) { console.log('ANCHOR FAIL: no import lines found'); console.log('NOTHING WRITTEN'); process.exit(1); }
  working.splice(lastImp + 1, 0, "import { createHash } from 'node:crypto';", '');
}

const RUBIKA = [
  "  app.post(__B__ + '/rubika-register', __P__ async (req, reply) => {",
  "    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as { token?: string };",
  "    const token = String(body.token || '').trim();",
  "    if (!token || !/^[A-Za-z0-9_-]{20,256}$/.test(token)) {",
  "      return reply.code(400).send({ ok: false, error: 'توکن روبیکا را وارد کنید (فقط حروف لاتین، رقم، خط تیره و زیرخط).' });",
  "    }",
  "    let webhookUrl = 'https://postyarhub.ir/api/v1/webhooks/official-bots/rubika';",
  (secretExpr ? [
    "    try {",
    "      const secret = __S__;",
    "      const st = createHash('sha256').update(String(secret) + ':rubika').digest('hex');",
    "      webhookUrl = webhookUrl + '?st=' + st;",
    "    } catch (e) {",
    "      // بدون امضا ثبت می‌شود؛ اعتبارسنجی ورودی در گام بعد کامل می‌شود",
    "    }"
  ].join('\n') : null),
  "    try {",
  "      const getMeRes = await fetch('https://botapi.rubika.ir/v3/' + encodeURIComponent(token) + '/getMe', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });",
  "      const getMeRaw = await getMeRes.text();",
  "      if (!getMeRes.ok) {",
  "        return reply.code(400).send({ ok: false, error: 'توکن روبیکا رد شد (getMe): ' + getMeRaw.slice(0, 200) });",
  "      }",
  "      const res = await fetch('https://botapi.rubika.ir/v3/' + encodeURIComponent(token) + '/updateBotEndpoints', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: webhookUrl, type: 'ReceiveUpdate' }) });",
  "      const raw = await res.text();",
  "      if (!res.ok) {",
  "        return reply.code(400).send({ ok: false, error: 'updateBotEndpoints ناموفق: ' + raw.slice(0, 300) });",
  "      }",
  "      return reply.send({ ok: true, platform: 'rubika', url: webhookUrl, detail: raw.slice(0, 300) });",
  "    } catch (err) {",
  "      return reply.code(502).send({ ok: false, error: 'خطای ارتباط با سرور روبیکا: ' + String((err as Error).message || err) });",
  "    }",
  "  });"
].filter(Boolean).join('\n');

const EITA = [
  "  app.post(__B__ + '/eita-test', __P__ async (req, reply) => {",
  "    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as { token?: string; chat_id?: string; text?: string };",
  "    const token = String(body.token || '').trim();",
  "    const chatId = String(body.chat_id || '').trim();",
  "    const text = String(body.text || '').trim() || 'پیام آزمایشی از پُست‌یار';",
  "    if (!token) {",
  "      return reply.code(400).send({ ok: false, error: 'توکن ایتایار را وارد کنید.' });",
  "    }",
  "    if (!/^[0-9]{4,20}$/.test(chatId)) {",
  "      return reply.code(400).send({ ok: false, error: 'chat_id باید عددی باشد (مطابق مستند ایتایار).' });",
  "    }",
  "    try {",
  "      const res = await fetch('https://eitaayar.ir/api/app/sendMessage', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: token, chat_id: Number(chatId), text: text }) });",
  "      const raw = await res.text();",
  "      let sendOk = res.ok;",
  "      try {",
  "        const j = JSON.parse(raw) as { ok?: boolean };",
  "        if (j && j.ok === false) sendOk = false;",
  "      } catch (e) { /* پاسخ غیر JSON: طبق مستند، موفقیت فقط ok:true است */ }",
  "      if (!sendOk) {",
  "        return reply.code(400).send({ ok: false, error: 'ارسال ناموفق: ' + raw.slice(0, 300) });",
  "      }",
  "      return reply.send({ ok: true, platform: 'eita', detail: raw.slice(0, 300) });",
  "    } catch (err) {",
  "      return reply.code(502).send({ ok: false, error: 'خطای ارتباط با ایتایار: ' + String((err as Error).message || err) });",
  "    }",
  "  });"
].join('\n');

const indent = (lines[wrIdx].match(/^\s*/) || [''])[0];
const preArg = threeArg ? preExpr + ', ' : '';
const mk = function (tpl) {
  return tpl
    .replace(/__B__/g, baseExpr)
    .replace('__P__', preArg)
    .replace('__S__', secretExpr || '')
    .split('\n').map(function (l) { return indent + l.replace(/^  /, ''); }).join('\n');
};
const insertBefore = wrIdx + (admin.indexOf('createHash') === -1 ? 2 : 0); // offset if import added
working.splice(insertBefore, 0, mk(RUBIKA), '', mk(EITA), '');

const next = working.join('\n');
fs.writeFileSync(P_ADMIN + '.bak-' + STAMP, admin);
fs.writeFileSync(P_ADMIN, next);
console.log('DONE-ADMIN: rubika-register + eita-test routes inserted (backup .bak-' + STAMP + ')');

// --- dumps for step 2 (read-only) ---
console.log('=== DUMP-1: receiver candidate(s) ===');
let found = [];
(function walk(d) {
  let ents = [];
  try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch (e) { return; }
  ents.forEach(function (e) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) { if (e.name !== 'node_modules' && e.name !== 'dist') walk(p); return; }
    if (!/\.ts$/.test(e.name)) return;
    let c = '';
    try { c = fs.readFileSync(p, 'utf8'); } catch (er) { return; }
    if (c.indexOf('X-Telegram-Bot-Api-Secret-Token') !== -1) found.push({ p: p, c: c });
  });
})(SRC);
found.forEach(function (f) {
  console.log('RECEIVER: ' + f.p);
  const ls = f.c.split('\n');
  ls.forEach(function (l, i) { if (l.indexOf('X-Telegram-Bot-Api-Secret-Token') !== -1) {
    for (let k = Math.max(0, i - 10); k < Math.min(ls.length, i + 8); k++) console.log((k + 1) + (k === i ? '*' : ':') + ' ' + ls[k].slice(0, 160));
  } });
});
if (found.length === 0) console.log('receiver with secret-header check NOT found under src');
console.log('=== DUMP-2: system-settings official-bots surface (for step 2) ===');
const P_SS = path.join(SRC, 'modules/settings/system-settings.service.ts');
let ss = null;
try { ss = fs.readFileSync(P_SS, 'utf8'); } catch (e) {
  try { ss = fs.readFileSync(path.join(SRC, 'modules/system-settings/system-settings.service.ts'), 'utf8'); } catch (e2) {}
}
if (ss) ss.split('\n').forEach(function (l, i) { if (/OfficialBots|bale|telegram/.test(l)) console.log((i + 1) + ': ' + l.trim().slice(0, 150)); });
else console.log('system-settings.service.ts path differs - step 2 will locate it');
console.log('=== PATCHER DONE ===');
