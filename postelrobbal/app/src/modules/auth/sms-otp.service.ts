import { randomInt, timingSafeEqual } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { getDb } from '../../db/client.js';
import { sessions, systemSettings, users } from '../../db/schema.js';
import { getRedis } from '../../queue/connection.js';
import { AppError, ERR } from '../../core/errors.js';
import { createLogger } from '../../core/logger.js';
import { newToken, sha256Hex } from '../../core/ids.js';
import { audit } from '../../core/audit.js';
import { hashPassword, passwordPolicyOk, verifyPassword } from '../../security/passwords.js';
import { isSmsConfiguredFor, normalizeIranMobile, sendTemplateSms } from '../../providers/sms/sms.js';
import { enqueueUserEmailNotice } from '../notifications/email-notifications.js';

/**
 * Cryptographic SMS OTP, post-registration mobile confirmation, SMS 2FA,
 * and SMS password reset flows. Uses `user_sec:<userId>` in `system_settings`
 * for durable flags (no DDL migration required) and Redis for bounded OTPs.
 */

const log = createLogger('sms-otp');

const OTP_TTL_SECONDS = 5 * 60;
const RESET_OTP_TTL_SECONDS = 10 * 60;
const RESEND_COOLDOWN_SECONDS = 60;
const HOURLY_WINDOW_SECONDS = 60 * 60;
const MAX_OTPS_PER_HOUR = 6;
const MAX_OTP_ATTEMPTS = 5;

const USER_SEC_PREFIX = 'user_sec:';
const REDIS_USER_OTP_PREFIX = 'postyar:sms:user-otp:';
const REDIS_2FA_LOGIN_PREFIX = 'postyar:sms:2fa-login:';
const REDIS_PW_RESET_PREFIX = 'postyar:sms:pw-reset:';
const REDIS_COOLDOWN_PREFIX = 'postyar:sms:cooldown:';
const REDIS_HOURLY_PREFIX = 'postyar:sms:hourly:';

const COUNTER_SCRIPT = [
  "local count = redis.call('INCR', KEYS[1])",
  "if count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end",
  'return count',
].join('\n');

export interface UserSecurityFlags {
  mobileVerified: boolean;
  mobileVerificationPending: boolean;
  verifiedMobile: string | null;
  mobileVerifiedAt: string | null;
  twoFactorEnabled: boolean;
}

interface StoredOtpChallenge {
  userId: string | null;
  mobile: string;
  purpose: 'register_verify' | 'enable_2fa' | 'login_2fa' | 'password_reset';
  codeHash: string;
  attempts: number;
  createdAtMs: number;
}

function userSecKey(userId: string): string {
  return `${USER_SEC_PREFIX}${userId}`;
}

export function maskMobile(mobile: string): string {
  const m = normalizeIranMobile(mobile) || mobile.trim();
  if (m.length >= 11) {
    return `${m.slice(0, 4)}•••${m.slice(-4)}`;
  }
  if (m.length >= 6) {
    return `${m.slice(0, 2)}•••${m.slice(-2)}`;
  }
  return '••••';
}

export function normalizeOtpCode(raw: string): string {
  const fa = '۰۱۲۳۴۵۶۷۸۹';
  const ar = '٠١٢٣٤٥٦٧٨٩';
  return raw
    .replace(/[۰-۹]/g, (d) => String(fa.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(ar.indexOf(d)))
    .replace(/[^\d]/g, '');
}

function generateOtpCode(): string {
  return String(randomInt(100_000, 1_000_000));
}

async function otpMatches(codeRaw: string, expectedHashHex: string): Promise<boolean> {
  const code = normalizeOtpCode(codeRaw);
  if (!/^\d{6}$/.test(code)) return false;
  const candidateHex = await sha256Hex(code);
  const a = Buffer.from(candidateHex, 'hex');
  const b = Buffer.from(expectedHashHex, 'hex');
  if (a.length !== b.length || a.length === 0) return false;
  return timingSafeEqual(a, b);
}

export async function getUserSecurityFlags(userId: string): Promise<UserSecurityFlags> {
  const db = getDb();
  const [row] = await db
    .select({ valueJson: systemSettings.valueJson })
    .from(systemSettings)
    .where(eq(systemSettings.settingKey, userSecKey(userId)))
    .limit(1);

  const raw = (row?.valueJson && typeof row.valueJson === 'object' && !Array.isArray(row.valueJson)
    ? row.valueJson
    : {}) as Record<string, unknown>;

  return {
    mobileVerified: raw.mobileVerified === true,
    mobileVerificationPending: raw.mobileVerificationPending === true,
    verifiedMobile: typeof raw.verifiedMobile === 'string' ? raw.verifiedMobile : null,
    mobileVerifiedAt: typeof raw.mobileVerifiedAt === 'string' ? raw.mobileVerifiedAt : null,
    twoFactorEnabled: raw.twoFactorEnabled === true,
  };
}

async function saveUserSecurityFlags(userId: string, flags: UserSecurityFlags): Promise<void> {
  const db = getDb();
  await db
    .insert(systemSettings)
    .values({ settingKey: userSecKey(userId), valueJson: flags as unknown as Record<string, unknown> })
    .onDuplicateKeyUpdate({ set: { valueJson: flags as unknown as Record<string, unknown> } });
}

export async function getEffectivePublicSecurityFlags(userId: string, mobile?: string | null): Promise<{
  mobileMasked: string;
  mobileVerified: boolean;
  mobileVerificationPending: boolean;
  twoFactorEnabled: boolean;
}> {
  const flags = await getUserSecurityFlags(userId);
  const normalized = mobile ? normalizeIranMobile(mobile) : '';
  const mobileVerified = Boolean(
    flags.mobileVerified && (!flags.verifiedMobile || !normalized || flags.verifiedMobile === normalized),
  );

  let pending = flags.mobileVerificationPending && !mobileVerified;
  if (pending) {
    const smsStatus = await isSmsConfiguredFor('register_verify').catch(() => ({ configured: false }));
    if (!smsStatus.configured) {
      pending = false;
    }
  }

  return {
    mobileMasked: mobile ? maskMobile(mobile) : '',
    mobileVerified,
    mobileVerificationPending: pending,
    twoFactorEnabled: flags.twoFactorEnabled,
  };
}

async function checkAndConsumeOtpBudget(scopeKey: string, skipCooldown = false): Promise<void> {
  const redis = getRedis();
  if (!skipCooldown) {
    const cooldownKey = `${REDIS_COOLDOWN_PREFIX}${scopeKey}`;
    const existing = await redis.ttl(cooldownKey);
    if (existing > 0) {
      throw new AppError(ERR.VALIDATION(`لطفاً ${existing} ثانیه پیش از ارسال مجدد کد صبر کنید.`));
    }
  }
  const hourlyKey = `${REDIS_HOURLY_PREFIX}${scopeKey}`;
  const count = Number(await redis.eval(COUNTER_SCRIPT, 1, hourlyKey, String(HOURLY_WINDOW_SECONDS)));
  if (!Number.isSafeInteger(count) || count < 1) {
    throw new AppError(ERR.INTERNAL());
  }
  if (count > MAX_OTPS_PER_HOUR) {
    throw new AppError(ERR.RATE_LIMITED());
  }
  await redis.set(`${REDIS_COOLDOWN_PREFIX}${scopeKey}`, '1', 'EX', RESEND_COOLDOWN_SECONDS);
}

async function readChallenge(redisKey: string): Promise<StoredOtpChallenge | null> {
  const raw = await getRedis().get(redisKey);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as StoredOtpChallenge;
    if (typeof parsed?.codeHash !== 'string' || typeof parsed?.mobile !== 'string') return null;
    return parsed;
  } catch {
    return null;
  }
}

async function verifyStoredChallenge(redisKey: string, code: string, ttlSeconds: number): Promise<StoredOtpChallenge> {
  const challenge = await readChallenge(redisKey);
  if (!challenge) {
    throw new AppError(ERR.VALIDATION('کد تأیید منقضی شده یا نامعتبر است. لطفاً دوباره کد دریافت کنید.'));
  }

  const matched = await otpMatches(code, challenge.codeHash);
  if (!matched) {
    // The attempt counter must be atomic: the previous read-modify-write of
    // attempts inside the challenge JSON lost updates under parallel requests
    // and let callers exceed MAX_OTP_ATTEMPTS within the challenge TTL. The
    // counter key is kept after the cap trips so that parallel requests still
    // in flight are blocked as well; it expires with the challenge TTL.
    const attemptsKey = `${redisKey}:attempts`;
    const attemptsUsed = Number(
      await getRedis().eval(COUNTER_SCRIPT, 1, attemptsKey, String(ttlSeconds)),
    );
    if (!Number.isSafeInteger(attemptsUsed) || attemptsUsed < 1) {
      throw new AppError(ERR.INTERNAL());
    }
    if (attemptsUsed >= MAX_OTP_ATTEMPTS) {
      await getRedis().del(redisKey).catch(() => undefined);
      throw new AppError(ERR.VALIDATION('تعداد تلاش‌های نادرست بیش از حد مجاز بود. لطفاً کد جدید دریافت کنید.'));
    }
    throw new AppError(ERR.VALIDATION('کد تأیید واردشده نادرست است.'));
  }

  await getRedis().del(redisKey).catch(() => undefined);
  await getRedis().del(`${redisKey}:attempts`).catch(() => undefined);
  return challenge;
}

// ---------------------------------------------------------------------------
// 1. Post-registration mobile confirmation & authenticated mobile verification
// ---------------------------------------------------------------------------

export async function sendRegistrationMobileOtp(
  userId: string,
  mobileRaw: string,
): Promise<{ sent: boolean; mobileMasked: string; resendCooldownSeconds: number }> {
  const mobile = normalizeIranMobile(mobileRaw);
  const mobileMasked = maskMobile(mobileRaw);
  if (!mobile) return { sent: false, mobileMasked, resendCooldownSeconds: RESEND_COOLDOWN_SECONDS };

  const cfg = await isSmsConfiguredFor('register_verify').catch(() => ({ configured: false, enabled: false }));
  if (!cfg.configured) {
    return { sent: false, mobileMasked, resendCooldownSeconds: RESEND_COOLDOWN_SECONDS };
  }

  const code = generateOtpCode();
  const codeHash = await sha256Hex(code);
  const redisKey = `${REDIS_USER_OTP_PREFIX}reg:${userId}`;
  const challenge: StoredOtpChallenge = {
    userId,
    mobile,
    purpose: 'register_verify',
    codeHash,
    attempts: 0,
    createdAtMs: Date.now(),
  };

  try {
    await getRedis().set(redisKey, JSON.stringify(challenge), 'EX', OTP_TTL_SECONDS);
    await getRedis().set(`${REDIS_COOLDOWN_PREFIX}reg:${userId}`, '1', 'EX', RESEND_COOLDOWN_SECONDS);
  } catch {
    log.warn({ event: 'register_otp_redis_unavailable', userId }, 'register_otp_redis_unavailable');
    return { sent: false, mobileMasked, resendCooldownSeconds: RESEND_COOLDOWN_SECONDS };
  }

  const smsRes = await sendTemplateSms({
    to: mobile,
    purpose: 'register_verify',
    parameters: [{ name: 'CODE', value: code }],
  });

  if (!smsRes.ok) {
    await getRedis().del(redisKey).catch(() => undefined);
    log.warn({ event: 'register_otp_sms_failed', userId, reason: smsRes.reason ?? 'UNKNOWN' }, 'register_otp_sms_failed');
    return { sent: false, mobileMasked, resendCooldownSeconds: RESEND_COOLDOWN_SECONDS };
  }

  const current = await getUserSecurityFlags(userId);
  await saveUserSecurityFlags(userId, {
    ...current,
    mobileVerified: false,
    mobileVerificationPending: true,
    verifiedMobile: null,
  });

  return { sent: true, mobileMasked, resendCooldownSeconds: RESEND_COOLDOWN_SECONDS };
}

export async function sendUserMobileVerifyOtp(
  userId: string,
  mobileRaw: string,
): Promise<{ mobileMasked: string; resendCooldownSeconds: number }> {
  const mobile = normalizeIranMobile(mobileRaw);
  if (!mobile) throw new AppError(ERR.VALIDATION('شمارهٔ موبایل ثبت‌شده معتبر نیست.'));

  const cfg = await isSmsConfiguredFor('register_verify');
  if (!cfg.configured) {
    throw new AppError(ERR.VALIDATION('سرویس پیامک در حال حاضر فعال یا پیکربندی نشده است.'));
  }

  await checkAndConsumeOtpBudget(`reg:${userId}`);
  const code = generateOtpCode();
  const codeHash = await sha256Hex(code);
  const redisKey = `${REDIS_USER_OTP_PREFIX}reg:${userId}`;
  const challenge: StoredOtpChallenge = {
    userId,
    mobile,
    purpose: 'register_verify',
    codeHash,
    attempts: 0,
    createdAtMs: Date.now(),
  };
  await getRedis().set(redisKey, JSON.stringify(challenge), 'EX', OTP_TTL_SECONDS);

  const smsRes = await sendTemplateSms({
    to: mobile,
    purpose: 'register_verify',
    parameters: [{ name: 'CODE', value: code }],
  });
  if (!smsRes.ok) {
    await getRedis().del(redisKey).catch(() => undefined);
    throw new AppError(ERR.VALIDATION('ارسال پیامک کد تأیید انجام نشد. لطفاً دقایقی بعد دوباره تلاش کنید.'));
  }

  return { mobileMasked: maskMobile(mobile), resendCooldownSeconds: RESEND_COOLDOWN_SECONDS };
}

export async function verifyUserMobileOtp(userId: string, mobileRaw: string, code: string): Promise<void> {
  const mobile = normalizeIranMobile(mobileRaw);
  const redisKey = `${REDIS_USER_OTP_PREFIX}reg:${userId}`;
  const challenge = await verifyStoredChallenge(redisKey, code, OTP_TTL_SECONDS);
  if (challenge.userId !== userId || (mobile && challenge.mobile !== mobile)) {
    throw new AppError(ERR.VALIDATION('کد تأیید با شمارهٔ موبایل فعلی مطابقت ندارد.'));
  }

  const current = await getUserSecurityFlags(userId);
  await saveUserSecurityFlags(userId, {
    ...current,
    mobileVerified: true,
    mobileVerificationPending: false,
    verifiedMobile: challenge.mobile,
    mobileVerifiedAt: new Date().toISOString(),
  });
  await audit({ action: 'auth.mobile_verified', actorId: userId, subjectType: 'user', subjectId: userId });
}

// ---------------------------------------------------------------------------
// 2. Two-Factor Authentication via SMS (Settings toggle + Login challenge)
// ---------------------------------------------------------------------------

export async function requestEnable2faOtp(
  userId: string,
  mobileRaw: string,
): Promise<{ mobileMasked: string; resendCooldownSeconds: number }> {
  const mobile = normalizeIranMobile(mobileRaw);
  if (!mobile) throw new AppError(ERR.VALIDATION('شمارهٔ موبایل معتبر نیست.'));

  const cfg = await isSmsConfiguredFor('two_factor');
  if (!cfg.configured) {
    throw new AppError(ERR.VALIDATION('سرویس پیامک یا قالب ورود دومرحله‌ای هنوز در تنظیمات مدیریت پیکربندی نشده است.'));
  }

  await checkAndConsumeOtpBudget(`2fa-setup:${userId}`);
  const code = generateOtpCode();
  const codeHash = await sha256Hex(code);
  const redisKey = `${REDIS_USER_OTP_PREFIX}enable-2fa:${userId}`;
  const challenge: StoredOtpChallenge = {
    userId,
    mobile,
    purpose: 'enable_2fa',
    codeHash,
    attempts: 0,
    createdAtMs: Date.now(),
  };
  await getRedis().set(redisKey, JSON.stringify(challenge), 'EX', OTP_TTL_SECONDS);

  const smsRes = await sendTemplateSms({
    to: mobile,
    purpose: 'two_factor',
    parameters: [{ name: 'CODE', value: code }],
  });
  if (!smsRes.ok) {
    await getRedis().del(redisKey).catch(() => undefined);
    throw new AppError(ERR.VALIDATION('ارسال پیامک کد تأیید ناموفق بود. لطفاً تنظیمات پیامک را بررسی کنید.'));
  }

  return { mobileMasked: maskMobile(mobile), resendCooldownSeconds: RESEND_COOLDOWN_SECONDS };
}

export async function confirmEnable2faOtp(userId: string, mobileRaw: string, code: string): Promise<void> {
  const mobile = normalizeIranMobile(mobileRaw);
  const redisKey = `${REDIS_USER_OTP_PREFIX}enable-2fa:${userId}`;
  const challenge = await verifyStoredChallenge(redisKey, code, OTP_TTL_SECONDS);
  if (challenge.userId !== userId || (mobile && challenge.mobile !== mobile)) {
    throw new AppError(ERR.VALIDATION('کد تأیید با شمارهٔ موبایل فعلی مطابقت ندارد.'));
  }

  await saveUserSecurityFlags(userId, {
    mobileVerified: true,
    mobileVerificationPending: false,
    verifiedMobile: challenge.mobile,
    mobileVerifiedAt: new Date().toISOString(),
    twoFactorEnabled: true,
  });
  await audit({ action: 'user.2fa_enabled', actorId: userId, subjectType: 'user', subjectId: userId });
}

export async function disableUser2fa(userId: string, currentPassword: string): Promise<void> {
  const db = getDb();
  const [u] = await db
    .select({ id: users.id, passwordHash: users.passwordHash })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!u) throw new AppError(ERR.AUTH_REQUIRED());
  const ok = await verifyPassword(u.passwordHash, currentPassword);
  if (!ok) throw new AppError(ERR.VALIDATION('رمز عبور فعلی نادرست است.'));

  const current = await getUserSecurityFlags(userId);
  await saveUserSecurityFlags(userId, {
    ...current,
    twoFactorEnabled: false,
  });
  await audit({ action: 'user.2fa_disabled', actorId: userId, subjectType: 'user', subjectId: userId });
}

export async function createLogin2faChallenge(
  userId: string,
  mobileRaw: string,
): Promise<{
  challengeToken: string;
  mobileMasked: string;
  expiresInSeconds: number;
  resendCooldownSeconds: number;
}> {
  const mobile = normalizeIranMobile(mobileRaw);
  if (!mobile) {
    throw new AppError(ERR.VALIDATION('شمارهٔ موبایل حساب برای ورود دومرحله‌ای معتبر نیست.'));
  }

  await checkAndConsumeOtpBudget(`login-2fa:${userId}`, true);
  const challengeToken = newToken(24);
  const challengeHash = await sha256Hex(challengeToken);
  const code = generateOtpCode();
  const codeHash = await sha256Hex(code);
  const redisKey = `${REDIS_2FA_LOGIN_PREFIX}${challengeHash}`;

  const challenge: StoredOtpChallenge = {
    userId,
    mobile,
    purpose: 'login_2fa',
    codeHash,
    attempts: 0,
    createdAtMs: Date.now(),
  };
  await getRedis().set(redisKey, JSON.stringify(challenge), 'EX', OTP_TTL_SECONDS);

  const smsRes = await sendTemplateSms({
    to: mobile,
    purpose: 'two_factor',
    parameters: [{ name: 'CODE', value: code }],
  });
  if (!smsRes.ok) {
    await getRedis().del(redisKey).catch(() => undefined);
    log.warn({ event: 'login_2fa_sms_failed', userId, reason: smsRes.reason ?? 'UNKNOWN' }, 'login_2fa_sms_failed');
    throw new AppError(ERR.VALIDATION('در حال حاضر ارسال پیامک ورود دومرحله‌ای انجام نشد. لطفاً دقایقی بعد تلاش کنید.'));
  }

  return {
    challengeToken,
    mobileMasked: maskMobile(mobile),
    expiresInSeconds: OTP_TTL_SECONDS,
    resendCooldownSeconds: RESEND_COOLDOWN_SECONDS,
  };
}

export async function resendLogin2faChallenge(
  challengeToken: string,
): Promise<{ mobileMasked: string; resendCooldownSeconds: number }> {
  const challengeHash = await sha256Hex(challengeToken.trim());
  const redisKey = `${REDIS_2FA_LOGIN_PREFIX}${challengeHash}`;
  const challenge = await readChallenge(redisKey);
  if (!challenge || !challenge.userId || challenge.purpose !== 'login_2fa') {
    throw new AppError(ERR.VALIDATION('نشست تأیید دومرحله‌ای منقضی شده است؛ لطفاً دوباره وارد شوید.'));
  }

  await checkAndConsumeOtpBudget(`login-2fa:${challenge.userId}`);
  const code = generateOtpCode();
  const codeHash = await sha256Hex(code);
  const smsRes = await sendTemplateSms({
    to: challenge.mobile,
    purpose: 'two_factor',
    parameters: [{ name: 'CODE', value: code }],
  });
  if (!smsRes.ok) {
    throw new AppError(ERR.VALIDATION('ارسال مجدد کد پیامکی ناموفق بود. لطفاً چند لحظه بعد تلاش کنید.'));
  }

  await getRedis().set(
    redisKey,
    JSON.stringify({ ...challenge, codeHash, attempts: 0 }),
    'EX',
    OTP_TTL_SECONDS,
  );
  // A resend issues a fresh code under the same challenge key, so the
  // wrong-attempt counter must start over as well.
  await getRedis().del(`${redisKey}:attempts`).catch(() => undefined);
  return { mobileMasked: maskMobile(challenge.mobile), resendCooldownSeconds: RESEND_COOLDOWN_SECONDS };
}

export async function verifyLogin2faChallenge(challengeToken: string, code: string): Promise<string> {
  const challengeHash = await sha256Hex(challengeToken.trim());
  const redisKey = `${REDIS_2FA_LOGIN_PREFIX}${challengeHash}`;
  const challenge = await verifyStoredChallenge(redisKey, code, OTP_TTL_SECONDS);
  if (!challenge.userId || challenge.purpose !== 'login_2fa') {
    throw new AppError(ERR.VALIDATION('درخواست ورود دومرحله‌ای معتبر نیست.'));
  }
  return challenge.userId;
}

// ---------------------------------------------------------------------------
// 3. Password Reset via SMS OTP (Anti-enumeration + fail-closed rate limit)
// ---------------------------------------------------------------------------

export async function requestSmsPasswordReset(mobileRaw: string): Promise<{
  challengeToken: string;
  mobileMasked: string;
}> {
  const mobile = normalizeIranMobile(mobileRaw);
  if (!mobile) {
    throw new AppError(ERR.VALIDATION('شمارهٔ موبایل معتبر نیست (مثال: ۰۹۱۲۳۴۵۶۷۸۹).'));
  }

  const smsStatus = await isSmsConfiguredFor('password_reset');
  if (!smsStatus.configured) {
    throw new AppError(ERR.VALIDATION('ارسال پیامک در حال حاضر فعال نیست. لطفاً از بازیابی با ایمیل استفاده کنید.'));
  }

  const mobileHash = await sha256Hex(mobile);
  const mobileFingerprint = mobileHash.slice(0, 12);

  // Cooldown & hourly abuse control per normalized mobile (fails closed when Redis is down).
  let hourlyCount: number;
  try {
    const redis = getRedis();
    const cooldownTtl = await redis.ttl(`${REDIS_COOLDOWN_PREFIX}pw-reset:${mobileHash}`);
    if (cooldownTtl > 0) {
      throw new AppError(ERR.VALIDATION(`لطفاً ${cooldownTtl} ثانیه دیگر برای دریافت کد جدید صبر کنید.`));
    }
    hourlyCount = Number(
      await redis.eval(COUNTER_SCRIPT, 1, `${REDIS_HOURLY_PREFIX}pw-reset:${mobileHash}`, String(HOURLY_WINDOW_SECONDS)),
    );
    await redis.set(`${REDIS_COOLDOWN_PREFIX}pw-reset:${mobileHash}`, '1', 'EX', RESEND_COOLDOWN_SECONDS);
  } catch (err) {
    if (err instanceof AppError) throw err;
    log.error({ event: 'sms_reset_rate_limit_failed', mobileFingerprint }, 'sms_reset_rate_limit_failed');
    throw new AppError(ERR.INTERNAL());
  }

  if (!Number.isSafeInteger(hourlyCount) || hourlyCount > 4) {
    log.warn({ event: 'sms_reset_suppressed_rate_limit', mobileFingerprint }, 'sms_reset_suppressed_rate_limit');
    return { challengeToken: newToken(24), mobileMasked: maskMobile(mobile) };
  }

  const challengeToken = newToken(24);
  const db = getDb();
  const [user] = await db
    .select({ id: users.id, status: users.status })
    .from(users)
    .where(eq(users.mobile, mobile))
    .limit(1);

  if (!user || user.status === 'SUSPENDED') {
    log.info({ event: 'sms_reset_suppressed_unknown_account', mobileFingerprint }, 'sms_reset_suppressed_unknown_account');
    return { challengeToken, mobileMasked: maskMobile(mobile) };
  }

  const code = generateOtpCode();
  const codeHash = await sha256Hex(code);
  const challengeHash = await sha256Hex(challengeToken);
  const redisKey = `${REDIS_PW_RESET_PREFIX}${challengeHash}`;
  const challenge: StoredOtpChallenge = {
    userId: user.id,
    mobile,
    purpose: 'password_reset',
    codeHash,
    attempts: 0,
    createdAtMs: Date.now(),
  };

  await getRedis().set(redisKey, JSON.stringify(challenge), 'EX', RESET_OTP_TTL_SECONDS);
  const smsRes = await sendTemplateSms({
    to: mobile,
    purpose: 'password_reset',
    parameters: [{ name: 'CODE', value: code }],
  });
  if (!smsRes.ok) {
    await getRedis().del(redisKey).catch(() => undefined);
    log.warn({ event: 'sms_reset_send_failed', mobileFingerprint, reason: smsRes.reason ?? 'UNKNOWN' }, 'sms_reset_send_failed');
  }

  return { challengeToken, mobileMasked: maskMobile(mobile) };
}

export async function confirmSmsPasswordReset(
  challengeToken: string,
  mobileRaw: string,
  code: string,
  newPassword: string,
): Promise<boolean> {
  if (!passwordPolicyOk(newPassword)) throw new AppError(ERR.WEAK_PASSWORD());
  const mobile = normalizeIranMobile(mobileRaw);
  if (!mobile) throw new AppError(ERR.VALIDATION('شمارهٔ موبایل معتبر نیست.'));

  const challengeHash = await sha256Hex(challengeToken.trim());
  const redisKey = `${REDIS_PW_RESET_PREFIX}${challengeHash}`;
  const challenge = await readChallenge(redisKey);
  if (!challenge || !challenge.userId || challenge.purpose !== 'password_reset' || challenge.mobile !== mobile) {
    throw new AppError(ERR.VALIDATION('کد بازیابی نامعتبر یا منقضی است. لطفاً دوباره درخواست بدهید.'));
  }

  const verified = await verifyStoredChallenge(redisKey, code, RESET_OTP_TTL_SECONDS);
  const userId = verified.userId;
  if (!userId) return false;

  const passwordHash = await hashPassword(newPassword);
  const db = getDb();
  await db.transaction(async (tx) => {
    await tx.update(users).set({ passwordHash }).where(eq(users.id, userId));
    await tx.update(sessions).set({ revokedAt: new Date() }).where(eq(sessions.userId, userId));
  });

  // Also confirm mobile ownership upon successful SMS recovery.
  const current = await getUserSecurityFlags(userId);
  await saveUserSecurityFlags(userId, {
    ...current,
    mobileVerified: true,
    mobileVerificationPending: false,
    verifiedMobile: mobile,
    mobileVerifiedAt: current.mobileVerifiedAt ?? new Date().toISOString(),
  });

  await audit({ action: 'auth.password_reset_sms', subjectType: 'user', subjectId: userId });
  await enqueueUserEmailNotice(
    userId,
    {
      subject: 'رمز عبور پُست‌یار تغییر کرد',
      preheader: 'رمز عبور حساب شما از طریق کد پیامکی تغییر کرده است.',
      title: 'بازیابی پیامکی رمز عبور انجام شد',
      paragraphs: [
        'رمز عبور حساب پُست‌یار شما با موفقیت تغییر کرد. اگر این اقدام را شما انجام نداده‌اید، فوراً با پشتیبانی تماس بگیرید.',
      ],
      buttonLabel: 'ورود به پنل پُست‌یار',
      buttonPath: '/login',
    },
    'password-reset-sms:' + userId + ':' + Date.now(),
  );
  return true;
}
