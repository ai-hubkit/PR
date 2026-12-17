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
    body: 'در بخش مدیریت سایت، افزونهٔ رسمی وردپرس/ووکامرس را دانلود کنید تا سفارش‌ها و مطالب سایت به‌صورت خودکار به پست‌یار متصل شوند.',
  },
  {
    title: 'همیشه در دسترس',
    body: 'برای مرور دوبارهٔ این راهنما، روی دکمهٔ «راهنما» در پایین صفحه کلیک کنید. موفق باشید!',
  },
];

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
      <button
        onClick={restart}
        dir="rtl"
        className="fixed bottom-5 left-5 z-40 px-4 py-2 rounded-full bg-indigo-600 text-white text-xs font-medium shadow-lg hover:bg-indigo-700 transition"
        aria-label="راهنمای شروع"
      >
        راهنما
      </button>
    );
  }

  const s = STEPS[step];
  if (!s) return null;
  const isLast = step === STEPS.length - 1;

  return (
    <div dir="rtl" className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={finish} />
      <div className="relative w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 shadow-2xl border border-slate-200 dark:border-slate-700 p-6">
        <div className="flex items-center justify-between">
          <span className="text-xs px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-600 dark:bg-indigo-900/40 dark:text-indigo-300 font-medium">
            مرحلهٔ {step + 1} از {STEPS.length}
          </span>
          <button onClick={finish} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 text-xl leading-none px-1" aria-label="بستن">×</button>
        </div>
        <h3 className="text-lg font-bold text-slate-800 dark:text-slate-100 mt-4">{s.title}</h3>
        <p className="text-sm leading-7 text-slate-500 dark:text-slate-400 mt-2">{s.body}</p>
        <div className="flex items-center justify-between mt-6">
          <div className="flex gap-1.5">
            {STEPS.map((_, i) => (
              <span
                key={i}
                className={'h-2 rounded-full transition-all ' + (i === step ? 'w-6 bg-indigo-600' : 'w-2 bg-slate-300 dark:bg-slate-700')}
              />
            ))}
          </div>
          <div className="flex gap-2">
            {step > 0 && (
              <button
                onClick={() => setStep((v) => Math.max(0, v - 1))}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-600 text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
              >
                قبلی
              </button>
            )}
            <button
              onClick={() => (isLast ? finish() : setStep((v) => v + 1))}
              className="px-5 py-2 rounded-xl bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 transition"
            >
              {isLast ? 'شروع کار' : 'بعدی'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
