import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Modal, Button, Field, Input } from './ui';
import { CaptchaField, type CaptchaHandle, type CaptchaValue } from './CaptchaField';
import { api, setCsrfToken, ApiRequestError, type MeResponse } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useToast } from '../lib/toast';
import { toLatinDigits } from '../lib/format';

interface AuthModalProps {
  open: boolean;
  mode: 'login' | 'register' | 'forgot';
  onModeChange: (mode: 'login' | 'register' | 'forgot') => void;
  onClose: () => void;
}

const BUSINESS_TYPES = [
  'فروشگاهی', 'خدماتی', 'آموزشی', 'رسانه‌ای و خبری', 'فناوری اطلاعات', 'نرخ و بازار مالی', 'سایر',
];

/* Public security settings control whether registration is open.
   CAPTCHA remains a mandatory security requirement and is intentionally not optional. */
interface SecuritySettings {
  registrationEnabled: boolean;
  captchaEnabled: boolean;
}

let securityCache: SecuritySettings | null = null;

export function AuthModal({ open, mode, onModeChange, onClose }: AuthModalProps) {
  const [security, setSecurity] = useState<SecuritySettings | null>(securityCache);

  useEffect(() => {
    if (!open) return;
    if (securityCache) {
      setSecurity(securityCache);
      return;
    }
    let alive = true;
    api
      .get<SecuritySettings>('/api/v1/settings/security')
      .then((d) => {
        const s: SecuritySettings = {
          registrationEnabled: d.registrationEnabled !== false,
          captchaEnabled: d.captchaEnabled !== false,
        };
        securityCache = s;
        if (alive) setSecurity(s);
      })
      .catch(() => undefined); // endpoint failed → keep both enabled (current behavior)
    return () => {
      alive = false;
    };
  }, [open]);

  // CAPTCHA is mandatory for login/register/password recovery. Keep this hard requirement
  // independent of the optional legacy settings endpoint so the working CAPTCHA path cannot regress.
  const captchaEnabled = true;
  const registrationEnabled = security?.registrationEnabled ?? true;

  return (
    <Modal open={open} onClose={onClose} title={mode === 'login' ? 'ورود به حساب کاربری' : mode === 'register' ? 'ساخت حساب جدید' : 'بازیابی رمز عبور'}>
      {/* key={mode} → fresh captcha challenge whenever the form switches */}
      {mode === 'login' && <LoginForm key="login" onModeChange={onModeChange} onClose={onClose} captchaEnabled={captchaEnabled} />}
      {mode === 'register' && <RegisterForm key="register" onModeChange={onModeChange} onClose={onClose} captchaEnabled={captchaEnabled} registrationEnabled={registrationEnabled} />}
      {mode === 'forgot' && <ForgotForm onModeChange={onModeChange} captchaEnabled={captchaEnabled} />}
    </Modal>
  );
}

type LoginResponse =
  | MeResponse
  | { twoFactorRequired: true; challengeToken: string; mobileMasked: string; expiresInSeconds: number; resendCooldownSeconds: number };

type RegisterResponse = MeResponse & {
  mobileVerificationRequired?: boolean;
  mobileMasked?: string;
  resendCooldownSeconds?: number;
};

function useCountdown(initial = 0) {
  const [seconds, setSeconds] = useState(initial);
  useEffect(() => {
    if (seconds <= 0) return;
    const t = window.setTimeout(() => setSeconds((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [seconds]);
  return [seconds, setSeconds] as const;
}

function LoginForm({ onModeChange, onClose, captchaEnabled }: { onModeChange: (m: 'login' | 'register' | 'forgot') => void; onClose: () => void; captchaEnabled: boolean }) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [captcha, setCaptcha] = useState<CaptchaValue | null>(null);
  const [captchaError, setCaptchaError] = useState('');
  const captchaRef = useRef<CaptchaHandle>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [twoFactor, setTwoFactor] = useState<{ challengeToken: string; mobileMasked: string } | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [resendCooldown, setResendCooldown] = useCountdown(0);
  const [resending, setResending] = useState(false);
  const { refresh } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  async function completeLogin(data: MeResponse) {
    setCsrfToken(data.csrfToken);
    await refresh();
    onClose();
    const isStaff = data.user.role === 'SUPER_ADMIN' || data.user.role === 'SUPPORT';
    navigate(isStaff ? '/dashboard/admin' : '/dashboard', { replace: true });
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (captchaEnabled && (!captcha?.captchaId || !captcha.captchaText.trim())) {
      setCaptchaError('کد امنیتی را وارد کنید.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const payload: Record<string, unknown> = { identifier, password };
      if (captchaEnabled && captcha) {
        payload.captchaId = captcha.captchaId;
        payload.captchaText = captcha.captchaText;
      }
      const data = await api.post<LoginResponse>('/api/v1/auth/login', payload);
      if ('twoFactorRequired' in data && data.twoFactorRequired) {
        setTwoFactor({ challengeToken: data.challengeToken, mobileMasked: data.mobileMasked });
        setOtpCode('');
        setResendCooldown(data.resendCooldownSeconds ?? 60);
        return;
      }
      await completeLogin(data as MeResponse);
    } catch (err) {
      const msg = err instanceof ApiRequestError ? err.message : 'ورود ناموفق بود.';
      // Every failed attempt consumed the one-time challenge → always refresh;
      // captcha-specific errors also show inline on the field (item 15)
      if (captchaEnabled) {
        captchaRef.current?.refresh();
        setCaptcha(null);
      }
      if (msg.includes('کد امنیتی')) {
        setCaptchaError(msg);
      } else {
        setError(msg);
      }
    } finally {
      setBusy(false);
    }
  }

  async function submit2fa(e: FormEvent) {
    e.preventDefault();
    if (!twoFactor) return;
    const clean = toLatinDigits(otpCode).replace(/\D/g, '');
    if (clean.length < 4) {
      setError('کد تأیید پیامکی را وارد کنید.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const data = await api.post<MeResponse>('/api/v1/auth/login/2fa', {
        challengeToken: twoFactor.challengeToken,
        code: clean,
      });
      await completeLogin(data);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'کد تأیید نادرست یا منقضی است.');
    } finally {
      setBusy(false);
    }
  }

  async function resend2fa() {
    if (!twoFactor || resendCooldown > 0 || resending) return;
    setResending(true);
    setError('');
    try {
      const d = await api.post<{ resendCooldownSeconds?: number }>('/api/v1/auth/login/2fa/resend', {
        challengeToken: twoFactor.challengeToken,
      });
      setResendCooldown(d.resendCooldownSeconds ?? 60);
      toast.success('کد تأیید جدید پیامک شد.');
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'ارسال مجدد کد انجام نشد.');
    } finally {
      setResending(false);
    }
  }

  if (twoFactor) {
    return (
      <form onSubmit={submit2fa} noValidate>
        <p style={{ fontSize: 13.5, color: 'var(--text-2)', lineHeight: 1.9, marginBottom: 14 }}>
          ورود دومرحله‌ای برای حساب شما فعال است. کد ۶ رقمی ارسال‌شده به شمارهٔ{' '}
          <strong dir="ltr">{twoFactor.mobileMasked}</strong> را وارد کنید.
        </p>
        <Field label="کد تأیید پیامکی" required>
          <Input
            dir="ltr"
            style={{ textAlign: 'center', letterSpacing: 6, fontSize: 18, fontWeight: 700 }}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={otpCode}
            onChange={(e) => setOtpCode(toLatinDigits(e.target.value).replace(/\D/g, '').slice(0, 6))}
            placeholder="------"
            autoFocus
          />
        </Field>
        {error && <p className="field-error" style={{ marginBottom: 10 }} role="alert">{error}</p>}
        <Button type="submit" block loading={busy}>تأیید و ورود</Button>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 14, fontSize: 13 }}>
          <button
            type="button"
            disabled={resendCooldown > 0 || resending}
            style={{ background: 'none', border: 'none', color: resendCooldown > 0 ? 'var(--text-2)' : 'var(--brand)', fontWeight: 600 }}
            onClick={() => void resend2fa()}
          >
            {resendCooldown > 0 ? `ارسال مجدد (${resendCooldown} ثانیه)` : resending ? 'در حال ارسال...' : 'ارسال مجدد کد'}
          </button>
          <button
            type="button"
            style={{ background: 'none', border: 'none', color: 'var(--brand)', fontWeight: 600 }}
            onClick={() => {
              setTwoFactor(null);
              setError('');
              setOtpCode('');
            }}
          >
            بازگشت به فرم ورود
          </button>
        </div>
      </form>
    );
  }

  return (
    <form onSubmit={submit} noValidate>
      <Field label="ایمیل یا شمارهٔ موبایل" required>
        <Input value={identifier} onChange={(e) => setIdentifier(e.target.value)} autoComplete="username" required />
      </Field>
      <Field label="رمز عبور" required>
        <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
      </Field>
      {captchaEnabled && (
        <CaptchaField
          ref={captchaRef}
          onChange={(v) => {
            setCaptcha(v);
            setCaptchaError('');
          }}
          invalidToken={captchaError}
        />
      )}
      {error && <p className="field-error" style={{ marginBottom: 10 }} role="alert">{error}</p>}
      <Button type="submit" block loading={busy}>ورود</Button>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 14, fontSize: 13 }}>
        <button type="button" className="btn-soft" style={{ background: 'none', border: 'none', color: 'var(--brand)', fontWeight: 600 }} onClick={() => onModeChange('forgot')}>
          رمز عبور را فراموش کرده‌اید؟
        </button>
        <button type="button" style={{ background: 'none', border: 'none', color: 'var(--brand)', fontWeight: 600 }} onClick={() => onModeChange('register')}>
          ساخت حساب جدید
        </button>
      </div>
    </form>
  );
}

function RegisterForm({ onModeChange, onClose, captchaEnabled, registrationEnabled }: { onModeChange: (m: 'login' | 'register' | 'forgot') => void; onClose: () => void; captchaEnabled: boolean; registrationEnabled: boolean }) {
  const [form, setForm] = useState({
    firstName: '', lastName: '', mobile: '', email: '', businessName: '', businessType: BUSINESS_TYPES[0], password: '', passwordRepeat: '', referralCode: '',
  });
  const [captcha, setCaptcha] = useState<CaptchaValue | null>(null);
  const [captchaError, setCaptchaError] = useState('');
  const captchaRef = useRef<CaptchaHandle>(null);
  const [acceptTerms, setAcceptTerms] = useState(false);
  const referralFromUrl = new URLSearchParams(window.location.search).get('ref') ?? '';
  useEffect(() => {
    if (referralFromUrl) setForm((f) => f.referralCode ? f : { ...f, referralCode: referralFromUrl.slice(0, 32) });
  }, [referralFromUrl]);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pendingMobileVerify, setPendingMobileVerify] = useState<{ mobileMasked: string } | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [otpError, setOtpError] = useState('');
  const [resendCooldown, setResendCooldown] = useCountdown(0);
  const [resending, setResending] = useState(false);
  const { refresh } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const set = (key: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  function validate(): boolean {
    if (!registrationEnabled) return false;
    const errs: Record<string, string> = {};
    if (!form.firstName.trim()) errs.firstName = 'نام را وارد کنید.';
    if (!form.lastName.trim()) errs.lastName = 'نام خانوادگی را وارد کنید.';
    if (!/^09\d{9}$/.test(toLatinDigits(form.mobile).replace(/\s/g, ''))) errs.mobile = 'شمارهٔ موبایل معتبر نیست (مثال: ۰۹۱۲۳۴۵۶۷۸۹).';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email)) errs.email = 'ایمیل معتبر نیست.';
    if (!form.businessName.trim()) errs.businessName = 'نام کسب‌وکار را وارد کنید.';
    if (form.referralCode.trim().length > 32) errs.referralCode = 'کد معرف نامعتبر است.';
    if (form.password.length < 8 || !/[a-zA-Z]/.test(form.password) || !/\d/.test(form.password)) errs.password = 'رمز عبور باید حداقل ۸ کاراکتر و شامل حرف و عدد باشد.';
    if (form.password !== form.passwordRepeat) errs.passwordRepeat = 'تکرار رمز عبور مطابقت ندارد.';
    if (!acceptTerms) errs.acceptTerms = 'پذیرش قوانین الزامی است.';
    let valid = Object.keys(errs).length === 0;
    if (captchaEnabled && (!captcha?.captchaId || !captcha.captchaText.trim())) {
      setCaptchaError('کد امنیتی را وارد کنید.');
      valid = false;
    }
    setErrors(errs);
    return valid;
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!registrationEnabled) return;
    if (!validate()) return;
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        ...form,
        mobile: toLatinDigits(form.mobile).replace(/\s/g, ''),
        acceptTerms,
        ...(form.referralCode.trim() ? { referralCode: form.referralCode.trim() } : {}),
      };
      if (captchaEnabled && captcha) {
        payload.captchaId = captcha.captchaId;
        payload.captchaText = captcha.captchaText;
      }
      const data = await api.post<RegisterResponse>('/api/v1/auth/register', payload);
      setCsrfToken(data.csrfToken);
      if (data.mobileVerificationRequired) {
        setPendingMobileVerify({ mobileMasked: data.mobileMasked ?? '' });
        setOtpCode('');
        setOtpError('');
        setResendCooldown(data.resendCooldownSeconds ?? 60);
        return;
      }
      await refresh();
      toast.success('حساب شما با موفقیت ساخته شد. خوش آمدید!');
      onClose();
      navigate('/dashboard', { replace: true });
    } catch (err) {
      const msg = err instanceof ApiRequestError ? err.message : 'ثبت‌نام ناموفق بود.';
      // Every failed attempt consumed the one-time challenge → always refresh;
      // captcha-specific errors also show inline on the field (item 15)
      if (captchaEnabled) {
        captchaRef.current?.refresh();
        setCaptcha(null);
      }
      if (msg.includes('کد امنیتی')) {
        setCaptchaError(msg);
      } else {
        setErrors({ form: msg });
      }
    } finally {
      setBusy(false);
    }
  }

  async function verifyRegisteredMobile(e: FormEvent) {
    e.preventDefault();
    const clean = toLatinDigits(otpCode).replace(/\D/g, '');
    if (clean.length < 4) {
      setOtpError('کد تأیید پیامکی را وارد کنید.');
      return;
    }
    setBusy(true);
    setOtpError('');
    try {
      await api.post('/api/v1/auth/mobile/verify', { code: clean });
      await refresh();
      toast.success('شمارهٔ موبایل تأیید شد و حساب شما با موفقیت فعال گردید. خوش آمدید!');
      onClose();
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setOtpError(err instanceof ApiRequestError ? err.message : 'تأیید کد ناموفق بود.');
    } finally {
      setBusy(false);
    }
  }

  async function resendRegisterOtp() {
    if (resendCooldown > 0 || resending) return;
    setResending(true);
    setOtpError('');
    try {
      const d = await api.post<{ resendCooldownSeconds?: number }>('/api/v1/auth/mobile/send-code');
      setResendCooldown(d.resendCooldownSeconds ?? 60);
      toast.success('کد تأیید جدید پیامک شد.');
    } catch (err) {
      setOtpError(err instanceof ApiRequestError ? err.message : 'ارسال مجدد کد انجام نشد.');
    } finally {
      setResending(false);
    }
  }

  if (pendingMobileVerify) {
    return (
      <form onSubmit={verifyRegisteredMobile} noValidate>
        <p style={{ fontSize: 13.5, color: 'var(--text-2)', lineHeight: 1.9, marginBottom: 14 }}>
          ثبت‌نام اولیه شما با موفقیت انجام شد. برای تکمیل ثبت‌نام و ورود به پنل، کد ۶ رقمی پیامک‌شده به شمارهٔ{' '}
          <strong dir="ltr">{pendingMobileVerify.mobileMasked}</strong> را وارد کنید.
        </p>
        <Field label="کد تأیید موبایل" required error={otpError}>
          <Input
            dir="ltr"
            style={{ textAlign: 'center', letterSpacing: 6, fontSize: 18, fontWeight: 700 }}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={otpCode}
            onChange={(e) => setOtpCode(toLatinDigits(e.target.value).replace(/\D/g, '').slice(0, 6))}
            placeholder="------"
            autoFocus
            error={Boolean(otpError)}
          />
        </Field>
        <Button type="submit" block loading={busy}>تأیید موبایل و ورود به پنل</Button>
        <div style={{ textAlign: 'center', marginTop: 14, fontSize: 13 }}>
          <button
            type="button"
            disabled={resendCooldown > 0 || resending}
            style={{ background: 'none', border: 'none', color: resendCooldown > 0 ? 'var(--text-2)' : 'var(--brand)', fontWeight: 600 }}
            onClick={() => void resendRegisterOtp()}
          >
            {resendCooldown > 0 ? `ارسال مجدد کد (${resendCooldown} ثانیه)` : resending ? 'در حال ارسال...' : 'ارسال مجدد کد تأیید'}
          </button>
        </div>
      </form>
    );
  }

  return (
    <form onSubmit={submit} noValidate>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <Field label="نام" required error={errors.firstName}>
          <Input value={form.firstName} onChange={set('firstName')} error={!!errors.firstName} />
        </Field>
        <Field label="نام خانوادگی" required error={errors.lastName}>
          <Input value={form.lastName} onChange={set('lastName')} error={!!errors.lastName} />
        </Field>
      </div>
      <Field label="موبایل" required error={errors.mobile}>
        <Input value={form.mobile} onChange={set('mobile')} inputMode="tel" placeholder="۰۹۱۲۳۴۵۶۷۸۹" error={!!errors.mobile} />
      </Field>
      <Field label="ایمیل" required error={errors.email}>
        <Input type="email" value={form.email} onChange={set('email')} error={!!errors.email} />
      </Field>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <Field label="نام کسب‌وکار" required error={errors.businessName}>
          <Input value={form.businessName} onChange={set('businessName')} error={!!errors.businessName} />
        </Field>
        <Field label="نوع فعالیت" required>
          <select className="select" value={form.businessType} onChange={set('businessType')}>
            {BUSINESS_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </Field>
      </div>
      <Field label="کد معرف" error={errors.referralCode} hint="اختیاری؛ در صورت داشتن کد معرف وارد کنید">
        <Input value={form.referralCode} onChange={set('referralCode')} error={!!errors.referralCode} maxLength={32} autoComplete="off" placeholder="کد معرف" />
      </Field>
      <Field label="رمز عبور" required error={errors.password} hint="حداقل ۸ کاراکتر شامل حرف و عدد">
        <Input type="password" value={form.password} onChange={set('password')} error={!!errors.password} autoComplete="new-password" />
      </Field>
      <Field label="تکرار رمز عبور" required error={errors.passwordRepeat}>
        <Input type="password" value={form.passwordRepeat} onChange={set('passwordRepeat')} error={!!errors.passwordRepeat} autoComplete="new-password" />
      </Field>
      {!registrationEnabled && (
        <div
          role="alert"
          style={{
            background: 'var(--warning-soft)', color: 'var(--warning)', border: '1px solid rgba(217, 119, 6, 0.25)',
            borderRadius: 12, padding: '11px 14px', fontSize: 13, fontWeight: 600, marginBottom: 12, display: 'flex', gap: 9,
          }}
        >
          <span aria-hidden="true">⚠️</span>
          <span>ثبت‌نام موقتاً غیرفعال است.</span>
        </div>
      )}
      {captchaEnabled && (
        <CaptchaField
          ref={captchaRef}
          onChange={(v) => {
            setCaptcha(v);
            setCaptchaError('');
          }}
          invalidToken={captchaError}
        />
      )}
      <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 13, marginBottom: 14, cursor: 'pointer' }}>
        <input type="checkbox" checked={acceptTerms} onChange={(e) => setAcceptTerms(e.target.checked)} style={{ marginTop: 4 }} />
        <span>
          <a href="/terms" target="_blank" rel="noreferrer">قوانین و مقررات</a> پُست‌یار را می‌پذیرم.
          {errors.acceptTerms && <span className="field-error"> {errors.acceptTerms}</span>}
        </span>
      </label>
      {errors.form && <p className="field-error" style={{ marginBottom: 10 }} role="alert">{errors.form}</p>}
      <Button type="submit" block loading={busy} disabled={!registrationEnabled}>ساخت حساب رایگان</Button>
      <div style={{ textAlign: 'center', marginTop: 14, fontSize: 13 }}>
        حساب دارید؟{' '}
        <button type="button" style={{ background: 'none', border: 'none', color: 'var(--brand)', fontWeight: 600 }} onClick={() => onModeChange('login')}>
          وارد شوید
        </button>
      </div>
    </form>
  );
}

function ForgotForm({ onModeChange, captchaEnabled }: { onModeChange: (m: 'login' | 'register' | 'forgot') => void; captchaEnabled: boolean }) {
  const [channel, setChannel] = useState<'email' | 'sms'>('sms');
  const [email, setEmail] = useState('');
  const [mobile, setMobile] = useState('');
  const [smsStep, setSmsStep] = useState<'request' | 'confirm'>('request');
  const [smsChallenge, setSmsChallenge] = useState<{ challengeToken: string; mobile: string; mobileMasked: string } | null>(null);
  const [smsCode, setSmsCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [repeatPassword, setRepeatPassword] = useState('');
  const [captcha, setCaptcha] = useState<CaptchaValue | null>(null);
  const [captchaError, setCaptchaError] = useState('');
  const [requestError, setRequestError] = useState('');
  const captchaRef = useRef<CaptchaHandle>(null);
  const [sent, setSent] = useState(false);
  const [smsDone, setSmsDone] = useState(false);
  const [busy, setBusy] = useState(false);

  function switchChannel(next: 'email' | 'sms') {
    if (next === channel) return;
    setChannel(next);
    setCaptcha(null);
    setCaptchaError('');
    setRequestError('');
    setSmsStep('request');
    setSmsChallenge(null);
    setSent(false);
    setSmsDone(false);
  }

  async function submitEmail(e: FormEvent) {
    e.preventDefault();
    if (captchaEnabled && (!captcha?.captchaId || !captcha.captchaText.trim())) {
      setCaptchaError('کد امنیتی را وارد کنید.');
      return;
    }
    setBusy(true);
    setCaptchaError('');
    setRequestError('');
    try {
      const payload: Record<string, unknown> = { email };
      if (captchaEnabled && captcha) {
        payload.captchaId = captcha.captchaId;
        payload.captchaText = captcha.captchaText;
      }
      await api.post('/api/v1/auth/password-reset', payload);
      setSent(true);
    } catch (err) {
      const msg = err instanceof ApiRequestError ? err.message : '';
      if (captchaEnabled) {
        captchaRef.current?.refresh();
        setCaptcha(null);
      }
      if (msg.includes('کد امنیتی')) {
        setCaptchaError(msg);
        setRequestError('');
      } else {
        // Surface infrastructure failures without revealing whether an account exists.
        setRequestError('در حال حاضر درخواست بازیابی انجام نشد. چند دقیقه دیگر دوباره تلاش کنید.');
      }
    } finally {
      setBusy(false);
    }
  }

  async function submitSmsRequest(e: FormEvent) {
    e.preventDefault();
    const cleanMobile = toLatinDigits(mobile).replace(/\s/g, '');
    if (!/^09\d{9}$/.test(cleanMobile)) {
      setRequestError('شمارهٔ موبایل معتبر نیست (مثال: ۰۹۱۲۳۴۵۶۷۸۹).');
      return;
    }
    if (captchaEnabled && (!captcha?.captchaId || !captcha.captchaText.trim())) {
      setCaptchaError('کد امنیتی را وارد کنید.');
      return;
    }
    setBusy(true);
    setCaptchaError('');
    setRequestError('');
    try {
      const payload: Record<string, unknown> = { mobile: cleanMobile };
      if (captchaEnabled && captcha) {
        payload.captchaId = captcha.captchaId;
        payload.captchaText = captcha.captchaText;
      }
      const d = await api.post<{ challengeToken: string; mobileMasked: string }>('/api/v1/auth/password-reset/sms', payload);
      setSmsChallenge({ challengeToken: d.challengeToken, mobile: cleanMobile, mobileMasked: d.mobileMasked });
      setSmsCode('');
      setNewPassword('');
      setRepeatPassword('');
      setSmsStep('confirm');
    } catch (err) {
      const msg = err instanceof ApiRequestError ? err.message : '';
      if (captchaEnabled) {
        captchaRef.current?.refresh();
        setCaptcha(null);
      }
      if (msg.includes('کد امنیتی')) {
        setCaptchaError(msg);
        setRequestError('');
      } else {
        setRequestError(msg || 'در حال حاضر درخواست بازیابی پیامکی انجام نشد. دقایقی دیگر تلاش کنید یا از بازیابی ایمیلی استفاده کنید.');
      }
    } finally {
      setBusy(false);
    }
  }

  async function submitSmsConfirm(e: FormEvent) {
    e.preventDefault();
    if (!smsChallenge) return;
    const cleanCode = toLatinDigits(smsCode).replace(/\D/g, '');
    if (cleanCode.length < 4) {
      setRequestError('کد بازیابی پیامکی را وارد کنید.');
      return;
    }
    if (newPassword.length < 8 || !/[a-zA-Z\u0600-\u06FF]/.test(newPassword) || !/\d/.test(newPassword)) {
      setRequestError('رمز عبور باید حداقل ۸ کاراکتر و شامل حرف و عدد باشد.');
      return;
    }
    if (newPassword !== repeatPassword) {
      setRequestError('تکرار رمز عبور مطابقت ندارد.');
      return;
    }
    setBusy(true);
    setRequestError('');
    try {
      await api.post('/api/v1/auth/password-reset/sms/confirm', {
        challengeToken: smsChallenge.challengeToken,
        mobile: smsChallenge.mobile,
        code: cleanCode,
        password: newPassword,
      });
      setSmsDone(true);
    } catch (err) {
      setRequestError(err instanceof ApiRequestError ? err.message : 'بازیابی رمز عبور ناموفق بود.');
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <div style={{ textAlign: 'center', padding: '10px 0' }}>
        <div style={{ fontSize: 40, marginBottom: 10 }} aria-hidden="true">📧</div>
        <p style={{ color: 'var(--text-2)', marginBottom: 18 }}>
          اگر این ایمیل در سیستم ثبت باشد، راهنمای بازیابی برای شما ارسال می‌شود.
        </p>
        <Button variant="ghost" onClick={() => onModeChange('login')}>بازگشت به ورود</Button>
      </div>
    );
  }

  if (smsDone) {
    return (
      <div style={{ textAlign: 'center', padding: '10px 0' }}>
        <div style={{ fontSize: 40, marginBottom: 10 }} aria-hidden="true">✓</div>
        <p style={{ color: 'var(--text-2)', marginBottom: 18 }}>
          رمز عبور حساب شما با موفقیت تغییر کرد. اکنون می‌توانید با رمز عبور جدید وارد شوید.
        </p>
        <Button block onClick={() => onModeChange('login')}>ورود به حساب</Button>
      </div>
    );
  }

  return (
    <div>
      {!(channel === 'sms' && smsStep === 'confirm') && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 14 }}>
          <button
            type="button"
            onClick={() => switchChannel('sms')}
            style={{
              padding: '8px 10px',
              borderRadius: 10,
              border: '1px solid',
              borderColor: channel === 'sms' ? 'var(--brand)' : 'var(--border)',
              background: channel === 'sms' ? 'var(--brand-soft)' : 'transparent',
              color: channel === 'sms' ? 'var(--brand-strong, var(--brand))' : 'var(--text-2)',
              fontWeight: 700,
              fontSize: 13,
              cursor: 'pointer',
            }}
          >
            بازیابی با پیامک
          </button>
          <button
            type="button"
            onClick={() => switchChannel('email')}
            style={{
              padding: '8px 10px',
              borderRadius: 10,
              border: '1px solid',
              borderColor: channel === 'email' ? 'var(--brand)' : 'var(--border)',
              background: channel === 'email' ? 'var(--brand-soft)' : 'transparent',
              color: channel === 'email' ? 'var(--brand-strong, var(--brand))' : 'var(--text-2)',
              fontWeight: 700,
              fontSize: 13,
              cursor: 'pointer',
            }}
          >
            بازیابی با ایمیل
          </button>
        </div>
      )}

      {channel === 'email' ? (
        <form onSubmit={submitEmail} noValidate>
          <Field label="ایمیل حساب کاربری" required>
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </Field>
          {captchaEnabled && <CaptchaField
            key="forgot-email"
            ref={captchaRef}
            onChange={(v) => {
              setCaptcha(v);
              setCaptchaError('');
            }}
            invalidToken={captchaError}
          />}
          {requestError && <p role="alert" className="field-error" style={{ margin: '0 0 14px', lineHeight: 1.8 }}>{requestError}</p>}
          <Button type="submit" block loading={busy}>ارسال راهنمای بازیابی</Button>
          <div style={{ textAlign: 'center', marginTop: 14, fontSize: 13 }}>
            <button type="button" style={{ background: 'none', border: 'none', color: 'var(--brand)', fontWeight: 600 }} onClick={() => onModeChange('login')}>
              بازگشت به ورود
            </button>
          </div>
        </form>
      ) : smsStep === 'request' ? (
        <form onSubmit={submitSmsRequest} noValidate>
          <Field label="شمارهٔ موبایل حساب کاربری" required>
            <Input value={mobile} onChange={(e) => setMobile(e.target.value)} inputMode="tel" placeholder="۰۹۱۲۳۴۵۶۷۸۹" required />
          </Field>
          {captchaEnabled && <CaptchaField
            key="forgot-sms"
            ref={captchaRef}
            onChange={(v) => {
              setCaptcha(v);
              setCaptchaError('');
            }}
            invalidToken={captchaError}
          />}
          {requestError && <p role="alert" className="field-error" style={{ margin: '0 0 14px', lineHeight: 1.8 }}>{requestError}</p>}
          <Button type="submit" block loading={busy}>ارسال کد بازیابی پیامکی</Button>
          <div style={{ textAlign: 'center', marginTop: 14, fontSize: 13 }}>
            <button type="button" style={{ background: 'none', border: 'none', color: 'var(--brand)', fontWeight: 600 }} onClick={() => onModeChange('login')}>
              بازگشت به ورود
            </button>
          </div>
        </form>
      ) : (
        <form onSubmit={submitSmsConfirm} noValidate>
          <p style={{ fontSize: 13, color: 'var(--text-2)', lineHeight: 1.9, marginBottom: 12 }}>
            اگر شمارهٔ <strong dir="ltr">{smsChallenge?.mobileMasked}</strong> در سیستم ثبت باشد، کد ۶ رقمی پیامک شده است. کد و رمز عبور جدید را وارد کنید.
          </p>
          <Field label="کد بازیابی پیامکی" required>
            <Input
              dir="ltr"
              style={{ textAlign: 'center', letterSpacing: 6, fontSize: 18, fontWeight: 700 }}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={smsCode}
              onChange={(e) => setSmsCode(toLatinDigits(e.target.value).replace(/\D/g, '').slice(0, 6))}
              placeholder="------"
              autoFocus
            />
          </Field>
          <Field label="رمز عبور جدید" required hint="حداقل ۸ کاراکتر شامل حرف و عدد">
            <Input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} autoComplete="new-password" maxLength={128} required />
          </Field>
          <Field label="تکرار رمز عبور جدید" required>
            <Input type="password" value={repeatPassword} onChange={(e) => setRepeatPassword(e.target.value)} autoComplete="new-password" maxLength={128} required />
          </Field>
          {requestError && <p role="alert" className="field-error" style={{ margin: '0 0 14px', lineHeight: 1.8 }}>{requestError}</p>}
          <Button type="submit" block loading={busy}>تغییر رمز عبور</Button>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 14, fontSize: 13 }}>
            <button
              type="button"
              style={{ background: 'none', border: 'none', color: 'var(--brand)', fontWeight: 600 }}
              onClick={() => {
                setSmsStep('request');
                setCaptcha(null);
                setRequestError('');
              }}
            >
              تغییر شماره / درخواست مجدد
            </button>
            <button type="button" style={{ background: 'none', border: 'none', color: 'var(--brand)', fontWeight: 600 }} onClick={() => onModeChange('login')}>
              بازگشت به ورود
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
