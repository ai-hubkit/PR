import { eq } from 'drizzle-orm';
import { getDb } from '../../db/client.js';
import { systemSettings } from '../../db/schema.js';
import { notifyTenant } from './delivery.js';

/**
 * Onboarding notifications (P3): every freshly registered user receives
 * (1) a welcome notification, (2) a bot/channel setup guidance notification
 * pointing at the Help section, and (3) — when the admin has enabled it —
 * an admin-authored onboarding notification stored in system settings.
 *
 * Storage: systemSettings key `onboarding_notification` → {enabled, titleFa, bodyFa}.
 * Idempotency: in-app rows are protected by the unique (tenant_id, kind,
 * subject_id) key with a fixed subject tag, so retries never duplicate.
 */

export const ONBOARDING_SETTING_KEY = 'onboarding_notification';

/** Fixed subject tag (≤26 chars, fits `notifications.subject_id` char(26)). */
const ONBOARDING_SUBJECT_TAG = 'onboarding-v1';

export const ONBOARDING_WELCOME_TITLE = 'به پُست‌یار خوش آمدید!';
export const ONBOARDING_WELCOME_BODY =
  'حساب شما با موفقیت ساخته شد. برای آشنایی با پُست‌یار، بخش «آموزش و راهنما» را در داشبورد ببینید؛ همهٔ کارها گام‌به‌گام و با تصاویر واقعی از خود پنل توضیح داده شده‌اند.';

export const ONBOARDING_GUIDE_TITLE = 'قدم اول: اتصال ربات و کانال';
export const ONBOARDING_GUIDE_BODY =
  'برای انتشار پست، ابتدا در پیام‌رسان مقصد (تلگرام، بله یا روبیکا) یک ربات بسازید، آن ربات را مدیر کانال خود کنید و بعد ربات را در پُست‌یار ثبت و کانال را متصل کنید. آموزش کامل: داشبورد ← «آموزش و راهنما» ← بخش «شروع سریع».';

export interface OnboardingNotificationConfig {
  enabled: boolean;
  titleFa: string;
  bodyFa: string;
}

export const ONBOARDING_NOTIFICATION_DEFAULTS: OnboardingNotificationConfig = {
  enabled: true,
  titleFa: 'از پُست‌یار خوش آمدید 🎉',
  bodyFa:
    'به جمع کاربران پُست‌یار خوش آمدید! اگر در هر مرحله سوالی داشتید، از بخش «پشتیبانی و تیکت‌ها» با ما در تماس باشید؛ تیم پشتیبانی پاسخگوی شماست.',
};

const TITLE_MAX = 190; // fits notifications.title_fa varchar(190)
const BODY_MAX = 2000;

function sanitizeConfig(raw: unknown): OnboardingNotificationConfig {
  const out: OnboardingNotificationConfig = { ...ONBOARDING_NOTIFICATION_DEFAULTS };
  if (raw && typeof raw === 'object') {
    const doc = raw as Record<string, unknown>;
    if (typeof doc['enabled'] === 'boolean') out.enabled = doc['enabled'];
    if (typeof doc['titleFa'] === 'string' && doc['titleFa'].trim()) out.titleFa = doc['titleFa'].trim().slice(0, TITLE_MAX);
    if (typeof doc['bodyFa'] === 'string' && doc['bodyFa'].trim()) out.bodyFa = doc['bodyFa'].trim().slice(0, BODY_MAX);
  }
  return out;
}

export async function getOnboardingNotificationConfig(): Promise<OnboardingNotificationConfig> {
  try {
    const db = getDb();
    const [row] = await db
      .select({ valueJson: systemSettings.valueJson })
      .from(systemSettings)
      .where(eq(systemSettings.settingKey, ONBOARDING_SETTING_KEY))
      .limit(1);
    return sanitizeConfig(row?.valueJson);
  } catch {
    return { ...ONBOARDING_NOTIFICATION_DEFAULTS };
  }
}

export async function updateOnboardingNotificationConfig(
  patch: { enabled?: boolean; titleFa?: string; bodyFa?: string },
): Promise<OnboardingNotificationConfig> {
  const db = getDb();
  const current = await getOnboardingNotificationConfig();
  const next: OnboardingNotificationConfig = {
    enabled: typeof patch.enabled === 'boolean' ? patch.enabled : current.enabled,
    titleFa: typeof patch.titleFa === 'string' && patch.titleFa.trim() ? patch.titleFa.trim().slice(0, TITLE_MAX) : current.titleFa,
    bodyFa: typeof patch.bodyFa === 'string' && patch.bodyFa.trim() ? patch.bodyFa.trim().slice(0, BODY_MAX) : current.bodyFa,
  };
  await db
    .insert(systemSettings)
    .values({ settingKey: ONBOARDING_SETTING_KEY, valueJson: next as unknown as Record<string, unknown> })
    .onDuplicateKeyUpdate({ set: { valueJson: next as unknown as Record<string, unknown> } });
  return next;
}

/**
 * Post-registration onboarding notifications — best-effort by the caller
 * (`.catch(() => undefined)` at the register route). Each insert is
 * idempotent per (tenant_id, kind, subject_id).
 */
export async function sendOnboardingNotifications(userId: string): Promise<void> {
  const adminCfg = await getOnboardingNotificationConfig();
  await notifyTenant({
    tenantId: userId,
    kind: 'WELCOME',
    subjectId: ONBOARDING_SUBJECT_TAG,
    titleFa: ONBOARDING_WELCOME_TITLE,
    bodyFa: ONBOARDING_WELCOME_BODY,
  });
  await notifyTenant({
    tenantId: userId,
    kind: 'ONBOARDING_GUIDE',
    subjectId: ONBOARDING_SUBJECT_TAG,
    titleFa: ONBOARDING_GUIDE_TITLE,
    bodyFa: ONBOARDING_GUIDE_BODY,
  });
  if (adminCfg.enabled && adminCfg.titleFa.trim() && adminCfg.bodyFa.trim()) {
    await notifyTenant({
      tenantId: userId,
      kind: 'ONBOARDING_ADMIN',
      subjectId: ONBOARDING_SUBJECT_TAG,
      titleFa: adminCfg.titleFa,
      bodyFa: adminCfg.bodyFa,
    });
  }
}
