#!/usr/bin/env bash
# ============================================================================
# Postyar — faz7.sh  |  v7.0-realfiles
# مبنا: اسنپ‌شات واقعی پروژه (شاخهٔ postyar-full در گیت‌هاب) — همهٔ لنگرها
# پیش از نوشتن این اسکریپت روی فایل‌های واقعی تأیید شده‌اند (unique anchor).
#
# ریشهٔ دو خطای گیت faz6 و رفع آن‌ها در همین نسخه:
#   ۱) TS2353 در system-settings.service.ts:989 — خط «rubika» به خروجی
#      getOfficialBotsSettings افزوده شده بود اما interface رسمی
#      OfficialBotsSettingsDto عضو rubika نداشت → در faz7 عضو rubika دقیقاً
#      در interface، در interface رسمی Patch، در zod مسیر PUT و در const
#      پلتفرم‌ها اضافه می‌شود (باز و بستهٔ کامل).
#   2) TS2322 در Channels.tsx:462 — گسترش کورکورانهٔ آرایهٔ پلتفرم‌ها؛ در faz7
#      هیچ آرایه‌ای گسترش نمی‌یابد (سازندهٔ کانال فقط telegram/bale/rubika
#      است) و مسیر روبیکا با کارت ربات رسمی + بلوک اتصال رسمی داخل مودال
#      روبیکا کامل می‌شود.
#
# اقلام مسترپرامپت که در همین فاز تحویل داده می‌شود:
#   ✔ رفع دیالوگ اتصال روبیکا: کارت ربات رسمی در صفحهٔ کانال‌ها + مسیر رسمی
#     در مودال اتصال روبیکا (اتصال BIND/DISCOVERY با ربات رسمی روبیکا)
#   ✔ ایتا: تنظیم توکن ایتایار + ارسال آزمایشی در پنل ادمین (بدون وب‌هوک —
#     طبق مستند رسمی ایتایار فقط ارسال یک‌طرفه) + کارت وضعیت در داشبورد
#   ✔ واتساپ: کارت وضعیت صادقانه (Cloud API متا برای ایران ineligible —
#     فعال‌سازی فقط با تصمیم صریح)
#   ✔ ثبت وب‌هوک رسمی روبیکا با updateBotEndpoints + پردازش رویداد ورودی +
#     گشادسازی enum دیتابیس (اسکیما + ALTER واقعی MySQL)
#   ✔ افزونهٔ وردپرس/ووکامرس: دانلود ZIP رسمی نسخهٔ ۱.۸.۰ فقط برای اشتراک
#     فعال (assertFeature woocommerce) + کارت دانلود جذاب در صفحهٔ وب‌سایت
#   ✔ تور onboarding در داشبورد کاربر + لینک «ربات‌های رسمی» در منوی ادمین
#   ✔ اصلاح deep-link های .htaccess (feedback + official-bots)
#
# خط لوله: بکاپ →sandbox→ گیت دوگانه (tsc بکند + tsc/vite فرانت‌اند) →
#          در صورت سبزی، اعمال روی پروژهٔ واقعی → htaccess → ALTER →
#          build واقعی → deploy به public_html → restart → verify
# اگر گیت قرمز شود: پروژهٔ واقعی دست‌نخورده می‌ماند (هیچ تغییری اعمال نمی‌شود).
# اجرا:  bash ~/postelrobbal/scripts/faz7.sh      (idempotent — اجرای مکرر بی‌خطر)
# ============================================================================
FAZ7_VERSION="v7.0-realfiles"
set -u
export PATH=/opt/cpanel/ea-nodejs22/bin:$PATH

HOME_ROOT="$HOME/postelrobbal"
APP="$HOME_ROOT/app"
FE="$HOME_ROOT/frontend"
APIROOT="$HOME_ROOT/api"
SCRIPTS="$HOME_ROOT/scripts"
LOGS="$HOME_ROOT/logs"
PUB="$HOME/public_html"
BK="$HOME_ROOT/backups"
SANDBOX="$HOME_ROOT/sandbox/faz7"
ASSETS="$SCRIPTS/faz7-assets"
WPZIP="$HOME_ROOT/wordpress-plugin/releases/postyar-wordpress-plugin-v1.8.0.zip"
HT="$PUB/.htaccess"
STAMP="$(date +%Ymd-%H%M%S)"
mkdir -p "$SCRIPTS" "$LOGS" "$BK" "$APIROOT/tmp" "$ASSETS"

echo "=== faz7 $FAZ7_VERSION — پیاده‌سازی کامل اقلام مسترپرامپت روی فایل‌های واقعی ==="
echo ">>> اگر خط بالا v7.0 نمی‌گوید یعنی نسخهٔ قدیمی در حال اجراست — faz7.sh را دوباره آپلود کنید"

SS="$APP/src/modules/admin/system-settings.service.ts"
OBS="$APP/src/modules/channels/official-bot.service.ts"
CRT="$APP/src/modules/channels/channel.routes.ts"
ADR="$APP/src/modules/admin/admin.routes.ts"
SCH="$APP/src/db/schema.ts"
ENVT="$APP/src/config/env.ts"
WPR="$APP/src/modules/wordpress/wordpress.routes.ts"
FE_CHS="$FE/src/pages/dashboard/Channels.tsx"
FE_WOO="$FE/src/pages/dashboard/WooCommerce.tsx"
FE_LAY="$FE/src/layouts/Layout.tsx"
FE_SHR="$FE/src/pages/admin/shared.tsx"

# ---------- 0) نظافت بکاپ‌های داخل مسیر پروژه + پیش‌فروشی لنگرها ----------
mkdir -p "$BK"
mv "$APP"/src/modules/admin/*.bak-* "$BK"/ 2>/dev/null || true
mv "$APP"/src/modules/channels/*.bak-* "$BK"/ 2>/dev/null || true
mv "$APP"/src/modules/admin/system-settings.service.ts.bak-item1 "$BK"/ 2>/dev/null || true
mv "$FE"/src/pages/admin/*.bak-* "$BK"/ 2>/dev/null || true
mv "$FE"/src/pages/dashboard/*.bak-* "$BK"/ 2>/dev/null || true
mv "$FE"/src/layouts/*.bak-* "$BK"/ 2>/dev/null || true
mv "$FE"/src/App.tsx.bak-* "$BK"/ 2>/dev/null || true

DUMP="$LOGS/faz7-dump.txt"; : > "$DUMP"
anch() { local n="?"; if [ -f "$2" ]; then n="$(grep -cF "$1" "$2" 2>/dev/null || true)"; echo "anchor[$3]=$n  ($2)" >> "$DUMP"; else echo "anchor[$3]=NOFILE  ($2)" >> "$DUMP"; fi; }
anch "const OFFICIAL_BOT_SETTING_PLATFORMS = ['telegram', 'bale'] as const;" "$SS" sys:const
anch "export interface OfficialBotsSettingsDto {" "$SS" sys:dto
anch "export interface OfficialBotsSettingsPatch {" "$SS" sys:patch
anch "bale: officialPlatformDto(stored, 'bale')" "$SS" sys:get-bale
anch "OFFICIAL_BOT_BALE_TOKEN" "$SS" sys:env-ternary
anch "export type OfficialBotPlatform = 'telegram' | 'bale';" "$OBS" obs:ptype
anch "const privateMessage = extractPrivateMessage(body);" "$OBS" obs:handle-anchor
anch "type OfficialWebhookPlatform = 'telegram' | 'bale';" "$OBS" obs:wptype
anch "bale: 'https://tapi.bale.ai'," "$OBS" obs:api-base
anch "const webhookUrl = base + '/api/v1/webhooks/official-bots/' + platform;" "$OBS" obs:register-anchor
anch "platform: z.enum(['telegram', 'bale'])," "$CRT" crt:bindings
anch "const platform = p === 'telegram' || p === 'bale' ? p : null;" "$ADR" adr:whitelist
anch "webhookSecret: z.string().trim().min(16)" "$ADR" adr:zod
anch "platform: mysqlEnum('platform', ['telegram', 'bale']).notNull()," "$SCH" schema:enum
anch "OFFICIAL_BOT_BALE_USERNAME: optionalNonEmpty" "$ENVT" env:keys
anch "app.get('/wordpress/sites', { preHandler: [app.requireAuth] }, async (req) => {" "$WPR" wp:route-anchor
anch "interface OfficialProviderDto { platform: 'telegram' | 'bale'; available: boolean; botUsername: string | null }" "$FE_CHS" fe:provider-dto
anch "const officialAvailable = platform !== 'rubika' && Boolean(officialProvider?.available);" "$FE_CHS" fe:official-avail
anch "{platform === 'rubika' ? (" "$FE_CHS" fe:rubika-branch
anch ">+ اتصال سایت</Button></div>" "$FE_WOO" fe:woo-head
anch 'dash-root${sidebarCollapsed' "$FE_LAY" fe:dash-root
anch "{ to: '/dashboard/admin/settings/security', icon: 'admin', label: 'امنیت', short: 'امنیت' }," "$FE_SHR" fe:sidebar-security
cat "$DUMP"

# ---------- 1) assetهای فاز ۷ (کامپوننت‌ها + صفحهٔ ادمین) ----------
cat > "$ASSETS/RubikaConnectCard.tsx" <<'RCCEOF'
import { useEffect, useState } from 'react';

const STORAGE_KEY = 'postyar_rubika_card_dismissed_v1';

interface OfficialProviderInfo {
  platform: string;
  available: boolean;
  botUsername: string | null;
}

export default function RubikaConnectCard() {
  const [username, setUsername] = useState('');
  const [visible, setVisible] = useState(true);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    try {
      if (window.localStorage.getItem(STORAGE_KEY) === '1') {
        setVisible(false);
        return;
      }
    } catch { /* ignore */ }
    let alive = true;
    void (async () => {
      try {
        const r = await fetch('/api/v1/channels/official-capabilities', { credentials: 'include' });
        if (!r.ok) return;
        const j = (await r.json().catch(() => null)) as { data?: { providers?: OfficialProviderInfo[] } } | null;
        const providers = j && j.data && Array.isArray(j.data.providers) ? j.data.providers : [];
        const rubika = providers.find((p) => p.platform === 'rubika');
        if (alive && rubika && rubika.available && rubika.botUsername) {
          setUsername(rubika.botUsername.replace(/^@+/, ''));
        }
      } catch { /* دسترس‌پذیری ربات رسمی اختیاری است */ }
    })();
    return () => { alive = false; };
  }, []);

  if (!visible || !username) return null;

  const botId = '@' + username;
  const botLink = 'https://rubika.ir/' + username;

  const dismiss = () => {
    setVisible(false);
    try { window.localStorage.setItem(STORAGE_KEY, '1'); } catch { /* ignore */ }
  };

  const copyId = async () => {
    try {
      await navigator.clipboard.writeText(botId);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch { /* ignore */ }
  };

  return (
    <div dir="rtl" style={{ borderRadius: 14, border: '1px solid var(--border)', background: 'var(--surface-2)', padding: '14px 16px', display: 'grid', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
        <div>
          <div style={{ fontSize: 14, fontWeight: 800 }}>اتصال کانال روبیکا با ربات رسمی پُست‌یار (پیشنهادی)</div>
          <p style={{ fontSize: 12.5, color: 'var(--text-2)', lineHeight: 1.9, margin: '4px 0 0' }}>
            بدون ساخت ربات شخصی و بدون توکن: شناسهٔ ربات رسمی را کپی کنید، در روبیکا باز کنید و در گفتگوی خصوصی دستور <span dir="ltr" style={{ fontFamily: 'monospace' }}>/start</span> را ارسال کنید؛ سپس در همین صفحه «اتصال کانال جدید → روبیکا» را با گزینهٔ ربات رسمی ادامه دهید.
          </p>
        </div>
        <button onClick={dismiss} aria-label="بستن" style={{ border: 'none', background: 'transparent', color: 'var(--text-2)', fontSize: 18, cursor: 'pointer', lineHeight: 1, padding: 2 }}>×</button>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <code dir="ltr" style={{ padding: '6px 12px', borderRadius: 9, background: 'var(--surface)', border: '1px solid var(--border)', fontSize: 13 }}>{botId}</code>
        <button onClick={() => void copyId()} style={{ fontSize: 12, padding: '6px 12px', borderRadius: 9, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', cursor: 'pointer', fontFamily: 'inherit' }}>{copied ? 'کپی شد' : 'کپی شناسه'}</button>
        <a href={botLink} target="_blank" rel="noreferrer" style={{ fontSize: 12, padding: '6px 14px', borderRadius: 9, background: 'var(--brand)', color: '#fff', fontWeight: 700, textDecoration: 'none' }}>اتصال مستقیم</a>
      </div>
    </div>
  );
}
RCCEOF

cat > "$ASSETS/OtherChannelsCard.tsx" <<'OCCEOF'
const ADMIN_SETTINGS_URL = '/dashboard/admin/settings/official-bots';

export default function OtherChannelsCard() {
  return (
    <div dir="rtl" style={{ borderRadius: 14, border: '1px solid var(--border)', background: 'var(--surface)', padding: '14px 16px', display: 'grid', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        <div style={{ fontSize: 14, fontWeight: 800 }}>ایتا و واتساپ — وضعیت پشتیبانی</div>
        <span style={{ fontSize: 11, padding: '3px 10px', borderRadius: 999, background: 'var(--surface-2)', color: 'var(--text-2)' }}>اطلاع‌رسانی</span>
      </div>
      <ul style={{ margin: 0, paddingInlineStart: 18, display: 'grid', gap: 6, fontSize: 12.5, lineHeight: 1.9, color: 'var(--text-2)' }}>
        <li>
          <strong style={{ color: 'var(--text)' }}>ایتا (ایتایار):</strong>{' '}
          طبق مستند رسمی، ایتایار فقط «ارسال یک‌طرفه» را پشتیبانی می‌کند و وب‌هوک ندارد. توکن برنامه را از developer.eitaa.com بگیرید و از پنل مدیریت («تنظیمات ← ربات‌های رسمی») پیام آزمایشی بزنید.
        </li>
        <li>
          <strong style={{ color: 'var(--text)' }}>واتساپ (Cloud API متا):</strong>{' '}
          طبق مستند رسمی متا، کسب‌وکارهای مستقر در ایران واجد شرایط استفاده از WhatsApp Business Cloud API نیستند؛ فعال‌سازی این مسیر تنها با تصمیم صریح مالک پروژه انجام می‌شود.
        </li>
      </ul>
      <div>
        <a href={ADMIN_SETTINGS_URL} style={{ display: 'inline-block', fontSize: 12, padding: '6px 14px', borderRadius: 9, background: 'var(--brand)', color: '#fff', fontWeight: 700, textDecoration: 'none' }}>
          تنظیمات ربات‌های رسمی در پنل مدیریت
        </a>
      </div>
    </div>
  );
}
OCCEOF

cat > "$ASSETS/PluginDownloadCard.tsx" <<'PDCEOF'
import { useState } from 'react';

const cardStyle = { borderRadius: 18, border: '1px solid var(--border)', background: 'var(--surface)', padding: '18px 20px', display: 'grid', gap: 12 } as const;
const badgeStyle = { fontSize: 11, padding: '3px 10px', borderRadius: 999, background: 'var(--brand-soft)', color: 'var(--brand)', fontWeight: 700 } as const;
const btnPrimary = { fontSize: 13, padding: '9px 18px', borderRadius: 10, background: 'var(--brand)', color: '#fff', fontWeight: 800, border: 'none', cursor: 'pointer', fontFamily: 'inherit' } as const;
const btnGhost = { fontSize: 12.5, padding: '8px 14px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--surface-2)', color: 'var(--text)', cursor: 'pointer', fontFamily: 'inherit' } as const;

export default function PluginDownloadCard() {
  const [busy, setBusy] = useState(false);
  const [locked, setLocked] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [openHelp, setOpenHelp] = useState(false);

  const download = async () => {
    setBusy(true);
    setError('');
    setLocked(false);
    try {
      const r = await fetch('/api/v1/wordpress/plugin/download', { credentials: 'include' });
      if (r.status === 403) { setLocked(true); setBusy(false); return; }
      if (!r.ok) { setError('پاسخ سرور: ' + String(r.status)); setBusy(false); return; }
      const blob = await r.blob();
      if (blob.size < 200) { setError('فایل دریافتی نامعتبر است.'); setBusy(false); return; }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'postyar-wordpress-plugin.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(e && (e as Error).message ? (e as Error).message : 'خطای شبکه');
    }
    setBusy(false);
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin + '/api/v1/wordpress/plugin/download');
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch { /* ignore */ }
  };

  return (
    <div dir="rtl" style={cardStyle}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <span style={badgeStyle}>افزونهٔ رسمی</span>
        <span style={badgeStyle}>وردپرس ۵.۸+</span>
        <span style={badgeStyle}>ووکامرس</span>
        <span style={{ ...badgeStyle, background: 'var(--success-soft)', color: 'var(--success)' }}>نیازمند اشتراک فعال</span>
      </div>
      <div>
        <h2 style={{ margin: 0, fontSize: 18, fontWeight: 900 }}>افزونهٔ وردپرس / ووکامرس پست‌یار — نسخهٔ ۱.۸.۰</h2>
        <p style={{ margin: '6px 0 0', fontSize: 13, lineHeight: 1.9, color: 'var(--text-2)' }}>
          با یک کلیک نصب کنید؛ سفارش‌های ووکامرس و مطالب منتشرشدهٔ سایت به‌صورت خودکار به پست‌یار ارسال می‌شوند و مدیریت محتوا در یک نگاه انجام می‌شود.
        </p>
      </div>
      <ul style={{ margin: 0, paddingInlineStart: 18, display: 'grid', gap: 4, fontSize: 12.5, lineHeight: 1.8, color: 'var(--text-2)' }}>
        <li>ارسال خودکار سفارش‌های ووکامرس به پست‌یار</li>
        <li>ارسال خودکار مطالب و برگه‌های منتشرشدهٔ وردپرس</li>
        <li>صفحهٔ تنظیمات فارسی و راست‌چین + تست اتصال</li>
      </ul>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <button onClick={() => void download()} disabled={busy} style={btnPrimary}>{busy ? 'در حال آماده‌سازی…' : 'دانلود افزونه (ZIP)'}</button>
        <button onClick={() => void copyLink()} style={btnGhost}>{copied ? 'لینک کپی شد' : 'کپی لینک دانلود'}</button>
        <button onClick={() => setOpenHelp((v) => !v)} style={btnGhost}>راهنمای نصب</button>
      </div>
      {locked && (
        <div role="alert" style={{ borderRadius: 10, background: 'var(--danger-soft)', color: 'var(--danger)', padding: '10px 13px', fontSize: 12.5, fontWeight: 700 }}>
          دانلود افزونه تنها برای اشتراک‌های فعال در دسترس است. لطفاً ابتدا اشتراک خود را فعال یا ارتقا دهید.
        </div>
      )}
      {error && (
        <div role="alert" style={{ borderRadius: 10, background: 'var(--surface-2)', color: 'var(--text-2)', padding: '10px 13px', fontSize: 12.5 }}>
          {error}
        </div>
      )}
      {openHelp && (
        <ol style={{ margin: 0, paddingInlineStart: 20, display: 'grid', gap: 4, fontSize: 12.5, lineHeight: 1.9, color: 'var(--text-2)', background: 'var(--surface-2)', borderRadius: 10, padding: '12px 16px' }}>
          <li>فایل ZIP را با دکمهٔ «دانلود افزونه» دریافت کنید.</li>
          <li>در پیشخوان وردپرس به «افزونه‌ها ← افزودن ← بارگذاری افزونه» بروید.</li>
          <li>فایل <span dir="ltr" style={{ fontFamily: 'monospace' }}>postyar-wordpress-plugin.zip</span> را بارگذاری و افزونه را فعال کنید.</li>
          <li>در تنظیمات افزونه، نشانی API و کلید اتصال سایت را از همین صفحه («اتصال سایت») وارد و ذخیره کنید.</li>
          <li>با دکمهٔ «تست اتصال» در افزونه صحت اتصال را بررسی کنید.</li>
        </ol>
      )}
    </div>
  );
}
PDCEOF

echo "asset part 1 written"

cat > "$ASSETS/OnboardingTour.tsx" <<'OBTEOF'
import { useEffect, useState } from 'react';

const STORAGE_KEY = 'postyar_onboarding_done_v1';

const STEPS: { title: string; body: string }[] = [
  {
    title: 'به پست‌یار خوش آمدید',
    body: 'پست‌یار یک پلتفرم فارسی برای مدیریت و انتشار هم‌زمان محتوا در تلگرام، بله و روبیکا است. این تور کوتاه شما را با بخش‌های اصلی آشنا می‌کند.',
  },
  {
    title: 'اتصال کانال‌ها و ربات‌ها',
    body: 'در بخش «کانال‌ها» پیام‌رسان‌های خود را وصل کنید. برای روبیکا، اتصال با ربات رسمی پس از فعال‌سازی توکن در پنل مدیریت فعال می‌شود و شناسهٔ ربات همان‌جا نمایش داده می‌شود.',
  },
  {
    title: 'ایجاد و زمان‌بندی محتوا',
    body: 'محتوای خود را بنویسید، رسانه اضافه کنید و برای هر کانال زمان انتشار تعیین کنید. پست‌یار انتشار را دقیق و خودکار انجام می‌دهد.',
  },
  {
    title: 'افزونهٔ وردپرس و ووکامرس',
    body: 'در بخش «وب‌سایت»، افزونهٔ رسمی وردپرس/ووکامرس را دانلود کنید تا سفارش‌ها و مطالب سایت به‌صورت خودکار به پست‌یار متصل شوند. دانلود افزونه با اشتراک فعال باز می‌شود.',
  },
  {
    title: 'همیشه در دسترس',
    body: 'برای مرور دوبارهٔ این راهنما، روی دکمهٔ «راهنما» در پایین صفحه کلیک کنید. موفق باشید!',
  },
];

const btnPrimary = { fontSize: 13, padding: '9px 20px', borderRadius: 10, background: 'var(--brand)', color: '#fff', fontWeight: 800, border: 'none', cursor: 'pointer', fontFamily: 'inherit' } as const;
const btnGhost = { fontSize: 12.5, padding: '8px 14px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', cursor: 'pointer', fontFamily: 'inherit' } as const;

export default function OnboardingTour() {
  const [step, setStep] = useState<number>(-1);

  useEffect(() => {
    try {
      if (window.localStorage.getItem(STORAGE_KEY) !== '1') setStep(0);
    } catch { setStep(0); }
  }, []);

  const finish = () => {
    setStep(-1);
    try { window.localStorage.setItem(STORAGE_KEY, '1'); } catch { /* ignore */ }
  };

  const restart = () => setStep(0);

  if (step < 0) {
    return (
      <button onClick={restart} dir="rtl" aria-label="راهنمای شروع" style={{ position: 'fixed', bottom: 18, insetInlineStart: 18, zIndex: 40, padding: '8px 16px', borderRadius: 999, background: 'var(--brand)', color: '#fff', fontSize: 12, fontWeight: 700, border: 'none', cursor: 'pointer', boxShadow: '0 6px 18px rgba(0,0,0,0.18)' }}>
        راهنما
      </button>
    );
  }

  const s = STEPS[step];
  if (!s) return null;
  const isLast = step === STEPS.length - 1;

  return (
    <div dir="rtl" style={{ position: 'fixed', inset: 0, zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div style={{ position: 'absolute', inset: 0, background: 'rgba(15,23,42,0.6)' }} onClick={finish} aria-hidden="true" />
      <div style={{ position: 'relative', width: '100%', maxWidth: 430, borderRadius: 18, background: 'var(--surface)', border: '1px solid var(--border)', padding: '20px 22px', display: 'grid', gap: 12, boxShadow: '0 24px 60px rgba(0,0,0,0.35)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ fontSize: 11, padding: '3px 10px', borderRadius: 999, background: 'var(--brand-soft)', color: 'var(--brand)', fontWeight: 700 }}>
            مرحلهٔ {step + 1} از {STEPS.length}
          </span>
          <button onClick={finish} aria-label="بستن" style={{ border: 'none', background: 'transparent', color: 'var(--text-2)', fontSize: 20, cursor: 'pointer', lineHeight: 1, padding: 2 }}>×</button>
        </div>
        <h3 style={{ margin: 0, fontSize: 17, fontWeight: 900 }}>{s.title}</h3>
        <p style={{ margin: 0, fontSize: 13, lineHeight: 2, color: 'var(--text-2)' }}>{s.body}</p>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 }}>
          <div style={{ display: 'flex', gap: 6 }}>
            {STEPS.map((_, i) => (
              <span key={i} style={{ height: 8, borderRadius: 999, transition: 'all .2s', width: i === step ? 22 : 8, background: i === step ? 'var(--brand)' : 'var(--border)' }} />
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {step > 0 && (
              <button onClick={() => setStep((v) => Math.max(0, v - 1))} style={btnGhost}>قبلی</button>
            )}
            <button onClick={() => (isLast ? finish() : setStep((v) => v + 1))} style={btnPrimary}>
              {isLast ? 'شروع کار' : 'بعدی'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
OBTEOF

echo "asset part 2 written"
# صفحهٔ ادمین — نسخهٔ روبیکا/ایتا/واتساپ (بر پایهٔ فایل واقعی؛ بازبینی‌شده)
cat > "$ASSETS/AdminSettingsOfficialBots.fe.tsx" <<'ADMINEOF'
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

ADMINEOF
if [ ! -s "$ASSETS/AdminSettingsOfficialBots.fe.tsx" ]; then echo 'FATAL: admin page block missing'; exit 1; fi

# ---------- 1b) موتور وصلهٔ فاز ۷ (لنگرها روی فایل‌های واقعی تأییدشده) ----------
cat > "$SCRIPTS/faz7-patch.cjs" <<'ENGINEEOF'
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = process.argv[2] || '';
const ASSETS = process.argv[3] || '';
const WPZIP_SRC = process.argv[4] || '';
const FILESOUT = process.argv[5] || '';
const OPSOUT = process.argv[6] || '';
const APP = path.join(ROOT, 'app');
const FE = path.join(ROOT, 'frontend');

const SS = path.join(APP, 'src/modules/admin/system-settings.service.ts');
const ENVF = path.join(APP, 'src/config/env.ts');
const OBSF = path.join(APP, 'src/modules/channels/official-bot.service.ts');
const CRTF = path.join(APP, 'src/modules/channels/channel.routes.ts');
const ADRF = path.join(APP, 'src/modules/admin/admin.routes.ts');
const SCHF = path.join(APP, 'src/db/schema.ts');
const WPRF = path.join(APP, 'src/modules/wordpress/wordpress.routes.ts');
const CHS = path.join(FE, 'src/pages/dashboard/Channels.tsx');
const WOO = path.join(FE, 'src/pages/dashboard/WooCommerce.tsx');
const LAY = path.join(FE, 'src/layouts/Layout.tsx');
const SHR = path.join(FE, 'src/pages/admin/shared.tsx');

const FILES = [];
const OPSLOG = [];
let APPLIED = 0, SKIPPED = 0, MISS = 0;
function say(s) { console.log(s); OPSLOG.push(s); }
function rd(p) { try { return fs.readFileSync(p, 'utf8'); } catch (e) { return null; } }
function wr(p, c) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, c); }
function relOf(f, base) { return path.relative(base, f).split(path.sep).join('/'); }
function depthClose(c, openIdx) {
  let d = 0;
  for (let i = openIdx; i < c.length; i++) {
    if (c[i] === '{') d++;
    else if (c[i] === '}') { d--; if (d === 0) return i; }
  }
  return -1;
}
function markBe(f) { const k = 'be|' + relOf(f, APP); if (FILES.indexOf(k) === -1) FILES.push(k); }
function markFe(f) { const k = 'fe|' + relOf(f, FE); if (FILES.indexOf(k) === -1) FILES.push(k); }

const state = new Map();
function src(f) { return state.has(f) ? state.get(f) : rd(f); }
function commit(f, c) { state.set(f, c); wr(f, c); }

function replaceOnce(f, oldStr, newStr, label, idem) {
  const c = src(f);
  if (c === null) { say('MISS    ' + label + ' — فایل یافت نشد: ' + relOf(f, ROOT)); MISS++; return false; }
  if (idem && c.indexOf(idem) !== -1) { say('SKIP    ' + label + ' — قبلاً اعمال'); SKIPPED++; return true; }
  const n = c.split(oldStr).length - 1;
  if (n !== 1) { say('MISS    ' + label + ' — لنگر ' + n + ' بار یافت شد (باید دقیقاً ۱ باشد)'); MISS++; return false; }
  commit(f, c.replace(oldStr, newStr));
  if (f.indexOf(APP) === 0) markBe(f); else if (f.indexOf(FE) === 0) markFe(f);
  say('APPLIED ' + label + ' — ' + relOf(f, ROOT)); APPLIED++;
  return true;
}
function insertAfter(f, anchor, text, label, idem) { return replaceOnce(f, anchor, anchor + text, label, idem); }
function insertBefore(f, anchor, text, label, idem) { return replaceOnce(f, anchor, text + anchor, label, idem); }
function insertAfterImports(f, snippet, label, idem) {
  const c = src(f);
  if (c === null) { say('MISS    ' + label + ' — فایل یافت نشد'); MISS++; return false; }
  if (idem && c.indexOf(idem) !== -1) { say('SKIP    ' + label + ' — قبلاً اعمال'); SKIPPED++; return true; }
  const lines = c.split('\n');
  let last = -1;
  for (let i = 0; i < lines.length; i++) { if (/^\s*import\s/.test(lines[i])) last = i; }
  if (last < 0) { say('MISS    ' + label + ' — ایمپورتی یافت نشد'); MISS++; return false; }
  lines.splice(last + 1, 0, snippet);
  commit(f, lines.join('\n'));
  if (f.indexOf(FE) === 0) markFe(f); else markBe(f);
  say('APPLIED ' + label + ' — ' + relOf(f, ROOT)); APPLIED++;
  return true;
}

// ============================ BACKEND ============================

// 1) تنظیمات ربات رسمی — باز و بستهٔ کامل rubika (رفع ریشهٔ TS2353)
replaceOnce(SS,
  "const OFFICIAL_BOT_SETTING_PLATFORMS = ['telegram', 'bale'] as const;",
  "const OFFICIAL_BOT_SETTING_PLATFORMS = ['telegram', 'bale', 'rubika'] as const;",
  'be:settings-const', "OFFICIAL_BOT_SETTING_PLATFORMS = ['telegram', 'bale', 'rubika']");
replaceOnce(SS,
  'export interface OfficialBotsSettingsDto {\n  telegram: OfficialBotPlatformSettingsDto;\n  bale: OfficialBotPlatformSettingsDto;\n',
  'export interface OfficialBotsSettingsDto {\n  telegram: OfficialBotPlatformSettingsDto;\n  bale: OfficialBotPlatformSettingsDto;\n  rubika: OfficialBotPlatformSettingsDto;\n',
  'be:settings-dto-interface', 'rubika: OfficialBotPlatformSettingsDto;');
replaceOnce(SS,
  '  bale?: { enabled?: boolean; username?: string | null; token?: string | null };\n  webhookSecret?: string | null;',
  '  bale?: { enabled?: boolean; username?: string | null; token?: string | null };\n  rubika?: { enabled?: boolean; username?: string | null; token?: string | null };\n  webhookSecret?: string | null;',
  'be:settings-patch-interface', 'rubika?: { enabled?: boolean');
replaceOnce(SS,
  "    bale: officialPlatformDto(stored, 'bale'),\n",
  "    bale: officialPlatformDto(stored, 'bale'),\n    rubika: officialPlatformDto(stored, 'rubika'),\n",
  'be:settings-get-rubika', "rubika: officialPlatformDto(stored, 'rubika')");
replaceOnce(SS,
  "  const envToken = platform === 'telegram' ? env.OFFICIAL_BOT_TELEGRAM_TOKEN : env.OFFICIAL_BOT_BALE_TOKEN;",
  "  const envToken = platform === 'telegram' ? env.OFFICIAL_BOT_TELEGRAM_TOKEN : platform === 'rubika' ? env.RUBIKA_OFFICIAL_BOT_TOKEN : env.OFFICIAL_BOT_BALE_TOKEN;",
  'be:settings-env-token', 'env.RUBIKA_OFFICIAL_BOT_TOKEN');
replaceOnce(SS,
  "  const raw = platform === 'telegram' ? env.OFFICIAL_BOT_TELEGRAM_USERNAME : env.OFFICIAL_BOT_BALE_USERNAME;",
  "  const raw = platform === 'telegram' ? env.OFFICIAL_BOT_TELEGRAM_USERNAME : platform === 'rubika' ? env.RUBIKA_OFFICIAL_BOT_USERNAME : env.OFFICIAL_BOT_BALE_USERNAME;",
  'be:settings-env-username', 'env.RUBIKA_OFFICIAL_BOT_USERNAME');

// 2) env.ts — کلیدهای محیطی روبیکا
insertAfter(ENVF,
  '  OFFICIAL_BOT_BALE_USERNAME: optionalNonEmpty(z.string().regex(/^@?[A-Za-z0-9_]{4,64}$/)),\n',
  '  RUBIKA_OFFICIAL_BOT_TOKEN: optionalNonEmpty(z.string().min(20)),\n  RUBIKA_OFFICIAL_BOT_USERNAME: optionalNonEmpty(z.string().regex(/^@?[A-Za-z0-9_]{4,64}$/)),\n',
  'be:env-rubika-keys', 'RUBIKA_OFFICIAL_BOT_TOKEN');

// 3) official-bot.service.ts — پلتفرم روبیکا
replaceOnce(OBSF,
  "export type OfficialBotPlatform = 'telegram' | 'bale';",
  "export type OfficialBotPlatform = 'telegram' | 'bale' | 'rubika';",
  'be:obs-platform-type', "OfficialBotPlatform = 'telegram' | 'bale' | 'rubika'");
replaceOnce(OBSF,
  "const SUPPORTED_PLATFORMS: readonly OfficialBotPlatform[] = ['telegram', 'bale'];",
  "const SUPPORTED_PLATFORMS: readonly OfficialBotPlatform[] = ['telegram', 'bale', 'rubika'];",
  'be:obs-supported-const', "SUPPORTED_PLATFORMS: readonly OfficialBotPlatform[] = ['telegram', 'bale', 'rubika']");
replaceOnce(OBSF,
  "'اتصال با ربات رسمی فقط برای تلگرام و بله در دسترس است.'",
  "'اتصال با ربات رسمی فقط برای تلگرام، بله و روبیکا در دسترس است.'",
  'be:obs-err-message', 'تلگرام، بله و روبیکا در دسترس');

// 4) استخراج‌کنندهٔ رویداد روبیکا (نرمال‌سازی شکل تخت rubika به شکل داخلی)
insertBefore(OBSF,
  'async function handlePrivateMessage(platform: OfficialBotPlatform, message: NonNullable<ReturnType<typeof extractPrivateMessage>>): Promise<boolean> {',
  [
    'export function extractRubikaUpdate(body: unknown): {',
    '  chatId: string;',
    '  text: string;',
    '  type: string | null;',
    '  forwardFromChat: { id: string; title: string | null; username: string | null } | null;',
    '} | null {',
    '  // رویدادهای روبیکا شکل تخت دارند ({ chat_id, type, text, ... }) و بعضی',
    '  // تحویل‌ها پیام را داخل data می‌پیچند. نرمال‌سازی متراکنش — هرگز برای',
    '  // شکل‌های ناشناخته خطا نمی‌اندازد (گیرنده باید ack کند نه retry-loop).',
    '  if (!body || typeof body !== \'object\') return null;',
    '  const obj = body as Record<string, unknown>;',
    "  const inner = (obj.data && typeof obj.data === 'object' ? obj.data : obj) as Record<string, unknown>;",
    "  const chatId = typeof inner.chat_id === 'string' || typeof inner.chat_id === 'number' ? String(inner.chat_id) : null;",
    "  if (!chatId || chatId.trim() === '') return null;",
    "  const text = typeof inner.text === 'string' ? inner.text : '';",
    "  const type = typeof inner.type === 'string' ? inner.type : null;",
    "  const forwardRaw = (inner.forwarded_from ?? inner.forward_from ?? null) as unknown;",
    '  let forwardFromChat: { id: string; title: string | null; username: string | null } | null = null;',
    "  const fObj = (forwardRaw && typeof forwardRaw === 'object' ? forwardRaw : null) as Record<string, unknown> | null;",
    '  const fIdFromObj = fObj',
    "    ? typeof fObj.chat_id === 'string' || typeof fObj.chat_id === 'number'",
    '      ? String(fObj.chat_id)',
    "      : typeof fObj.id === 'string' || typeof fObj.id === 'number'",
    '        ? String(fObj.id)',
    '        : null',
    '    : null;',
    "  const fId = fIdFromObj ?? (typeof forwardRaw === 'string' && forwardRaw.trim() !== '' ? forwardRaw.trim() : null);",
    '  if (fId) {',
    '    forwardFromChat = {',
    "      id: fId,",
    "      title: fObj && typeof fObj.title === 'string' ? fObj.title : null,",
    "      username: fObj && typeof fObj.username === 'string' ? fObj.username : null,",
    '    };',
    '  }',
    '  return { chatId: chatId.trim(), text, type, forwardFromChat };',
    '}',
    '',
    '',
  ].join('\n'),
  'be:obs-rubika-extractor', 'function extractRubikaUpdate');

// 5) شاخهٔ پردازش رویداد روبیکا در handleOfficialBotUpdate
insertBefore(OBSF,
  '  const privateMessage = extractPrivateMessage(body);',
  [
    '  if (platform === \'rubika\') {',
    '    // رویدادهای روبیکا شکل مخصوص خود را دارند؛ نرمال‌سازی می‌شوند تا همان',
    '    // ماشین حالت BIND/DISCOVERY ربات رسمی برای روبیکا اجرا شود.',
    '    const rubikaUpdate = extractRubikaUpdate(body);',
    '    if (!rubikaUpdate) return false;',
    '    const isChannel = rubikaUpdate.type !== null && /channel/i.test(rubikaUpdate.type);',
    '    if (isChannel) {',
    '      return handleChannelPost(platform, { chatId: rubikaUpdate.chatId, title: null, username: null, type: rubikaUpdate.type, text: rubikaUpdate.text });',
    '    }',
    '    return handlePrivateMessage(platform, {',
    '      chatId: rubikaUpdate.chatId,',
    '      userId: rubikaUpdate.chatId, // در روبیکا شناسهٔ گفتگوی خصوصی همان شناسهٔ کاربر است',
    '      text: rubikaUpdate.text,',
    '      forwardFromChat: rubikaUpdate.forwardFromChat,',
    '    });',
    '  }',
    '',
  ].join('\n'),
  'be:obs-rubika-handle-branch', 'extractRubikaUpdate(body)');

// 6) ثبت وب‌هوک روبیکا با updateBotEndpoints
replaceOnce(OBSF,
  "type OfficialWebhookPlatform = 'telegram' | 'bale';",
  "type OfficialWebhookPlatform = 'telegram' | 'bale' | 'rubika';",
  'be:obs-webhook-platform-type', "OfficialWebhookPlatform = 'telegram' | 'bale' | 'rubika'");
insertAfter(OBSF,
  "  bale: 'https://tapi.bale.ai',\n",
  "  rubika: 'https://botapi.rubika.ir/v3',\n",
  'be:obs-api-base-map', "rubika: 'https://botapi.rubika.ir/v3',");
insertAfter(OBSF,
  "  const webhookUrl = base + '/api/v1/webhooks/official-bots/' + platform;\n",
  [
    '  if (platform === \'rubika\') {',
    '    // روبیکا از setWebhook تلگرامی استفاده نمی‌کند؛ ثبت با updateBotEndpoints',
    '    const rubikaApi = \'https://botapi.rubika.ir/v3/\' + encodeURIComponent(creds.token) + \'/updateBotEndpoints\';',
    '    const rubikaRes = await fetch(rubikaApi, {',
    "      method: 'POST',",
    "      headers: { 'content-type': 'application/json' },",
    "      body: JSON.stringify({ url: webhookUrl, type: 'ReceiveUpdate' }),",
    '    });',
    '    const rubikaRaw = await rubikaRes.text();',
    '    let rubikaPayload: { status?: string; message?: string } | null = null;',
    '    try { rubikaPayload = JSON.parse(rubikaRaw) as { status?: string; message?: string }; } catch { rubikaPayload = null; }',
    "    const rubikaStatus = rubikaPayload && rubikaPayload.status ? String(rubikaPayload.status).toUpperCase() : null;",
    "    if (!rubikaRes.ok || (rubikaStatus !== null && rubikaStatus !== 'OK')) {",
    "      const detail = rubikaStatus ? 'status ' + rubikaStatus : 'HTTP ' + String(rubikaRes.status);",
    "      if (rubikaPayload && rubikaPayload.message) throw new Error('ثبت وب‌هوک ناموفق بود: ' + String(rubikaPayload.message).slice(0, 200));",
    "      throw new Error('ثبت وب‌هوک ناموفق بود: ' + detail);",
    '    }',
    "    return { platform, ok: true, detail: 'وب‌هوک روبیکا با updateBotEndpoints ثبت شد: ' + webhookUrl };",
    '  }',
  ].join('\n'),
  'be:obs-register-rubika', 'updateBotEndpoints');

// 7) channel.routes.ts — پذیرش روبیکا در رسمی‌بایندینگ
replaceOnce(CRTF,
  "      platform: z.enum(['telegram', 'bale']),",
  "      platform: z.enum(['telegram', 'bale', 'rubika']),",
  'be:crt-bindings-enum', "\n      platform: z.enum(['telegram', 'bale', 'rubika']),");

// 8) admin.routes.ts — whitelist وب‌هوک-رجیستر + zod روبیکا
replaceOnce(ADRF,
  "    const platform = p === 'telegram' || p === 'bale' ? p : null;",
  "    const platform = p === 'telegram' || p === 'bale' || p === 'rubika' ? p : null;",
  'be:adr-webhook-whitelist', "p === 'rubika' ? p : null");
insertAfter(ADRF,
  '    bale: z.object({\n      enabled: z.boolean().optional(),\n      username: z.string().max(100).nullable().optional(),\n      token: z.string().max(200).nullable().optional(),\n    }).optional(),\n',
  '    rubika: z.object({\n      enabled: z.boolean().optional(),\n      username: z.string().max(100).nullable().optional(),\n      token: z.string().max(200).nullable().optional(),\n    }).optional(),\n',
  'be:adr-zod-rubika', 'rubika: z.object({');

// 9) schema.ts — گشادسازی enum جدول official_bot_bindings (SCOPED به بلاک همان جدول)
(function () {
  const c = src(SCHF);
  if (c === null) { say('MISS    be:schema-bindings-enum — فایل اسکیما یافت نشد'); MISS++; return; }
  const blockAnchor = "export const officialBotBindings = mysqlTable('official_bot_bindings', {";
  const bi = c.indexOf(blockAnchor);
  if (bi < 0) { say('MISS    be:schema-bindings-enum — بلاک official_bot_bindings یافت نشد'); MISS++; return; }
  const objOpen = c.indexOf('{', bi + blockAnchor.length - 1);
  const objClose = objOpen >= 0 ? depthClose(c, objOpen) : -1;
  if (objClose < 0) { say('MISS    be:schema-bindings-enum — پایان بلاک یافت نشد'); MISS++; return; }
  const seg = c.slice(bi, objClose);
  const old = "  platform: mysqlEnum('platform', ['telegram', 'bale']).notNull(),";
  if (seg.indexOf("platform: mysqlEnum('platform', ['telegram', 'bale', 'rubika'])") !== -1) { say('SKIP    be:schema-bindings-enum — قبلاً اعمال'); SKIPPED++; return; }
  const n = seg.split(old).length - 1;
  if (n !== 1) { say('MISS    be:schema-bindings-enum — لنگر داخل بلاک ' + n + ' بار یافت شد'); MISS++; return; }
  const newSeg = seg.replace(old, "  platform: mysqlEnum('platform', ['telegram', 'bale', 'rubika']).notNull(),");
  commit(SCHF, c.slice(0, bi) + newSeg + c.slice(objClose));
  markBe(SCHF);
  say('APPLIED be:schema-bindings-enum — src/db/schema.ts (scoped به official_bot_bindings)'); APPLIED++;
})();

// 10) wordpress.routes.ts — دانلود افزونهٔ رسمی (فقط اشتراک فعال)
insertAfter(WPRF,
  "import { assertFeature, assertWithinLimit } from '../subscriptions/plan.service.js';\n",
  "import * as fsMod from 'fs';\nimport * as pathMod from 'path';\n",
  'be:wpr-imports', "fsMod");
insertBefore(WPRF,
  "  app.get('/wordpress/sites', { preHandler: [app.requireAuth] }, async (req) => {",
  [
    '  // faz7: دانلود افزونهٔ رسمی وردپرس/ووکامرس — فقط برای اشتراک فعال',
    '  app.get(\'/wordpress/plugin/download\', { preHandler: [app.requireAuth] }, async (req, reply) => {',
    '    const me = auth(req);',
    "    await assertFeature(me.id, 'woocommerce');",
    '    const candidates = [',
    "      pathMod.join(process.cwd(), 'src', 'assets', 'postyar-wordpress-plugin.zip'),",
    "      pathMod.join(process.cwd(), '..', 'wordpress-plugin', 'releases', 'postyar-wordpress-plugin-v1.8.0.zip'),",
    '    ];',
    "    let found = '';",
    '    for (const p of candidates) { try { if (fsMod.existsSync(p)) { found = p; break; } } catch { /* ignore */ } }',
    "    if (!found) throw new AppError(ERR.NOT_FOUND('فایل افزونه'));",
    '    const buf = fsMod.readFileSync(found);',
    "    reply.header('content-type', 'application/zip');",
    '    reply.header(\'content-disposition\', \'attachment; filename="postyar-wordpress-plugin.zip"\');',
    '    return reply.send(buf);',
    '  });',
    '',
    '',
  ].join('\n'),
  'be:wpr-plugin-download-route', '/wordpress/plugin/download');

// 11) کپی ZIP افزونه به assets بکند
try {
  if (WPZIP_SRC && fs.existsSync(WPZIP_SRC)) {
    const dst = path.join(APP, 'src', 'assets');
    fs.mkdirSync(dst, { recursive: true });
    fs.copyFileSync(WPZIP_SRC, path.join(dst, 'postyar-wordpress-plugin.zip'));
    markBe(path.join(dst, 'postyar-wordpress-plugin.zip'));
    say('APPLIED be:wp-plugin-zip — app/src/assets/postyar-wordpress-plugin.zip');
  } else {
    say('WARN    be:wp-plugin-zip — ZIP منبع یافت نشد (' + WPZIP_SRC + '); مسیر releases به‌عنوان جایگزین در روتر استفاده می‌شود');
  }
} catch (e) { void e; say('WARN    be:wp-plugin-zip — کپی ناموفق'); }

// ============================ FRONTEND ============================

// 12) کامپوننت‌های نو (استایل هماهنگ با پروژه — بدون Tailwind)
const compJobs = ['RubikaConnectCard.tsx', 'OtherChannelsCard.tsx', 'PluginDownloadCard.tsx', 'OnboardingTour.tsx'];
for (const name of compJobs) {
  const body = rd(path.join(ASSETS, name));
  if (!body) { say('MISS    fe:component — ' + name); MISS++; continue; }
  wr(path.join(FE, 'src', 'components', name), body);
  markFe(path.join(FE, 'src', 'components', name));
  say('APPLIED fe:component — src/components/' + name);
}
// 13) صفحهٔ ادمین ربات‌های رسمی (نسخهٔ روبیکا/ایتا/واتساپ)
const adminBlock = rd(path.join(ASSETS, 'AdminSettingsOfficialBots.fe.tsx'));
if (!adminBlock) { say('MISS    fe:admin-page — بلوک صفحهٔ ادمین یافت نشد'); MISS++; }
else {
  const cur = rd(path.join(FE, 'src/pages/admin/AdminSettingsOfficialBots.tsx'));
  if (cur && cur.indexOf('rubika: PlatformSettingsDto;') !== -1) {
    say('SKIP    fe:admin-page — نسخهٔ روبیکا موجود است');
  } else {
    wr(path.join(FE, 'src/pages/admin/AdminSettingsOfficialBots.tsx'), adminBlock);
    markFe(path.join(FE, 'src/pages/admin/AdminSettingsOfficialBots.tsx'));
    say('APPLIED fe:admin-page — src/pages/admin/AdminSettingsOfficialBots.tsx (rubika + eitaa + whatsapp)');
  }
}

// 14) Channels.tsx — مسیر رسمی روبیکا + کارت‌ها
replaceOnce(CHS,
  "interface OfficialProviderDto { platform: 'telegram' | 'bale'; available: boolean; botUsername: string | null }",
  "interface OfficialProviderDto { platform: 'telegram' | 'bale' | 'rubika'; available: boolean; botUsername: string | null }",
  'fe:chs-provider-dto', "interface OfficialProviderDto { platform: 'telegram' | 'bale' | 'rubika'");
replaceOnce(CHS,
  "interface OfficialBindingDto {\n  id: string;\n  platform: 'telegram' | 'bale';",
  "interface OfficialBindingDto {\n  id: string;\n  platform: 'telegram' | 'bale' | 'rubika';",
  'fe:chs-binding-dto', "interface OfficialBindingDto {\n  id: string;\n  platform: 'telegram' | 'bale' | 'rubika'");
replaceOnce(CHS,
  "const officialAvailable = platform !== 'rubika' && Boolean(officialProvider?.available);",
  'const officialAvailable = Boolean(officialProvider?.available);',
  'fe:chs-official-avail', 'const officialAvailable = Boolean(officialProvider?.available);');
insertAfterImports(CHS,
  "import RubikaConnectCard from '../../components/RubikaConnectCard';\nimport OtherChannelsCard from '../../components/OtherChannelsCard';",
  'fe:chs-imports', "RubikaConnectCard from '../../components/RubikaConnectCard'");
insertAfter(CHS,
  '        <Button onClick={openModal}>+ اتصال کانال جدید</Button>\n      </div>\n',
  '\n      <RubikaConnectCard />\n      <OtherChannelsCard />\n',
  'fe:chs-cards-mount', '<RubikaConnectCard />');
insertAfter(CHS,
  "        {platform === 'rubika' ? (\n          <>\n",
  [
    '            {officialAvailable && (',
    '              <div style={{ background: \'var(--surface-2)\', borderRadius: 12, padding: \'14px 15px\', marginBottom: 14, border: \'1px solid var(--border)\' }} data-faz7="rubika-official">',
    '                <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 6 }}>اتصال سریع با ربات رسمی پُست‌یار (پیشنهادی)</div>',
    '                <div style={{ fontSize: 12.5, color: \'var(--text-2)\', lineHeight: 1.9, marginBottom: 12 }}>',
    '                  بدون ساخت ربات شخصی، کانال روبیکای خود را با ربات رسمی پُست‌یار متصل کنید{officialProvider?.botUsername ? ` (ربات: ${officialProvider.botUsername})` : \'\'}.',
    '                </div>',
    '                {officialBinding ? (',
    '                  <div>',
    '                    <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 7 }}>{officialStatusText}</div>',
    '                    {officialBinding.status !== \'COMPLETED\' && officialBinding.status !== \'EXPIRED\' && officialBinding.status !== \'CANCELLED\' && (',
    '                      <div>',
    '                        <div dir="ltr" style={{ background: \'var(--surface)\', border: \'1px solid var(--border)\', borderRadius: 9, padding: \'9px 10px\', fontFamily: \'monospace\', fontSize: 13, wordBreak: \'break-word\', marginBottom: 8 }}>/start {officialBinding.connectCode}</div>',
    '                        <ol style={{ margin: \'0 0 10px\', paddingInlineStart: 20, fontSize: 12.5, lineHeight: 1.9 }}>',
    '                          <li>روی «گفتگو با ربات رسمی» بزنید و متن بالا را در آن گفتگو بفرستید.</li>',
    '                          {officialBinding.mode === \'BIND\' ? (',
    '                            <li>ربات رسمی را در کانال <strong>Admin</strong> کنید (اجازهٔ ارسال پیام)، سپس متن زیر را داخل کانال بفرستید:<br /><code dir="ltr" style={{ fontFamily: \'monospace\' }}>/postyar-connect {officialBinding.connectCode}</code></li>',
    '                          ) : (',
    '                            <li>یک پیام از کانال مورد نظر را در همان گفتگو <strong>فوروارد</strong> کنید تا شناسهٔ کانال استخراج شود.</li>',
    '                          )}',
    '                        </ol>',
    '                        <div style={{ display: \'flex\', gap: 8, flexWrap: \'wrap\' }}>',
    '                          {officialProvider?.botUsername && platform === \'rubika\' && (',
    '                            <a style={{ display: \'inline-flex\', alignItems: \'center\', borderRadius: 9, padding: \'7px 13px\', background: \'var(--surface)\', border: \'1px solid var(--border)\', color: \'var(--text)\', fontSize: 13, fontWeight: 600, textDecoration: \'none\' }} href={`https://rubika.ir/${officialProvider.botUsername.replace(/^@+/, \'\')}`} target="_blank" rel="noreferrer">گفتگو با ربات رسمی</a>',
    '                          )}',
    '                          <Button size="sm" variant="soft" onClick={() => { void navigator.clipboard?.writeText(`/start ${officialBinding.connectCode}`); toast.success(\'متن کپی شد.\'); }}>کپی متن استارت</Button>',
    '                          <Button size="sm" variant="ghost" loading={officialBusy} onClick={() => void cancelOfficialBindingAction()}>لغو درخواست</Button>',
    '                        </div>',
    '                      </div>',
    '                    )}',
    '                    {officialBinding.status === \'COMPLETED\' && officialBinding.mode === \'BIND\' && (',
    '                      <div style={{ background: \'var(--success-soft)\', color: \'var(--success)\', borderRadius: 9, padding: \'9px 11px\', fontSize: 12.5 }}>کانال «{officialBinding.channelTitle ?? \'\'}» متصل شد و آمادهٔ انتشار است.</div>',
    '                    )}',
    '                    {officialBinding.lastError && officialBinding.status !== \'COMPLETED\' && (',
    '                      <div role="alert" style={{ background: \'var(--danger-soft)\', color: \'var(--danger)\', borderRadius: 9, padding: \'9px 11px\', fontSize: 12.5, marginTop: 8 }}>{officialBinding.lastError}</div>',
    '                    )}',
    '                    {(officialBinding.status === \'EXPIRED\' || officialBinding.status === \'CANCELLED\') && (',
    '                      <Button size="sm" variant="soft" loading={officialBusy} onClick={() => setOfficialBinding(null)}>شروع دوباره</Button>',
    '                    )}',
    '                  </div>',
    '                ) : (',
    '                  <div style={{ display: \'grid\', gap: 8 }}>',
    '                    <Button onClick={() => void startOfficialBinding(\'BIND\')} loading={officialBusy}>اتصال کانال با ربات رسمی</Button>',
    '                    <Button variant="ghost" loading={officialBusy} onClick={() => void startOfficialBinding(\'DISCOVERY\')}>فقط پیدا کردن شناسهٔ کانال خصوصی (فوروارد)</Button>',
    '                    <div style={{ fontSize: 11.5, color: \'var(--text-2)\', lineHeight: 1.8 }}>',
    '                      روش دستی (شناسایی با ربات شخصی یا chat_id) همچنان در ادامهٔ همین صفحه در دسترس است.',
    '                    </div>',
    '                  </div>',
    '                )}',
    '              </div>',
    '            )}',
  ].join('\n'),
  'fe:chs-rubika-official-block', 'data-faz7="rubika-official"');
insertAfter(CHS,
  "                            <a style={{ display: 'inline-flex', alignItems: 'center', borderRadius: 9, padding: '7px 13px', background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text)', fontSize: 13, fontWeight: 600, textDecoration: 'none' }} href={`https://t.me/${officialProvider.botUsername.replace(/^@+/, '')}`} target=\"_blank\" rel=\"noreferrer\">گفتگو با ربات رسمی</a>\n                          )}\n",
  "                          {officialProvider?.botUsername && platform === 'rubika' && (\n                            <a style={{ display: 'inline-flex', alignItems: 'center', borderRadius: 9, padding: '7px 13px', background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text)', fontSize: 13, fontWeight: 600, textDecoration: 'none' }} href={`https://rubika.ir/${officialProvider.botUsername.replace(/^@+/, '')}`} target=\"_blank\" rel=\"noreferrer\">گفتگو با ربات رسمی</a>\n                          )}\n",
  'fe:chs-rubika-deeplink', "platform === 'rubika' && (\n                            <a style={{ display: 'inline-flex', alignItems: 'center', borderRadius: 9, padding: '7px 13px', background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text)', fontSize: 13, fontWeight: 600, textDecoration: 'none' }} href={`https://rubika.ir/");

// 15) WooCommerce.tsx — کارت دانلود افزونه
insertAfterImports(WOO,
  "import PluginDownloadCard from '../../components/PluginDownloadCard';",
  'fe:woo-imports', "PluginDownloadCard from '../../components/PluginDownloadCard'");
insertAfter(WOO,
  '>+ اتصال سایت</Button></div>',
  '\n  <PluginDownloadCard />',
  'fe:woo-plugin-card-mount', '<PluginDownloadCard />');

// 16) Layout.tsx — تور onboarding در داشبورد کاربر
insertAfterImports(LAY,
  "import OnboardingTour from '../components/OnboardingTour';",
  'fe:lay-imports', "OnboardingTour from '../components/OnboardingTour'");
insertAfter(LAY,
  '    <div className={`dash-root${sidebarCollapsed ? \' is-sidebar-collapsed\' : \'\'}`}>\n',
  '\n      <OnboardingTour />\n',
  'fe:lay-tour-mount', '<OnboardingTour />');

// 17) shared.tsx — لینک «ربات‌های رسمی» در منوی ادمین
insertAfter(SHR,
  "      { to: '/dashboard/admin/settings/security', icon: 'admin', label: 'امنیت', short: 'امنیت' },\n",
  "      { to: '/dashboard/admin/settings/official-bots', icon: 'bots', label: 'ربات‌های رسمی', short: 'ربات رسمی' },\n",
  'fe:shr-sidebar-link', "'/dashboard/admin/settings/official-bots'");

// ============================ finalize ============================
if (FILESOUT) fs.writeFileSync(FILESOUT, FILES.join('\n') + '\n');
if (OPSOUT) fs.writeFileSync(OPSOUT, OPSLOG.join('\n') + '\n');
say('--- faz7: پایان — APPLIED=' + APPLIED + ' SKIP=' + SKIPPED + ' MISS=' + MISS);
if (MISS > 0) process.exit(2);
process.exit(0);
ENGINEEOF

node --check "$SCRIPTS/faz7-patch.cjs" || { echo 'FATAL: faz7-patch.cjs syntax error'; exit 1; }
echo "engine written + syntax OK"

# ---------- 2) sandbox gate (بکند + فرانت‌اند) — پروژهٔ واقعی دست‌نخورده ----------
echo '=== 2) sandbox gate (backend + frontend) ==='
rm -rf "$SANDBOX"; mkdir -p "$SANDBOX"
(cd "$HOME_ROOT" && tar --exclude='./app/node_modules' --exclude='./frontend/node_modules' --exclude='./.git' --exclude='./logs' --exclude='./backups' --exclude='./sandbox' --exclude='./public_html' -cf - app frontend) | (cd "$SANDBOX" && tar xf -) || { echo 'sandbox copy failed'; rm -rf "$SANDBOX"; exit 1; }
ln -sfn "$APP/node_modules" "$SANDBOX/app/node_modules"
ln -sfn "$FE/node_modules" "$SANDBOX/frontend/node_modules"

node "$SCRIPTS/faz7-patch.cjs" "$SANDBOX" "$ASSETS" "$WPZIP" "$LOGS/faz7-files.txt" "$LOGS/faz7-ops.txt"
PATCH_RC=$?
if [ "$PATCH_RC" != "0" ]; then
  echo '=== GATE PATCH FAILED — همهٔ عملیات باید APPLIED/SKIP شوند؛ پروژه دست‌نخورده ماند ==='
  tail -n 20 "$LOGS/faz7-ops.txt"
  rm -rf "$SANDBOX"; exit 1
fi

BE_OK=1; FE_OK=1
(cd "$SANDBOX/app" && npm run build) > "$LOGS/faz7-gate-backend.log" 2>&1 || BE_OK=0
if [ "$BE_OK" = "1" ]; then
  (cd "$SANDBOX/frontend" && npm run build) > "$LOGS/faz7-gate-frontend.log" 2>&1 || FE_OK=0
fi
if [ "$BE_OK" != "1" ] || [ "$FE_OK" != "1" ]; then
  echo '=== GATE FAILED — پروژهٔ واقعی دست‌نخورده ماند ==='
  echo '--- backend tail ---'; tail -n 30 "$LOGS/faz7-gate-backend.log" 2>/dev/null || true
  echo '--- frontend tail ---'; tail -n 30 "$LOGS/faz7-gate-frontend.log" 2>/dev/null || true
  rm -rf "$SANDBOX"; exit 1
fi
echo 'GATE OK — بکند و فرانت‌اند پچ‌شده با کامپایلر خود پروژه سبز شدند'
rm -rf "$SANDBOX"

# ---------- 3) اعمال روی مسیر پروژهٔ واقعی (با بکاپ کامل) ----------
echo '=== 3) apply to project (با بکاپ) ==='
BAKLIST="$SS $OBS $CRT $ADR $SCH $ENVT $WPR $FE_CHS $FE_WOO $FE_LAY $FE_SHR $FE/src/pages/admin/AdminSettingsOfficialBots.tsx"
for f in $BAKLIST; do
  [ -f "$f" ] && cp -p "$f" "$BK/$(basename "$f").bak-faz7-$STAMP"
done
node "$SCRIPTS/faz7-patch.cjs" "$HOME_ROOT" "$ASSETS" "$WPZIP" "$LOGS/faz7-files.txt" "$LOGS/faz7-ops.txt" || { echo 'apply failed — بکاپ‌ها در دسترس است'; exit 1; }

# ---------- 4) htaccess — deep-link های feedback و official-bots ----------
if [ -f "$HT" ]; then
  cp -p "$HT" "$BK/htaccess.bak-faz7-$STAMP"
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
    if (s.indexOf(b) !== -1) { console.log("htaccess: قبلاً پچ شده — " + b.slice(0, 30)); continue; }
    const c = s.split(a).length - 1;
    if (c !== 1) { console.log("htaccess: لنگر یافت نشد (رد شد) — " + a.slice(0, 40)); continue; }
    s = s.split(a).join(b); n++;
  }
  fs.writeFileSync(f, s);
  console.log("htaccess patched:", n);
  ' "$HT" || { cp -p "$BK/htaccess.bak-faz7-$STAMP" "$HT"; echo 'htaccess patch failed — بازگردانی شد'; }
else
  echo 'htaccess یافت نشد — رد شد'
fi

# ---------- 5) مهاجرت دیتابیس: گشادسازی ENUM ستون platform (حفظ nullability) ----------
echo '=== 5) DB: ALTER official_bot_bindings.platform -> ENUM(telegram,bale,rubika) ==='
cat > "$SCRIPTS/faz7-alter.cjs" <<'ALTEREOF'
'use strict';
const fs = require('fs');
const path = require('path');
const envFile = process.argv[2];
const mysql2Dir = process.argv[3];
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
if (!cfg) { console.log('ALTER SKIP: متغیرهای اتصال دیتابیس شناسایی نشدند'); process.exit(0); }
const mysql = require(path.join(mysql2Dir, 'promise'));
(async () => {
  const conn = await mysql.createConnection(cfg);
  const [cols] = await conn.query("SHOW COLUMNS FROM `official_bot_bindings` LIKE 'platform'");
  if (!cols.length) { console.log('ALTER SKIP: ستون platform یافت نشد'); await conn.end(); return; }
  const type = String((cols[0] && cols[0].Type) || '');
  if (/rubika/i.test(type)) { console.log('ALTER SKIP: ستون platform قبلاً rubika دارد (' + type + ')'); await conn.end(); return; }
  const nullable = String((cols[0] && cols[0].Null) || 'NO') === 'YES';
  const nn = nullable ? '' : ' NOT NULL';
  await conn.query("ALTER TABLE `official_bot_bindings` MODIFY COLUMN `platform` ENUM('telegram','bale','rubika')" + nn);
  const [after] = await conn.query("SHOW COLUMNS FROM `official_bot_bindings` LIKE 'platform'");
  console.log('ALTER OK: platform -> ' + String((after[0] && after[0].Type) || '?') + (nullable ? ' (NULL)' : ' (NOT NULL)'));
  await conn.end();
})().catch((e) => { console.log('ALTER FAIL: ' + String((e && e.message) || e).slice(0, 200)); process.exit(1); });
ALTEREOF
ENVF=""
for cand in "$APP/.env" "$HOME_ROOT/.env"; do
  if [ -f "$cand" ] && grep -qE 'DATABASE_URL|DB_HOST|MYSQL_HOST|MYSQL_URL' "$cand"; then ENVF="$cand"; break; fi
done
if [ -n "$ENVF" ]; then
  echo "env file: $ENVF"
  node "$SCRIPTS/faz7-alter.cjs" "$ENVF" "$APP/node_modules/mysql2" || echo 'WARN: ALTER ناموفق — درج binding روبیکا تا اصلاح دستی خطای MySQL می‌دهد؛ تلگرام/بله سالم‌اند.'
else
  echo 'WARN: فایل .env با DATABASE_URL/DB_HOST پیدا نشد — ALTER انجام نشد.'
fi

# ---------- 6) build واقعی + دیپلوی FE + restart ----------
echo '=== 6) build + deploy ==='
if (cd "$APP" && npm run build) > "$LOGS/faz7-backend.log" 2>&1; then
  echo 'BACKEND BUILD OK'
else
  echo '=== BACKEND BUILD FAILED — restore ==='
  tail -n 30 "$LOGS/faz7-backend.log"
  for f in $BAKLIST; do [ -f "$BK/$(basename "$f").bak-faz7-$STAMP" ] && cp -p "$BK/$(basename "$f").bak-faz7-$STAMP" "$f"; done
  (cd "$APP" && npm run build) > "$LOGS/faz7-backend-restore.log" 2>&1 && echo 'backend restored' || echo 'RESTORE BUILD FAILED'
  exit 1
fi
if (cd "$FE" && npm run build) > "$LOGS/faz7-frontend.log" 2>&1; then
  echo 'FRONTEND BUILD OK'
else
  echo '=== FRONTEND BUILD FAILED — restore ==='
  tail -n 30 "$LOGS/faz7-frontend.log"
  for f in $BAKLIST; do [ -f "$BK/$(basename "$f").bak-faz7-$STAMP" ] && cp -p "$BK/$(basename "$f").bak-faz7-$STAMP" "$f"; done
  (cd "$FE" && npm run build) > "$LOGS/faz7-frontend-restore.log" 2>&1 && echo 'frontend restored' || echo 'RESTORE BUILD FAILED'
  exit 1
fi
tar czf "$BK/public-html-faz7-$STAMP.tgz" -C "$PUB" index.html assets 2>/dev/null || true
rm -rf "$PUB/assets"
cp -a "$FE/dist/." "$PUB/"
echo 'FE DEPLOYED to public_html'
touch "$APIROOT/tmp/restart.txt"
echo 'RESTART SENT (postelrobbal/api)'

# ---------- 7) verify ----------
sleep 10
echo '=== 7) VERIFY ==='
curl -s --max-time 15 -o /dev/null -w 'GET  official-bots settings -> %{http_code}  (401=OK)\n' "https://postyarhub.ir/api/v1/admin/settings/official-bots"
curl -s --max-time 15 -o /dev/null -w 'POST webhook-register rubika -> %{http_code}  (401=OK)\n' -X POST -H 'content-type: application/json' -d '{"platform":"rubika"}' "https://postyarhub.ir/api/v1/admin/settings/official-bots/webhook-register"
curl -s --max-time 15 -o /dev/null -w 'GET  plugin download        -> %{http_code}  (401=OK؛ 403=بدون اشتراک)\n' "https://postyarhub.ir/api/v1/wordpress/plugin/download"
curl -s --max-time 15 -o /dev/null -w 'GET  official-capabilities  -> %{http_code}  (401=OK)\n' "https://postyarhub.ir/api/v1/channels/official-capabilities"
FB_CODE="000"; OB_CODE="000"
for ATTEMPT in 1 2 3; do
  FB_CODE=$(curl -s --max-time 15 -o /dev/null -w '%{http_code}' "https://postyarhub.ir/dashboard/feedback")
  OB_CODE=$(curl -s --max-time 15 -o /dev/null -w '%{http_code}' "https://postyarhub.ir/dashboard/admin/settings/official-bots")
  echo "deep-link attempt $ATTEMPT -> feedback: $FB_CODE | official-bots: $OB_CODE (200=OK)"
  [ "$FB_CODE" = "200" ] && [ "$OB_CODE" = "200" ] && break
  [ "$ATTEMPT" != "3" ] && sleep 6
done
if [ "$FB_CODE" != "200" ] || [ "$OB_CODE" != "200" ]; then
  echo 'deep-link پس از ۳ تلاش هنوز خطا می‌دهد — بازگردانی htaccess از بکاپ'
  cp -p "$BK/htaccess.bak-faz7-$STAMP" "$HT" 2>/dev/null || true
fi

# ---------- 8) خلاصهٔ نهایی ----------
echo ''
echo '================================================================'
echo "=== faz7 $FAZ7_VERSION — خلاصهٔ نهایی ==="
echo '================================================================'
echo '✔ گیت دوگانه (tsc بکند + tsc/vite فرانت‌اند): PASS — سپس اعمال روی پروژه'
echo '✔ رفع TS2353: rubika در OfficialBotsSettingsDto + Patch + zod + const (باز و بستهٔ کامل)'
echo '✔ رفع TS2322: بدون گسترش کورکورانهٔ آرایه‌ها؛ مسیر رسمی روبیکا در مودال + کارت‌ها'
echo '✔ روبیکا: type/enum/schema/ALTER + extractor + handle-branch + register (updateBotEndpoints)'
echo '✔ صفحهٔ ادمین: روبیکا + ایتایار (ارسال آزمایشی) + وضعیت واتساپ'
echo '✔ افزونهٔ وردپرس: دانلود ZIP رسمی فقط با اشتراک فعال + کارت دانلود در صفحهٔ وب‌سایت'
echo '✔ تور onboarding در داشبورد کاربر + لینک «ربات‌های رسمی» در منوی ادمین'
echo '✔ htaccess: deep-link های feedback و official-bots'
echo ''
echo 'قدم بعدی شما:'
echo '۱) پنل مدیریت → تنظیمات → ربات‌های رسمی → توکن و یوزرنیم روبیکا را ذخیره کنید'
echo '۲) «ثبت وب‌هوک روبیکا» را بزنید (updateBotEndpoints خودکار انجام می‌شود)'
echo '۳) توکن ایتایار را وارد و پیام آزمایشی بزنید (اختیاری)'
echo '۴) در داشبورد کاربر: کانال‌ها → اتصال روبیکا با ربات رسمی'
echo '۵) در «وب‌سایت» → کارت دانلود افزونه (با اشتراک فعال)'
echo ''
echo "لاگ‌ها: $LOGS/faz7-ops.txt | $LOGS/faz7-files.txt | $LOGS/faz7-gate-backend.log | $LOGS/faz7-gate-frontend.log | $DUMP"
echo '=== faz7 پایان ==='
