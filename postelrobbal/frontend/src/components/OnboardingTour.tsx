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
