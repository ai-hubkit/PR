import { describe, expect, it } from 'vitest';
import {
  decideSubscriptionSmsPurpose,
  formatSmsJalaliDate,
  formatSmsToman,
  isBusinessSmsEvent,
} from './sms-notifications.js';

describe('sms-notifications helpers', () => {
  it('validates BusinessSmsEvent payload structure', () => {
    expect(isBusinessSmsEvent({
      eventId: 'evt1',
      name: 'subscription.created',
      tenantId: 'u1',
      subjectId: 'sub1',
      props: { planCode: 'vip' },
    })).toBe(true);
    expect(isBusinessSmsEvent({ eventId: 'evt1', name: 'x', props: [] })).toBe(false);
    expect(isBusinessSmsEvent(null)).toBe(false);
  });

  it('distinguishes first paid plan purchase from paid plan charge/renewal', () => {
    expect(decideSubscriptionSmsPurpose('subscription.renewed', 'free')).toBe('plan_purchase');
    expect(decideSubscriptionSmsPurpose('subscription.created', '')).toBe('plan_purchase');
    expect(decideSubscriptionSmsPurpose('subscription.renewed', 'pro')).toBe('plan_charge');
    expect(decideSubscriptionSmsPurpose('subscription.renewed', undefined)).toBe('plan_charge');
    expect(decideSubscriptionSmsPurpose('subscription.created', undefined)).toBe('plan_purchase');
  });

  it('formats money in Toman and Jalali dates cleanly within SMS.ir 25-char parameter cap', () => {
    const amount = formatSmsToman(6_693_000);
    expect(amount).toBe('669,300 تومان');
    expect(amount.length).toBeLessThanOrEqual(25);

    const date = formatSmsJalaliDate(new Date('2026-12-03T10:00:00Z'));
    expect(date.length).toBeGreaterThanOrEqual(8);
    expect(date.length).toBeLessThanOrEqual(25);
  });
});
