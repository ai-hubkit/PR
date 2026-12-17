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
