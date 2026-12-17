import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, ApiRequestError, avatarPhotoUrl } from '../../lib/api';
import { Badge, Button, Card, Field, Input, PageLoading, Select } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../lib/toast';
import { toLatinDigits } from '../../lib/format';
import { Avatar, AVATAR_CHARACTERS } from '../../components/Avatar';

interface UserSettingsDto {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  mobile: string;
  businessName: string;
  businessType: string;
  timezone: string;
  referralCode: string | null;
  mobileVerified?: boolean;
  twoFactorEnabled?: boolean;
  smsServiceAvailable?: boolean;
}

const BUSINESS_TYPES = ['شخصی', 'فروشگاهی', 'خدماتی', 'رسانه و محتوا', 'آموزشی', 'سایر'];

const TIMEZONES: Array<{ value: string; label: string }> = [
  { value: 'Asia/Tehran', label: 'تهران' },
  { value: 'Asia/Dubai', label: 'دبی' },
  { value: 'Asia/Istanbul', label: 'استانبول' },
  { value: 'Europe/Berlin', label: 'برلین' },
  { value: 'UTC', label: 'ساعت جهانی (UTC)' },
];


function errText(e: unknown): string {
  if (e instanceof ApiRequestError) return e.message;
  return 'خطای غیرمنتظره رخ داد. دوباره تلاش کنید.';
}

export default function Settings() {
  const toast = useToast();
  const navigate = useNavigate();
  const { me, refresh } = useAuth();

  /* Task 17-b: تصویر پروفایل — standard characters + custom photo upload. */
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [removing, setRemoving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // (الف) account info
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [businessType, setBusinessType] = useState(BUSINESS_TYPES[0]);
  const [timezone, setTimezone] = useState('Asia/Tehran');
  const [referralCode, setReferralCode] = useState('');
  const [infoErrors, setInfoErrors] = useState<Record<string, string>>({});
  const [savingInfo, setSavingInfo] = useState(false);
  const [loadingInfo, setLoadingInfo] = useState(true);

  // (ب) change password
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwErrors, setPwErrors] = useState<Record<string, string>>({});
  const [savingPassword, setSavingPassword] = useState(false);

  // (ج) mobile verification & SMS 2FA
  const [mobile, setMobile] = useState('');
  const [mobileVerified, setMobileVerified] = useState(false);
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(false);
  const [smsAvailable, setSmsAvailable] = useState(false);
  const [verifyOtpStep, setVerifyOtpStep] = useState(false);
  const [verifyOtpCode, setVerifyOtpCode] = useState('');
  const [enable2faStep, setEnable2faStep] = useState(false);
  const [enable2faCode, setEnable2faCode] = useState('');
  const [disable2faStep, setDisable2faStep] = useState(false);
  const [disable2faPassword, setDisable2faPassword] = useState('');
  const [smsBusy, setSmsBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api
      .get<UserSettingsDto>('/api/v1/users/me/settings')
      .then((u) => {
        if (cancelled) return;
        setFirstName(u.firstName ?? '');
        setLastName(u.lastName ?? '');
        setBusinessName(u.businessName ?? '');
        setBusinessType(u.businessType || BUSINESS_TYPES[0]);
        setTimezone(u.timezone || 'Asia/Tehran');
        setReferralCode(u.referralCode || '');
        setMobile(u.mobile || '');
        setMobileVerified(Boolean(u.mobileVerified));
        setTwoFactorEnabled(Boolean(u.twoFactorEnabled));
        setSmsAvailable(Boolean(u.smsServiceAvailable));
      })
      .catch((e) => toast.error(errText(e)))
      .finally(() => {
        if (!cancelled) setLoadingInfo(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const saveInfo = async () => {
    const errors: Record<string, string> = {};
    if (!firstName.trim()) errors.firstName = 'نام را وارد کنید.';
    if (!lastName.trim()) errors.lastName = 'نام خانوادگی را وارد کنید.';
    if (!businessName.trim()) errors.businessName = 'نام کسب‌وکار را وارد کنید.';
    setInfoErrors(errors);
    if (Object.keys(errors).length > 0) return;
    setSavingInfo(true);
    try {
      await api.put('/api/v1/users/me/settings', {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        businessName: businessName.trim(),
        businessType: businessType.trim(),
        timezone,
      });
      toast.success('اطلاعات حساب با موفقیت ذخیره شد.');
      await refresh();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setSavingInfo(false);
    }
  };

  const changePassword = async () => {
    const errors: Record<string, string> = {};
    if (!currentPassword) errors.currentPassword = 'رمز عبور فعلی را وارد کنید.';
    if (newPassword.length < 8) errors.newPassword = 'رمز جدید باید حداقل ۸ نویسه باشد.';
    else if (newPassword === currentPassword) errors.newPassword = 'رمز جدید باید با رمز فعلی متفاوت باشد.';
    if (confirmPassword !== newPassword) errors.confirmPassword = 'تکرار رمز جدید با رمز واردشده یکسان نیست.';
    setPwErrors(errors);
    if (Object.keys(errors).length > 0) return;
    setSavingPassword(true);
    try {
      await api.post('/api/v1/users/me/change-password', { currentPassword, newPassword });
      toast.success('رمز عبور با موفقیت تغییر کرد. لطفاً دوباره وارد شوید.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      await refresh();
      navigate('/?auth=login');
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setSavingPassword(false);
    }
  };

  const sendMobileVerifyCode = async () => {
    setSmsBusy(true);
    try {
      await api.post('/api/v1/auth/mobile/send-code');
      setVerifyOtpStep(true);
      setVerifyOtpCode('');
      toast.success('کد تأیید شمارهٔ موبایل پیامک شد.');
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setSmsBusy(false);
    }
  };

  const confirmMobileVerifyCode = async () => {
    const clean = toLatinDigits(verifyOtpCode).replace(/\D/g, '');
    if (clean.length < 4) { toast.error('کد تأیید پیامکی را وارد کنید.'); return; }
    setSmsBusy(true);
    try {
      await api.post('/api/v1/auth/mobile/verify', { code: clean });
      setMobileVerified(true);
      setVerifyOtpStep(false);
      setVerifyOtpCode('');
      await refresh();
      toast.success('شمارهٔ موبایل شما تأیید شد.');
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setSmsBusy(false);
    }
  };

  const startEnable2fa = async () => {
    setSmsBusy(true);
    try {
      await api.post('/api/v1/users/me/2fa/enable/request');
      setEnable2faStep(true);
      setEnable2faCode('');
      toast.success('کد تأیید فعال‌سازی ورود دومرحله‌ای پیامک شد.');
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setSmsBusy(false);
    }
  };

  const confirmEnable2fa = async () => {
    const clean = toLatinDigits(enable2faCode).replace(/\D/g, '');
    if (clean.length < 4) { toast.error('کد تأیید پیامکی را وارد کنید.'); return; }
    setSmsBusy(true);
    try {
      await api.post('/api/v1/users/me/2fa/enable/confirm', { code: clean });
      setTwoFactorEnabled(true);
      setMobileVerified(true);
      setEnable2faStep(false);
      setEnable2faCode('');
      await refresh();
      toast.success('ورود دومرحله‌ای پیامکی فعال شد.');
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setSmsBusy(false);
    }
  };

  const submitDisable2fa = async () => {
    if (!disable2faPassword) { toast.error('رمز عبور فعلی را وارد کنید.'); return; }
    setSmsBusy(true);
    try {
      await api.post('/api/v1/users/me/2fa/disable', { currentPassword: disable2faPassword });
      setTwoFactorEnabled(false);
      setDisable2faStep(false);
      setDisable2faPassword('');
      await refresh();
      toast.success('ورود دومرحله‌ای غیرفعال شد.');
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setSmsBusy(false);
    }
  };

  /* ---------------- avatar actions (Task 17-b) ---------------- */

  const pickCharacter = async (key: string) => {
    if (!me || busyKey) return;
    setBusyKey(key);
    try {
      await api.put('/api/v1/users/me/avatar/character', { value: key });
      await refresh();
      toast.success('تصویر پروفایل به‌روزرسانی شد.');
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusyKey(null);
    }
  };

  const uploadPhoto = async (file: File) => {
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      await api.postForm('/api/v1/users/me/avatar', fd);
      await refresh();
      toast.success('تصویر شخصی بارگذاری شد.');
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setUploading(false);
    }
  };

  const onPickFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow re-selecting the same file later
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('فقط فایل تصویری (جی‌پی‌جی، پی‌ان‌جی یا وب‌پی) قابل قبول است.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('حجم تصویر باید حداکثر ۵ مگابایت باشد.');
      return;
    }
    void uploadPhoto(file);
  };

  const removePhoto = async () => {
    setRemoving(true);
    try {
      await api.del('/api/v1/users/me/avatar');
      await refresh();
      toast.success('تصویر شخصی حذف شد.');
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setRemoving(false);
    }
  };

  if (loadingInfo) return <PageLoading />;

  const avatarKind = me?.user.avatarKind ?? 'character';
  const avatarValue = me?.user.avatarValue ?? '';
  const avatarMediaId = me?.user.avatarMediaId ?? null;
  const photoUrl = avatarKind === 'photo' && me ? avatarPhotoUrl(me.user.id, avatarMediaId) : undefined;
  const fullName = me ? `${me.user.firstName} ${me.user.lastName}`.trim() : '';
  const activeCharacter = AVATAR_CHARACTERS.find((c) => c.key === avatarValue);
  const avatarBusy = busyKey !== null || uploading || removing;

  return (
    <div style={{ display: 'grid', gap: 18, maxWidth: 780 }}>
      <div>
        <h1 style={{ fontSize: 20, fontWeight: 800, margin: '0 0 4px' }}>تنظیمات حساب</h1>
        <p style={{ color: 'var(--text-2)', fontSize: 13, margin: 0 }}>مدیریت تصویر پروفایل، اطلاعات شخصی، رمز عبور و حساب کاربری</p>
      </div>

      {/* (۰) تصویر پروفایل — Task 17-b */}
      <Card pad="lg">
        <h3 style={{ margin: '0 0 14px', fontSize: 15, fontWeight: 700 }}>تصویر پروفایل</h3>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', marginBottom: 16 }}>
          <Avatar kind={avatarKind} value={avatarValue} photoUrl={photoUrl} name={fullName} size={72} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: 14 }}>{fullName || 'کاربر پُست‌یار'}</div>
            <div style={{ fontSize: 12.5, color: 'var(--text-2)' }}>
              {avatarKind === 'photo'
                ? 'تصویر شخصی شما فعال است.'
                : activeCharacter
                  ? `آواتار استاندارد «${activeCharacter.label}» فعال است.`
                  : 'یک آواتار استاندارد انتخاب کنید یا تصویر شخصی بارگذاری کنید.'}
            </div>
          </div>
        </div>
        <div className="pavatar-picker" role="radiogroup" aria-label="انتخاب آواتار استاندارد">
          {AVATAR_CHARACTERS.map((c) => {
            const active = avatarKind !== 'photo' && avatarValue === c.key;
            return (
              <button
                key={c.key}
                type="button"
                role="radio"
                aria-checked={active}
                className={`pavatar-picker__tile${active ? ' is-active' : ''}`}
                disabled={avatarBusy}
                onClick={() => void pickCharacter(c.key)}
              >
                <Avatar kind="character" value={c.key} size={44} />
                <span>{c.label}</span>
              </button>
            );
          })}
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={onPickFile}
            aria-hidden="true"
            tabIndex={-1}
          />
          <Button variant="soft" loading={uploading} onClick={() => fileRef.current?.click()}>
            آپلود تصویر شخصی
          </Button>
          {avatarKind === 'photo' && (
            <Button variant="danger" loading={removing} onClick={() => void removePhoto()}>
              حذف تصویر شخصی
            </Button>
          )}
          <span style={{ fontSize: 12, color: 'var(--text-2)' }}>
            حداکثر ۵ مگابایت؛ تصویر مربعی‌شده و به وب‌پی تبدیل می‌شود.
          </span>
        </div>
      </Card>

      <Card pad="lg">
        <h3 style={{ margin: '0 0 14px', fontSize: 15, fontWeight: 700 }}>اطلاعات حساب</h3>
        <div style={{ display: 'grid', gap: 0, gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
          <Field label="نام" required error={infoErrors.firstName}>
            <Input value={firstName} error={Boolean(infoErrors.firstName)} onChange={(e) => setFirstName(e.target.value)} />
          </Field>
          <Field label="نام خانوادگی" required error={infoErrors.lastName}>
            <Input value={lastName} error={Boolean(infoErrors.lastName)} onChange={(e) => setLastName(e.target.value)} />
          </Field>
        </div>
        <Field label="نام کسب‌وکار" required error={infoErrors.businessName}>
          <Input value={businessName} error={Boolean(infoErrors.businessName)} onChange={(e) => setBusinessName(e.target.value)} />
        </Field>
        <div style={{ display: 'grid', gap: 0, gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
          <Field label="کد معرف شما" hint="این کد برای معرفی پُست‌یار به دیگران استفاده می‌شود.">
          <Input value={referralCode} readOnly dir="ltr" aria-label="کد معرف شما" />
        </Field>
        <Field label="نوع فعالیت">
            <Select value={businessType} onChange={(e) => setBusinessType(e.target.value)}>
              {BUSINESS_TYPES.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </Select>
          </Field>
          <Field label="منطقهٔ زمانی">
            <Select value={timezone} onChange={(e) => setTimezone(e.target.value)}>
              {TIMEZONES.map((tz) => (
                <option key={tz.value} value={tz.value}>{tz.label}</option>
              ))}
            </Select>
          </Field>
        </div>
        <Button onClick={() => void saveInfo()} loading={savingInfo}>ذخیره تغییرات</Button>
      </Card>

      <Card pad="lg">
        <h3 style={{ margin: '0 0 14px', fontSize: 15, fontWeight: 700 }}>تغییر رمز عبور</h3>
        <Field label="رمز عبور فعلی" required error={pwErrors.currentPassword}>
          <Input
            type="password"
            value={currentPassword}
            error={Boolean(pwErrors.currentPassword)}
            onChange={(e) => setCurrentPassword(e.target.value)}
            autoComplete="current-password"
          />
        </Field>
        <div style={{ display: 'grid', gap: 0, gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
          <Field label="رمز عبور جدید" required error={pwErrors.newPassword} hint="حداقل ۸ نویسه">
            <Input
              type="password"
              value={newPassword}
              error={Boolean(pwErrors.newPassword)}
              onChange={(e) => setNewPassword(e.target.value)}
              autoComplete="new-password"
            />
          </Field>
          <Field label="تکرار رمز عبور جدید" required error={pwErrors.confirmPassword}>
            <Input
              type="password"
              value={confirmPassword}
              error={Boolean(pwErrors.confirmPassword)}
              onChange={(e) => setConfirmPassword(e.target.value)}
              autoComplete="new-password"
            />
          </Field>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <Button onClick={() => void changePassword()} loading={savingPassword}>تغییر رمز عبور</Button>
          <span style={{ fontSize: 12, color: 'var(--text-2)' }}>
            پس از تغییر، همهٔ نشست‌های فعال شما خارج می‌شوند.
          </span>
        </div>
      </Card>

      <Card pad="lg">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>تأیید موبایل و ورود دومرحله‌ای پیامکی (2FA)</h3>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Badge tone={mobileVerified ? 'success' : 'warning'}>
              {mobileVerified ? 'موبایل تأییدشده' : 'موبایل تأییدنشده'}
            </Badge>
            <Badge tone={twoFactorEnabled ? 'brand' : 'muted'}>
              {twoFactorEnabled ? 'ورود دومرحله‌ای فعال' : 'ورود دومرحله‌ای غیرفعال'}
            </Badge>
          </div>
        </div>

        <p style={{ fontSize: 13.5, color: 'var(--text-2)', lineHeight: 1.9, margin: '0 0 14px' }}>
          شمارهٔ موبایل ثبت‌شده: <strong dir="ltr">{mobile || '—'}</strong>
        </p>

        {!mobileVerified && (
          <div style={{ marginBottom: 16, paddingBottom: 16, borderBottom: '1px solid var(--border)' }}>
            {!verifyOtpStep ? (
              <Button variant="soft" loading={smsBusy} onClick={() => void sendMobileVerifyCode()}>
                ارسال کد تأیید شمارهٔ موبایل
              </Button>
            ) : (
              <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
                <div style={{ minWidth: 180 }}>
                  <Field label="کد ۶ رقمی تأیید موبایل">
                    <Input
                      dir="ltr"
                      style={{ textAlign: 'center', letterSpacing: 4 }}
                      inputMode="numeric"
                      maxLength={6}
                      value={verifyOtpCode}
                      onChange={(e) => setVerifyOtpCode(toLatinDigits(e.target.value).replace(/\D/g, '').slice(0, 6))}
                      placeholder="------"
                    />
                  </Field>
                </div>
                <Button loading={smsBusy} onClick={() => void confirmMobileVerifyCode()}>تأیید کد</Button>
                <Button variant="ghost" onClick={() => setVerifyOtpStep(false)}>انصراف</Button>
              </div>
            )}
          </div>
        )}

        <div>
          <p style={{ fontSize: 13, color: 'var(--text-2)', lineHeight: 1.9, margin: '0 0 12px' }}>
            با فعال‌سازی ورود دومرحله‌ای، هنگام ورود به حساب علاوه بر رمز عبور، یک کد پیامکی یک‌بارمصرف نیز به موبایل شما ارسال می‌شود.
          </p>
          {!twoFactorEnabled ? (
            !enable2faStep ? (
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <Button variant="soft" loading={smsBusy} disabled={!smsAvailable && !twoFactorEnabled} onClick={() => void startEnable2fa()}>
                  فعال‌سازی ورود دومرحله‌ای پیامکی
                </Button>
                {!smsAvailable && (
                  <span style={{ fontSize: 12, color: 'var(--text-2)' }}>
                    سرویس پیامک یا قالب ورود دومرحله‌ای هنوز در تنظیمات مدیریت فعال نشده است.
                  </span>
                )}
              </div>
            ) : (
              <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
                <div style={{ minWidth: 180 }}>
                  <Field label="کد تأیید پیامکی">
                    <Input
                      dir="ltr"
                      style={{ textAlign: 'center', letterSpacing: 4 }}
                      inputMode="numeric"
                      maxLength={6}
                      value={enable2faCode}
                      onChange={(e) => setEnable2faCode(toLatinDigits(e.target.value).replace(/\D/g, '').slice(0, 6))}
                      placeholder="------"
                    />
                  </Field>
                </div>
                <Button loading={smsBusy} onClick={() => void confirmEnable2fa()}>تأیید و فعال‌سازی</Button>
                <Button variant="ghost" onClick={() => setEnable2faStep(false)}>انصراف</Button>
              </div>
            )
          ) : !disable2faStep ? (
            <Button variant="danger" onClick={() => { setDisable2faStep(true); setDisable2faPassword(''); }}>
              غیرفعال‌سازی ورود دومرحله‌ای
            </Button>
          ) : (
            <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
              <div style={{ minWidth: 220 }}>
                <Field label="رمز عبور فعلی برای تأیید">
                  <Input
                    type="password"
                    autoComplete="current-password"
                    value={disable2faPassword}
                    onChange={(e) => setDisable2faPassword(e.target.value)}
                  />
                </Field>
              </div>
              <Button variant="danger" loading={smsBusy} onClick={() => void submitDisable2fa()}>تأیید غیرفعال‌سازی</Button>
              <Button variant="ghost" onClick={() => setDisable2faStep(false)}>انصراف</Button>
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
