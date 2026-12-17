#!/usr/bin/env bash
# ============================================================================
# Postyar — faz3b.sh  (تکمیل گام ۱ فاز ۳: روبیکا + ایتا + صفحهٔ پنج‌پلتفرمی)
# کاری که faz3a نیمه‌کاره گذاشت را کامل می‌کند:
#   A) admin.routes.ts — درج مسیرها اگر نباشند + حذف import بلااستفاده
#   B) صفحهٔ TSX — بازنویسی تضمینی (نسخهٔ پنج‌پلتفرمی)
#   C) build بک‌اند   D) ری‌استارت در app root صحیح
#   E) build و deploy فرانت‌اند (با حفاظت .htaccess)
#   F) verify — همه با بکاپ و بازگشت خودکار در خطا
# اجرا:  bash ~/postelrobbal/scripts/faz3b.sh
# idempotent است؛ اجرای مکرر بی‌خطر است.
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
PPAGE="$FE/src/pages/admin/AdminSettingsOfficialBots.tsx"
HT="$PUB/.htaccess"
STAMP="$(date +%Y%m%d-%H%M%S)"
mkdir -p "$SCRIPTS" "$LOGS" "$APIROOT/tmp"

echo '=== faz3b — گام ۱ فاز ۳ (تکمیل) ==='

# ---------------------------------------------------------------------------
# A) admin.routes.ts
# ---------------------------------------------------------------------------
cat > "$SCRIPTS/faz3b-admin.cjs" <<'NODEEOF'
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
NODEEOF

if ! node "$SCRIPTS/faz3b-admin.cjs"; then
  echo 'A) PATCH FAILED — nothing changed'; exit 1
fi

# ---------------------------------------------------------------------------
# B) صفحهٔ TSX — بازنویسی تضمینی
# ---------------------------------------------------------------------------
cp -p "$PPAGE" "$PPAGE.bak-faz3b-$STAMP" 2>/dev/null || true
cat > "$PPAGE" <<'PAGEEOF'
import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { Button, Card, PageLoading } from '../../components/ui';
import { useToast } from '../../lib/toast';
import { errText, Toggle } from './shared';

/* ------------------------------------------------------------------ */
/* ربات رسمی — تلگرام، بله، روبیکا، ایتا (ایتایار) و وضعیت واتس‌اپ.     */
/* روبیکا: botapi.rubika.ir/v3 — ثبت با updateBotEndpoints (گام ۱).    */
/* ایتا: eitaayar.ir — فقط ارسال یک‌طرفه، بدون وب‌هوک (مستند رسمی).    */
/* واتس‌اپ: مسیر رسمی برای ایران ineligible — فقط با تصمیم صریح ریسک. */
/* ------------------------------------------------------------------ */

interface PlatformSettingsDto {
  enabled: boolean;
  username: string | null;
  tokenSet: boolean;
}

interface OfficialBotsSettingsDto {
  telegram: PlatformSettingsDto;
  bale: PlatformSettingsDto;
  webhookSecretSet: boolean;
}

const fieldStyle = {
  width: '100%',
  padding: '10px 12px',
  border: '1px solid #d9dfeb',
  borderRadius: 8,
  fontSize: 14,
  background: '#ffffff',
  color: '#1f2937',
  fontFamily: 'monospace',
};

const WEBHOOK_SECRET_RE = /^[A-Za-z0-9_-]{16,128}$/;

const generateSecret = () => {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let out = '';
  bytes.forEach((b) => {
    out += b.toString(16).padStart(2, '0');
  });
  return out;
};

export default function AdminSettingsOfficialBots() {
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedNote, setSavedNote] = useState(false);

  const [telegramEnabled, setTelegramEnabled] = useState(false);
  const [telegramUsername, setTelegramUsername] = useState('');
  const [telegramToken, setTelegramToken] = useState('');
  const [telegramTokenSet, setTelegramTokenSet] = useState(false);
  const [baleEnabled, setBaleEnabled] = useState(false);
  const [baleUsername, setBaleUsername] = useState('');
  const [baleToken, setBaleToken] = useState('');
  const [baleTokenSet, setBaleTokenSet] = useState(false);
  const [webhookSecret, setWebhookSecret] = useState('');
  const [webhookSecretSet, setWebhookSecretSet] = useState(false);

  const [rubikaToken, setRubikaToken] = useState('');
  const [eitaToken, setEitaToken] = useState('');
  const [eitaChatId, setEitaChatId] = useState('');

  const [registering, setRegistering] = useState<'telegram' | 'bale' | 'rubika' | null>(null);
  const [testingEita, setTestingEita] = useState(false);
  const [hookNote, setHookNote] = useState<Record<string, string>>({});

  const applyData = (d: OfficialBotsSettingsDto | null) => {
    if (!d) return;
    setTelegramEnabled(d.telegram?.enabled === true);
    setTelegramUsername(d.telegram?.username ?? '');
    setTelegramTokenSet(d.telegram?.tokenSet === true);
    setBaleEnabled(d.bale?.enabled === true);
    setBaleUsername(d.bale?.username ?? '');
    setBaleTokenSet(d.bale?.tokenSet === true);
    setWebhookSecretSet(d.webhookSecretSet === true);
  };

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const d = await api.get<OfficialBotsSettingsDto>('/api/v1/admin/settings/official-bots');
        if (!alive) return;
        applyData(d);
      } catch (err) {
        if (alive) toast.error(errText(err, 'دریافت تنظیمات ربات رسمی ناموفق بود.'));
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = async () => {
    const secretValue = webhookSecret.trim();
    if (secretValue !== '' && !WEBHOOK_SECRET_RE.test(secretValue)) {
      toast.error('کلید وب‌هوک فقط می‌تواند شامل حروف انگلیسی، رقم، خط تیره (-) و زیرخط (_) باشد و طول آن باید ۱۶ تا ۱۲۸ کاراکتر باشد.');
      return;
    }
    setSaving(true);
    try {
      const telegram: Record<string, unknown> = {
        enabled: telegramEnabled,
        username: telegramUsername.trim() === '' ? null : telegramUsername.trim(),
      };
      if (telegramToken.trim() !== '') telegram.token = telegramToken.trim();
      const bale: Record<string, unknown> = {
        enabled: baleEnabled,
        username: baleUsername.trim() === '' ? null : baleUsername.trim(),
      };
      if (baleToken.trim() !== '') bale.token = baleToken.trim();
      const payload: Record<string, unknown> = { telegram, bale };
      if (secretValue !== '') payload.webhookSecret = secretValue;
      await api.put('/api/v1/admin/settings/official-bots', payload);
      toast.success('تنظیمات ربات رسمی ذخیره شد.');
      setSavedNote(true);
      setTelegramToken('');
      setBaleToken('');
      setWebhookSecret('');
      const fresh = await api.get<OfficialBotsSettingsDto>('/api/v1/admin/settings/official-bots');
      applyData(fresh);
    } catch (err) {
      toast.error(errText(err, 'ذخیرهٔ تنظیمات ربات رسمی ناموفق بود.'));
    } finally {
      setSaving(false);
    }
  };

  const registerStored = async (platform: 'telegram' | 'bale') => {
    if (registering !== null) return;
    const ready = platform === 'telegram' ? telegramTokenSet : baleTokenSet;
    if (!ready || !webhookSecretSet) {
      toast.error('ابتدا توکن ربات و کلید وب‌هوک را ذخیره کنید، سپس وب‌هوک را ثبت کنید.');
      return;
    }
    setRegistering(platform);
    try {
      const res = await api.post<{ platform: string; ok: boolean; detail: string }>(
        '/api/v1/admin/settings/official-bots/webhook-register',
        { platform },
      );
      const note = res.detail || 'وب‌هوک با موفقیت ثبت شد.';
      toast.success(note);
      setHookNote((prev) => ({ ...prev, [platform]: note }));
    } catch (err) {
      const note = errText(err, 'ثبت وب‌هوک ناموفق بود.');
      toast.error(note);
      setHookNote((prev) => ({ ...prev, [platform]: note }));
    } finally {
      setRegistering(null);
    }
  };

  const registerRubika = async () => {
    if (registering !== null) return;
    const tokenValue = rubikaToken.trim();
    if (tokenValue === '') {
      toast.error('ابتدا توکن ربات روبیکا را در فیلد وارد کنید (از BotFather روبیکا).');
      return;
    }
    setRegistering('rubika');
    try {
      const res = await api.post<{ ok: boolean; url?: string; detail?: string }>(
        '/api/v1/admin/settings/official-bots/rubika-register',
        { token: tokenValue },
      );
      const note = (res.url ? 'وب‌هوک: ' + res.url + ' — ' : '') + (res.detail ? res.detail : 'ثبت انجام شد.');
      toast.success('وب‌هوک روبیکا ثبت شد.');
      setHookNote((prev) => ({ ...prev, rubika: note }));
      setRubikaToken('');
    } catch (err) {
      const note = errText(err, 'ثبت وب‌هوک روبیکا ناموفق بود.');
      toast.error(note);
      setHookNote((prev) => ({ ...prev, rubika: note }));
    } finally {
      setRegistering(null);
    }
  };

  const eitaTest = async () => {
    if (testingEita) return;
    const tokenValue = eitaToken.trim();
    const chatId = eitaChatId.trim();
    if (tokenValue === '') {
      toast.error('ابتدا توکن ایتایار را وارد کنید (از developer.eitaa.com).');
      return;
    }
    if (!/^[0-9]{4,20}$/.test(chatId)) {
      toast.error('chat_id باید عددی باشد (مطابق مستند ایتایار).');
      return;
    }
    setTestingEita(true);
    try {
      const res = await api.post<{ ok: boolean; detail?: string }>(
        '/api/v1/admin/settings/official-bots/eita-test',
        { token: tokenValue, chat_id: chatId },
      );
      const note = res.detail || 'پیام آزمایشی ارسال شد.';
      toast.success('پیام آزمایشی ایتا ارسال شد.');
      setHookNote((prev) => ({ ...prev, eita: note }));
    } catch (err) {
      const note = errText(err, 'ارسال آزمایشی ایتا ناموفق بود.');
      toast.error(note);
      setHookNote((prev) => ({ ...prev, eita: note }));
    } finally {
      setTestingEita(false);
    }
  };

  if (loading) return <PageLoading />;

  return (
    <>
      <div className="adm-page-head">
        <h2>ربات رسمی</h2>
        <p>اتصال کانال با ربات رسمی پُست‌یار: تلگرام، بله، روبیکا و ایتا</p>
      </div>

      {savedNote && (
        <div className="adm-note adm-note--success" role="status">
          <span aria-hidden="true">✅</span>
          <span>تنظیمات ربات رسمی با موفقیت ذخیره شد.</span>
        </div>
      )}

      {!webhookSecretSet && (telegramEnabled || baleEnabled) && (
        <div className="adm-note adm-note--warning" role="alert">
          <span aria-hidden="true">⚠️</span>
          <span>کلید وب‌هوک هنوز ذخیره نشده است؛ بدون آن، رویدادهای ربات رسمی پردازش نمی‌شوند.</span>
        </div>
      )}

      <Card>
        <fieldset className="adm-fset">
          <legend>کلید وب‌هوک</legend>
          <div className="adm-inline-row">
            <div>
              <div className="adm-inline-row__title">کلید تأیید وب‌هوک (مشترک بین تلگرام و بله)</div>
              <div className="adm-inline-row__desc">
                این کلید را خودتان می‌سازید و از هیچ پلتفرمی دریافت نمی‌شود؛ فقط حروف انگلیسی، رقم، خط تیره (-) و زیرخط (_) مجاز است و طولش باید ۱۶ تا ۱۲۸ کاراکتر باشد (قاعدهٔ تلگرام). دکمهٔ «ساخت کلید تصادفی» کلیدی کاملاً سازگار می‌سازد. پس از هر تغییر کلید، «ثبت وب‌هوک» هر دو پلتفرم را دوباره بزنید، وگرنه رویدادهای آن پلتفرم پردازش نمی‌شوند.
                {' '}
                {webhookSecretSet ? 'کلید ذخیره شده است.' : 'هنوز کلیدی ذخیره نشده است.'}
              </div>
            </div>
          </div>
          <div style={{ marginTop: 12, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <input
              dir="ltr"
              style={{ ...fieldStyle, flex: '1 1 240px' }}
              type="password"
              placeholder="webhook secret"
              value={webhookSecret}
              onChange={(e) => setWebhookSecret(e.target.value)}
              autoComplete="new-password"
            />
            <Button onClick={() => setWebhookSecret(generateSecret())}>ساخت کلید تصادفی</Button>
          </div>
        </fieldset>
      </Card>

      <Card>
        <fieldset className="adm-fset">
          <legend>ربات رسمی تلگرام</legend>
          <div className="adm-inline-row">
            <div>
              <div className="adm-inline-row__title">اتصال سریع با ربات رسمی تلگرام</div>
              <div className="adm-inline-row__desc">
                توکن را از BotFather بگیرید و یوزرنیم ربات را بدون @ وارد کنید.
                {' '}
                {telegramTokenSet ? 'توکن ذخیره شده است.' : 'هنوز توکنی ذخیره نشده است.'}
              </div>
            </div>
            <Toggle checked={telegramEnabled} onChange={setTelegramEnabled} label="ربات رسمی تلگرام" />
          </div>
          <div style={{ marginTop: 12, display: 'grid', gap: 10 }}>
            <input dir="ltr" style={fieldStyle} placeholder="@bot_username" value={telegramUsername} onChange={(e) => setTelegramUsername(e.target.value)} />
            <input dir="ltr" style={fieldStyle} type="password" placeholder="bot token" value={telegramToken} onChange={(e) => setTelegramToken(e.target.value)} autoComplete="new-password" />
          </div>
          <div style={{ marginTop: 12, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <Button onClick={() => void registerStored('telegram')} loading={registering === 'telegram'}>
              ثبت وب‌هوک تلگرام
            </Button>
            {!telegramTokenSet && <span style={{ fontSize: 12, color: '#64748b' }}>برای ثبت وب‌هوک، اول توکن را ذخیره کنید.</span>}
          </div>
          {hookNote.telegram && (
            <div dir="ltr" style={{ marginTop: 8, fontSize: 12.5, color: '#475569', wordBreak: 'break-all' }}>{hookNote.telegram}</div>
          )}
        </fieldset>

        <fieldset className="adm-fset">
          <legend>ربات رسمی بله (Bale)</legend>
          <div className="adm-inline-row">
            <div>
              <div className="adm-inline-row__title">اتصال سریع با ربات رسمی بله</div>
              <div className="adm-inline-row__desc">
                همان رفتار تلگرام، برای کاربرانی که کانالشان در بله است.
                {' '}
                {baleTokenSet ? 'توکن ذخیره شده است.' : 'هنوز توکنی ذخیره نشده است.'}
              </div>
            </div>
            <Toggle checked={baleEnabled} onChange={setBaleEnabled} label="ربات رسمی بله" />
          </div>
          <div style={{ marginTop: 12, display: 'grid', gap: 10 }}>
            <input dir="ltr" style={fieldStyle} placeholder="@bot_username" value={baleUsername} onChange={(e) => setBaleUsername(e.target.value)} />
            <input dir="ltr" style={fieldStyle} type="password" placeholder="bot token" value={baleToken} onChange={(e) => setBaleToken(e.target.value)} autoComplete="new-password" />
          </div>
          <div style={{ marginTop: 12, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <Button onClick={() => void registerStored('bale')} loading={registering === 'bale'}>
              ثبت وب‌هوک بله
            </Button>
            {!baleTokenSet && <span style={{ fontSize: 12, color: '#64748b' }}>برای ثبت وب‌هوک، اول توکن را ذخیره کنید.</span>}
          </div>
          {hookNote.bale && (
            <div dir="ltr" style={{ marginTop: 8, fontSize: 12.5, color: '#475569', wordBreak: 'break-all' }}>{hookNote.bale}</div>
          )}
        </fieldset>
      </Card>

      <Card>
        <fieldset className="adm-fset">
          <legend>ربات رسمی روبیکا</legend>
          <div className="adm-inline-row">
            <div>
              <div className="adm-inline-row__title">ثبت وب‌هوک نزد روبیکا (updateBotEndpoints)</div>
              <div className="adm-inline-row__desc">
                توکن را از BotFather روبیکا (جست‌وجوی @BotFather داخل روبیکا) برای @Postyar_Bot بگیرید و اینجا وارد کنید. در این گام توکن فقط برای عملیات ثبت استفاده می‌شود و ذخیرهٔ دائمی آن در گام بعدی اضافه می‌شود؛ پردازش رویدادهای ورودی روبیکا هم در گام بعدی فعال می‌شود. همین حالا می‌توانید اعتبار توکن (getMe) و ثبت وب‌هوک را بسنجید.
              </div>
            </div>
          </div>
          <div style={{ marginTop: 12 }}>
            <input dir="ltr" style={fieldStyle} type="password" placeholder="rubika bot token" value={rubikaToken} onChange={(e) => setRubikaToken(e.target.value)} autoComplete="new-password" />
          </div>
          <div style={{ marginTop: 12, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <Button onClick={() => void registerRubika()} loading={registering === 'rubika'}>
              ثبت وب‌هوک روبیکا
            </Button>
          </div>
          {hookNote.rubika && (
            <div dir="ltr" style={{ marginTop: 8, fontSize: 12.5, color: '#475569', wordBreak: 'break-all' }}>{hookNote.rubika}</div>
          )}
        </fieldset>

        <fieldset className="adm-fset">
          <legend>ایتا (ایتایار — ارسال یک‌طرفه)</legend>
          <div className="adm-inline-row">
            <div>
              <div className="adm-inline-row__title">ارسال پیام آزمایشی با API ایتایار</div>
              <div className="adm-inline-row__desc">
                ایتا برخلاف تلگرام/بله وب‌هوک ندارد؛ ایتایار فقط ارسال یک‌طرفه به کاربرانِ رضایت‌داده با سهمیهٔ روزانه را پشتیبانی می‌کند. توکن را از developer.eitaa.com (بخش ثبت و مدیریت برنامه) بگیرید و با یک chat_id عددی ارسال را آزمایش کنید تا شکل واقعی پاسخ را ببینیم؛ در گام بعد به اعلان‌های سیستم وصل می‌شود.
              </div>
            </div>
          </div>
          <div style={{ marginTop: 12, display: 'grid', gap: 10 }}>
            <input dir="ltr" style={fieldStyle} type="password" placeholder="eitaayar app token" value={eitaToken} onChange={(e) => setEitaToken(e.target.value)} autoComplete="new-password" />
            <input dir="ltr" style={fieldStyle} placeholder="chat_id (numeric, e.g. 279058397)" value={eitaChatId} onChange={(e) => setEitaChatId(e.target.value)} />
          </div>
          <div style={{ marginTop: 12, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <Button onClick={() => void eitaTest()} loading={testingEita}>
              ارسال پیام آزمایشی
            </Button>
          </div>
          {hookNote.eita && (
            <div dir="ltr" style={{ marginTop: 8, fontSize: 12.5, color: '#475569', wordBreak: 'break-all' }}>{hookNote.eita}</div>
          )}
        </fieldset>
      </Card>

      <Card>
        <fieldset className="adm-fset">
          <legend>واتس‌اپ (غیرفعال — نیاز به تصمیم شما)</legend>
          <div className="adm-inline-row">
            <div>
              <div className="adm-inline-row__title">دو مسیر ممکن، هیچ‌کدام بی‌ریسک</div>
              <div className="adm-inline-row__desc">
                ۱) WhatsApp Business Cloud API رسمی متا: طبق مستند رسمی متا، کسب‌وکارهای مستقر در ایران واجد شرایط استفاده نیستند؛ فقط با شماره و کسب‌وکار ثبت‌شده در کشورهای مجاز. ۲) مسیر غیررسمی (اتوماسیون وب): نقض شرایط استفادهٔ واتس‌اپ است و ریسک بن سنگین شماره دارد؛ فقط با تأیید صریح شما پیاده‌سازی می‌شود. تا آن زمان این بخش فعال نمی‌شود.
              </div>
            </div>
          </div>
        </fieldset>
      </Card>

      <Card className="adm-savebar">
        <p className="adm-savebar__hint">
          توکن‌ها و کلید وب‌هوک رمزنگاری‌شده ذخیره می‌شوند و هرگز نمایش داده نمی‌شوند؛ برای تغییر، مقدار جدید را وارد کنید. خالی گذاشتن فیلدها یعنی بدون تغییر. پس از ذخیره، برای هر پلتفرم دکمهٔ مربوطه را بزنید.
        </p>
        <Button onClick={() => void save()} loading={saving}>ذخیرهٔ تنظیمات</Button>
      </Card>
    </>
  );
}
PAGEEOF

if grep -q 'rubika-register' "$PPAGE" && grep -q 'eita-test' "$PPAGE"; then
  echo "B) page written: $(wc -c < "$PPAGE") bytes"
else
  echo 'B) PAGE MARKER MISSING — abort before build'; exit 1
fi

# ---------------------------------------------------------------------------
# C) backend build
# ---------------------------------------------------------------------------
echo '=== C) backend build ==='
if (cd "$APP" && npm run build) > "$LOGS/faz3b-backend.log" 2>&1; then
  echo 'BACKEND BUILD OK'
else
  echo '=== BACKEND BUILD FAILED ==='
  tail -n 40 "$LOGS/faz3b-backend.log"
  NEWEST=$(ls -t "$APP/src/modules/admin/admin.routes.ts".bak-* 2>/dev/null | head -1 || true)
  if [ -n "${NEWEST:-}" ]; then
    cp -p "$NEWEST" "$PADMIN"
    echo "restored admin.routes.ts from $NEWEST"
    (cd "$APP" && npm run build) > "$LOGS/faz3b-backend-restore.log" 2>&1 \
      && echo 'dist restored to previous working state' \
      || echo 'RESTORE BUILD FAILED TOO — send logs'
  fi
  exit 1
fi

# ---------------------------------------------------------------------------
# D) restart (app root صحیح)
# ---------------------------------------------------------------------------
touch "$APIROOT/tmp/restart.txt"
echo 'RESTART SENT (postelrobbal/api)'

# ---------------------------------------------------------------------------
# E) frontend build + deploy (با حفاظت .htaccess)
# ---------------------------------------------------------------------------
echo '=== E) frontend build + deploy ==='
if [ -f "$HT" ]; then cp -p "$HT" "$LOGS/htaccess.pre-faz3b-$STAMP"; fi
if (cd "$FE" && npm run build) > "$LOGS/faz3b-frontend.log" 2>&1; then
  echo 'FRONTEND BUILD OK'
  cp -a "$FE/dist/." "$PUB/"
  echo 'DEPLOYED'
  if [ -f "$HT" ] && ! grep -q 'official-bots' "$HT"; then
    cp -p "$LOGS/htaccess.pre-faz3b-$STAMP" "$HT"
    echo '.htaccess restored after deploy'
  fi
else
  echo '=== FRONTEND BUILD FAILED ==='
  tail -n 30 "$LOGS/faz3b-frontend.log"
  exit 1
fi

# ---------------------------------------------------------------------------
# F) verify
# ---------------------------------------------------------------------------
sleep 8
echo '=== F) VERIFY ==='
PAGE_CODE=$(curl -s -o /dev/null -w '%{http_code}' "https://postyarhub.ir/dashboard/admin/settings/official-bots")
echo "PAGE /dashboard/admin/settings/official-bots -> $PAGE_CODE"
if [ "$PAGE_CODE" != "200" ]; then
  MASTER="$HOME/postelrobbal/config/htaccess.production.master"
  if [ -f "$MASTER" ]; then
    cp -p "$MASTER" "$HT"
    echo '.htaccess restored from production master'
    PAGE_CODE=$(curl -s -o /dev/null -w '%{http_code}' "https://postyarhub.ir/dashboard/admin/settings/official-bots")
    echo "PAGE (retry) -> $PAGE_CODE"
  fi
fi
curl -s -o /dev/null -w 'GET  official-bots    -> %{http_code}  (401=OK)\n' "https://postyarhub.ir/api/v1/admin/settings/official-bots"
curl -s -o /dev/null -w 'POST webhook-register -> %{http_code}  (401=OK)\n' -X POST -H 'content-type: application/json' -d '{"platform":"telegram"}' "https://postyarhub.ir/api/v1/admin/settings/official-bots/webhook-register"
R_CODE=$(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'content-type: application/json' -d '{}' "https://postyarhub.ir/api/v1/admin/settings/official-bots/rubika-register")
E_CODE=$(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'content-type: application/json' -d '{}' "https://postyarhub.ir/api/v1/admin/settings/official-bots/eita-test")
echo "POST rubika-register  -> $R_CODE  (401=OK / 404=restart نخورده — از cPanel ری‌استارت کن)"
echo "POST eita-test        -> $E_CODE  (401=OK / 404=restart نخورده — از cPanel ری‌استارت کن)"
echo '=== faz3b DONE ==='
echo 'بعدی: Ctrl+F5 در پنل -> صفحهٔ «ربات رسمی» -> بخش «ربات رسمی روبیکا» و «ایتا»'
