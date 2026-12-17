#!/usr/bin/env bash
# ============================================================================
# Postyar — faz3d.sh
# قانون اجرا (خط لولهٔ جدید):
#   ۱) بلوک‌های جایگزین، فایل TS واقعی‌اند (بدون escape، بدون رشتهٔ JS)
#   ۲) پچ اول روی نسخهٔ موقت (~/postelrobbal/sandbox) اعمال و با همان
#      کامپایلر پروژه (tsc) گیت می‌خورد
#   ۳) فقط با سبز شدن گیت به مسیر پروژه اعمال می‌شود؛ در هر شکست پروژه دست‌نخورده
#   ۴) بکاپ‌ها داخل src نوشته نمی‌شوند؛ همه به ~/postelrobbal/backups می‌روند
# اجرا:  bash ~/postelrobbal/scripts/faz3d.sh   (idempotent — اجرای مکرر بی‌خطر)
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
BLOCKS="$SCRIPTS/blocks"
BK="$HOME/postelrobbal/backups"
SANDBOX="$HOME/postelrobbal/sandbox/faz3d"
STAMP="$(date +%Y%m%d-%H%M%S)"
mkdir -p "$SCRIPTS" "$LOGS" "$BLOCKS" "$BK" "$APIROOT/tmp"

echo '=== faz3d — فیکس پاکت پاسخ روبیکا/ایتا با گیت کامپایل ==='

# ---------- 0) نظافت مسیر پروژه: بکاپ‌های داخل src به backups منتقل شوند ----------
mv "$APP"/src/modules/admin/admin.routes.ts.bak-* "$BK"/ 2>/dev/null || true
mv "$FE"/src/pages/admin/AdminSettingsOfficialBots.tsx.bak-* "$BK"/ 2>/dev/null || true
echo 'cleaned: backups moved from src to ~/postelrobbal/backups'

# ---------- 1) بلوک‌های TS (متنی — بدون هیچ escape) ----------
cat > "$BLOCKS/rubika-register.block.ts" <<'BLOCKRUBIKA'
  app.post('/admin/settings/official-bots' + '/rubika-register', settingsManage, async (req, reply) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as { token?: string };
    const token = String(body.token || '').trim();
    if (!token || !/^[A-Za-z0-9_-]{20,256}$/.test(token)) {
      return reply.code(400).send({ success: false, message: 'توکن روبیکا را وارد کنید', error: { code: 'INVALID_TOKEN', message: 'توکن روبیکا را وارد کنید (فقط حروف لاتین، رقم، خط تیره و زیرخط).' } });
    }
    const webhookUrl = 'https://postyarhub.ir/api/v1/webhooks/official-bots/rubika';
    try {
      const getMeRes = await fetch('https://botapi.rubika.ir/v3/' + encodeURIComponent(token) + '/getMe', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
      const getMeRaw = await getMeRes.text();
      if (!getMeRes.ok) {
        return reply.code(400).send({ success: false, message: 'توکن روبیکا رد شد', error: { code: 'RUBIKA_GETME_FAILED', message: 'توکن روبیکا رد شد (getMe): ' + getMeRaw.slice(0, 200) } });
      }
      const res = await fetch('https://botapi.rubika.ir/v3/' + encodeURIComponent(token) + '/updateBotEndpoints', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: webhookUrl, type: 'ReceiveUpdate' }) });
      const raw = await res.text();
      let payload: { status?: string } | null = null;
      try { payload = JSON.parse(raw) as { status?: string }; } catch (e) { payload = null; }
      if (payload && payload.status && String(payload.status).toUpperCase() !== 'OK') {
        return reply.code(400).send({ success: false, message: 'ثبت وب‌هوک روبیکا ناموفق بود', error: { code: 'RUBIKA_REGISTER_FAILED', message: 'پاسخ روبیکا: ' + raw.slice(0, 300) } });
      }
      if (!res.ok) {
        return reply.code(400).send({ success: false, message: 'ثبت وب‌هوک روبیکا ناموفق بود', error: { code: 'RUBIKA_HTTP_FAILED', message: 'HTTP ' + String(res.status) + ': ' + raw.slice(0, 300) } });
      }
      return reply.send({ success: true, data: { ok: true, platform: 'rubika', url: webhookUrl, detail: raw.slice(0, 300) } });
    } catch (err) {
      return reply.code(502).send({ success: false, message: 'خطای ارتباط با سرور روبیکا', error: { code: 'RUBIKA_UNREACHABLE', message: 'خطای ارتباط با سرور روبیکا: ' + String((err as Error).message || err) } });
    }
  });
BLOCKRUBIKA
cat > "$BLOCKS/eita-test.block.ts" <<'BLOCKEITA'
  app.post('/admin/settings/official-bots' + '/eita-test', settingsManage, async (req, reply) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as { token?: string; chat_id?: string; text?: string };
    const token = String(body.token || '').trim();
    const chatId = String(body.chat_id || '').trim();
    const text = String(body.text || '').trim() || 'پیام آزمایشی از پُست‌یار';
    if (!token) {
      return reply.code(400).send({ success: false, message: 'توکن ایتایار را وارد کنید', error: { code: 'INVALID_TOKEN', message: 'توکن ایتایار را وارد کنید.' } });
    }
    if (!/^[0-9]{4,20}$/.test(chatId)) {
      return reply.code(400).send({ success: false, message: 'chat_id نامعتبر است', error: { code: 'INVALID_CHAT_ID', message: 'chat_id باید عددی باشد (مطابق مستند ایتایار).' } });
    }
    try {
      const res = await fetch('https://eitaayar.ir/api/app/sendMessage', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: token, chat_id: Number(chatId), text: text }) });
      const raw = await res.text();
      let sendOk = res.ok;
      try {
        const j = JSON.parse(raw) as { ok?: boolean };
        if (j && j.ok === false) sendOk = false;
      } catch (e) { /* پاسخ غیر JSON: طبق مستند، موفقیت فقط ok:true است */ }
      if (!sendOk) {
        return reply.code(400).send({ success: false, message: 'ارسال آزمایشی ایتا ناموفق بود', error: { code: 'EITA_SEND_FAILED', message: 'پاسخ ایتایار: ' + raw.slice(0, 300) } });
      }
      return reply.send({ success: true, data: { ok: true, platform: 'eita', detail: raw.slice(0, 300) } });
    } catch (err) {
      return reply.code(502).send({ success: false, message: 'خطای ارتباط با ایتایار', error: { code: 'EITA_UNREACHABLE', message: 'خطای ارتباط با ایتایار: ' + String((err as Error).message || err) } });
    }
  });
BLOCKEITA
echo "blocks written: rubika $(wc -l < "$BLOCKS/rubika-register.block.ts")L / eita $(wc -l < "$BLOCKS/eita-test.block.ts")L"

# ---------- 2) پچر (چک توازن + گارد `});` + fail-closed) ----------
cat > "$SCRIPTS/faz3d-patch.cjs" <<'NODEEOF'
'use strict';
const fs = require('fs');
const target = process.argv[2];
const rubikaFile = process.argv[3];
const eitaFile = process.argv[4];

function balance(s) {
  // اختلاف ( باز - بسته ) برای سه جفت؛ برای مقایسهٔ قبل/بعد از پچ
  const pairs = [['(', ')'], ['{', '}'], ['[', ']']];
  return pairs.map(function (p) {
    return (s.split(p[0]).length - 1) - (s.split(p[1]).length - 1);
  }).join(',');
}
function readBlock(f) {
  const s = fs.readFileSync(f, 'utf8').replace(/\r/g, '').replace(/\n+$/, '');
  const pairs = [['(', ')'], ['{', '}'], ['[', ']']];
  for (const p of pairs) {
    if ((s.split(p[0]).length - 1) !== (s.split(p[1]).length - 1)) {
      throw new Error('IMBALANCE ' + p.join('') + ' in ' + f);
    }
  }
  if (s.indexOf('});') === -1) throw new Error('MISSING }); closer in ' + f);
  return s;
}

const rubikaBlock = readBlock(rubikaFile);
const eitaBlock = readBlock(eitaFile);

let src = fs.readFileSync(target, 'utf8');
const before = balance(src);
if (src.indexOf('RUBIKA_GETME_FAILED') !== -1) {
  console.log('SKIP: target already patched');
  process.exit(0);
}

const lines = src.split('\n');
function findBlock(marker) {
  const startIdx = lines.findIndex(function (l) {
    return l.indexOf('app.post') !== -1 && l.indexOf(marker) !== -1;
  });
  if (startIdx === -1) throw new Error('start anchor not found: ' + marker);
  for (let i = startIdx + 1; i < lines.length; i++) {
    if (lines[i].trim() === '});') return [startIdx, i];
  }
  throw new Error('end anchor not found for: ' + marker);
}

const rb = findBlock('/rubika-register');
const eb = findBlock('/eita-test');
lines.splice(eb[0], eb[1] - eb[0] + 1, eitaBlock);
lines.splice(rb[0], rb[1] - rb[0] + 1, rubikaBlock);

const joined = lines.join('\n');
if (balance(joined) !== before) {
  throw new Error('PATCH ABORTED: whole-file balance changed (' + before + ' -> ' + balance(joined) + ')');
}
fs.writeFileSync(target, joined);
console.log('PATCHED: ' + target + ' (rubika ' + rubikaBlock.split('\n').length + 'L, eita ' + eitaBlock.split('\n').length + 'L)');
NODEEOF

# ---------- 3) گیت: کامپایل پچ‌شده روی نسخهٔ موقت (خارج از مسیر پروژه) ----------
echo '=== 3) sandbox gate ==='
rm -rf "$SANDBOX"
mkdir -p "$SANDBOX"
(cd "$APP" && tar --exclude='./node_modules' --exclude='./dist' --exclude='./.git' -cf - .) | (cd "$SANDBOX" && tar xf -) || { echo 'sandbox copy failed'; rm -rf "$SANDBOX"; exit 1; }
ln -sfn "$APP/node_modules" "$SANDBOX/node_modules"
if ! node "$SCRIPTS/faz3d-patch.cjs" "$SANDBOX/src/modules/admin/admin.routes.ts" "$BLOCKS/rubika-register.block.ts" "$BLOCKS/eita-test.block.ts"; then
  echo 'gate patch failed — پروژه دست‌نخورده'; rm -rf "$SANDBOX"; exit 1
fi
if (cd "$SANDBOX" && npm run build) > "$LOGS/faz3d-gate.log" 2>&1; then
  echo 'GATE OK — نسخهٔ پچ‌شده با کامپایلر خود پروژه سبز شد'
else
  echo '=== GATE FAILED — پروژه دست‌نخورده ماند ==='
  tail -n 40 "$LOGS/faz3d-gate.log"
  rm -rf "$SANDBOX"
  exit 1
fi
rm -rf "$SANDBOX"

# ---------- 4) اعمال روی مسیر پروژه (فقط پس از سبزی گیت) ----------
echo '=== 4) apply to project ==='
cp -p "$PADMIN" "$BK/admin.routes.ts.bak-faz3d-$STAMP"
if ! node "$SCRIPTS/faz3d-patch.cjs" "$PADMIN" "$BLOCKS/rubika-register.block.ts" "$BLOCKS/eita-test.block.ts"; then
  echo 'apply failed — فایل پروژه دست‌نخورده'; exit 1
fi

echo '=== 5) backend build ==='
if (cd "$APP" && npm run build) > "$LOGS/faz3d-backend.log" 2>&1; then
  echo 'BACKEND BUILD OK'
else
  echo '=== BACKEND BUILD FAILED (نباید رخ دهد — گیت سبز بود) ==='
  tail -n 40 "$LOGS/faz3d-backend.log"
  cp -p "$BK/admin.routes.ts.bak-faz3d-$STAMP" "$PADMIN"
  (cd "$APP" && npm run build) > "$LOGS/faz3d-backend-restore.log" 2>&1 && echo 'dist restored to previous state' || echo 'RESTORE BUILD FAILED — send logs'
  exit 1
fi

touch "$APIROOT/tmp/restart.txt"
echo 'RESTART SENT (postelrobbal/api)'

# ---------- 6) verify ----------
sleep 10
echo '=== 6) VERIFY ==='
curl -s -o /dev/null -w 'GET  official-bots    -> %{http_code}  (401=OK)\n' "https://postyarhub.ir/api/v1/admin/settings/official-bots"
R_CODE=$(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'content-type: application/json' -d '{}' "https://postyarhub.ir/api/v1/admin/settings/official-bots/rubika-register")
E_CODE=$(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'content-type: application/json' -d '{}' "https://postyarhub.ir/api/v1/admin/settings/official-bots/eita-test")
echo "POST rubika-register  -> $R_CODE  (401=OK / 404=restart نخورده)"
echo "POST eita-test        -> $E_CODE  (401=OK / 404=restart نخورده)"
PAGE_CODE=$(curl -s -o /dev/null -w '%{http_code}' "https://postyarhub.ir/dashboard/admin/settings/official-bots")
echo "PAGE official-bots    -> $PAGE_CODE  (200=OK)"

# ---------- 7) dumps (گام ۲ + تور) ----------
echo '=== 7) DUMPS ==='
OUT="$LOGS/faz3d-dump.txt"; : > "$OUT"
{
echo "###D1 admin.routes official-bots GET/PUT region (dynamic)"
GETL=$(grep -n "app.get('/admin/settings/official-bots'" "$APP/src/modules/admin/admin.routes.ts" | head -1 | cut -d: -f1)
if [ -n "${GETL:-}" ]; then
  S=$((GETL-15)); E=$((GETL+50))
  awk -v s="$S" -v e="$E" 'NR>=s && NR<=e {printf "%d: %s\n", NR, $0}' "$APP/src/modules/admin/admin.routes.ts"
else
  echo 'GET route not found'
fi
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
echo '=== faz3d DONE ==='
echo 'بعدی: Ctrl+F5 -> صفحهٔ ربات رسمی -> توکن روبیکا -> «ثبت وب‌هوک روبیکا» -> پیام واقعی روبیکا را بفرست'
