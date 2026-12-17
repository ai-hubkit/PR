#!/usr/bin/env bash
# ============================================================================
# Postyar — faz3c.sh
# ۱) فیکس پاکت پاسخ rubika-register و eita-test به استاندارد {success,data}
#    (علت پیام «پاسخ دریافتی از سرور معتبر نیست» همین بود)
# ۲) جمع‌آوری dumpهای گام ۲ (service/receiver/schema/adapter) و لنگرهای تور آموزشی
# اجرا:  bash ~/postelrobbal/scripts/faz3c.sh   (idempotent — اجرای مکرر بی‌خطر)
# ============================================================================
set -u
export PATH=/opt/cpanel/ea-nodejs22/bin:$PATH

APP="$HOME/postelrobbal/app"
FE="$HOME/postelrobbal/frontend"
APIROOT="$HOME/postelrobbal/api"
SCRIPTS="$HOME/postelrobbal/scripts"
LOGS="$HOME/postelrobbal/logs"
PUB="$HOME/public_html"
PADMIN="$APP/src/modules/admin/admin.routes.ts"
HT="$PUB/.htaccess"
STAMP="$(date +%Y%m%d-%H%M%S)"
mkdir -p "$SCRIPTS" "$LOGS" "$APIROOT/tmp"

echo '=== faz3c — فیکس پاکت پاسخ روبیکا/ایتا ==='

cat > "$SCRIPTS/faz3c-patch.cjs" <<'NODEEOF'
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const HOME = os.homedir();
const P = path.join(HOME, 'postelrobbal/app/src/modules/admin/admin.routes.ts');
const STAMP = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
let src = fs.readFileSync(P, 'utf8');

if (src.indexOf('RUBIKA_GETME_FAILED') !== -1) {
  console.log('SKIP: routes already envelope-compliant (idempotent)');
  process.exit(0);
}

const lines = src.split('\n');

function findBlock(marker) {
  const startIdx = lines.findIndex(function (l) { return l.indexOf('app.post') !== -1 && l.indexOf(marker) !== -1; });
  if (startIdx === -1) throw new Error('start anchor not found: ' + marker);
  for (let i = startIdx + 1; i < lines.length; i++) {
    if (lines[i].trim() === '});') return [startIdx, i];
  }
  throw new Error('end anchor not found for: ' + marker);
}

const NEW_RUBIKA = [
  "app.post('/admin/settings/official-bots' + '/rubika-register', settingsManage, async (req, reply) => {",
  "  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as { token?: string };",
  "  const token = String(body.token || '').trim();",
  "  if (!token || !/^[A-Za-z0-9_-]{20,256}$/.test(token)) {",
  "    return reply.code(400).send({ success: false, message: 'توکن روبیکا را وارد کنید', error: { code: 'INVALID_TOKEN', message: 'توکن روبیکا را وارد کنید (فقط حروف لاتین، رقم، خط تیره و زیرخط).' } });",
  "  }",
  "  const webhookUrl = 'https://postyarhub.ir/api/v1/webhooks/official-bots/rubika';",
  "  try {",
  "    const getMeRes = await fetch('https://botapi.rubika.ir/v3/' + encodeURIComponent(token) + '/getMe', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });",
  "    const getMeRaw = await getMeRes.text();",
  "    if (!getMeRes.ok) {",
  "      return reply.code(400).send({ success: false, message: 'توکن روبیکا رد شد', error: { code: 'RUBIKA_GETME_FAILED', message: 'توکن روبیکا رد شد (getMe): ' + getMeRaw.slice(0, 200) } });",
  "    }",
  "    const res = await fetch('https://botapi.rubika.ir/v3/' + encodeURIComponent(token) + '/updateBotEndpoints', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: webhookUrl, type: 'ReceiveUpdate' }) });",
  "    const raw = await res.text();",
  "    let payload: { status?: string } | null = null;",
  "    try { payload = JSON.parse(raw) as { status?: string }; } catch (e) { payload = null; }",
  "    if (payload && payload.status && String(payload.status).toUpperCase() !== 'OK') {",
  "      return reply.code(400).send({ success: false, message: 'ثبت وب‌هوک روبیکا ناموفق بود', error: { code: 'RUBIKA_REGISTER_FAILED', message: 'پاسخ روبیکا: ' + raw.slice(0, 300) } });",
  "    }",
  "    if (!res.ok) {",
  "      return reply.code(400).send({ success: false, message: 'ثبت وب‌هوک روبیکا ناموفق بود', error: { code: 'RUBIKA_HTTP_FAILED', message: 'HTTP ' + String(res.status) + ': ' + raw.slice(0, 300) } });",
  "    }",
  "    return reply.send({ success: true, data: { ok: true, platform: 'rubika', url: webhookUrl, detail: raw.slice(0, 300) } });",
  "  } catch (err) {",
  "    return reply.code(502).send({ success: false, message: 'خطای ارتباط با سرور روبیکا', error: { code: 'RUBIKA_UNREACHABLE', message: 'خطای ارتباط با سرور روبیکا: ' + String((err as Error).message || err) } });",
  "  }",
  "}"
].join('\n');

const NEW_EITA = [
  "app.post('/admin/settings/official-bots' + '/eita-test', settingsManage, async (req, reply) => {",
  "  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as { token?: string; chat_id?: string; text?: string };",
  "  const token = String(body.token || '').trim();",
  "  const chatId = String(body.chat_id || '').trim();",
  "  const text = String(body.text || '').trim() || 'پیام آزمایشی از پُست‌یار';",
  "  if (!token) {",
  "    return reply.code(400).send({ success: false, message: 'توکن ایتایار را وارد کنید', error: { code: 'INVALID_TOKEN', message: 'توکن ایتایار را وارد کنید.' } });",
  "  }",
  "  if (!/^[0-9]{4,20}$/.test(chatId)) {",
  "    return reply.code(400).send({ success: false, message: 'chat_id نامعتبر است', error: { code: 'INVALID_CHAT_ID', message: 'chat_id باید عددی باشد (مطابق مستند ایتایار).' } });",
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
  "      return reply.code(400).send({ success: false, message: 'ارسال آزمایشی ایتا ناموفق بود', error: { code: 'EITA_SEND_FAILED', message: 'پاسخ ایتایار: ' + raw.slice(0, 300) } });",
  "    }",
  "    return reply.send({ success: true, data: { ok: true, platform: 'eita', detail: raw.slice(0, 300) } });",
  "  } catch (err) {",
  "    return reply.code(502).send({ success: false, message: 'خطای ارتباط با ایتایار', error: { code: 'EITA_UNREACHABLE', message: 'خطای ارتباط با ایتایار: ' + String((err as Error).message || err) } });",
  "  }",
  "}"
].join('\n');

const rb = findBlock('/rubika-register');
const eb = findBlock('/eita-test');
// جایگزینی از بلوک انتهایی به ابتدایی تا ایندکس‌ها جابه‌جا نشوند
const indent = (lines[rb[0]].match(/^\s*/) || [''])[0];
const mkBlock = function (tpl) {
  return tpl.split('\n').map(function (l) { return indent + l; }).join('\n');
};
lines.splice(eb[0], eb[1] - eb[0] + 1, mkBlock(NEW_EITA));
lines.splice(rb[0], rb[1] - rb[0] + 1, mkBlock(NEW_RUBIKA));

fs.writeFileSync(P + '.bak-faz3c-' + STAMP, src);
fs.writeFileSync(P, lines.join('\n'));
console.log('PATCHED: rubika-register + eita-test now return standard {success,data} envelope');
console.log('backup: admin.routes.ts.bak-faz3c-' + STAMP);
NODEEOF

if ! node "$SCRIPTS/faz3c-patch.cjs"; then
  echo 'PATCH FAILED — nothing written'; exit 1
fi

echo '=== backend build ==='
if (cd "$APP" && npm run build) > "$LOGS/faz3c-backend.log" 2>&1; then
  echo 'BACKEND BUILD OK'
else
  echo '=== BACKEND BUILD FAILED ==='
  tail -n 40 "$LOGS/faz3c-backend.log"
  NEWEST=$(ls -t "$PADMIN".bak-* 2>/dev/null | head -1 || true)
  if [ -n "${NEWEST:-}" ]; then
    cp -p "$NEWEST" "$PADMIN"
    echo "restored admin.routes.ts from $NEWEST"
    (cd "$APP" && npm run build) > "$LOGS/faz3c-backend-restore.log" 2>&1 \
      && echo 'dist restored to previous working state' \
      || echo 'RESTORE BUILD FAILED TOO — send logs'
  fi
  exit 1
fi

touch "$APIROOT/tmp/restart.txt"
echo 'RESTART SENT (postelrobbal/api)'

sleep 10
echo '=== VERIFY ==='
curl -s -o /dev/null -w 'GET  official-bots    -> %{http_code}  (401=OK)\n' "https://postyarhub.ir/api/v1/admin/settings/official-bots"
R_CODE=$(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'content-type: application/json' -d '{}' "https://postyarhub.ir/api/v1/admin/settings/official-bots/rubika-register")
E_CODE=$(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'content-type: application/json' -d '{}' "https://postyarhub.ir/api/v1/admin/settings/official-bots/eita-test")
echo "POST rubika-register  -> $R_CODE  (401=OK / 404=restart نخورده)"
echo "POST eita-test        -> $E_CODE  (401=OK / 404=restart نخورده)"
PAGE_CODE=$(curl -s -o /dev/null -w '%{http_code}' "https://postyarhub.ir/dashboard/admin/settings/official-bots")
echo "PAGE official-bots    -> $PAGE_CODE  (200=OK)"
if [ -f "$HT" ] && ! grep -q 'official-bots' "$HT"; then
  echo 'WARN: official-bots rule missing from .htaccess (no deploy ran; investigating)'
  grep -n 'official-bots' "$HT" || true
fi

echo '=== DUMPS (گام ۲ + تور) ==='
OUT="$LOGS/faz3c-dump.txt"; : > "$OUT"
{
echo "###D1 admin.routes 1200-1234 (official-bots GET/PUT + schemas)"
awk 'NR>=1200 && NR<=1234 {printf "%d: %s\n", NR, $0}' "$APP/src/modules/admin/admin.routes.ts"
echo "###D2 official-bot.service 1-105 (types/consts)"
awk 'NR>=1 && NR<=105 {printf "%d: %s\n", NR, $0}' "$APP/src/modules/channels/official-bot.service.ts"
echo "###D2b symbol locations"
grep -rn "OfficialWebhookPlatform\|OFFICIAL_WEBHOOK_API_BASE\|SUPPORTED_PLATFORMS\|resolveOfficialBotCredentials\|resolveOfficialWebhookSecret" "$APP/src" --include='*.ts' | head -25
echo "###D3 official-bot.service 540-625 (update handler + register)"
awk 'NR>=540 && NR<=625 {printf "%d: %s\n", NR, $0}' "$APP/src/modules/channels/official-bot.service.ts"
echo "###D4 bot.routes 360-460 (official-bots receiver)"
awk 'NR>=360 && NR<=460 {printf "%d: %s\n", NR, $0}' "$APP/src/modules/bots/bot.routes.ts"
echo "###D4b receiver platform refs"
grep -n "telegram\|bale\|rubika" "$APP/src/modules/bots/bot.routes.ts" | head -25
echo "###D5 rubika provider 1-130"
awk 'NR>=1 && NR<=130 {printf "%d: %s\n", NR, $0}' "$APP/src/providers/rubika/rubika.ts"
echo "###D6 FE pages (for tour mount)"
ls -1 "$FE/src/pages" 2>/dev/null
echo "--- dashboard pages ---"
ls -1 "$FE/src/pages/dashboard" 2>/dev/null | head -40
echo "--- router defs ---"
grep -rn "createBrowserRouter\|<Routes\|<Route " "$FE/src" --include='*.tsx' 2>/dev/null | head -15
echo "--- layout files (Outlet) ---"
grep -rln "Outlet" "$FE/src" --include='*.tsx' 2>/dev/null | head -10
} 2>&1 | tee "$OUT"
echo "dump saved: $OUT ($(wc -l < "$OUT") lines)"
echo '=== faz3c DONE ==='
echo 'بعدی: Ctrl+F5 -> صفحهٔ ربات رسمی -> توکن روبیکا -> «ثبت وب‌هوک روبیکا» -> پیام واقعی روبیکا نمایش داده می‌شود'
