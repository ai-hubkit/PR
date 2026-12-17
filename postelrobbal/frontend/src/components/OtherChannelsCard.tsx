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
