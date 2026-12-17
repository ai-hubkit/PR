import { httpJson } from '../../core/http.js';
import { AppError, ERR } from '../../core/errors.js';
import { createLogger } from '../../core/logger.js';
import type { CreatePaymentInput, CreatedPayment, PaymentGatewayAdapter, VerifiedPayment } from './zarinpal.js';

/**
 * Zibal payment gateway adapter (admin-panel v2 gateway settings).
 *
 * Zibal amounts are in RIAL — matches the platform's amountRial convention, so
 * values pass through unchanged (same as ZarinpalAdapter). Zibal uses a single
 * gateway host for both modes: the sandbox is selected by the merchant value,
 * whose well-known public test merchant is the literal string 'zibal'.
 * Real verification is server-to-server (§117).
 */
const BASE = 'https://gateway.zibal.ir/v1';
const START_PAY = 'https://gateway.zibal.ir/start';
const log = createLogger('zibal-gateway');

interface ZibalRequestResponse {
  result?: number;
  trackId?: number | string;
  message?: string;
}

interface ZibalVerifyResponse {
  result?: number;
  status?: number;
  message?: string;
  refNumber?: number | string;
  amount?: number | string;
}

function extractOrderId(callbackUrl: string): string | undefined {
  try {
    return new URL(callbackUrl).searchParams.get('paymentId')?.trim() || undefined;
  } catch {
    return undefined;
  }
}

export class ZibalAdapter implements PaymentGatewayAdapter {
  readonly id = 'zibal';
  constructor(private readonly merchantId: string, private readonly sandbox = false) {}

  /** Sandbox with no configured merchant degrades to the public test merchant. */
  private merchant(): string {
    if ((!this.merchantId || this.merchantId.trim() === '') && this.sandbox) return 'zibal';
    return this.merchantId.trim();
  }

  async createPayment(input: CreatePaymentInput): Promise<CreatedPayment> {
    const merchant = this.merchant();
    if (!merchant) {
      throw new AppError(ERR.GATEWAY_NOT_CONFIGURED());
    }
    const orderId = extractOrderId(input.callbackUrl);
    const { status, data } = await httpJson<ZibalRequestResponse>(`${BASE}/request`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        merchant,
        amount: input.amountRial, // Zibal amounts are in Rial
        callbackUrl: input.callbackUrl,
        description: input.description.slice(0, 255),
        ...(orderId ? { orderId } : {}),
        ...(input.mobile ? { mobile: input.mobile } : {}),
      }),
      timeoutMs: 20_000,
    }).catch((err) => {
      log.warn({ event: 'zibal_request_transport_failed', errName: err instanceof Error ? err.name : 'Unknown' }, 'zibal_request_transport_failed');
      throw new AppError(ERR.PROVIDER_UNAVAILABLE());
    });

    const resultCode = typeof data?.result === 'number' ? data.result : undefined;
    const rawTrackId = data?.trackId !== undefined && data?.trackId !== null ? String(data.trackId).trim() : '';
    // result === 100 means the request was accepted; anything else is a
    // gateway-side rejection (invalid merchant, blocked account, inactive domain, ...).
    if (resultCode !== 100 || !/^\d+$/.test(rawTrackId)) {
      log.warn(
        { event: 'zibal_request_rejected', httpStatus: status, resultCode: resultCode ?? null, hasTrackId: Boolean(rawTrackId) },
        'zibal_request_rejected',
      );
      throw new AppError(ERR.PAYMENT_CREATE_FAILED(resultCode));
    }
    return {
      authority: rawTrackId,
      redirectUrl: `${START_PAY}/${rawTrackId}`,
    };
  }

  async verifyPayment(amountRial: number, authority: string): Promise<VerifiedPayment> {
    if (!Number.isSafeInteger(amountRial) || amountRial <= 0) return { ok: false, code: -99 };
    const trackId = Number(authority.trim());
    if (!Number.isSafeInteger(trackId) || trackId <= 0) return { ok: false, code: -97 };
    const merchant = this.merchant();
    if (!merchant) {
      throw new AppError(ERR.GATEWAY_NOT_CONFIGURED());
    }
    const { status, data } = await httpJson<ZibalVerifyResponse>(`${BASE}/verify`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ merchant, trackId }),
      timeoutMs: 20_000,
    }).catch((err) => {
      log.warn({ event: 'zibal_verify_transport_failed', errName: err instanceof Error ? err.name : 'Unknown' }, 'zibal_verify_transport_failed');
      throw new AppError(ERR.PROVIDER_UNAVAILABLE());
    });
    const code = typeof data?.result === 'number' ? data.result : -99;
    // 100 = verified; 201 = already verified (idempotent re-verify)
    if (code === 100 || code === 201) {
      const bankStatus = data?.status !== undefined && data?.status !== null ? Number(data.status) : undefined;
      if (bankStatus !== undefined && bankStatus !== 1 && bankStatus !== 2) {
        log.warn({ event: 'zibal_verify_invalid_status', httpStatus: status, resultCode: code, bankStatus }, 'zibal_verify_invalid_status');
        return { ok: false, code: bankStatus };
      }
      // A valid transaction id alone is not sufficient: fail closed if the
      // provider does not return the amount or if its unit/value differs.
      const verifiedAmount = Number(data?.amount);
      if (!Number.isSafeInteger(verifiedAmount) || verifiedAmount !== amountRial) {
        log.warn({ event: 'zibal_verify_amount_mismatch', httpStatus: status, resultCode: code }, 'zibal_verify_amount_mismatch');
        return { ok: false, code: -98 };
      }
      const refId = data?.refNumber !== undefined && data?.refNumber !== null ? String(data.refNumber).trim() : '';
      return { ok: true, ...(refId ? { refId } : {}), code };
    }
    log.warn({ event: 'zibal_verify_rejected', httpStatus: status, resultCode: code }, 'zibal_verify_rejected');
    return { ok: false, code };
  }
}
