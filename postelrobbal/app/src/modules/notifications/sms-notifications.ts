import { and, eq } from 'drizzle-orm';
import { getDb } from '../../db/client.js';
import { payments, plans, subscriptions, users } from '../../db/schema.js';
import { createLogger } from '../../core/logger.js';
import { enqueue } from '../../queue/queues.js';
import { sendTemplateSms, type SmsTemplatePurpose } from '../../providers/sms/sms.js';

const log = createLogger('sms-notifications');

export interface BusinessSmsEvent {
  eventId: string;
  name: string;
  tenantId: string | null;
  subjectId?: string;
  props: Record<string, unknown>;
}

export function isBusinessSmsEvent(value: unknown): value is BusinessSmsEvent {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.eventId === 'string' &&
    typeof v.name === 'string' &&
    (typeof v.tenantId === 'string' || v.tenantId === null) &&
    (v.subjectId === undefined || typeof v.subjectId === 'string') &&
    Boolean(v.props) &&
    typeof v.props === 'object' &&
    !Array.isArray(v.props)
  );
}

export function formatSmsToman(amountRial: number | string | null | undefined): string {
  const n = Number(amountRial);
  if (!Number.isFinite(n) || n < 0) return '-';
  const toman = Math.round(n / 10);
  return `${new Intl.NumberFormat('en-US').format(toman)} تومان`.slice(0, 25);
}

export function formatSmsJalaliDate(value: Date | string | null | undefined): string {
  if (!value) return '-';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '-';
  return new Intl.DateTimeFormat('fa-IR-u-nu-latn', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'Asia/Tehran',
  })
    .format(d)
    .slice(0, 25);
}

export function decideSubscriptionSmsPurpose(
  eventName: string,
  previousPlanCode: unknown,
): SmsTemplatePurpose {
  if (typeof previousPlanCode === 'string') {
    // Switching from no plan or free plan onto a paid plan is a purchase ("خرید پلن").
    // Extending or switching between paid plans is a charge/renewal ("شارژ پلن").
    if (previousPlanCode === '' || previousPlanCode === 'free') {
      return 'plan_purchase';
    }
    return 'plan_charge';
  }
  return eventName === 'subscription.renewed' ? 'plan_charge' : 'plan_purchase';
}

export async function enqueueBusinessSmsEvent(event: BusinessSmsEvent): Promise<void> {
  try {
    await enqueue('notifications', 'business-sms-event', event as unknown as Record<string, unknown>, {
      jobId: 'business-sms-event:' + event.eventId,
    });
  } catch (err) {
    const code = typeof (err as { code?: unknown })?.code === 'string'
      ? String((err as { code: string }).code).slice(0, 40)
      : 'QUEUE_ERROR';
    log.warn({ eventName: event.name, reason: code }, 'sms_business_event_enqueue_failed');
  }
}

async function deliverOrRetry(input: {
  to: string;
  purpose: SmsTemplatePurpose;
  parameters: Array<{ name: string; value: string }>;
  fallbackText: string;
}): Promise<void> {
  const res = await sendTemplateSms({
    to: input.to,
    purpose: input.purpose,
    parameters: input.parameters,
    fallbackText: input.fallbackText,
  });
  if (res.ok) return;
  if (
    res.reason === 'DISABLED' ||
    res.reason === 'NOT_CONFIGURED' ||
    res.reason === 'INVALID_MOBILE' ||
    res.reason === 'RECIPIENT_BLOCKED'
  ) {
    log.info({ purpose: input.purpose, reason: res.reason }, 'sms_notification_skipped');
    return;
  }
  log.warn({ purpose: input.purpose, reason: res.reason ?? 'UNKNOWN' }, 'sms_notification_retry_scheduled');
  throw new Error('SMS_NOTIFICATION_DELIVERY_FAILED');
}

export async function dispatchSmsForBusinessEvent(event: BusinessSmsEvent): Promise<void> {
  const db = getDb();

  if (event.name === 'payment.completed' && event.subjectId) {
    const [payment] = await db
      .select({
        id: payments.id,
        tenantId: payments.tenantId,
        purpose: payments.purpose,
        amountRial: payments.amountRial,
        createdAt: payments.createdAt,
      })
      .from(payments)
      .where(eq(payments.id, event.subjectId))
      .limit(1);
    if (!payment || payment.purpose !== 'WALLET_TOPUP') return;

    const [user] = await db
      .select({ mobile: users.mobile })
      .from(users)
      .where(and(eq(users.id, payment.tenantId), eq(users.status, 'ACTIVE')))
      .limit(1);
    if (!user?.mobile) return;

    const amount = formatSmsToman(payment.amountRial);
    const date = formatSmsJalaliDate(payment.createdAt);
    await deliverOrRetry({
      to: user.mobile,
      purpose: 'plan_charge',
      parameters: [
        { name: 'PLAN', value: 'کیف پول' },
        { name: 'AMOUNT', value: amount },
        { name: 'DATE', value: date },
      ],
      fallbackText: `شارژ کیف پول پُست‌یار به مبلغ ${amount} با موفقیت انجام شد. تاریخ: ${date}`,
    });
    return;
  }

  if ((event.name === 'subscription.created' || event.name === 'subscription.renewed') && event.subjectId) {
    const [row] = await db
      .select({
        id: subscriptions.id,
        tenantId: subscriptions.tenantId,
        expiresAt: subscriptions.expiresAt,
        planCode: plans.code,
        planName: plans.nameFa,
        planPriceRial: plans.priceRial,
        mobile: users.mobile,
      })
      .from(subscriptions)
      .innerJoin(plans, eq(plans.id, subscriptions.planId))
      .innerJoin(users, eq(users.id, subscriptions.tenantId))
      .where(and(eq(subscriptions.id, event.subjectId), eq(users.status, 'ACTIVE')))
      .limit(1);

    if (!row || !row.mobile || row.planCode === 'free') return;

    let amountRial = Number(event.props.amountRial ?? NaN);
    if (!Number.isFinite(amountRial) || amountRial <= 0) {
      const paymentId = typeof event.props.paymentId === 'string' ? event.props.paymentId : '';
      if (paymentId) {
        const [p] = await db
          .select({ amountRial: payments.amountRial })
          .from(payments)
          .where(eq(payments.id, paymentId))
          .limit(1);
        if (p) amountRial = Number(p.amountRial);
      }
    }
    if (!Number.isFinite(amountRial) || amountRial <= 0) {
      const months = Math.max(1, Number(event.props.months ?? 1) || 1);
      amountRial = Number(row.planPriceRial) * months;
    }

    const purpose = decideSubscriptionSmsPurpose(event.name, event.props.previousPlanCode);
    const planLabel = row.planName.trim().slice(0, 25) || row.planCode.slice(0, 25);
    const amount = formatSmsToman(amountRial);
    const date = formatSmsJalaliDate(row.expiresAt);

    await deliverOrRetry({
      to: row.mobile,
      purpose,
      parameters: [
        { name: 'PLAN', value: planLabel },
        { name: 'AMOUNT', value: amount },
        { name: 'DATE', value: date },
      ],
      fallbackText:
        purpose === 'plan_purchase'
          ? `خرید پلن ${planLabel} در پُست‌یار به مبلغ ${amount} با موفقیت انجام شد. اعتبار تا: ${date}`
          : `شارژ پلن ${planLabel} در پُست‌یار به مبلغ ${amount} با موفقیت انجام شد. اعتبار تا: ${date}`,
    });
  }
}
