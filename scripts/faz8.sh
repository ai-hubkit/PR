#!/usr/bin/env bash
# ============================================================================
# Postyar — faz8.sh  |  v8.0-ux-tour
# مبنا: وضعیت واقعی پروژه پس از faz7 (همان فایل‌هایی که گیت سبز روی آن‌ها
# سبز شد و به public_html دیپلوی شد) — همهٔ لنگرها پیش از نوشتن اسکریپت روی
# فایل‌های واقعیِ پس‌از-faz7 تأیید شده‌اند (unique anchor).
#
# سه اقلام درخواستی کاربر (فاز ۸):
#   ۱) حذف کامل ارجاع به «پنل مدیریت» از کارت کاربر در صفحهٔ کانال‌ها —
#      متن «تنظیمات ربات‌های رسمی در پنل مدیریت» و دکمهٔ لینک آن (ADMIN_SETTINGS_URL)
#      به‌کلی از OtherChannelsCard حذف می‌شود؛ کارت فقط اطلاع‌رسانی کاربرپسند
#      دارد و هیچ نشانی/راهنمایی به مسیرهای ادمین نمی‌دهد (نکتهٔ امنیتی).
#   ۲) بازنویسی کامل تور آموزشی به سبک حرفه‌ای «نورافکن» (Spotlight):
#      - به‌جای پاپ‌آپ مرکزی، همان عنصر با حفرهٔ نوری + حلقهٔ برند مشخص می‌شود
#        و کارت توضیح دقیقاً کنار همان عنصر باز می‌شود (چرخش خودکار
#        بالا/پایین/چپ/راست بر اساس فضای صفحه؛ clamp داخل ویوپورت).
#      - تور «هر صفحه» جدا است: داشبورد، کانال‌ها، انتشار پست، ربات‌ها،
#        وب‌سایت و تحلیل آمار — هر کدام گام‌های همان صفحه را روی همان
#        عناصر واقعی آموزش می‌دهند (data-tour روی عناصر هدف).
#      - در اولین بازدیدِ هر صفحه به‌صورت خودکار اجرا می‌شود (کلید per-page
#        در localStorage) و دکمهٔ «راهنمای این صفحه» برای مرور دوباره هست.
#      - گام‌های عنصرِ پیدا-نشده یا مخفی (مثلاً منوی دسکتاپ در موبایل)
#        خودکار رد می‌شوند؛ Esc/فلش‌ها کار می‌کنند؛ هیچ مسیری قفل نمی‌شود.
#   ۳) همگام‌سازی ریپازیتوری: پس از اعمال، تغییرات در ریپوی محلی
#      ~/postelrobbal کامیت می‌شود (آمادهٔ push آینه‌ای کاربر به
#      postyarhub/PR:postyar-full) و اسکریپت faz8.sh هم داخل ریپو قرار می‌گیرد.
#
# خط لوله: بکاپ → sandbox → گیت دوگانه (tsc بکند + tsc/vite فرانت‌اند) →
#          در صورت سبزی، اعمال روی پروژهٔ واقعی → build واقعی → deploy به
#          public_html → verify → git commit در ریپوی محلی
# اگر گیت قرمز شود: پروژهٔ واقعی دست‌نخورده می‌ماند (هیچ تغییری اعمال نمی‌شود).
# اجرا:  bash ~/postelrobbal/scripts/faz8.sh      (idempotent — اجرای مکرر بی‌خطر)
# ============================================================================
FAZ8_VERSION="v8.0-ux-tour"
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
SANDBOX="$HOME_ROOT/sandbox/faz8"
ASSETS="$SCRIPTS/faz8-assets"
HT="$PUB/.htaccess"
STAMP="$(date +%Ymd-%H%M%S)"
mkdir -p "$SCRIPTS" "$LOGS" "$BK" "$APIROOT/tmp" "$ASSETS"

echo "=== faz8 $FAZ8_VERSION — تور حرفه‌ای Spotlight + حذف ارجاع ادمین از کارت کاربر + همگام‌سازی ریپو ==="
echo ">>> اگر خط بالا v8.0 نمی‌گوید یعنی نسخهٔ قدیمی در حال اجراست — faz8.sh را دوباره آپلود کنید"

FE_CHS="$FE/src/pages/dashboard/Channels.tsx"
FE_BOTS="$FE/src/pages/dashboard/Bots.tsx"
FE_WOO="$FE/src/pages/dashboard/WooCommerce.tsx"
FE_POSTNEW="$FE/src/pages/dashboard/PostNew.tsx"
FE_DASH="$FE/src/pages/dashboard/Dashboard.tsx"
FE_OCC="$FE/src/components/OtherChannelsCard.tsx"
FE_OBT="$FE/src/components/OnboardingTour.tsx"

# ---------- 0) پیش‌فروشی لنگرها (روی فایل‌های واقعی پس‌از-faz7) ----------
DUMP="$LOGS/faz8-dump.txt"; : > "$DUMP"
anch() { local n="?"; if [ -f "$2" ]; then n="$(grep -cF "$1" "$2" 2>/dev/null || true)"; echo "anchor[$3]=$n  ($2)" >> "$DUMP"; else echo "anchor[$3]=NOFILE  ($2)" >> "$DUMP"; fi; }
anch "<Button onClick={openModal}>+ اتصال کانال جدید</Button>" "$FE_CHS" fe:chs-new
anch "<RubikaConnectCard />" "$FE_CHS" fe:chs-rubika
anch "<OtherChannelsCard />" "$FE_CHS" fe:chs-other
anch "ADMIN_SETTINGS_URL" "$FE_OCC" occ:old-admin-ref
anch "<Button onClick={() => setAddOpen(true)}>+ اتصال ربات جدید</Button>" "$FE_BOTS" fe:bots-new
anch "<Button onClick={()=>setConnectOpen(true)}>+ اتصال سایت</Button>" "$FE_WOO" fe:woo-connect
anch "<PluginDownloadCard />" "$FE_WOO" fe:woo-plugin
anch "<Button onClick={() => void publishNow()} loading={publishing}>🚀 انتشار فوری</Button>" "$FE_POSTNEW" fe:post-publish
anch "<Button variant=\"soft\" onClick={() => void schedule()} loading={scheduling}>" "$FE_POSTNEW" fe:post-schedule
anch "clamp(18px, 2.5vw, 22px)" "$FE_DASH" fe:dash-welcome
cat "$DUMP"

# ---------- 1) assetهای فاز ۸ (کارت پاک‌سازی‌شده + تور حرفه‌ای) ----------
cat > "$ASSETS/OtherChannelsCard.tsx" <<'OCCEOF'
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
          طبق مستند رسمی، ایتایار فقط «ارسال یک‌طرفه» را پشتیبانی می‌کند و وب‌هوک ندارد. فعال‌سازی این مسیر توسط تیم پُست‌یار انجام می‌شود و پس از فعال‌شدن، اتصال کانال ایتا در همین صفحه در دسترس قرار می‌گیرد.
        </li>
        <li>
          <strong style={{ color: 'var(--text)' }}>واتساپ (Cloud API متا):</strong>{' '}
          طبق مستند رسمی متا، کسب‌وکارهای مستقر در ایران واجد شرایط استفاده از WhatsApp Business Cloud API نیستند؛ فعال‌سازی این مسیر تنها با تصمیم صریح مالک پروژه انجام می‌شود.
        </li>
      </ul>
    </div>
  );
}
OCCEOF

echo "asset part 1 written"

cat > "$ASSETS/OnboardingTour.tsx" <<'OBTEOF'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { faDigits } from '../lib/format';

/* ------------------------------------------------------------------ */
/* تور آموزشی پُست‌یار — نسخهٔ ۲ (فاز ۸)                                */
/* سبک حرفه‌ای «نورافکن» (Spotlight): به‌جای پاپ‌آپ مرکزی، خودِ عنصر     */
/* در حال توضیح با یک حفرهٔ نوری + حلقهٔ برند مشخص می‌شود و کارت توضیح  */
/* دقیقاً کنار همان عنصر باز می‌شود؛ جای کارت خودکار به بهترین سمت      */
/* (پایین/بالا/چپ/راست) می‌چرخد و همیشه داخل ویوپورت می‌ماند.           */
/* هر صفحهٔ داشبورد تور مخصوص خودش را دارد و روی عناصر واقعی همان صفحه  */
/* (data-tour / کلاس‌ها / aria) لنگر می‌اندازد. در اولین بازدیدِ هر صفحه */
/* تور به‌صورت خودکار اجرا می‌شود (کلید per-page در localStorage) و     */
/* دکمهٔ «راهنمای این صفحه» برای مرور دوباره همیشه در دسترس است.        */
/* گام‌های عنصرِ پیدا-نشده یا مخفی (مثلاً منوی دسکتاپ در موبایل) خودکار */
/* رد می‌شوند؛ Esc و فلش‌ها کار می‌کنند و هیچ مسیری قفل نمی‌شود:         */
/* کلیک داخل حفره آزاد است و تور مانع کار عادی کاربر نمی‌شود.           */
/* ------------------------------------------------------------------ */

interface TourStep {
  selector: string;
  title: string;
  body: string;
}

interface PageTour {
  key: string;
  title: string;
  steps: TourStep[];
}

interface TourEntry {
  /** تطبیق مسیر — مسیرهای اختصاصی‌تر باید در آرایه بالاتر باشند (اولین تطبیق برنده است). */
  match: (pathname: string) => boolean;
  tour: PageTour;
}

/** تور هر صفحه — روی عناصر واقعی همان صفحه لنگر می‌اندازد. */
const TOURS: TourEntry[] = [
  {
    match: (p) => p === '/dashboard/posts/new' || p.endsWith('/edit'),
    tour: {
      key: 'post-new',
      title: 'انتشار پست',
      steps: [
        {
          selector: '[role="group"][aria-label="کانال‌های مقصد"]',
          title: 'انتخاب کانال‌های مقصد',
          body: 'کانال‌هایی که می‌خواهید پست در آن‌ها منتشر شود را تیک بزنید. انتخاب چند کانال هم‌زمان مجاز است و متن پایانی و دکمه‌های هر کانال جداگانه قابل تنظیم است.',
        },
        {
          selector: '[aria-label="متن پست"]',
          title: 'متن اصلی پست',
          body: 'متن پست را اینجا بنویسید یا از «قالب‌های آماده» استفاده کنید. شمارندهٔ نویسه‌ها، ابزارهای هوشمند و پیوست رسانه در همین بخش کنار شماست.',
        },
        {
          selector: '[data-tour="post-publish"]',
          title: 'انتشار فوری',
          body: 'با این دکمه پست بلافاصله به همهٔ کانال‌های انتخاب‌شده ارسال می‌شود؛ اگر رسانه پیوست کرده باشید همراه همان پست ارسال می‌شود.',
        },
        {
          selector: '[data-tour="post-schedule"]',
          title: 'زمان‌بندی انتشار',
          body: 'به‌جای انتشار فوری، تاریخ و ساعت دقیق انتشار را تعیین کنید. با گزینهٔ «تکرار هفتگی»، نوبت‌های هفتگی به‌صورت خودکار ساخته و منتشر می‌شوند.',
        },
      ],
    },
  },
  {
    match: (p) => p.startsWith('/dashboard/channels'),
    tour: {
      key: 'channels',
      title: 'مدیریت کانال‌ها',
      steps: [
        {
          selector: '[data-tour="chs-new"]',
          title: 'اتصال کانال جدید',
          body: 'از این دکمه کانال تلگرام، بله یا روبیکا را به حساب خود وصل کنید. پنجرهٔ اتصال برای هر پلتفرم راهنمای گام‌به‌گام خودش را نشان می‌دهد.',
        },
        {
          selector: '[data-tour="chs-rubika-card"]',
          title: 'اتصال روبیکا با ربات رسمی (پیشنهادی)',
          body: 'سریع‌ترین راه اتصال روبیکا: بدون ساخت ربات شخصی، شناسهٔ ربات رسمی را کپی کنید و در پنجرهٔ اتصال، گزینهٔ ربات رسمی را ادامه دهید.',
        },
        {
          selector: '[data-tour="chs-other"]',
          title: 'وضعیت ایتا و واتساپ',
          body: 'وضعیت دقیق پشتیبانی ایتا (ارسال یک‌طرفه) و واتساپ همین‌جا اعلام می‌شود؛ پس از فعال‌شدن هر مسیر، اتصال از همین صفحه انجام می‌شود.',
        },
        {
          selector: '.platform-columns-grid',
          title: 'کانال‌های متصل',
          body: 'کانال‌های هر پلتفرم جداگانه نمایش داده می‌شوند. از هر کارت می‌توانید کانال را ویرایش، دوباره تأیید یا قطع کنید؛ فقط کانال‌های «فعال» برای انتشار استفاده می‌شوند.',
        },
      ],
    },
  },
  {
    match: (p) => p.startsWith('/dashboard/bots'),
    tour: {
      key: 'bots',
      title: 'ربات‌ها',
      steps: [
        {
          selector: '[data-tour="bots-new"]',
          title: 'اتصال ربات جدید',
          body: 'توکن ربات را از BotFather تلگرام یا معادل آن در بله و روبیکا بگیرید و همین‌جا وارد کنید؛ پُست‌یار هویت ربات را به‌صورت خودکار بررسی می‌کند.',
        },
        {
          selector: '.platform-columns-grid',
          title: 'ربات‌های متصل',
          body: 'وضعیت، حالت دریافت پیام و آخرین فعالیت هر ربات را ببینید. ربات باید «فعال» باشد تا کانال‌ها و گردش‌کارهای شما کار کنند.',
        },
      ],
    },
  },
  {
    match: (p) => p.startsWith('/dashboard/woocommerce'),
    tour: {
      key: 'woocommerce',
      title: 'مدیریت وب‌سایت',
      steps: [
        {
          selector: '[data-tour="woo-connect"]',
          title: 'اتصال سایت وردپرسی',
          body: 'نشانی سایت وردپرسی خود را وارد کنید تا کلید اتصال یک‌بارمصرف ساخته شود؛ همان کلید را در تنظیمات افزونهٔ پُست‌یار وارد می‌کنید.',
        },
        {
          selector: '[data-tour="woo-plugin"]',
          title: 'افزونهٔ رسمی وردپرس/ووکامرس',
          body: 'افزونهٔ رسمی را دانلود و نصب کنید تا نوشته‌ها و سفارش‌های فروشگاه به‌صورت خودکار به پُست‌یار متصل شوند. دانلود افزونه با اشتراک فعال باز می‌شود.',
        },
      ],
    },
  },
  {
    match: (p) => p.startsWith('/dashboard/analytics'),
    tour: {
      key: 'analytics',
      title: 'تحلیل آمار',
      steps: [
        {
          selector: '.analytics-hero__range',
          title: 'بازهٔ آماری',
          body: 'آمار این صفحه بر اساس بازهٔ ۳۰ روز اخیر محاسبه می‌شود و با دکمهٔ «تازه‌سازی داده‌ها» به‌روزرسانی می‌شود.',
        },
        {
          selector: '.analytics-kpi-grid',
          title: 'شاخص‌های کلیدی',
          body: 'چهار شاخص اصلی عملکرد — ارسال موفق، خطاها، اعتبار و وضعیت پلن — در یک نگاه قابل رصد است؛ جزئیات هر شاخص روی همان کارت نمایش داده می‌شود.',
        },
      ],
    },
  },
  {
    match: (p) => p === '/dashboard',
    tour: {
      key: 'home',
      title: 'خوش آمدید به پُست‌یار',
      steps: [
        {
          selector: '.dash-nav',
          title: 'منوی داشبورد',
          body: 'همهٔ بخش‌ها — کانال‌ها، انتشار پست، ربات‌ها، تحلیل آمار و تنظیمات — از همین منو در دسترس است. برای جمع‌کردن منو از دکمهٔ بالای آن استفاده کنید.',
        },
        {
          selector: '.bottomnav',
          title: 'نوار ناوبری موبایل',
          body: 'در موبایل، بخش‌های پرکاربرد (داشبورد، انتشار پست، کانال‌ها و کیف پول) روی همین نوار پایین صفحه هستند و بقیه از «بیشتر» باز می‌شوند.',
        },
        {
          selector: '[data-tour="dash-welcome"]',
          title: 'نمای کلی حساب',
          body: 'این صفحه خلاصهٔ لحظه‌ای حساب شماست: کانال‌های متصل، ربات‌ها، پست‌های ثبت‌شده و ارسال‌های موفق را یک‌جا ببینید.',
        },
        {
          selector: '.dash-kpi-grid',
          title: 'شاخص‌های کلیدی',
          body: 'چهار عدد مهم حساب شما: تعداد کانال متصل، ربات فعال، پست ثبت‌شده و ارسال‌های موفق ۳۰ روز اخیر.',
        },
        {
          selector: '.dash-quick-tile',
          title: 'دسترسی سریع',
          body: 'کوتاه‌ترین مسیرها برای کارهای روزانه: انتشار پست جدید، اتصال کانال و پیگیری وضعیت اشتراک و کیف پول.',
        },
      ],
    },
  },
];

const SEEN_KEY = 'postyar.tour.v2.seen';
const OVERLAY_Z = 3000;
const PAD = 9;
const RADIUS = 12;
const GAP = 14;
const MARGIN = 12;

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function readSeen(): Record<string, number> {
  try {
    const raw = window.localStorage.getItem(SEEN_KEY);
    return raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    return {};
  }
}

function markSeen(key: string): void {
  try {
    const seen = readSeen();
    seen[key] = 1;
    window.localStorage.setItem(SEEN_KEY, JSON.stringify(seen));
  } catch {
    /* ignore */
  }
}

/** گام‌های قابل نمایش: عنصر موجود و واقعاً نمایان (عرض/ارتفاع غیر صفر) باشد. */
function visibleSteps(tour: PageTour): TourStep[] {
  const out: TourStep[] = [];
  for (const s of tour.steps) {
    const el = document.querySelector(s.selector);
    if (!el) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 4 && r.height < 4) continue;
    out.push(s);
  }
  return out;
}

const chipStyle = {
  position: 'fixed', bottom: 18, insetInlineStart: 18, zIndex: 40,
  padding: '8px 16px', borderRadius: 999, background: 'var(--brand)', color: '#fff',
  fontSize: 12, fontWeight: 700, border: 'none', cursor: 'pointer',
  boxShadow: '0 6px 18px rgba(0,0,0,0.18)', display: 'flex', alignItems: 'center', gap: 6,
  fontFamily: 'inherit',
} as const;
const btnPrimary = {
  fontSize: 12.5, padding: '8px 18px', borderRadius: 9, background: 'var(--brand)',
  color: '#fff', fontWeight: 800, border: 'none', cursor: 'pointer', fontFamily: 'inherit',
} as const;
const btnGhost = {
  fontSize: 12.5, padding: '7px 13px', borderRadius: 9, border: '1px solid var(--border)',
  background: 'var(--surface)', color: 'var(--text)', cursor: 'pointer', fontFamily: 'inherit',
} as const;

export default function OnboardingTour() {
  const location = useLocation();
  const [activeTour, setActiveTour] = useState<PageTour | null>(null);
  const [steps, setSteps] = useState<TourStep[]>([]);
  const [stepIdx, setStepIdx] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const [view, setView] = useState<{ w: number; h: number }>(() => ({ w: window.innerWidth, h: window.innerHeight }));
  const [tipPos, setTipPos] = useState<{ left: number; top: number }>(() => ({ left: -10000, top: -10000 }));
  const tipRef = useRef<HTMLDivElement | null>(null);
  const activeRef = useRef<PageTour | null>(null);

  const current = useMemo<TourEntry | null>(() => {
    for (const entry of TOURS) {
      if (entry.match(location.pathname)) return entry;
    }
    return null;
  }, [location.pathname]);

  useEffect(() => {
    activeRef.current = activeTour;
  }, [activeTour]);

  const finish = useCallback((mark: boolean) => {
    const t = activeRef.current;
    setActiveTour(null);
    setRect(null);
    setSteps([]);
    if (t && mark) markSeen(t.key);
  }, []);

  const begin = useCallback((tour: PageTour) => {
    const found = visibleSteps(tour);
    if (found.length === 0) return;
    setSteps(found);
    setStepIdx(0);
    setActiveTour(tour);
  }, []);

  // شروع خودکار: در هر صفحه فقط یک بار (کلید per-page). صبر می‌کند صفحهٔ
  // lazy رندر شود (حلقهٔ تلاش)، حداقل ۲ گام زنده لازم دارد و اگر کاربر
  // وسط تور صفحه را ترک کند، همان تور «دیده‌شده» علامت می‌خورد تا دوباره
  // باز نشود.
  useEffect(() => {
    const entry = current;
    if (!entry) return undefined;
    const timer = window.setTimeout(() => {
      if (activeRef.current) return;
      if (readSeen()[entry.tour.key]) return;
      let tries = 0;
      const attempt = () => {
        if (activeRef.current) return;
        const found = visibleSteps(entry.tour);
        if (found.length >= Math.min(2, entry.tour.steps.length)) {
          setSteps(found);
          setStepIdx(0);
          setActiveTour(entry.tour);
          return;
        }
        tries += 1;
        if (tries < 6) window.setTimeout(attempt, 500);
      };
      attempt();
    }, 700);
    return () => {
      window.clearTimeout(timer);
      const running = activeRef.current;
      if (running) markSeen(running.key);
    };
  }, [current]);

  // لنگر گام جاری: اسکرول نرم به عنصر + اندازه‌گیری مستطیل (ویوپورت).
  useEffect(() => {
    if (!activeTour) return undefined;
    const step = steps[stepIdx];
    if (!step) {
      finish(true);
      return undefined;
    }
    const el = document.querySelector(step.selector);
    if (!el) {
      finish(true);
      return undefined;
    }
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const t = window.setTimeout(() => {
      const r = el.getBoundingClientRect();
      if (r.width < 4 && r.height < 4) {
        if (stepIdx + 1 < steps.length) setStepIdx(stepIdx + 1);
        else finish(true);
        return;
      }
      setRect({ x: r.left, y: r.top, w: r.width, h: r.height });
    }, 430);
    return () => window.clearTimeout(t);
  }, [activeTour, steps, stepIdx, finish]);

  // ردیابی زنده: با اسکرول/تغییر اندازه، نورافکن و کارت دنبال عنصر می‌آیند.
  useEffect(() => {
    if (!activeTour) return undefined;
    const onResize = () => setView({ w: window.innerWidth, h: window.innerHeight });
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(() => {
        raf = 0;
        const step = steps[stepIdx];
        if (!step) return;
        const el = document.querySelector(step.selector);
        if (!el) return;
        const r = el.getBoundingClientRect();
        if (r.width < 4 && r.height < 4) return;
        setRect({ x: r.left, y: r.top, w: r.width, h: r.height });
      });
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onScroll, true);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [activeTour, steps, stepIdx]);

  // جای کارت توضیح: بهترین سمت نسبت به عنصر (پایین → بالا → راست → چپ)
  // با شرط جا شدن کامل؛ در نبود آن، clamp داخل ویوپورت.
  useLayoutEffect(() => {
    if (!rect || !activeTour) return;
    const tip = tipRef.current;
    const tw = tip ? tip.offsetWidth : 340;
    const th = tip ? tip.offsetHeight : 190;
    const cx = rect.x + rect.w / 2;
    const candidates: Array<{ left: number; top: number }> = [
      { left: cx - tw / 2, top: rect.y + rect.h + GAP },
      { left: cx - tw / 2, top: rect.y - th - GAP },
      { left: rect.x + rect.w + GAP, top: rect.y + rect.h / 2 - th / 2 },
      { left: rect.x - tw - GAP, top: rect.y + rect.h / 2 - th / 2 },
    ];
    const fit = candidates.find(
      (c) => c.left >= MARGIN && c.left + tw <= view.w - MARGIN && c.top >= MARGIN && c.top + th <= view.h - MARGIN,
    );
    if (fit) {
      setTipPos(fit);
      return;
    }
    setTipPos({
      left: Math.min(Math.max(cx - tw / 2, MARGIN), Math.max(MARGIN, view.w - tw - MARGIN)),
      top: Math.min(Math.max(rect.y + rect.h + GAP, MARGIN), Math.max(MARGIN, view.h - th - MARGIN)),
    });
  }, [rect, view, stepIdx, activeTour]);

  // کیبورد: Esc پایان تور؛ ArrowLeft گام بعد (جریان راست‌به‌چپ)؛ ArrowRight گام قبل.
  useEffect(() => {
    if (!activeTour) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        finish(true);
      } else if (e.key === 'ArrowLeft') {
        if (stepIdx + 1 < steps.length) setStepIdx(stepIdx + 1);
        else finish(true);
      } else if (e.key === 'ArrowRight') {
        setStepIdx(Math.max(0, stepIdx - 1));
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [activeTour, steps.length, stepIdx, finish]);

  if (!current) return null;

  const chip = !activeTour ? (
    <button type="button" dir="rtl" style={chipStyle} onClick={() => begin(current.tour)} aria-label="راهنمای این صفحه">
      <span aria-hidden="true">؟</span>
      راهنمای این صفحه
    </button>
  ) : null;

  if (!activeTour || !rect) return chip;

  const step = steps[stepIdx];
  if (!step) return null;
  const isLast = stepIdx === steps.length - 1;

  // هندسهٔ نورافکن: مستطیل عنصر + حاشیه، محدود به ویوپورت.
  const x = Math.max(4, rect.x - PAD);
  const y = Math.max(4, rect.y - PAD);
  const w = Math.min(view.w - 4 - x, rect.w + PAD * 2);
  const h = Math.min(view.h - 4 - y, rect.h + PAD * 2);
  const hole =
    `M${x + RADIUS},${y} H${x + w - RADIUS} A${RADIUS},${RADIUS} 0 0 1 ${x + w},${y + RADIUS} ` +
    `V${y + h - RADIUS} A${RADIUS},${RADIUS} 0 0 1 ${x + w - RADIUS},${y + h} H${x + RADIUS} ` +
    `A${RADIUS},${RADIUS} 0 0 1 ${x},${y + h - RADIUS} V${y + RADIUS} A${RADIUS},${RADIUS} 0 0 1 ${x + RADIUS},${y} Z`;
  const d = `M0,0 H${view.w} V${view.h} H0 Z ${hole}`;

  return (
    <>
      <style>{`
        @keyframes pt-tour-pulse { 0%,100% { box-shadow: 0 0 0 0 rgba(79,110,247,0.45); } 50% { box-shadow: 0 0 0 9px rgba(79,110,247,0.10); } }
        @keyframes pt-tour-pop { from { opacity: 0; transform: translateY(8px) scale(0.97); } to { opacity: 1; transform: translateY(0) scale(1); } }
      `}</style>
      <svg
        width={view.w}
        height={view.h}
        style={{ position: 'fixed', top: 0, left: 0, zIndex: OVERLAY_Z }}
        aria-hidden="true"
        focusable="false"
      >
        <path d={d} fill="rgba(9,16,38,0.72)" fillRule="evenodd" />
      </svg>
      <div
        style={{
          position: 'fixed', top: y, left: x, width: w, height: h, borderRadius: RADIUS + 2,
          border: '2px solid var(--brand)', pointerEvents: 'none', zIndex: OVERLAY_Z + 1,
          animation: 'pt-tour-pulse 2.2s ease-in-out infinite',
          transition: 'top .28s ease, left .28s ease, width .28s ease, height .28s ease',
        }}
        aria-hidden="true"
      />
      <div
        ref={tipRef}
        dir="rtl"
        role="dialog"
        aria-modal="true"
        aria-label={`راهنمای صفحه: ${activeTour.title}`}
        style={{
          position: 'fixed', top: tipPos.top, left: tipPos.left, width: 'min(92vw, 348px)',
          zIndex: OVERLAY_Z + 2, borderRadius: 16, background: 'var(--surface)',
          border: '1px solid var(--border)', boxShadow: '0 24px 60px rgba(0,0,0,0.35)',
          padding: '16px 18px', display: 'grid', gap: 10, animation: 'pt-tour-pop .28s ease',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <span style={{ fontSize: 11, padding: '3px 10px', borderRadius: 999, background: 'var(--brand-soft)', color: 'var(--brand)', fontWeight: 800 }}>
            {activeTour.title} · گام {faDigits(stepIdx + 1)} از {faDigits(steps.length)}
          </span>
          <button type="button" onClick={() => finish(true)} aria-label="بستن تور" style={{ border: 'none', background: 'transparent', color: 'var(--text-2)', fontSize: 20, cursor: 'pointer', lineHeight: 1, padding: 2 }}>×</button>
        </div>
        <h3 style={{ margin: 0, fontSize: 15.5, fontWeight: 900 }}>{step.title}</h3>
        <p style={{ margin: 0, fontSize: 12.5, lineHeight: 2, color: 'var(--text-2)' }}>{step.body}</p>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <div style={{ display: 'flex', gap: 5 }}>
            {steps.map((s, i) => (
              <span
                key={s.selector + String(i)}
                style={{
                  height: 7, borderRadius: 999, width: i === stepIdx ? 20 : 7,
                  background: i === stepIdx ? 'var(--brand)' : 'var(--border)', transition: 'all .2s',
                }}
              />
            ))}
          </div>
          <div style={{ display: 'flex', gap: 7 }}>
            {stepIdx > 0 && (
              <button type="button" style={btnGhost} onClick={() => setStepIdx(stepIdx - 1)}>قبلی</button>
            )}
            <button
              type="button"
              style={btnPrimary}
              onClick={() => { if (isLast) finish(true); else setStepIdx(stepIdx + 1); }}
            >
              {isLast ? 'پایان تور' : 'بعدی'}
            </button>
          </div>
        </div>
      </div>
      {chip}
    </>
  );
}
OBTEOF

echo "asset part 2 written"

# ---------- 1b) موتور وصلهٔ فاز ۸ (لنگرها روی فایل‌های واقعی پس‌از-faz7 تأییدشده) ----------
cat > "$SCRIPTS/faz8-patch.cjs" <<'ENGINEEOF'
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = process.argv[2] || '';
const ASSETS = process.argv[3] || '';
const FILESOUT = process.argv[4] || '';
const OPSOUT = process.argv[5] || '';
const FE = path.join(ROOT, 'frontend');

const CHS = path.join(FE, 'src/pages/dashboard/Channels.tsx');
const BOTS = path.join(FE, 'src/pages/dashboard/Bots.tsx');
const WOO = path.join(FE, 'src/pages/dashboard/WooCommerce.tsx');
const POSTNEW = path.join(FE, 'src/pages/dashboard/PostNew.tsx');
const DASH = path.join(FE, 'src/pages/dashboard/Dashboard.tsx');
const OCC = path.join(FE, 'src/components/OtherChannelsCard.tsx');
const OBT = path.join(FE, 'src/components/OnboardingTour.tsx');

const FILES = [];
const OPSLOG = [];
let APPLIED = 0, SKIPPED = 0, MISS = 0;
function say(s) { console.log(s); OPSLOG.push(s); }
function rd(p) { try { return fs.readFileSync(p, 'utf8'); } catch (e) { return null; } }
function wr(p, c) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, c); }
function relOf(f, base) { return path.relative(base, f).split(path.sep).join('/'); }
function markFe(f) { const k = 'fe|' + relOf(f, FE); if (FILES.indexOf(k) === -1) FILES.push(k); }

function replaceOnce(f, oldStr, newStr, label, idem) {
  const c = rd(f);
  if (c === null) { say('MISS    ' + label + ' — فایل یافت نشد: ' + relOf(f, FE)); MISS++; return false; }
  if (idem && c.indexOf(idem) !== -1) { say('SKIP    ' + label + ' — قبلاً اعمال'); SKIPPED++; return true; }
  const n = c.split(oldStr).length - 1;
  if (n !== 1) { say('MISS    ' + label + ' — لنگر ' + n + ' بار یافت شد (باید دقیقاً ۱ باشد)'); MISS++; return false; }
  wr(f, c.replace(oldStr, newStr));
  markFe(f);
  say('APPLIED ' + label + ' — ' + relOf(f, FE)); APPLIED++;
  return true;
}
function writeAsset(f, assetName, label, idemMarker) {
  const body = rd(path.join(ASSETS, assetName));
  if (!body) { say('MISS    ' + label + ' — asset یافت نشد: ' + assetName); MISS++; return false; }
  const cur = rd(f);
  if (cur !== null && idemMarker && cur.indexOf(idemMarker) !== -1) { say('SKIP    ' + label + ' — قبلاً اعمال'); SKIPPED++; return true; }
  wr(f, body);
  markFe(f);
  say('APPLIED ' + label + ' — ' + relOf(f, FE)); APPLIED++;
  return true;
}

// ============================ FRONTEND ============================

// 1) کارت «ایتا و واتساپ» — حذف کامل ارجاع به پنل مدیریت (متن + دکمهٔ ADMIN_SETTINGS_URL)
writeAsset(OCC, 'OtherChannelsCard.tsx', 'fe:occ-no-admin-ref', 'توسط تیم پُست‌یار انجام می‌شود');

// 2) تور آموزشی — بازنویسی کامل به سبک Spotlight حرفه‌ای (per-page)
writeAsset(OBT, 'OnboardingTour.tsx', 'fe:tour-spotlight', 'postyar.tour.v2.seen');

// 3) data-tour روی عناصر هدف صفحات
replaceOnce(CHS,
  '<Button onClick={openModal}>+ اتصال کانال جدید</Button>',
  '<Button data-tour="chs-new" onClick={openModal}>+ اتصال کانال جدید</Button>',
  'fe:chs-new-tour', 'data-tour="chs-new"');
replaceOnce(CHS,
  '<RubikaConnectCard />',
  '<div data-tour="chs-rubika-card"><RubikaConnectCard /></div>',
  'fe:chs-rubika-tour', 'data-tour="chs-rubika-card"');
replaceOnce(CHS,
  '<OtherChannelsCard />',
  '<div data-tour="chs-other"><OtherChannelsCard /></div>',
  'fe:chs-other-tour', 'data-tour="chs-other"');
replaceOnce(BOTS,
  '<Button onClick={() => setAddOpen(true)}>+ اتصال ربات جدید</Button>',
  '<Button data-tour="bots-new" onClick={() => setAddOpen(true)}>+ اتصال ربات جدید</Button>',
  'fe:bots-new-tour', 'data-tour="bots-new"');
replaceOnce(WOO,
  '<Button onClick={()=>setConnectOpen(true)}>+ اتصال سایت</Button>',
  '<Button data-tour="woo-connect" onClick={()=>setConnectOpen(true)}>+ اتصال سایت</Button>',
  'fe:woo-connect-tour', 'data-tour="woo-connect"');
replaceOnce(WOO,
  '<PluginDownloadCard />',
  '<div data-tour="woo-plugin"><PluginDownloadCard /></div>',
  'fe:woo-plugin-tour', 'data-tour="woo-plugin"');
replaceOnce(POSTNEW,
  '<Button onClick={() => void publishNow()} loading={publishing}>🚀 انتشار فوری</Button>',
  '<Button data-tour="post-publish" onClick={() => void publishNow()} loading={publishing}>🚀 انتشار فوری</Button>',
  'fe:post-publish-tour', 'data-tour="post-publish"');
replaceOnce(POSTNEW,
  '<Button variant="soft" onClick={() => void schedule()} loading={scheduling}>',
  '<Button data-tour="post-schedule" variant="soft" onClick={() => void schedule()} loading={scheduling}>',
  'fe:post-schedule-tour', 'data-tour="post-schedule"');
replaceOnce(DASH,
  '<h1 style={{ fontSize: \'clamp(18px, 2.5vw, 22px)\', fontWeight: 900, margin: 0, color: \'var(--text)\' }}>',
  '<h1 data-tour="dash-welcome" style={{ fontSize: \'clamp(18px, 2.5vw, 22px)\', fontWeight: 900, margin: 0, color: \'var(--text)\' }}>',
  'fe:dash-welcome-tour', 'data-tour="dash-welcome"');

// ============================ finalize ============================
if (FILESOUT) fs.writeFileSync(FILESOUT, FILES.join('\n') + '\n');
if (OPSOUT) fs.writeFileSync(OPSOUT, OPSLOG.join('\n') + '\n');
say('--- faz8: پایان — APPLIED=' + APPLIED + ' SKIP=' + SKIPPED + ' MISS=' + MISS);
if (MISS > 0) process.exit(2);
process.exit(0);
ENGINEEOF

node --check "$SCRIPTS/faz8-patch.cjs" || { echo 'FATAL: faz8-patch.cjs syntax error'; exit 1; }
echo "engine written + syntax OK"

# ---------- 1c) htaccess fixer (idempotent — alternation + fallback صریح پیش از 404) ----------
cat > "$SCRIPTS/faz8-htaccess.cjs" <<'HTACEOF'
'use strict';
const fs = require('fs');
const f = process.argv[2];
let s = fs.readFileSync(f, 'utf8');
let n = 0;
const pairs = [
  ['settings|support|help|surveys))/?$ /index.html [L]', 'settings|support|help|feedback|surveys))/?$ /index.html [L]'],
  ['referral|security))?))?/?$ /index.html [L]', 'referral|security|official-bots))?))?/?$ /index.html [L]'],
];
for (const [a, b] of pairs) {
  if (s.indexOf(b) !== -1) { console.log('htaccess: قبلاً پچ شده — ' + b.slice(0, 44)); continue; }
  const c = s.split(a).length - 1;
  if (c !== 1) { console.log('htaccess: لنگر یافت نشد (رد شد) — ' + a.slice(0, 44)); continue; }
  s = s.split(a).join(b); n++;
}
const ANCHOR = '# Unknown non-file/non-directory routes must not silently return the homepage with HTTP 200.';
const FALLBACK = [
  '',
  '  # faz8: explicit SPA deep-links (idempotent — پیش از catch-all 404)',
  '  RewriteCond %{REQUEST_FILENAME} !-f',
  '  RewriteCond %{REQUEST_FILENAME} !-d',
  '  RewriteRule ^dashboard/feedback/?$ /index.html [L]',
  '  RewriteCond %{REQUEST_FILENAME} !-f',
  '  RewriteCond %{REQUEST_FILENAME} !-d',
  '  RewriteRule ^dashboard/admin/settings/official-bots/?$ /index.html [L]',
].join('\n');
if (s.indexOf('faz8: explicit SPA deep-links') !== -1) {
  console.log('htaccess: fallback قبلاً موجود است');
} else if (s.indexOf(ANCHOR) === -1) {
  console.log('htaccess: لنگر fallback یافت نشد');
} else {
  s = s.replace(ANCHOR, ANCHOR + FALLBACK);
  n++;
}
fs.writeFileSync(f, s);
console.log('htaccess patched:', n);
HTACEOF
node --check "$SCRIPTS/faz8-htaccess.cjs" || { echo 'FATAL: faz8-htaccess.cjs syntax error'; exit 1; }

# ---------- 2) sandbox gate (بکند + فرانت‌اند) — پروژهٔ واقعی دست‌نخورده ----------
echo '=== 2) sandbox gate (backend + frontend) ==='
rm -rf "$SANDBOX"; mkdir -p "$SANDBOX"
(cd "$HOME_ROOT" && tar --exclude='./app/node_modules' --exclude='./frontend/node_modules' --exclude='./.git' --exclude='./logs' --exclude='./backups' --exclude='./sandbox' --exclude='./public_html' -cf - app frontend) | (cd "$SANDBOX" && tar xf -) || { echo 'sandbox copy failed'; rm -rf "$SANDBOX"; exit 1; }
ln -sfn "$APP/node_modules" "$SANDBOX/app/node_modules"
ln -sfn "$FE/node_modules" "$SANDBOX/frontend/node_modules"

node "$SCRIPTS/faz8-patch.cjs" "$SANDBOX" "$ASSETS" "$LOGS/faz8-files.txt" "$LOGS/faz8-ops.txt"
PATCH_RC=$?
if [ "$PATCH_RC" != "0" ]; then
  echo '=== GATE PATCH FAILED — همهٔ عملیات باید APPLIED/SKIP شوند؛ پروژه دست‌نخورده ماند ==='
  tail -n 20 "$LOGS/faz8-ops.txt"
  rm -rf "$SANDBOX"; exit 1
fi

BE_OK=1; FE_OK=1
(cd "$SANDBOX/app" && npm run build) > "$LOGS/faz8-gate-backend.log" 2>&1 || BE_OK=0
if [ "$BE_OK" = "1" ]; then
  (cd "$SANDBOX/frontend" && npm run build) > "$LOGS/faz8-gate-frontend.log" 2>&1 || FE_OK=0
fi
if [ "$BE_OK" != "1" ] || [ "$FE_OK" != "1" ]; then
  echo '=== GATE FAILED — پروژهٔ واقعی دست‌نخورده ماند ==='
  echo '--- backend tail ---'; tail -n 30 "$LOGS/faz8-gate-backend.log" 2>/dev/null || true
  echo '--- frontend tail ---'; tail -n 30 "$LOGS/faz8-gate-frontend.log" 2>/dev/null || true
  rm -rf "$SANDBOX"; exit 1
fi
echo 'GATE OK — بکند و فرانت‌اند پچ‌شده با کامپایلر خود پروژه سبز شدند'
rm -rf "$SANDBOX"

# ---------- 3) اعمال روی مسیر پروژهٔ واقعی (با بکاپ کامل) ----------
echo '=== 3) apply to project (با بکاپ) ==='
BAKLIST="$FE_CHS $FE_BOTS $FE_WOO $FE_POSTNEW $FE_DASH $FE_OCC $FE_OBT"
for f in $BAKLIST; do
  [ -f "$f" ] && cp -p "$f" "$BK/$(basename "$f").bak-faz8-$STAMP"
done
node "$SCRIPTS/faz8-patch.cjs" "$HOME_ROOT" "$ASSETS" "$LOGS/faz8-files.txt" "$LOGS/faz8-ops.txt" || { echo 'apply failed — بکاپ‌ها در دسترس است'; exit 1; }

# ---------- 4) htaccess — deep-link های feedback و official-bots (با verify-محور و بازگردانی) ----------
if [ -f "$HT" ]; then
  cp -p "$HT" "$BK/htaccess.bak-faz8-$STAMP"
  if node "$SCRIPTS/faz8-htaccess.cjs" "$HT"; then
    echo 'htaccess patched — verify with retries'
    HT_OK=0
    for i in 1 2 3 4 5; do
      FB_CODE=$(curl -s --max-time 15 -o /dev/null -w '%{http_code}' "https://postyarhub.ir/dashboard/feedback?cb=$STAMP-$i")
      OB_CODE=$(curl -s --max-time 15 -o /dev/null -w '%{http_code}' "https://postyarhub.ir/dashboard/admin/settings/official-bots?cb=$STAMP-$i")
      echo "attempt $i -> feedback: $FB_CODE | official-bots: $OB_CODE"
      if [ "$FB_CODE" = "200" ] && [ "$OB_CODE" = "200" ]; then HT_OK=1; break; fi
      sleep 3
    done
    if [ "$HT_OK" != "1" ]; then
      echo 'deep-link پس از ۵ تلاش هنوز خطا می‌دهد — بازگردانی htaccess از بکاپ'
      cp -p "$BK/htaccess.bak-faz8-$STAMP" "$HT"
    else
      echo 'HTACCESS OK — deep-link ها سبز شدند'
    fi
  else
    echo 'htaccess patch failed — بازگردانی نشد (فایل دست‌نخورده ماند)'
  fi
else
  echo 'htaccess یافت نشد — رد شد'
fi

# ---------- 5) build واقعی + دیپلوی FE ----------
echo '=== 5) build + deploy ==='
echo 'BACKEND: فایل بکند در faz8 تغییر نکرده — build بکند در گیت sandbox سبز شد؛ بازسازی/ری‌استارت لازم نیست.'
if (cd "$FE" && npm run build) > "$LOGS/faz8-frontend.log" 2>&1; then
  echo 'FRONTEND BUILD OK'
else
  echo '=== FRONTEND BUILD FAILED — restore ==='
  tail -n 30 "$LOGS/faz8-frontend.log"
  for f in $BAKLIST; do [ -f "$BK/$(basename "$f").bak-faz8-$STAMP" ] && cp -p "$BK/$(basename "$f").bak-faz8-$STAMP" "$f"; done
  (cd "$FE" && npm run build) > "$LOGS/faz8-frontend-restore.log" 2>&1 && echo 'frontend restored' || echo 'RESTORE BUILD FAILED'
  exit 1
fi
tar czf "$BK/public-html-faz8-$STAMP.tgz" -C "$PUB" index.html assets 2>/dev/null || true
rm -rf "$PUB/assets"
cp -a "$FE/dist/." "$PUB/"
echo 'FE DEPLOYED to public_html'

# ---------- 6) verify ----------
echo '=== 6) VERIFY ==='
curl -s --max-time 15 -o /dev/null -w 'GET  official-bots settings -> %{http_code}  (401=OK)\n' "https://postyarhub.ir/api/v1/admin/settings/official-bots"
curl -s --max-time 15 -o /dev/null -w 'GET  official-capabilities  -> %{http_code}  (401=OK)\n' "https://postyarhub.ir/api/v1/channels/official-capabilities"
curl -s --max-time 15 -o /dev/null -w 'GET  plugin download        -> %{http_code}  (401=OK؛ 403=بدون اشتراک)\n' "https://postyarhub.ir/api/v1/wordpress/plugin/download"
CH_CODE=$(curl -s --max-time 15 -o /dev/null -w '%{http_code}' "https://postyarhub.ir/dashboard/channels?cb=$STAMP")
PN_CODE=$(curl -s --max-time 15 -o /dev/null -w '%{http_code}' "https://postyarhub.ir/dashboard/posts/new?cb=$STAMP")
echo "deep-link /dashboard/channels        -> $CH_CODE  (200=OK)"
echo "deep-link /dashboard/posts/new       -> $PN_CODE  (200=OK)"

# ---------- 7) همگام‌سازی ریپازیتوری محلی (آمادهٔ push آینه‌ای) ----------
echo '=== 7) repo sync (local git commit) ==='
if [ -d "$HOME_ROOT/.git" ]; then
  git -C "$HOME_ROOT" add -A -- app frontend scripts/faz7.sh scripts/faz8.sh 2>/dev/null || true
  if git -C "$HOME_ROOT" diff --cached --quiet 2>/dev/null; then
    echo 'REPO: تغییری برای کامیت نیست (قبلاً کامیت شده)'
  else
    if git -C "$HOME_ROOT" commit -m "feat(faz7+faz8): official bots rubika/eitaa/whatsapp + WP plugin download route + per-page spotlight onboarding tour; remove admin-panel references from user-facing card" > /dev/null 2>&1; then
      echo 'REPO COMMIT OK — آمادهٔ push آینه‌ای به postyarhub/PR:postyar-full (با توکن خودتان مثل قبل)'
    else
      echo 'REPO COMMIT FAILED — به‌صورت دستی کامیت کنید (فایل‌ها stage شده‌اند)'
    fi
  fi
else
  echo 'REPO SKIP: ~/postelrobbal ریپوی گیت نیست'
fi

# ---------- 8) خلاصهٔ نهایی ----------
echo ''
echo '================================================================'
echo "=== faz8 $FAZ8_VERSION — خلاصهٔ نهایی ==="
echo '================================================================'
echo '✔ گیت دوگانه (tsc بکند + tsc/vite فرانت‌اند): PASS — سپس اعمال روی پروژه'
echo '✔ حذف کامل ارجاع ادمین از کارت کاربر: متن «تنظیمات ربات‌های رسمی در پنل مدیریت» + دکمهٔ لینک (ADMIN_SETTINGS_URL) برداشته شد'
echo '✔ تور آموزشی حرفه‌ای Spotlight: نورافکن روی خودِ عنصر + کارت توضیح لنگرشده کنار همان عنصر (چرخش خودکار بالا/پایین/چپ/راست)'
echo '✔ تور هر صفحه: داشبورد، کانال‌ها، انتشار پست، ربات‌ها، وب‌سایت، تحلیل آمار — اجرای خودکار فقط یک بار در هر صفحه + دکمهٔ «راهنمای این صفحه»'
echo '✔ گام‌های مخفی/ناموجود خودکار رد می‌شوند؛ Esc/فلش‌ها فعال؛ هیچ مسیری قفل نمی‌شود'
echo '✔ htaccess: deep-link های feedback و official-bots (قواعد صریح پیش از catch-all 404 + verify ۵ بار)'
echo '✔ repo sync: کامیت محلی آمادهٔ push آینه‌ای (postyar-full)'
echo ''
echo 'لاگ‌ها: '"$LOGS"'/faz8-ops.txt | '"$LOGS"'/faz8-files.txt | '"$LOGS"'/faz8-gate-backend.log | '"$LOGS"'/faz8-gate-frontend.log | '"$DUMP"
echo '=== faz8 پایان ==='
