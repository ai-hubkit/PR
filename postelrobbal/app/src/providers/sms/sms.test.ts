import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  normalizeIranMobile,
  resolveSmsIrTemplateId,
  sanitizeVerifyParamValue,
  sendSms,
  sendTemplateSms,
} from './sms.js';
import type { SmsSettings } from '../../modules/admin/system-settings.service.js';

const { httpJsonMock, getSmsSettingsMock } = vi.hoisted(() => ({
  httpJsonMock: vi.fn(),
  getSmsSettingsMock: vi.fn(),
}));

vi.mock('../../core/http.js', () => ({
  httpJson: httpJsonMock,
}));

vi.mock('../../modules/admin/system-settings.service.js', () => ({
  getSmsSettings: getSmsSettingsMock,
}));

function smsirSettings(overrides: Record<string, string> = {}, enabled = true): SmsSettings {
  return {
    enabled,
    provider: 'smsir',
    configs: {
      smsir: {
        apiKey: 'smsir-secret-key',
        line: '3000773200',
        otpTemplateId: '100001',
        twoFactorTemplateId: '100002',
        passwordResetTemplateId: '100003',
        planPurchaseTemplateId: '100004',
        planChargeTemplateId: '100005',
        ...overrides,
      },
      melipayamak: { username: '', password: '', from: '' },
      kavenegar: { apiKey: '', from: '' },
      ghasedak: { apiKey: '', line: '' },
    },
  };
}

describe('SMS provider & SMS.ir integration', () => {
  beforeEach(() => {
    httpJsonMock.mockReset();
    getSmsSettingsMock.mockReset();
    getSmsSettingsMock.mockResolvedValue(smsirSettings());
  });

  it('normalizes Persian/Arabic digits and +98 formats into 09xxxxxxxxx', () => {
    expect(normalizeIranMobile('۰۹۱۲۳۴۵۶۷۸۹')).toBe('09123456789');
    expect(normalizeIranMobile('+98 912-345-6789')).toBe('09123456789');
    expect(normalizeIranMobile('00989123456789')).toBe('09123456789');
    expect(normalizeIranMobile('9123456789')).toBe('09123456789');
    expect(normalizeIranMobile('12345')).toBe('');
  });

  it('caps SMS.ir parameter values to 25 characters without throwing', () => {
    const longPlan = 'اشتراک فوق‌العاده سازمانی ویژه پاییز پُست‌یار';
    const sanitized = sanitizeVerifyParamValue(longPlan);
    expect(sanitized.length).toBe(25);
    expect(sanitizeVerifyParamValue('   ')).toBe('-');
  });

  it('falls back twoFactor & passwordReset templates to otpTemplateId only when specific IDs are empty', () => {
    const shared = { otpTemplateId: '555111', twoFactorTemplateId: '', passwordResetTemplateId: '' };
    expect(resolveSmsIrTemplateId(shared, 'register_verify')).toBe(555111);
    expect(resolveSmsIrTemplateId(shared, 'two_factor')).toBe(555111);
    expect(resolveSmsIrTemplateId(shared, 'password_reset')).toBe(555111);
    expect(resolveSmsIrTemplateId(shared, 'plan_purchase')).toBeNull();
  });

  it('calls https://api.sms.ir/v1/send/verify with X-API-KEY and templateId', async () => {
    httpJsonMock.mockResolvedValue({
      status: 200,
      data: { status: 1, message: 'موفق', data: { messageId: 12345 } },
    });

    const result = await sendTemplateSms({
      to: '۰۹۱۲۳۴۵۶۷۸۹',
      purpose: 'two_factor',
      parameters: [{ name: 'CODE', value: '654321' }],
    });

    expect(result).toEqual({ ok: true, provider: 'smsir' });
    const [url, init] = httpJsonMock.mock.calls[0] as [string, { headers: Record<string, string>; body: string }];
    expect(url).toBe('https://api.sms.ir/v1/send/verify');
    expect(init.headers['x-api-key']).toBe('smsir-secret-key');
    expect(JSON.parse(init.body)).toEqual({
      mobile: '09123456789',
      templateId: 100002,
      parameters: [{ name: 'CODE', value: '654321' }],
    });
  });

  it('falls back to /v1/send/bulk for plain SMS or un-templated notification when line is configured', async () => {
    httpJsonMock.mockResolvedValue({
      status: 200,
      data: { status: 1, data: { messageIds: [778899] } },
    });

    const result = await sendSms(
      { to: '09120001122', message: 'تست پیامک' },
      smsirSettings({ otpTemplateId: '' }),
    );
    expect(result).toEqual({ ok: true, provider: 'smsir' });
    const [url, init] = httpJsonMock.mock.calls[0] as [string, { body: string }];
    expect(url).toBe('https://api.sms.ir/v1/send/bulk');
    expect(JSON.parse(init.body)).toEqual({
      lineNumber: 3000773200,
      messageText: 'تست پیامک',
      mobiles: ['09120001122'],
    });
  });

  it('refuses to send when admin disabled SMS in settings', async () => {
    const result = await sendTemplateSms(
      { to: '09123456789', purpose: 'register_verify', parameters: [{ name: 'CODE', value: '123456' }] },
      smsirSettings({}, false),
    );
    expect(result).toEqual({ ok: false, reason: 'DISABLED', provider: 'smsir' });
    expect(httpJsonMock).not.toHaveBeenCalled();
  });
});
