import { beforeEach, describe, expect, it, vi } from 'vitest';

const { redisStore, getDbMock, sendTemplateSmsMock, isSmsConfiguredForMock } = vi.hoisted(() => {
  const store = new Map<string, string>();
  return {
    redisStore: store,
    getDbMock: vi.fn(),
    sendTemplateSmsMock: vi.fn(),
    isSmsConfiguredForMock: vi.fn(),
  };
});

vi.mock('../../queue/connection.js', () => ({
  getRedis: () => ({
    async get(k: string) { return redisStore.get(k) ?? null; },
    async set(k: string, v: string) { redisStore.set(k, v); return 'OK'; },
    async del(k: string) { redisStore.delete(k); return 1; },
    async ttl() { return -1; },
    async eval(_script: string, _numKeys: number, key: string) {
      const next = Number(redisStore.get(key) ?? '0') + 1;
      redisStore.set(key, String(next));
      return next;
    },
  }),
}));

vi.mock('../../db/client.js', () => ({ getDb: getDbMock }));
vi.mock('../../providers/sms/sms.js', async () => {
  const actual = await vi.importActual<typeof import('../../providers/sms/sms.js')>('../../providers/sms/sms.js');
  return {
    ...actual,
    sendTemplateSms: sendTemplateSmsMock,
    isSmsConfiguredFor: isSmsConfiguredForMock,
  };
});
vi.mock('../../core/audit.js', () => ({ audit: vi.fn().mockResolvedValue(undefined) }));
vi.mock('../notifications/email-notifications.js', () => ({ enqueueUserEmailNotice: vi.fn().mockResolvedValue(undefined) }));

import {
  createLogin2faChallenge,
  maskMobile,
  normalizeOtpCode,
  sendRegistrationMobileOtp,
  verifyLogin2faChallenge,
  verifyUserMobileOtp,
} from './sms-otp.service.js';

describe('sms-otp.service', () => {
  const settingsMap = new Map<string, Record<string, unknown>>();

  beforeEach(() => {
    redisStore.clear();
    settingsMap.clear();
    sendTemplateSmsMock.mockReset();
    isSmsConfiguredForMock.mockReset();

    getDbMock.mockReturnValue({
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => [],
          }),
        }),
      }),
      insert: () => ({
        values: (row: { settingKey: string; valueJson: Record<string, unknown> }) => ({
          onDuplicateKeyUpdate: async () => {
            settingsMap.set(row.settingKey, row.valueJson);
          },
        }),
      }),
    });
  });

  it('masks mobile numbers and normalizes Persian/Arabic OTP digits', () => {
    expect(maskMobile('09123456789')).toBe('0912•••6789');
    expect(normalizeOtpCode(' ۱۲۳۴۵۶ ')).toBe('123456');
  });

  it('sends registration SMS OTP and marks verification pending only when SMS succeeds', async () => {
    isSmsConfiguredForMock.mockResolvedValue({ configured: true, enabled: true, provider: 'smsir' });
    sendTemplateSmsMock.mockResolvedValue({ ok: true, provider: 'smsir' });

    const res = await sendRegistrationMobileOtp('01JTESTUSER00000000000001', '09123456789');
    expect(res.sent).toBe(true);
    expect(res.mobileMasked).toBe('0912•••6789');
    expect(sendTemplateSmsMock).toHaveBeenCalledTimes(1);

    const code = sendTemplateSmsMock.mock.calls[0]?.[0]?.parameters?.[0]?.value as string;
    expect(code).toMatch(/^\d{6}$/);

    await verifyUserMobileOtp('01JTESTUSER00000000000001', '09123456789', code);
    expect(settingsMap.get('user_sec:01JTESTUSER00000000000001')).toMatchObject({
      mobileVerified: true,
      mobileVerificationPending: false,
      verifiedMobile: '09123456789',
    });
  });

  it('creates and verifies single-use login 2FA OTP challenges', async () => {
    sendTemplateSmsMock.mockResolvedValue({ ok: true, provider: 'smsir' });
    const challenge = await createLogin2faChallenge('01JTESTUSER00000000000002', '09120009988');
    expect(challenge.mobileMasked).toBe('0912•••9988');

    const sentCode = sendTemplateSmsMock.mock.calls[0]?.[0]?.parameters?.[0]?.value as string;
    await expect(verifyLogin2faChallenge(challenge.challengeToken, '000000')).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
    });

    const verifiedUserId = await verifyLogin2faChallenge(challenge.challengeToken, sentCode);
    expect(verifiedUserId).toBe('01JTESTUSER00000000000002');

    // One-time challenge cannot be replayed
    await expect(verifyLogin2faChallenge(challenge.challengeToken, sentCode)).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
    });
  });

  it('caps wrong OTP attempts atomically even under parallel guesses', async () => {
    sendTemplateSmsMock.mockResolvedValue({ ok: true, provider: 'smsir' });
    const challenge = await createLogin2faChallenge('01JTESTUSER00000000000003', '09120009977');

    const outcomes = await Promise.all(
      Array.from({ length: 10 }, () =>
        verifyLogin2faChallenge(challenge.challengeToken, '000000').then(
          () => 'ok',
          (err: { userMessage?: string }) => (err.userMessage ?? '').includes('بیش از حد مجاز') ? 'blocked' : 'wrong',
        ),
      ),
    );

    const wrong = outcomes.filter((o) => o === 'wrong').length;
    const blocked = outcomes.filter((o) => o === 'blocked').length;
    expect(wrong).toBe(4); // attempts 1-4: "کد نادرست است"
    expect(blocked).toBe(6); // attempt 5 and beyond: cap exceeded, rejected atomically
    expect(outcomes).not.toContain('ok');
  });

  it('destroys the challenge once the wrong-attempt cap is exceeded', async () => {
    sendTemplateSmsMock.mockResolvedValue({ ok: true, provider: 'smsir' });
    const challenge = await createLogin2faChallenge('01JTESTUSER00000000000004', '09120009966');

    for (let i = 0; i < 5; i += 1) {
      await verifyLogin2faChallenge(challenge.challengeToken, '000000').catch(() => undefined);
    }

    // Even the correct code can no longer pass: the challenge was deleted.
    const sentCode = sendTemplateSmsMock.mock.calls.at(-1)?.[0]?.parameters?.[0]?.value as string;
    expect(sentCode).toMatch(/^\d{6}$/);
    await expect(verifyLogin2faChallenge(challenge.challengeToken, sentCode)).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
    });
  });
});
