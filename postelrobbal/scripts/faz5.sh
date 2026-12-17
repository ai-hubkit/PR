#!/usr/bin/env bash
# ============================================================================
# Postyar — faz5.sh
# ۱) زنجیرهٔ کامل روبیکا در بکند (ذخیرهٔ دائمی + availability + receiver + پارس
#    رویداد + رجیستر generic)  ۲) فیکس deep-link های .htaccess  ۳) صفحهٔ ادمین
# قانون: پچ اول روی نسخهٔ موقت، با کامپایلر خود پروژه (بکند + FE) گیت می‌خورد؛
# فقط با سبز شدن هر دو به مسیر پروژه اعمال می‌شود؛ در شکست، همه‌چیز دست‌نخورده.
# اجرا:  bash ~/postelrobbal/scripts/faz5.sh   (idempotent)
# ============================================================================
set -u
export PATH=/opt/cpanel/ea-nodejs22/bin:$PATH

APP="$HOME/postelrobbal/app"
FE="$HOME/postelrobbal/frontend"
HOME_ROOT="$HOME/postelrobbal"
APIROOT="$HOME/postelrobbal/api"
SCRIPTS="$HOME/postelrobbal/scripts"
LOGS="$HOME/postelrobbal/logs"
PUB="$HOME/public_html"
BK="$HOME/postelrobbal/backups"
SANDBOX="$HOME/postelrobbal/sandbox/faz5"
STAMP="$(date +%Y%m%d-%H%M%S)"
mkdir -p "$SCRIPTS" "$LOGS" "$BK" "$APIROOT/tmp"

echo '=== faz5 v3 — زنجیرهٔ روبیکا + deep-link + صفحهٔ ادمین (گیت دوگانه) ==='
echo '>>> اگر خط بالا v3 نمی‌گوید، یعنی نسخهٔ قدیمی در حال اجراست — faz5.sh را دوباره آپلود کنید'
echo '>>> v3 = 15 عملیات وصله + PATCHED: 6 file(s) + بخش «4b) DB: ALTER»'

SS="$APP/src/modules/admin/system-settings.service.ts"
OBS="$APP/src/modules/channels/official-bot.service.ts"
CRT="$APP/src/modules/channels/channel.routes.ts"
ADR="$APP/src/modules/admin/admin.routes.ts"
FEADMIN="$FE/src/pages/admin/AdminSettingsOfficialBots.tsx"
HT="$PUB/.htaccess"

# ---------- 0) نظافت بکاپ‌های داخل مسیر پروژه ----------
mv "$FE"/src/pages/admin/AdminSettingsOfficialBots.tsx.bak-* "$BK"/ 2>/dev/null || true
mv "$APP"/src/modules/admin/admin.routes.ts.bak-* "$BK"/ 2>/dev/null || true

# ---------- 1) بلوک‌ها و فایل FE (متنی — بدون escape) ----------
BLOCKS="$SCRIPTS/faz5-blocks"
rm -rf "$BLOCKS"; mkdir -p "$BLOCKS"
cat > "$BLOCKS/rubika-extractor.block.ts" <<'BLOCKRUBEXT'
export function extractRubikaUpdate(body: unknown): {
  chatId: string;
  text: string;
  type: string | null;
  updateId: string | null;
  forwardFromChat: { id: string; title: string | null; username: string | null } | null;
} | null {
  // Rubika Bot API webhook updates are flat ({ chat_id, type, text, ... }) and
  // some deliveries wrap the payload in `data`. Normalize tolerantly — never
  // throw for unknown shapes (the receiver must ack instead of retry-looping).
  if (!body || typeof body !== 'object') return null;
  const obj = body as Record<string, unknown>;
  const inner = (obj.data && typeof obj.data === 'object' ? obj.data : obj) as Record<string, unknown>;
  const chatId = typeof inner.chat_id === 'string' || typeof inner.chat_id === 'number' ? String(inner.chat_id) : null;
  if (!chatId || chatId.trim() === '') return null;
  const text = typeof inner.text === 'string' ? inner.text : '';
  const type = typeof inner.type === 'string' ? inner.type : null;
  const updateId = typeof inner.update_id === 'string' || typeof inner.update_id === 'number' ? String(inner.update_id) : null;
  const forwardRaw = (inner.forwarded_from ?? inner.forward_from ?? null) as unknown;
  let forwardFromChat: { id: string; title: string | null; username: string | null } | null = null;
  const fObj = (forwardRaw && typeof forwardRaw === 'object' ? forwardRaw : null) as Record<string, unknown> | null;
  const fIdFromObj = fObj
    ? typeof fObj.chat_id === 'string' || typeof fObj.chat_id === 'number'
      ? String(fObj.chat_id)
      : typeof fObj.id === 'string' || typeof fObj.id === 'number'
        ? String(fObj.id)
        : null
    : null;
  const fId = fIdFromObj ?? (typeof forwardRaw === 'string' && forwardRaw.trim() !== '' ? forwardRaw.trim() : null);
  if (fId) {
    forwardFromChat = {
      id: fId,
      title: fObj && typeof fObj.title === 'string' ? fObj.title : null,
      username: fObj && typeof fObj.username === 'string' ? fObj.username : null,
    };
  }
  return { chatId: chatId.trim(), text, type, updateId, forwardFromChat };
}
BLOCKRUBEXT
cat > "$BLOCKS/rubika-handle-branch.block.ts" <<'BLOCKRUBHANDLE'
  if (platform === 'rubika') {
    // Rubika updates have their own flat shape (chat_id/type/text, optional
    // data wrapper). Normalize to the internal private/channel shapes so the
    // same BIND/DISCOVERY state machine runs for rubika.
    const rubikaUpdate = extractRubikaUpdate(body);
    if (!rubikaUpdate) return false;
    const isChannel = rubikaUpdate.type !== null && /channel/i.test(rubikaUpdate.type);
    if (isChannel) {
      return handleChannelPost(platform, { chatId: rubikaUpdate.chatId, title: null, username: null, type: rubikaUpdate.type, text: rubikaUpdate.text });
    }
    return handlePrivateMessage(platform, {
      chatId: rubikaUpdate.chatId,
      userId: rubikaUpdate.chatId, // private chat id doubles as the platform user id on rubika
      text: rubikaUpdate.text,
      forwardFromChat: rubikaUpdate.forwardFromChat,
    });
  }
BLOCKRUBHANDLE
cat > "$BLOCKS/rubika-register-branch.block.ts" <<'BLOCKRUBREG'
  if (platform === 'rubika') {
    const rubikaWebhookUrl = base + '/api/v1/webhooks/official-bots/rubika';
    const rubikaApi = 'https://botapi.rubika.ir/v3/' + encodeURIComponent(creds.token) + '/updateBotEndpoints';
    const rubikaRes = await fetch(rubikaApi, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url: rubikaWebhookUrl, type: 'ReceiveUpdate' }),
    });
    const rubikaRaw = await rubikaRes.text();
    let rubikaPayload: { status?: string; message?: string } | null = null;
    try { rubikaPayload = JSON.parse(rubikaRaw) as { status?: string; message?: string }; } catch { rubikaPayload = null; }
    const rubikaStatus = rubikaPayload?.status ? String(rubikaPayload.status).toUpperCase() : null;
    if (!rubikaRes.ok || (rubikaStatus !== null && rubikaStatus !== 'OK')) {
      const detail = rubikaStatus ? 'status ' + rubikaStatus : 'HTTP ' + String(rubikaRes.status);
      if (rubikaPayload?.message) throw new Error('ثبت وب‌هوک ناموفق بود: ' + String(rubikaPayload.message).slice(0, 200));
      throw new Error('ثبت وب‌هوک ناموفق بود: ' + detail);
    }
    return { platform, ok: true, detail: 'وب‌هوک ثبت شد: ' + rubikaWebhookUrl };
  }
BLOCKRUBREG
cat > "$BLOCKS/AdminSettingsOfficialBots.fe.tsx" <<'BLOCKFEFILE'
import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { Button, Card, PageLoading } from '../../components/ui';
import { useToast } from '../../lib/toast';
import { errText, Toggle } from './shared';

/* ------------------------------------------------------------------ */
/* ربات رسمی — تلگرام، بله، روبیکا، ایتا (ایتایار) و وضعیت واتس‌اپ.     */
/* روبیکا: botapi.rubika.ir/v3 — توکن و یوزرنیم رمزنگاری‌شده ذخیرهٔ     */
/* دائمی می‌شوند (rubika در officialBots) و رویدادهای ورودی روبیکا     */
/* پردازش می‌شود؛ شناسایی خودکار کانال با ربات رسمی فعال می‌شود.       */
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
  rubika: PlatformSettingsDto;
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

  const [rubikaEnabled, setRubikaEnabled] = useState(false);
  const [rubikaUsername, setRubikaUsername] = useState('');
  const [rubikaToken, setRubikaToken] = useState('');
  const [rubikaTokenSet, setRubikaTokenSet] = useState(false);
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
    setRubikaEnabled(d.rubika?.enabled === true);
    setRubikaUsername(d.rubika?.username ?? '');
    setRubikaTokenSet(d.rubika?.tokenSet === true);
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
      const rubika: Record<string, unknown> = {
        enabled: rubikaEnabled,
        username: rubikaUsername.trim() === '' ? null : rubikaUsername.trim(),
      };
      if (rubikaToken.trim() !== '') rubika.token = rubikaToken.trim();
      const payload: Record<string, unknown> = { telegram, bale, rubika };
      if (secretValue !== '') payload.webhookSecret = secretValue;
      await api.put('/api/v1/admin/settings/official-bots', payload);
      toast.success('تنظیمات ربات رسمی ذخیره شد.');
      setSavedNote(true);
      setTelegramToken('');
      setBaleToken('');
      setRubikaToken('');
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
    if (!rubikaTokenSet || !webhookSecretSet) {
      toast.error('ابتدا توکن و یوزرنیم روبیکا و کلید وب‌هوک را «ذخیرهٔ تنظیمات» کنید، سپس وب‌هوک را ثبت کنید.');
      return;
    }
    setRegistering('rubika');
    try {
      const res = await api.post<{ platform: string; ok: boolean; detail: string }>(
        '/api/v1/admin/settings/official-bots/webhook-register',
        { platform: 'rubika' },
      );
      const note = res.detail || 'وب‌هوک روبیکا با موفقیت ثبت شد.';
      toast.success(note);
      setHookNote((prev) => ({ ...prev, rubika: note }));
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

      {!webhookSecretSet && (telegramEnabled || baleEnabled || rubikaEnabled) && (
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
              <div className="adm-inline-row__title">کلید تأیید وب‌هوک (مشترک بین تلگرام، بله و روبیکا)</div>
              <div className="adm-inline-row__desc">
                این کلید را خودتان می‌سازید و از هیچ پلتفرمی دریافت نمی‌شود؛ فقط حروف انگلیسی، رقم، خط تیره (-) و زیرخط (_) مجاز است و طولش باید ۱۶ تا ۱۲۸ کاراکتر باشد (قاعدهٔ تلگرام). دکمهٔ «ساخت کلید تصادفی» کلیدی کاملاً سازگار می‌سازد. پس از هر تغییر کلید، «ثبت وب‌هوک» همهٔ پلتفرم‌ها را دوباره بزنید، وگرنه رویدادهای آن پلتفرم پردازش نمی‌شوند.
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
              <div className="adm-inline-row__title">ربات رسمی روبیکا + ثبت وب‌هوک (updateBotEndpoints)</div>
              <div className="adm-inline-row__desc">
                توکن را از BotFather روبیکا بگیرید و یوزرنیم ربات را بدون @ وارد کنید و «ذخیرهٔ تنظیمات» را بزنید؛ توکن رمزنگاری‌شده ذخیرهٔ دائمی می‌شود. با ذخیرهٔ توکن و یوزرنیم، گزینهٔ «اتصال با ربات رسمی پُست‌یار» برای کانال‌های روبیکا در داشبورد کاربران فعال می‌شود و یوزرنیم ربات همان‌جا شفاف نمایش داده می‌شود. سپس «ثبت وب‌هوک روبیکا» را بزنید تا دستورهای اتصال کاربران به پُست‌یار برسد.
                {' '}
                {rubikaTokenSet ? 'توکن ذخیره شده است.' : 'هنوز توکنی ذخیره نشده است.'}
              </div>
            </div>
            <Toggle checked={rubikaEnabled} onChange={setRubikaEnabled} label="ربات رسمی روبیکا" />
          </div>
          <div style={{ marginTop: 12, display: 'grid', gap: 10 }}>
            <input dir="ltr" style={fieldStyle} placeholder="@bot_username" value={rubikaUsername} onChange={(e) => setRubikaUsername(e.target.value)} />
            <input dir="ltr" style={fieldStyle} type="password" placeholder="rubika bot token" value={rubikaToken} onChange={(e) => setRubikaToken(e.target.value)} autoComplete="new-password" />
          </div>
          <div style={{ marginTop: 12, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <Button onClick={() => void registerRubika()} loading={registering === 'rubika'}>
              ثبت وب‌هوک روبیکا
            </Button>
            {!rubikaTokenSet && <span style={{ fontSize: 12, color: '#64748b' }}>برای ثبت وب‌هوک، اول توکن و یوزرنیم را ذخیره کنید.</span>}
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
                ایتا برخلاف تلگرام/بله وب‌هوک ندارد؛ ایتایار فقط ارسال یک‌طرفه به کاربرانِ رضایت‌داده با سهمیهٔ روزانه را پشتیبانی می‌کند. توکن را از developer.eitaa.com (بخش ثبت و مدیریت برنامه) بگیرید و با یک chat_id عددی ارسال را آزمایش کنید؛ در گام بعد به اعلان‌های سیستم وصل می‌شود.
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

BLOCKFEFILE
echo "blocks written: $(wc -l < "$BLOCKS/rubika-extractor.block.ts")L + $(wc -l < "$BLOCKS/rubika-handle-branch.block.ts")L + $(wc -l < "$BLOCKS/rubika-register-branch.block.ts")L + FE $(wc -l < "$BLOCKS/AdminSettingsOfficialBots.fe.tsx")L"

# ---------- 2) پچر دو-فازی (اعتبارسنجی همهٔ عملیات، بعد نوشتن) ----------
cat > "$SCRIPTS/faz5-patch.cjs" <<'NODEEOF'
'use strict';
const fs = require('fs');
const path = require('path');
const root = process.argv[2];
const blocksDir = process.argv[3];
const read = (f) => fs.readFileSync(f, 'utf8');
const rb = (n) => read(path.join(blocksDir, n)).replace(/\r/g, '').replace(/\n+$/, '');

const FILES = {
  sys: 'app/src/modules/admin/system-settings.service.ts',
  obs: 'app/src/modules/channels/official-bot.service.ts',
  crt: 'app/src/modules/channels/channel.routes.ts',
  adr: 'app/src/modules/admin/admin.routes.ts',
  fe: 'frontend/src/pages/admin/AdminSettingsOfficialBots.tsx',
};

const OPS = [
  { name: 'sys:platforms-const', file: FILES.sys, type: 'regex',
    re: /const OFFICIAL_BOT_SETTING_PLATFORMS = \[\s*'telegram'\s*,\s*'bale'\s*\] as const;/,
    replacement: "const OFFICIAL_BOT_SETTING_PLATFORMS = ['telegram', 'bale', 'rubika'] as const;",
    already: "const OFFICIAL_BOT_SETTING_PLATFORMS = ['telegram', 'bale', 'rubika'] as const;" },
  { name: 'sys:get-rubika', file: FILES.sys, type: 'find',
    find: "    bale: officialPlatformDto(stored, 'bale'),\n    webhookSecretSet: typeof stored.webhookSecretEnc === 'string' && (stored.webhookSecretEnc as string).length > 0,",
    replacement: "    bale: officialPlatformDto(stored, 'bale'),\n    rubika: officialPlatformDto(stored, 'rubika'),\n    webhookSecretSet: typeof stored.webhookSecretEnc === 'string' && (stored.webhookSecretEnc as string).length > 0,",
    already: "    rubika: officialPlatformDto(stored, 'rubika')," },
  { name: 'sys:env-token', file: FILES.sys, type: 'find',
    find: "const envToken = platform === 'telegram' ? env.OFFICIAL_BOT_TELEGRAM_TOKEN : env.OFFICIAL_BOT_BALE_TOKEN;",
    replacement: "const envToken = platform === 'telegram' ? env.OFFICIAL_BOT_TELEGRAM_TOKEN : platform === 'bale' ? env.OFFICIAL_BOT_BALE_TOKEN : null;",
    already: "platform === 'telegram' ? env.OFFICIAL_BOT_TELEGRAM_TOKEN : platform === 'bale' ? env.OFFICIAL_BOT_BALE_TOKEN : null;" },
  { name: 'sys:env-username', file: FILES.sys, type: 'find',
    find: "const raw = platform === 'telegram' ? env.OFFICIAL_BOT_TELEGRAM_USERNAME : env.OFFICIAL_BOT_BALE_USERNAME;",
    replacement: "const raw = platform === 'telegram' ? env.OFFICIAL_BOT_TELEGRAM_USERNAME : platform === 'bale' ? env.OFFICIAL_BOT_BALE_USERNAME : null;",
    already: "platform === 'telegram' ? env.OFFICIAL_BOT_TELEGRAM_USERNAME : platform === 'bale' ? env.OFFICIAL_BOT_BALE_USERNAME : null;" },
  { name: 'obs:platform-type', file: FILES.obs, type: 'find',
    find: "export type OfficialBotPlatform = 'telegram' | 'bale';\nconst SUPPORTED_PLATFORMS: readonly OfficialBotPlatform[] = ['telegram', 'bale'];",
    replacement: "export type OfficialBotPlatform = 'telegram' | 'bale' | 'rubika';\nconst SUPPORTED_PLATFORMS: readonly OfficialBotPlatform[] = ['telegram', 'bale', 'rubika'];",
    already: "export type OfficialBotPlatform = 'telegram' | 'bale' | 'rubika';" },
  { name: 'obs:err-message', file: FILES.obs, type: 'find',
    find: "throw new AppError(ERR.VALIDATION('اتصال با ربات رسمی فقط برای تلگرام و بله در دسترس است.'));",
    replacement: "throw new AppError(ERR.VALIDATION('اتصال با ربات رسمی فقط برای تلگرام، بله و روبیکا در دسترس است.'));",
    already: "اتصال با ربات رسمی فقط برای تلگرام، بله و روبیکا در دسترس است." },
  { name: 'obs:rubika-extractor', file: FILES.obs, type: 'insert-before',
    anchor: 'export function extractCode(text: string): string | null {',
    block: 'rubika-extractor.block.ts', gap: '\n\n',
    already: 'export function extractRubikaUpdate' },
  { name: 'obs:rubika-handle-branch', file: FILES.obs, type: 'insert-before',
    anchor: '  const privateMessage = extractPrivateMessage(body);',
    block: 'rubika-handle-branch.block.ts', gap: '\n',
    already: 'const rubikaUpdate = extractRubikaUpdate(body);' },
  { name: 'obs:webhook-platform-type', file: FILES.obs, type: 'find',
    find: "type OfficialWebhookPlatform = 'telegram' | 'bale';",
    replacement: "type OfficialWebhookPlatform = 'telegram' | 'bale' | 'rubika';",
    already: "type OfficialWebhookPlatform = 'telegram' | 'bale' | 'rubika';" },
  { name: 'obs:register-rubika', file: FILES.obs, type: 'insert-after',
    anchor: "  const webhookUrl = base + '/api/v1/webhooks/official-bots/' + platform;",
    block: 'rubika-register-branch.block.ts', gap: '\n',
    already: 'const rubikaWebhookUrl = base' },
  { name: 'crt:bindings-enum', file: FILES.crt, type: 'find',
    find: "      platform: z.enum(['telegram', 'bale']),\n      mode: z.enum(['BIND', 'DISCOVERY']).default('BIND'),",
    replacement: "      platform: z.enum(['telegram', 'bale', 'rubika']),\n      mode: z.enum(['BIND', 'DISCOVERY']).default('BIND'),",
    already: "      platform: z.enum(['telegram', 'bale', 'rubika'])," },
  { name: 'adr:webhook-whitelist', file: FILES.adr, type: 'find',
    find: "    const platform = p === 'telegram' || p === 'bale' ? p : null;",
    replacement: "    const platform = p === 'telegram' || p === 'bale' || p === 'rubika' ? p : null;",
    already: "    const platform = p === 'telegram' || p === 'bale' || p === 'rubika' ? p : null;" },
  { name: 'schema:bindings-enum', file: null, type: 'glob-bindings-enum', dir: 'app/src',
    already: "mysqlEnum('platform', ['telegram', 'bale', 'rubika']" },
  { name: 'obs:api-base-map', file: FILES.obs, type: 'insert-before-next-re',
    re: /Record<OfficialWebhookPlatform,\s*string>\s*=\s*\{/,
    insertion: "  rubika: 'https://botapi.rubika.ir',\n",
    already: "rubika: 'https://botapi.rubika.ir'" },
  { name: 'fe:admin-page', file: FILES.fe, type: 'write', block: 'AdminSettingsOfficialBots.fe.tsx' },
];

const results = [];
const modified = new Map();
for (const op of OPS) {
  if (op.type === 'glob-bindings-enum') {
    const baseDir = path.join(root, op.dir);
    if (!fs.existsSync(baseDir)) { results.push({ name: op.name, status: 'FAIL', msg: 'dir missing: ' + baseDir }); continue; }
    const files = [];
    const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (e.isDirectory()) walk(path.join(d, e.name)); else if (/\.(ts|tsx)$/.test(e.name)) files.push(path.join(d, e.name)); } };
    walk(baseDir);
    const reEnum = /mysqlEnum\((['"])platform\1,\s*\[\s*(['"])telegram\2,\s*\2bale\2\s*\]/;
    let touched = 0, already = 0; const names = [];
    for (const f of files) {
      const c = modified.has(f) ? modified.get(f) : read(f);
      if (op.already && c.indexOf(op.already) !== -1) { already++; continue; }
      if (reEnum.test(c)) {
        modified.set(f, c.replace(reEnum, (m, q1, q2) => 'mysqlEnum(' + q1 + 'platform' + q1 + ', [' + q2 + 'telegram' + q2 + ', ' + q2 + 'bale' + q2 + ', ' + q2 + 'rubika' + q2 + ']'));
        touched++; names.push(path.relative(root, f));
      }
    }
    if (touched === 0 && already === 0) results.push({ name: op.name, status: 'FAIL', msg: 'ENUM pattern not found in ' + files.length + ' file(s) under ' + op.dir });
    else results.push({ name: op.name, status: 'APPLIED', msg: touched + ' file(s)' + (already ? ' (' + already + ' already)' : '') + (names.length ? ': ' + names.join(', ') : '') });
    continue;
  }
  const fp = path.join(root, op.file);
  if (!fs.existsSync(fp)) { results.push({ name: op.name, status: 'FAIL', msg: 'file missing: ' + fp }); continue; }
  let src = modified.has(fp) ? modified.get(fp) : read(fp);
  let next = src;
  try {
    if (op.type === 'write') {
      next = rb(op.block) + '\n';
      results.push({ name: op.name, status: 'APPLIED' });
    } else if (op.type === 'find') {
      if (src.indexOf(op.find) !== -1) {
        next = src.split(op.find).join(op.replacement);
        results.push({ name: op.name, status: 'APPLIED' });
      } else if (op.already && src.indexOf(op.already) !== -1) {
        results.push({ name: op.name, status: 'SKIP' });
      } else {
        results.push({ name: op.name, status: 'FAIL', msg: 'anchor not found' });
      }
    } else if (op.type === 'regex') {
      if (op.re.test(src)) {
        next = src.replace(op.re, op.replacement);
        results.push({ name: op.name, status: 'APPLIED' });
      } else if (op.already && src.indexOf(op.already) !== -1) {
        results.push({ name: op.name, status: 'SKIP' });
      } else {
        results.push({ name: op.name, status: 'FAIL', msg: 'regex anchor not found' });
      }
    } else if (op.type === 'insert-before-next-re') {
      if (op.already && src.indexOf(op.already) !== -1) {
        results.push({ name: op.name, status: 'SKIP' });
      } else {
        const m = op.re.exec(src);
        if (!m) {
          results.push({ name: op.name, status: 'FAIL', msg: 'Record<OfficialWebhookPlatform, string> map not found' });
        } else {
          const closeIdx = src.indexOf('};', m.index);
          if (closeIdx === -1) results.push({ name: op.name, status: 'FAIL', msg: 'closing }; not found after map' });
          else {
            next = src.slice(0, closeIdx) + op.insertion + src.slice(closeIdx);
            results.push({ name: op.name, status: 'APPLIED' });
          }
        }
      }
    } else if (op.type === 'insert-before' || op.type === 'insert-after') {
      const blockText = rb(op.block);
      if (src.indexOf(blockText.split('\n')[0]) !== -1 && src.indexOf(op.already) !== -1) {
        results.push({ name: op.name, status: 'SKIP' });
      } else {
        const c = src.split(op.anchor).length - 1;
        if (c !== 1) { results.push({ name: op.name, status: 'FAIL', msg: 'anchor count=' + c }); }
        else {
          next = op.type === 'insert-before'
            ? src.replace(op.anchor, blockText + op.gap + op.anchor)
            : src.replace(op.anchor, op.anchor + op.gap + blockText);
          results.push({ name: op.name, status: 'APPLIED' });
        }
      }
    }
  } catch (e) {
    results.push({ name: op.name, status: 'FAIL', msg: String((e && e.message) || e) });
  }
  if (next !== src) modified.set(fp, next);
}

const failed = results.filter((r) => r.status === 'FAIL');
for (const r of results) {
  console.log(r.status.padEnd(7) + ' ' + r.name + (r.msg ? ' — ' + r.msg : ''));
}
if (failed.length) {
  console.log('PATCH ABORTED — هیچ فایلی نوشته نشد (' + failed.length + ' fail)');
  process.exit(1);
}
for (const [fp, content] of modified) fs.writeFileSync(fp, content);
console.log('PATCHED: ' + modified.size + ' file(s) at ' + root);
NODEEOF

# ---------- 3) sandbox (بکند + FE) و گیت دوگانه ----------
echo '=== 3) sandbox gate (backend + frontend) ==='
rm -rf "$SANDBOX"; mkdir -p "$SANDBOX/app" "$SANDBOX/frontend"
(cd "$APP" && tar --exclude='./node_modules' --exclude='./dist' --exclude='./.git' -cf - .) | (cd "$SANDBOX/app" && tar xf -) || { echo 'sandbox app copy failed'; rm -rf "$SANDBOX"; exit 1; }
(cd "$FE" && tar --exclude='./node_modules' --exclude='./dist' --exclude='./.git' -cf - .) | (cd "$SANDBOX/frontend" && tar xf -) || { echo 'sandbox fe copy failed'; rm -rf "$SANDBOX"; exit 1; }
ln -sfn "$APP/node_modules" "$SANDBOX/app/node_modules"
ln -sfn "$FE/node_modules" "$SANDBOX/frontend/node_modules"
if ! node "$SCRIPTS/faz5-patch.cjs" "$SANDBOX" "$BLOCKS"; then
  echo 'gate patch failed — پروژه دست‌نخورده'; rm -rf "$SANDBOX"; exit 1
fi
GATE_OK=1
(cd "$SANDBOX/app" && npm run build) > "$LOGS/faz5-gate-backend.log" 2>&1 || GATE_OK=0
if [ "$GATE_OK" = "1" ]; then
  (cd "$SANDBOX/frontend" && npm run build) > "$LOGS/faz5-gate-frontend.log" 2>&1 || GATE_OK=0
fi
if [ "$GATE_OK" != "1" ]; then
  echo '=== GATE FAILED — پروژه دست‌نخورده ماند ==='
  echo '--- backend tail ---'; [ -f "$LOGS/faz5-gate-backend.log" ] && tail -n 30 "$LOGS/faz5-gate-backend.log"
  echo '--- frontend tail ---'; [ -f "$LOGS/faz5-gate-frontend.log" ] && tail -n 30 "$LOGS/faz5-gate-frontend.log"
  rm -rf "$SANDBOX"
  exit 1
fi
echo 'GATE OK — بکند و FE پچ‌شده با کامپایلر خود پروژه سبز شدند'
rm -rf "$SANDBOX"

# ---------- 4) اعمال روی مسیر پروژه (با بکاپ) ----------
echo '=== 4) apply to project ==='
for f in "$SS" "$OBS" "$CRT" "$ADR" "$FEADMIN"; do cp -p "$f" "$BK/$(basename "$f").bak-faz5-$STAMP"; done
if ! node "$SCRIPTS/faz5-patch.cjs" "$HOME_ROOT" "$BLOCKS"; then
  echo 'apply failed — فایل‌های پروژه دست‌نخورده'; exit 1
fi

# ---------- 4b) مهاجرت دیتابیس: گشاد کردن ENUM ستون platform ----------
echo '=== 4b) DB: ALTER official_bot_bindings.platform -> ENUM(telegram,bale,rubika) ==='
cat > "$SCRIPTS/faz5-alter.cjs" <<'ALTEREOF'
'use strict';
const fs = require('fs');
const path = require('path');
const envFile = process.argv[1];
const mysql2Dir = process.argv[2];
const raw = fs.readFileSync(envFile, 'utf8');
const kv = {};
for (const line of raw.split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
  if (!m) continue;
  let v = m[2].trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
  if (v !== '') kv[m[1]] = v;
}
let cfg = null;
const pick = (...keys) => { for (const k of keys) if (kv[k]) return kv[k]; return undefined; };
if (kv.DATABASE_URL || kv.MYSQL_URL || kv.MYSQL_DSN) {
  try {
    const u = new URL(kv.DATABASE_URL || kv.MYSQL_URL || kv.MYSQL_DSN);
    cfg = { host: u.hostname, port: Number(u.port) || 3306, user: decodeURIComponent(u.username), password: decodeURIComponent(u.password), database: decodeURIComponent(u.pathname.replace(/^\//, '')) };
  } catch { cfg = null; }
}
if (!cfg) {
  const host = pick('DB_HOST', 'MYSQL_HOST');
  const user = pick('DB_USER', 'MYSQL_USER', 'DB_USERNAME', 'MYSQL_USERNAME');
  const pass = pick('DB_PASSWORD', 'MYSQL_PASSWORD', 'DB_PASS', 'MYSQL_PASS');
  const db = pick('DB_NAME', 'DB_DATABASE', 'MYSQL_DATABASE', 'MYSQL_DB');
  if (host && user && db) cfg = { host, port: Number(pick('DB_PORT', 'MYSQL_PORT')) || 3306, user, password: pass || '', database: db };
}
if (!cfg) {
  console.log('ALTER SKIP: متغیرهای اتصال دیتابیس شناسایی نشدند (کلیدهای مرتبط: ' + Object.keys(kv).filter((k) => /DB|DATABASE|MYSQL|SQL/i.test(k)).join(', ') + ')');
  process.exit(0);
}
const mysql = require(path.join(mysql2Dir, 'promise'));
(async () => {
  const conn = await mysql.createConnection(cfg);
  const [cols] = await conn.query("SHOW COLUMNS FROM `official_bot_bindings` LIKE 'platform'");
  if (!cols.length) { console.log('ALTER SKIP: ستون platform در official_bot_bindings یافت نشد'); await conn.end(); return; }
  const type = String(cols[0].Type || '');
  if (/rubika/i.test(type)) { console.log('ALTER SKIP: ستون platform قبلاً rubika دارد (' + type + ')'); await conn.end(); return; }
  await conn.query("ALTER TABLE `official_bot_bindings` MODIFY COLUMN `platform` ENUM('telegram','bale','rubika') NOT NULL");
  const [after] = await conn.query("SHOW COLUMNS FROM `official_bot_bindings` LIKE 'platform'");
  console.log('ALTER OK: platform -> ' + String(after[0].Type));
  await conn.end();
})().catch((e) => { console.log('ALTER FAIL: ' + String((e && e.message) || e).slice(0, 200)); process.exit(1); });
ALTEREOF
ENVF=""
for cand in "$APP/.env" "$HOME_ROOT/.env"; do
  if [ -f "$cand" ] && grep -qE 'DATABASE_URL|DB_HOST|MYSQL_HOST|MYSQL_URL' "$cand"; then ENVF="$cand"; break; fi
done
if [ -n "$ENVF" ]; then
  echo "env file: $ENVF"
  node "$SCRIPTS/faz5-alter.cjs" "$ENVF" "$APP/node_modules/mysql2" || echo 'WARN: ALTER ناموفق — درج binding روبیکا تا اصلاح دستی ستون platform خطای MySQL می‌دهد؛ تلگرام/بله سالم‌اند.'
else
  echo 'WARN: فایل .env با DATABASE_URL/DB_HOST پیدا نشد — ALTER انجام نشد.'
fi

# ---------- 5) htaccess deep-link fix (بکاپ + verify بعداً) ----------
cp -p "$HT" "$BK/htaccess.bak-faz5-$STAMP"
node -e '
const fs = require("fs");
const f = process.argv[1];
let s = fs.readFileSync(f, "utf8");
const pairs = [
  ["settings|support|help|surveys))/?$ /index.html [L]", "settings|support|help|feedback|surveys))/?$ /index.html [L]"],
  ["referral|security))?))?/?$ /index.html [L]", "referral|security|official-bots))?))?/?$ /index.html [L]"],
];
let n = 0;
for (const [a, b] of pairs) {
  if (s.indexOf(b) !== -1) { console.log("htaccess: already patched"); continue; }
  const c = s.split(a).length - 1;
  if (c !== 1) { console.error("htaccess anchor count=" + c + " for: " + a.slice(0, 50)); process.exit(1); }
  s = s.split(a).join(b); n++;
}
fs.writeFileSync(f, s);
console.log("htaccess patched:", n);
' "$HT" || { cp -p "$BK/htaccess.bak-faz5-$STAMP" "$HT"; echo 'htaccess patch failed — restored'; }

# ---------- 6) build واقعی + دیپلوی FE ----------
echo '=== 6) build ==='
if (cd "$APP" && npm run build) > "$LOGS/faz5-backend.log" 2>&1; then
  echo 'BACKEND BUILD OK'
else
  echo '=== BACKEND BUILD FAILED — restore ==='
  tail -n 30 "$LOGS/faz5-backend.log"
  for f in "$SS" "$OBS" "$CRT" "$ADR"; do cp -p "$BK/$(basename "$f").bak-faz5-$STAMP" "$f"; done
  (cd "$APP" && npm run build) > "$LOGS/faz5-backend-restore.log" 2>&1 && echo 'backend restored' || echo 'RESTORE BUILD FAILED'
  exit 1
fi
if (cd "$FE" && npm run build) > "$LOGS/faz5-frontend.log" 2>&1; then
  echo 'FRONTEND BUILD OK'
else
  echo '=== FRONTEND BUILD FAILED — restore ==='
  tail -n 30 "$LOGS/faz5-frontend.log"
  cp -p "$BK/AdminSettingsOfficialBots.tsx.bak-faz5-$STAMP" "$FEADMIN"
  (cd "$FE" && npm run build) > "$LOGS/faz5-frontend-restore.log" 2>&1 && echo 'frontend restored' || echo 'RESTORE BUILD FAILED'
  exit 1
fi
tar czf "$BK/public-html-faz5-$STAMP.tgz" -C "$PUB" index.html assets 2>/dev/null || true
rm -rf "$PUB/assets"
cp -a "$FE/dist/." "$PUB/"
echo 'FE DEPLOYED to public_html'

touch "$APIROOT/tmp/restart.txt"
echo 'RESTART SENT (postelrobbal/api)'

# ---------- 7) verify ----------
sleep 10
echo '=== 7) VERIFY ==='
curl -s -o /dev/null -w 'GET  official-bots      -> %{http_code}  (401=OK)\n' "https://postyarhub.ir/api/v1/admin/settings/official-bots"
curl -s -o /dev/null -w 'POST webhook-register   -> %{http_code}  (401=OK)\n' -X POST -H 'content-type: application/json' -d '{"platform":"rubika"}' "https://postyarhub.ir/api/v1/admin/settings/official-bots/webhook-register"
FB_CODE=$(curl -s -o /dev/null -w '%{http_code}' "https://postyarhub.ir/dashboard/feedback")
OB_CODE=$(curl -s -o /dev/null -w '%{http_code}' "https://postyarhub.ir/dashboard/admin/settings/official-bots")
echo "deep-link /dashboard/feedback                        -> $FB_CODE  (200=OK)"
echo "deep-link /dashboard/admin/settings/official-bots    -> $OB_CODE  (200=OK)"
if [ "$FB_CODE" != "200" ] || [ "$OB_CODE" != "200" ]; then
  echo 'deep-link still failing — restoring htaccess backup'
  cp -p "$BK/htaccess.bak-faz5-$STAMP" "$HT"
fi
PAGE_CODE=$(curl -s -o /dev/null -w '%{http_code}' "https://postyarhub.ir/dashboard/admin/settings/official-bots")
echo "PAGE admin official-bots -> $PAGE_CODE  (200=OK)"

# ---------- 8) dumps برای faz6/faz7 ----------
echo '=== 8) DUMPS ==='
OUT="$LOGS/faz5-dump.txt"; : > "$OUT"
{
echo "###D8 Channels.tsx 276-620 (official card JSX)"
awk 'NR>=276 && NR<=620 {printf "%d: %s\n", NR, $0}' "$FE/src/pages/dashboard/Channels.tsx"
echo "###D9 Layout.tsx 230-430 (DashboardLayout body)"
awk 'NR>=230 && NR<=430 {printf "%d: %s\n", NR, $0}' "$FE/src/layouts/Layout.tsx"
echo "###D9b DashboardLayout def line"
grep -n "function DashboardLayout" "$FE/src/layouts/Layout.tsx"
echo "###D10 system-settings 925-982 (const + DTO types + officialPlatformDto)"
awk 'NR>=925 && NR<=982 {printf "%d: %s\n", NR, $0}' "$SS"
echo "###D11 Help.tsx 240-330 (sections sample)"
awk 'NR>=240 && NR<=330 {printf "%d: %s\n", NR, $0}' "$FE/src/pages/dashboard/Help.tsx"
echo "###D12 wordpress.service 1-110 (plugin protocol)"
awk 'NR>=1 && NR<=110 {printf "%d: %s\n", NR, $0}' "$APP/src/modules/wordpress/wordpress.service.ts"
echo "###D13 wordpress.routes 1-80"
awk 'NR>=1 && NR<=80 {printf "%d: %s\n", NR, $0}' "$APP/src/modules/wordpress/wordpress.routes.ts"
echo "###D14 post-faz5 official-bot.service 545-625 (handle + register)"
awk 'NR>=545 && NR<=625 {printf "%d: %s\n", NR, $0}' "$OBS"
} 2>&1 | tee "$OUT"
echo "dump saved: $OUT ($(wc -l < "$OUT") lines)"
echo '=== faz5 DONE ==='
echo 'بعدی: پنل ادمین → ربات رسمی → توکن و یوزرنیم روبیکا را «ذخیرهٔ تنظیمات» کنید → «ثبت وب‌هوک روبیکا»'
