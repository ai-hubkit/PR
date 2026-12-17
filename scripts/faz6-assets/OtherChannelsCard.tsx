const ADMIN_SETTINGS_URL = '/dashboard/admin/settings/official-bots';

export default function OtherChannelsCard() {
  return (
    <div dir="rtl" className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-sm p-5 mb-5">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="font-bold text-slate-800 dark:text-slate-100">ایتا و واتساپ — وضعیت پشتیبانی</div>
        <span className="text-xs px-2.5 py-1 rounded-full bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">اطلاع‌رسانی</span>
      </div>
      <ul className="mt-3 space-y-2 text-sm leading-6 text-slate-500 dark:text-slate-400">
        <li>
          <span className="font-medium text-slate-700 dark:text-slate-200">ایتا (ایتایار):</span>
          {' '}طبق مستند رسمی، ایتایار فقط «ارسال یک‌طرفه» را پشتیبانی می‌کند و وب‌هوک ندارد؛ برای آزمایش ارسال، توکن برنامه را از developer.eitaa.com بگیرید و از پنل مدیریت پیام آزمایشی بزنید.
        </li>
        <li>
          <span className="font-medium text-slate-700 dark:text-slate-200">واتساپ (Cloud API متا):</span>
          {' '}طبق مستند رسمی متا، کسب‌وکارهای مستقر در ایران واجد شرایط استفاده از WhatsApp Business Cloud API نیستند؛ فعال‌سازی تنها با تصمیم صریح و ثبت‌گری خارج از ایران امکان‌پذیر است.
        </li>
      </ul>
      <a
        href={ADMIN_SETTINGS_URL}
        className="inline-block mt-4 text-xs px-4 py-1.5 rounded-lg bg-indigo-600 text-white font-medium hover:bg-indigo-700 transition"
      >
        تنظیمات ربات‌های رسمی در پنل مدیریت
      </a>
    </div>
  );
}
