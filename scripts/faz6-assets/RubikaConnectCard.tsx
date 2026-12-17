import { useEffect, useState } from 'react';

const STORAGE_KEY = 'postyar_rubika_card_dismissed_v1';

function pickInfo(j: any): any {
  if (!j) return null;
  const d = j.data ?? j;
  return d && d.rubika ? d.rubika : null;
}

export default function RubikaConnectCard() {
  const [username, setUsername] = useState('');
  const [visible, setVisible] = useState(true);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.localStorage.getItem(STORAGE_KEY) === '1') {
      setVisible(false);
      return;
    }
    let alive = true;
    (async () => {
      const bases = ['/api/v1', ''];
      for (const b of bases) {
        try {
          const r = await fetch(b + '/bots/official/info', { credentials: 'include' });
          if (!r.ok) continue;
          const j = await r.json().catch(() => null);
          const info = pickInfo(j);
          if (info && info.username && alive) {
            setUsername(String(info.username).replace(/^@/, ''));
            return;
          }
        } catch { /* next base */ }
      }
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
    <div dir="rtl" className="rounded-2xl border border-indigo-200 dark:border-indigo-800 bg-gradient-to-l from-indigo-50 via-white to-white dark:from-indigo-950/50 dark:via-slate-900 dark:to-slate-900 shadow-sm p-5 mb-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="font-bold text-slate-800 dark:text-slate-100">اتصال ربات رسمی روبیکا</div>
          <p className="text-sm leading-6 text-slate-500 dark:text-slate-400 mt-1">
            برای اتصال مستقیم، شناسهٔ ربات را کپی کنید، ربات را در روبیکا باز کنید و دستور <span dir="ltr" className="font-mono">/start</span> را ارسال کنید.
          </p>
        </div>
        <button onClick={dismiss} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 text-lg leading-none px-1" aria-label="بستن">×</button>
      </div>
      <div className="mt-4 flex items-center gap-2 flex-wrap">
        <code dir="ltr" className="px-3 py-1.5 rounded-lg bg-slate-900 text-slate-100 text-sm">{botId}</code>
        <button onClick={copyId} className="text-xs px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 hover:bg-white dark:hover:bg-slate-800 transition">
          {copied ? 'کپی شد' : 'کپی شناسه'}
        </button>
        <a
          href={botLink}
          target="_blank"
          rel="noreferrer"
          className="text-xs px-4 py-1.5 rounded-lg bg-indigo-600 text-white font-medium hover:bg-indigo-700 transition"
        >
          اتصال مستقیم
        </a>
      </div>
    </div>
  );
}
