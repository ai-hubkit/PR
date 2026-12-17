import { useState } from 'react';

export default function PluginDownloadCard() {
  const [busy, setBusy] = useState(false);
  const [locked, setLocked] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [openHelp, setOpenHelp] = useState(false);

  const bases = ['/api/v1', ''];

  const download = async () => {
    setBusy(true); setError(''); setLocked(false);
    let done = false;
    let lastErr = '';
    for (const b of bases) {
      try {
        const r = await fetch(b + '/admin/wordpress-plugin/download', { credentials: 'include' });
        if (r.status === 403) { setLocked(true); setBusy(false); return; }
        if (!r.ok) { lastErr = 'پاسخ سرور: ' + r.status; continue; }
        const blob = await r.blob();
        if (blob.size < 200) { lastErr = 'فایل دریافتی نامعتبر است.'; continue; }
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'postyar-connect.php';
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        done = true;
        break;
      } catch (e: any) {
        lastErr = e && e.message ? e.message : 'خطای شبکه';
      }
    }
    if (!done) setError(lastErr || 'دانلود ناموفق بود.');
    setBusy(false);
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin + '/api/v1/admin/wordpress-plugin/download');
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch { /* ignore */ }
  };

  return (
    <div
      dir="rtl"
      className="relative overflow-hidden rounded-3xl border border-slate-200 dark:border-slate-700 shadow-lg bg-gradient-to-bl from-indigo-600 via-indigo-500 to-violet-500 text-white p-6 md:p-8 mb-6"
    >
      <div className="absolute -top-16 -left-16 w-56 h-56 rounded-full bg-white/10" />
      <div className="absolute -bottom-20 -right-10 w-64 h-64 rounded-full bg-white/10" />
      <div className="relative">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[11px] px-2.5 py-1 rounded-full bg-white/20 font-medium">نسخهٔ ۱.۰.۰</span>
          <span className="text-[11px] px-2.5 py-1 rounded-full bg-white/20 font-medium">وردپرس ۶+</span>
          <span className="text-[11px] px-2.5 py-1 rounded-full bg-white/20 font-medium">ووکامرس</span>
          <span className="text-[11px] px-2.5 py-1 rounded-full bg-emerald-400/90 text-emerald-950 font-bold">نیازمند اشتراک فعال</span>
        </div>
        <h2 className="text-xl md:text-2xl font-bold mt-4">افزونهٔ رسمی وردپرس / ووکامرس پست‌یار</h2>
        <p className="text-sm md:text-base leading-7 text-white/90 mt-2 max-w-2xl">
          با یک کلیک نصب کنید؛ سفارش‌های ووکامرس و مطالب منتشرشدهٔ سایت به‌صورت خودکار به پست‌یار ارسال می‌شوند و مدیریت محتوا در یک نگاه انجام می‌شود.
        </p>
        <ul className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-2 text-sm text-white/90">
          <li>ارسال خودکار سفارش‌های ووکامرس به پست‌یار</li>
          <li>ارسال خودکار مطالب منتشرشدهٔ وردپرس</li>
          <li>صفحهٔ تنظیمات فارسی و راست‌چین</li>
          <li>تست اتصال و گزارش رویدادها</li>
        </ul>
        <div className="mt-5 flex items-center gap-3 flex-wrap">
          <button
            onClick={download}
            disabled={busy}
            className="px-5 py-2.5 rounded-xl bg-white text-indigo-700 font-bold text-sm hover:bg-indigo-50 transition disabled:opacity-60"
          >
            {busy ? 'در حال آماده‌سازی...' : 'دانلود افزونه'}
          </button>
          <button
            onClick={copyLink}
            className="px-4 py-2.5 rounded-xl border border-white/40 text-white text-sm hover:bg-white/10 transition"
          >
            {copied ? 'لینک کپی شد' : 'کپی لینک دانلود'}
          </button>
          <button
            onClick={() => setOpenHelp((v) => !v)}
            className="px-4 py-2.5 rounded-xl border border-white/40 text-white text-sm hover:bg-white/10 transition"
          >
            راهنمای نصب
          </button>
        </div>
        {locked && (
          <div className="mt-4 rounded-xl bg-rose-500/90 px-4 py-3 text-sm font-medium">
            دانلود افزونه تنها برای اشتراک‌های فعال فعال است. لطفاً ابتدا اشتراک خود را فعال یا ارتقا دهید.
          </div>
        )}
        {error && (
          <div className="mt-4 rounded-xl bg-black/30 px-4 py-3 text-sm">{error}</div>
        )}
        {openHelp && (
          <ol className="mt-4 list-decimal list-inside space-y-1.5 text-sm text-white/90 bg-black/20 rounded-xl px-4 py-3">
            <li>فایل افزونه را از دکمهٔ «دانلود افزونه» دریافت کنید.</li>
            <li>در پیشخوان وردپرس به «افزونه‌ها → افزودن → بارگذاری افزونه» بروید.</li>
            <li>فایل <span dir="ltr" className="font-mono">postyar-connect.php</span> را بارگذاری و افزونه را فعال کنید.</li>
            <li>در «تنظیمات → پست‌یار» نشانی API و کلید API را وارد و ذخیره کنید.</li>
            <li>با دکمهٔ «تست اتصال» صحت اتصال را بررسی کنید.</li>
          </ol>
        )}
      </div>
    </div>
  );
}
