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
