'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const HOME = os.homedir();
const P = path.join(HOME, 'postelrobbal/app/src/modules/admin/admin.routes.ts');
const STAMP = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
let src = fs.readFileSync(P, 'utf8');

const RUBIKA = [
  "app.post(__B__ + '/rubika-register', __P__ async (req, reply) => {",
  "  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as { token?: string };",
  "  const token = String(body.token || '').trim();",
  "  if (!token || !/^[A-Za-z0-9_-]{20,256}$/.test(token)) {",
  "    return reply.code(400).send({ ok: false, error: 'توکن روبیکا را وارد کنید (فقط حروف لاتین، رقم، خط تیره و زیرخط).' });",
  "  }",
  "  // آدرس وب‌هوک روبیکا؛ اعتبارسنجی رویداد ورودی در گام ۲ اضافه می‌شود",
  "  const webhookUrl = 'https://postyarhub.ir/api/v1/webhooks/official-bots/rubika';",
  "  try {",
  "    const getMeRes = await fetch('https://botapi.rubika.ir/v3/' + encodeURIComponent(token) + '/getMe', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });",
  "    const getMeRaw = await getMeRes.text();",
  "    if (!getMeRes.ok) {",
  "      return reply.code(400).send({ ok: false, error: 'توکن روبیکا رد شد (getMe): ' + getMeRaw.slice(0, 200) });",
  "    }",
  "    const res = await fetch('https://botapi.rubika.ir/v3/' + encodeURIComponent(token) + '/updateBotEndpoints', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: webhookUrl, type: 'ReceiveUpdate' }) });",
  "    const raw = await res.text();",
  "    if (!res.ok) {",
  "      return reply.code(400).send({ ok: false, error: 'updateBotEndpoints ناموفق: ' + raw.slice(0, 300) });",
  "    }",
  "    return reply.send({ ok: true, platform: 'rubika', url: webhookUrl, detail: raw.slice(0, 300) });",
  "  } catch (err) {",
  "    return reply.code(502).send({ ok: false, error: 'خطای ارتباط با سرور روبیکا: ' + String((err as Error).message || err) });",
  "  }",
  "}"
].join('\n');

const EITA = [
  "app.post(__B__ + '/eita-test', __P__ async (req, reply) => {",
  "  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as { token?: string; chat_id?: string; text?: string };",
  "  const token = String(body.token || '').trim();",
  "  const chatId = String(body.chat_id || '').trim();",
  "  const text = String(body.text || '').trim() || 'پیام آزمایشی از پُست‌یار';",
  "  if (!token) {",
  "    return reply.code(400).send({ ok: false, error: 'توکن ایتایار را وارد کنید.' });",
  "  }",
  "  if (!/^[0-9]{4,20}$/.test(chatId)) {",
  "    return reply.code(400).send({ ok: false, error: 'chat_id باید عددی باشد (مطابق مستند ایتایار).' });",
  "  }",
  "  try {",
  "    const res = await fetch('https://eitaayar.ir/api/app/sendMessage', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: token, chat_id: Number(chatId), text: text }) });",
  "    const raw = await res.text();",
  "    let sendOk = res.ok;",
  "    try {",
  "      const j = JSON.parse(raw) as { ok?: boolean };",
  "      if (j && j.ok === false) sendOk = false;",
  "    } catch (e) { /* پاسخ غیر JSON: طبق مستند، موفقیت فقط ok:true است */ }",
  "    if (!sendOk) {",
  "      return reply.code(400).send({ ok: false, error: 'ارسال ناموفق: ' + raw.slice(0, 300) });",
  "    }",
  "    return reply.send({ ok: true, platform: 'eita', detail: raw.slice(0, 300) });",
  "  } catch (err) {",
  "    return reply.code(502).send({ ok: false, error: 'خطای ارتباط با ایتایار: ' + String((err as Error).message || err) });",
  "  }",
  "}"
].join('\n');

// --- A1: درج مسیرها اگر نباشند ---
if (src.indexOf("'/rubika-register'") === -1 || src.indexOf("'/eita-test'") === -1) {
  const lines = src.split('\n');
  let wrIdx = -1;
  lines.forEach(function (l, i) { if (l.indexOf('webhook-register') !== -1 && l.indexOf('app.post') !== -1) wrIdx = i; });
  if (wrIdx === -1) { console.log('ANCHOR FAIL: webhook-register route not found'); console.log('NOTHING WRITTEN'); process.exit(1); }
  let pathExpr = null; let preArg = '';
  let m = lines[wrIdx].match(/app\.post\((.+?),\s*([^,()]+?),\s*async/);
  if (m) { pathExpr = m[1]; preArg = m[2].trim() + ', '; }
  else {
    m = lines[wrIdx].match(/app\.post\((.+?),\s*async/);
    if (!m) { console.log('ANCHOR FAIL: cannot parse app.post args on line ' + (wrIdx + 1)); console.log('NOTHING WRITTEN'); process.exit(1); }
    pathExpr = m[1];
  }
  const baseExpr = pathExpr.replace(/['"]\/webhook-register['"]/g, '');
  const indent = (lines[wrIdx].match(/^\s*/) || [''])[0];
  const mk = function (tpl) {
    return tpl.replace(/__B__/g, baseExpr).replace('__P__', preArg)
      .split('\n').map(function (l) { return indent + l.replace(/^  /, ''); }).join('\n');
  };
  const out = lines.slice();
  out.splice(wrIdx, 0, mk(RUBIKA), '', mk(EITA), '');
  fs.writeFileSync(P + '.bak-faz3b-' + STAMP, src);
  src = out.join('\n');
  fs.writeFileSync(P, src);
  console.log('A1) rubika-register + eita-test inserted (backup .bak-faz3b-' + STAMP + ')');
} else {
  console.log('A1) rubika-register/eita-test already present — skip insert');
}

// --- A2: حذف import بلااستفادهٔ createHash (جلوی خطای noUnusedLocals) ---
let lines2 = src.split('\n');
const callUses = (src.match(/createHash\s*\(/g) || []).length;
if (callUses === 0) {
  let impIdx = -1;
  lines2.forEach(function (l, i) { if (/^import \{ createHash \} from 'node:crypto';\s*$/.test(l)) impIdx = i; });
  if (impIdx !== -1) {
    lines2.splice(impIdx, 1);
    fs.writeFileSync(P, lines2.join('\n'));
    console.log("A2) orphan 'createHash' import removed");
  } else {
    console.log('A2) no createHash import present — ok');
  }
} else {
  console.log('A2) createHash used (' + callUses + 'x) — import kept');
}
console.log('ADMIN-NORMALIZE DONE');
