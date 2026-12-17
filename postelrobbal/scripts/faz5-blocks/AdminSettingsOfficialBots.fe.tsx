import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { Button, Card, PageLoading } from '../../components/ui';
import { useToast } from '../../lib/toast';
import { errText, Toggle } from './shared';

/* ------------------------------------------------------------------ */
/* ربات رسمی — تلگرام، بله، روبیکا، ایتا (ایتایار) و وضعیت واتس‌اپ.     */
/* روبیکا: botapi.rubika.ir/v3 — توکن و یوزرنیم رمزنگاری‌شده ذخیرهٔ     */
/* دائمی می‌شوند (rubika در officialBots) و رویدادهای ورودی روبیکا     */
/* پردازش می‌شود؛ شناسایی خودکار کانال با ربات رسمی فعال می‌شود.       */
/* ایتا: eitaayar.ir — فقط ارسال یک‌طرفه، بدون وب‌هوک (مستند رسمی).    */
/* واتس‌اپ: مسیر رسمی برای ایران ineligible — فقط با تصمیم صریح ریسک. */
/* ------------------------------------------------------------------ */

interface PlatformSettingsDto {
  enabled: boolean;
  username: string | null;
  tokenSet: boolean;
}

interface OfficialBotsSettingsDto {
  telegram: PlatformSettingsDto;
  bale: PlatformSettingsDto;
  rubika: PlatformSettingsDto;
  webhookSecretSet: boolean;
}

const fieldStyle = {
  width: '100%',
  padding: '10px 12px',
  border: '1px solid #d9dfeb',
  borderRadius: 8,
  fontSize: 14,
  background: '#ffffff',
  color: '#1f2937',
  fontFamily: 'monospace',
};

const WEBHOOK_SECRET_RE = /^[A-Za-z0-9_-]{16,128}$/;

const generateSecret = () => {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let out = '';
  bytes.forEach((b) => {
    out += b.toString(16).padStart(2, '0');
  });
  return out;
};

export default function AdminSettingsOfficialBots() {
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedNote, setSavedNote] = useState(false);

  const [telegramEnabled, setTelegramEnabled] = useState(false);
  const [telegramUsername, setTelegramUsername] = useState('');
  const [telegramToken, setTelegramToken] = useState('');
  const [telegramTokenSet, setTelegramTokenSet] = useState(false);
  const [baleEnabled, setBaleEnabled] = useState(false);
  const [baleUsername, setBaleUsername] = useState('');
  const [baleToken, setBaleToken] = useState('');
  const [baleTokenSet, setBaleTokenSet] = useState(false);
  const [webhookSecret, setWebhookSecret] = useState('');
  const [webhookSecretSet, setWebhookSecretSet] = useState(false);

  const [rubikaEnabled, setRubikaEnabled] = useState(false);
  const [rubikaUsername, setRubikaUsername] = useState('');
  const [rubikaToken, setRubikaToken] = useState('');
  const [rubikaTokenSet, setRubikaTokenSet] = useState(false);
  const [eitaToken, setEitaToken] = useState('');
  const [eitaChatId, setEitaChatId] = useState('');

  const [registering, setRegistering] = useState<'telegram' | 'bale' | 'rubika' | null>(null);
  const [testingEita, setTestingEita] = useState(false);
  const [hookNote, setHookNote] = useState<Record<string, string>>({});

  const applyData = (d: OfficialBotsSettingsDto | null) => {
    if (!d) return;
    setTelegramEnabled(d.telegram?.enabled === true);
    setTelegramUsername(d.telegram?.username ?? '');
    setTelegramTokenSet(d.telegram?.tokenSet === true);
    setBaleEnabled(d.bale?.enabled === true);
    setBaleUsername(d.bale?.username ?? '');
    setBaleTokenSet(d.bale?.tokenSet === true);
    setRubikaEnabled(d.rubika?.enabled === true);
    setRubikaUsername(d.rubika?.username ?? '');
    setRubikaTokenSet(d.rubika?.tokenSet === true);
    setWebhookSecretSet(d.webhookSecretSet === true);
  };

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const d = await api.get<OfficialBotsSettingsDto>('/api/v1/admin/settings/official-bots');
        if (!alive) return;
        applyData(d);
      } catch (err) {
        if (alive) toast.error(errText(err, 'دریافت تنظیمات ربات رسمی ناموفق بود.'));
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = async () => {
    const secretValue = webhookSecret.trim();
    if (secretValue !== '' && !WEBHOOK_SECRET_RE.test(secretValue)) {
      toast.error('کلید وب‌هوک فقط می‌تواند شامل حروف انگلیسی، رقم، خط تیره (-) و زیرخط (_) باشد و طول آن باید ۱۶ تا ۱۲۸ کاراکتر باشد.');
      return;
    }
    setSaving(true);
    try {
      const telegram: Record<string, unknown> = {
        enabled: telegramEnabled,
        username: telegramUsername.trim() === '' ? null : telegramUsername.trim(),
      };
      if (telegramToken.trim() !== '') telegram.token = telegramToken.trim();
      const bale: Record<string, unknown> = {
        enabled: baleEnabled,
        username: baleUsername.trim() === '' ? null : baleUsername.trim(),
      };
      if (baleToken.trim() !== '') bale.token = baleToken.trim();
      const rubika: Record<string, unknown> = {
        enabled: rubikaEnabled,
        username: rubikaUsername.trim() === '' ? null : rubikaUsername.trim(),
      };
      if (rubikaToken.trim() !== '') rubika.token = rubikaToken.trim();
      const payload: Record<string, unknown> = { telegram, bale, rubika };
      if (secretValue !== '') payload.webhookSecret = secretValue;
      await api.put('/api/v1/admin/settings/official-bots', payload);
      toast.success('تنظیمات ربات رسمی ذخیره شد.');
      setSavedNote(true);
      setTelegramToken('');
      setBaleToken('');
      setRubikaToken('');
      setWebhookSecret('');
      const fresh = await api.get<OfficialBotsSettingsDto>('/api/v1/admin/settings/official-bots');
      applyData(fresh);
    } catch (err) {
      toast.error(errText(err, 'ذخیرهٔ تنظیمات ربات رسمی ناموفق بود.'));
    } finally {
      setSaving(false);
    }
  };

  const registerStored = async (platform: 'telegram' | 'bale') => {
    if (registering !== null) return;
    const ready = platform === 'telegram' ? telegramTokenSet : baleTokenSet;
    if (!ready || !webhookSecretSet) {
      toast.error('ابتدا توکن ربات و کلید وب‌هوک را ذخیره کنید، سپس وب‌هوک را ثبت کنید.');
      return;
    }
    setRegistering(platform);
    try {
      const res = await api.post<{ platform: string; ok: boolean; detail: string }>(
        '/api/v1/admin/settings/official-bots/webhook-register',
        { platform },
      );
      const note = res.detail || 'وب‌هوک با موفقیت ثبت شد.';
      toast.success(note);
      setHookNote((prev) => ({ ...prev, [platform]: note }));
    } catch (err) {
      const note = errText(err, 'ثبت وب‌هوک ناموفق بود.');
      toast.error(note);
      setHookNote((prev) => ({ ...prev, [platform]: note }));
    } finally {
      setRegistering(null);
    }
  };

  const registerRubika = async () => {
    if (registering !== null) return;
    if (!rubikaTokenSet || !webhookSecretSet) {
      toast.error('ابتدا توکن و یوزرنیم روبیکا و کلید وب‌هوک را «ذخیرهٔ تنظیمات» کنید، سپس وب‌هوک را ثبت کنید.');
      return;
    }
    setRegistering('rubika');
    try {
      const res = await api.post<{ platform: string; ok: boolean; detail: string }>(
        '/api/v1/admin/settings/official-bots/webhook-register',
        { platform: 'rubika' },
      );
      const note = res.detail || 'وب‌هوک روبیکا با موفقیت ثبت شد.';
      toast.success(note);
      setHookNote((prev) => ({ ...prev, rubika: note }));
    } catch (err) {
      const note = errText(err, 'ثبت وب‌هوک روبیکا ناموفق بود.');
      toast.error(note);
      setHookNote((prev) => ({ ...prev, rubika: note }));
    } finally {
      setRegistering(null);
    }
  };

  const eitaTest = async () => {
    if (testingEita) return;
    const tokenValue = eitaToken.trim();
    const chatId = eitaChatId.trim();
    if (tokenValue === '') {
      toast.error('ابتدا توکن ایتایار را وارد کنید (از developer.eitaa.com).');
      return;
    }
    if (!/^[0-9]{4,20}$/.test(chatId)) {
      toast.error('chat_id باید عددی باشد (مطابق مستند ایتایار).');
      return;
    }
    setTestingEita(true);
    try {
      const res = await api.post<{ ok: boolean; detail?: string }>(
        '/api/v1/admin/settings/official-bots/eita-test',
        { token: tokenValue, chat_id: chatId },
      );
      const note = res.detail || 'پیام آزمایشی ارسال شد.';
      toast.success('پیام آزمایشی ایتا ارسال شد.');
      setHookNote((prev) => ({ ...prev, eita: note }));
    } catch (err) {
      const note = errText(err, 'ارسال آزمایشی ایتا ناموفق بود.');
      toast.error(note);
      setHookNote((prev) => ({ ...prev, eita: note }));
    } finally {
      setTestingEita(false);
    }
  };

  if (loading) return <PageLoading />;

  return (
    <>
      <div className="adm-page-head">
        <h2>ربات رسمی</h2>
        <p>اتصال کانال با ربات رسمی پُست‌یار: تلگرام، بله، روبیکا و ایتا</p>
      </div>

      {savedNote && (
        <div className="adm-note adm-note--success" role="status">
          <span aria-hidden="true">✅</span>
          <span>تنظیمات ربات رسمی با موفقیت ذخیره شد.</span>
        </div>
      )}

      {!webhookSecretSet && (telegramEnabled || baleEnabled || rubikaEnabled) && (
        <div className="adm-note adm-note--warning" role="alert">
          <span aria-hidden="true">⚠️</span>
          <span>کلید وب‌هوک هنوز ذخیره نشده است؛ بدون آن، رویدادهای ربات رسمی پردازش نمی‌شوند.</span>
        </div>
      )}

      <Card>
        <fieldset className="adm-fset">
          <legend>کلید وب‌هوک</legend>
          <div className="adm-inline-row">
            <div>
              <div className="adm-inline-row__title">کلید تأیید وب‌هوک (مشترک بین تلگرام، بله و روبیکا)</div>
              <div className="adm-inline-row__desc">
                این کلید را خودتان می‌سازید و از هیچ پلتفرمی دریافت نمی‌شود؛ فقط حروف انگلیسی، رقم، خط تیره (-) و زیرخط (_) مجاز است و طولش باید ۱۶ تا ۱۲۸ کاراکتر باشد (قاعدهٔ تلگرام). دکمهٔ «ساخت کلید تصادفی» کلیدی کاملاً سازگار می‌سازد. پس از هر تغییر کلید، «ثبت وب‌هوک» همهٔ پلتفرم‌ها را دوباره بزنید، وگرنه رویدادهای آن پلتفرم پردازش نمی‌شوند.
                {' '}
                {webhookSecretSet ? 'کلید ذخیره شده است.' : 'هنوز کلیدی ذخیره نشده است.'}
              </div>
            </div>
          </div>
          <div style={{ marginTop: 12, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <input
              dir="ltr"
              style={{ ...fieldStyle, flex: '1 1 240px' }}
              type="password"
              placeholder="webhook secret"
              value={webhookSecret}
              onChange={(e) => setWebhookSecret(e.target.value)}
              autoComplete="new-password"
            />
            <Button onClick={() => setWebhookSecret(generateSecret())}>ساخت کلید تصادفی</Button>
          </div>
        </fieldset>
      </Card>

      <Card>
        <fieldset className="adm-fset">
          <legend>ربات رسمی تلگرام</legend>
          <div className="adm-inline-row">
            <div>
              <div className="adm-inline-row__title">اتصال سریع با ربات رسمی تلگرام</div>
              <div className="adm-inline-row__desc">
                توکن را از BotFather بگیرید و یوزرنیم ربات را بدون @ وارد کنید.
                {' '}
                {telegramTokenSet ? 'توکن ذخیره شده است.' : 'هنوز توکنی ذخیره نشده است.'}
              </div>
            </div>
            <Toggle checked={telegramEnabled} onChange={setTelegramEnabled} label="ربات رسمی تلگرام" />
          </div>
          <div style={{ marginTop: 12, display: 'grid', gap: 10 }}>
            <input dir="ltr" style={fieldStyle} placeholder="@bot_username" value={telegramUsername} onChange={(e) => setTelegramUsername(e.target.value)} />
            <input dir="ltr" style={fieldStyle} type="password" placeholder="bot token" value={telegramToken} onChange={(e) => setTelegramToken(e.target.value)} autoComplete="new-password" />
          </div>
          <div style={{ marginTop: 12, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <Button onClick={() => void registerStored('telegram')} loading={registering === 'telegram'}>
              ثبت وب‌هوک تلگرام
            </Button>
            {!telegramTokenSet && <span style={{ fontSize: 12, color: '#64748b' }}>برای ثبت وب‌هوک، اول توکن را ذخیره کنید.</span>}
          </div>
          {hookNote.telegram && (
            <div dir="ltr" style={{ marginTop: 8, fontSize: 12.5, color: '#475569', wordBreak: 'break-all' }}>{hookNote.telegram}</div>
          )}
        </fieldset>

        <fieldset className="adm-fset">
          <legend>ربات رسمی بله (Bale)</legend>
          <div className="adm-inline-row">
            <div>
              <div className="adm-inline-row__title">اتصال سریع با ربات رسمی بله</div>
              <div className="adm-inline-row__desc">
                همان رفتار تلگرام، برای کاربرانی که کانالشان در بله است.
                {' '}
                {baleTokenSet ? 'توکن ذخیره شده است.' : 'هنوز توکنی ذخیره نشده است.'}
              </div>
            </div>
            <Toggle checked={baleEnabled} onChange={setBaleEnabled} label="ربات رسمی بله" />
          </div>
          <div style={{ marginTop: 12, display: 'grid', gap: 10 }}>
            <input dir="ltr" style={fieldStyle} placeholder="@bot_username" value={baleUsername} onChange={(e) => setBaleUsername(e.target.value)} />
            <input dir="ltr" style={fieldStyle} type="password" placeholder="bot token" value={baleToken} onChange={(e) => setBaleToken(e.target.value)} autoComplete="new-password" />
          </div>
          <div style={{ marginTop: 12, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <Button onClick={() => void registerStored('bale')} loading={registering === 'bale'}>
              ثبت وب‌هوک بله
            </Button>
            {!baleTokenSet && <span style={{ fontSize: 12, color: '#64748b' }}>برای ثبت وب‌هوک، اول توکن را ذخیره کنید.</span>}
          </div>
          {hookNote.bale && (
            <div dir="ltr" style={{ marginTop: 8, fontSize: 12.5, color: '#475569', wordBreak: 'break-all' }}>{hookNote.bale}</div>
          )}
        </fieldset>
      </Card>

      <Card>
        <fieldset className="adm-fset">
          <legend>ربات رسمی روبیکا</legend>
          <div className="adm-inline-row">
            <div>
              <div className="adm-inline-row__title">ربات رسمی روبیکا + ثبت وب‌هوک (updateBotEndpoints)</div>
              <div className="adm-inline-row__desc">
                توکن را از BotFather روبیکا بگیرید و یوزرنیم ربات را بدون @ وارد کنید و «ذخیرهٔ تنظیمات» را بزنید؛ توکن رمزنگاری‌شده ذخیرهٔ دائمی می‌شود. با ذخیرهٔ توکن و یوزرنیم، گزینهٔ «اتصال با ربات رسمی پُست‌یار» برای کانال‌های روبیکا در داشبورد کاربران فعال می‌شود و یوزرنیم ربات همان‌جا شفاف نمایش داده می‌شود. سپس «ثبت وب‌هوک روبیکا» را بزنید تا دستورهای اتصال کاربران به پُست‌یار برسد.
                {' '}
                {rubikaTokenSet ? 'توکن ذخیره شده است.' : 'هنوز توکنی ذخیره نشده است.'}
              </div>
            </div>
            <Toggle checked={rubikaEnabled} onChange={setRubikaEnabled} label="ربات رسمی روبیکا" />
          </div>
          <div style={{ marginTop: 12, display: 'grid', gap: 10 }}>
            <input dir="ltr" style={fieldStyle} placeholder="@bot_username" value={rubikaUsername} onChange={(e) => setRubikaUsername(e.target.value)} />
            <input dir="ltr" style={fieldStyle} type="password" placeholder="rubika bot token" value={rubikaToken} onChange={(e) => setRubikaToken(e.target.value)} autoComplete="new-password" />
          </div>
          <div style={{ marginTop: 12, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <Button onClick={() => void registerRubika()} loading={registering === 'rubika'}>
              ثبت وب‌هوک روبیکا
            </Button>
            {!rubikaTokenSet && <span style={{ fontSize: 12, color: '#64748b' }}>برای ثبت وب‌هوک، اول توکن و یوزرنیم را ذخیره کنید.</span>}
          </div>
          {hookNote.rubika && (
            <div dir="ltr" style={{ marginTop: 8, fontSize: 12.5, color: '#475569', wordBreak: 'break-all' }}>{hookNote.rubika}</div>
          )}
        </fieldset>

        <fieldset className="adm-fset">
          <legend>ایتا (ایتایار — ارسال یک‌طرفه)</legend>
          <div className="adm-inline-row">
            <div>
              <div className="adm-inline-row__title">ارسال پیام آزمایشی با API ایتایار</div>
              <div className="adm-inline-row__desc">
                ایتا برخلاف تلگرام/بله وب‌هوک ندارد؛ ایتایار فقط ارسال یک‌طرفه به کاربرانِ رضایت‌داده با سهمیهٔ روزانه را پشتیبانی می‌کند. توکن را از developer.eitaa.com (بخش ثبت و مدیریت برنامه) بگیرید و با یک chat_id عددی ارسال را آزمایش کنید؛ در گام بعد به اعلان‌های سیستم وصل می‌شود.
              </div>
            </div>
          </div>
          <div style={{ marginTop: 12, display: 'grid', gap: 10 }}>
            <input dir="ltr" style={fieldStyle} type="password" placeholder="eitaayar app token" value={eitaToken} onChange={(e) => setEitaToken(e.target.value)} autoComplete="new-password" />
            <input dir="ltr" style={fieldStyle} placeholder="chat_id (numeric, e.g. 279058397)" value={eitaChatId} onChange={(e) => setEitaChatId(e.target.value)} />
          </div>
          <div style={{ marginTop: 12, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <Button onClick={() => void eitaTest()} loading={testingEita}>
              ارسال پیام آزمایشی
            </Button>
          </div>
          {hookNote.eita && (
            <div dir="ltr" style={{ marginTop: 8, fontSize: 12.5, color: '#475569', wordBreak: 'break-all' }}>{hookNote.eita}</div>
          )}
        </fieldset>
      </Card>

      <Card>
        <fieldset className="adm-fset">
          <legend>واتس‌اپ (غیرفعال — نیاز به تصمیم شما)</legend>
          <div className="adm-inline-row">
            <div>
              <div className="adm-inline-row__title">دو مسیر ممکن، هیچ‌کدام بی‌ریسک</div>
              <div className="adm-inline-row__desc">
                ۱) WhatsApp Business Cloud API رسمی متا: طبق مستند رسمی متا، کسب‌وکارهای مستقر در ایران واجد شرایط استفاده نیستند؛ فقط با شماره و کسب‌وکار ثبت‌شده در کشورهای مجاز. ۲) مسیر غیررسمی (اتوماسیون وب): نقض شرایط استفادهٔ واتس‌اپ است و ریسک بن سنگین شماره دارد؛ فقط با تأیید صریح شما پیاده‌سازی می‌شود. تا آن زمان این بخش فعال نمی‌شود.
              </div>
            </div>
          </div>
        </fieldset>
      </Card>

      <Card className="adm-savebar">
        <p className="adm-savebar__hint">
          توکن‌ها و کلید وب‌هوک رمزنگاری‌شده ذخیره می‌شوند و هرگز نمایش داده نمی‌شوند؛ برای تغییر، مقدار جدید را وارد کنید. خالی گذاشتن فیلدها یعنی بدون تغییر. پس از ذخیره، برای هر پلتفرم دکمهٔ مربوطه را بزنید.
        </p>
        <Button onClick={() => void save()} loading={saving}>ذخیرهٔ تنظیمات</Button>
      </Card>
    </>
  );
}

