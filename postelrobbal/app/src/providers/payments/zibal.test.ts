import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ZibalAdapter } from './zibal.js';
import { AppError } from '../../core/errors.js';

const { httpJsonMock } = vi.hoisted(() => ({
  httpJsonMock: vi.fn(),
}));

vi.mock('../../core/http.js', () => ({
  httpJson: httpJsonMock,
}));

describe('ZibalAdapter', () => {
  beforeEach(() => {
    httpJsonMock.mockReset();
  });

  it('creates a payment when Zibal responds with result=100 and numeric trackId', async () => {
    httpJsonMock.mockResolvedValue({
      status: 200,
      data: { result: 100, trackId: 3918273645, message: 'success' },
    });

    const adapter = new ZibalAdapter('66abc123merchant', false);
    const created = await adapter.createPayment({
      amountRial: 6_693_000,
      description: 'خرید اشتراک پُست‌یار',
      callbackUrl: 'https://postyarhub.ir/api/v1/payments/callback?paymentId=01JTESTPAYMENTID0000000001',
    });

    expect(created).toEqual({
      authority: '3918273645',
      redirectUrl: 'https://gateway.zibal.ir/start/3918273645',
    });
    expect(httpJsonMock).toHaveBeenCalledTimes(1);
    const [url, init] = httpJsonMock.mock.calls[0] as [string, { body: string }];
    expect(url).toBe('https://gateway.zibal.ir/v1/request');
    expect(JSON.parse(init.body)).toEqual({
      merchant: '66abc123merchant',
      amount: 6_693_000,
      callbackUrl: 'https://postyarhub.ir/api/v1/payments/callback?paymentId=01JTESTPAYMENTID0000000001',
      description: 'خرید اشتراک پُست‌یار',
      orderId: '01JTESTPAYMENTID0000000001',
    });
  });

  it('uses public sandbox merchant "zibal" when merchantId is empty in sandbox mode', async () => {
    httpJsonMock.mockResolvedValue({
      status: 200,
      data: { result: 100, trackId: 123456, message: 'success' },
    });

    const adapter = new ZibalAdapter('', true);
    const created = await adapter.createPayment({
      amountRial: 100_000,
      description: 'تست',
      callbackUrl: 'https://postyarhub.ir/api/v1/payments/callback?paymentId=abc',
    });

    expect(created.authority).toBe('123456');
    const [, init] = httpJsonMock.mock.calls[0] as [string, { body: string }];
    expect(JSON.parse(init.body).merchant).toBe('zibal');
  });

  it('throws GATEWAY_NOT_CONFIGURED when merchantId is empty and sandbox is disabled', async () => {
    const adapter = new ZibalAdapter('  ', false);
    await expect(
      adapter.createPayment({
        amountRial: 100_000,
        description: 'تست',
        callbackUrl: 'https://postyarhub.ir/callback',
      }),
    ).rejects.toMatchObject({ code: 'GATEWAY_NOT_CONFIGURED' });
    expect(httpJsonMock).not.toHaveBeenCalled();
  });

  it('surfaces PAYMENT_CREATE_FAILED with provider result code when Zibal rejects createPayment', async () => {
    httpJsonMock.mockResolvedValue({
      status: 200,
      data: { result: 102, message: 'merchant not found' },
    });

    const adapter = new ZibalAdapter('bad-merchant', false);
    try {
      await adapter.createPayment({
        amountRial: 6_693_000,
        description: 'خرید اشتراک',
        callbackUrl: 'https://postyarhub.ir/callback',
      });
      expect.unreachable('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).code).toBe('PAYMENT_CREATE_FAILED');
      expect((err as AppError).userMessage).toContain('102');
    }
  });

  it('verifies paid transactions on result=100 or result=201 with exact Rial amount', async () => {
    httpJsonMock.mockResolvedValueOnce({
      status: 200,
      data: { result: 100, status: 1, amount: 6_693_000, refNumber: 987654321 },
    });
    const adapter = new ZibalAdapter('66abc123merchant', false);
    const verified = await adapter.verifyPayment(6_693_000, '3918273645');
    expect(verified).toEqual({ ok: true, refId: '987654321', code: 100 });

    httpJsonMock.mockResolvedValueOnce({
      status: 200,
      data: { result: 201, status: 1, amount: 6_693_000, refNumber: 987654321 },
    });
    const reVerified = await adapter.verifyPayment(6_693_000, '3918273645');
    expect(reVerified).toEqual({ ok: true, refId: '987654321', code: 201 });
  });

  it('fails closed on amount mismatch or unpaid/rejected result', async () => {
    const adapter = new ZibalAdapter('66abc123merchant', false);

    httpJsonMock.mockResolvedValueOnce({
      status: 200,
      data: { result: 100, status: 1, amount: 1000, refNumber: 123 },
    });
    expect(await adapter.verifyPayment(6_693_000, '3918273645')).toEqual({ ok: false, code: -98 });

    httpJsonMock.mockResolvedValueOnce({
      status: 200,
      data: { result: 202, status: 3 },
    });
    expect(await adapter.verifyPayment(6_693_000, '3918273645')).toEqual({ ok: false, code: 202 });
  });
});
