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
