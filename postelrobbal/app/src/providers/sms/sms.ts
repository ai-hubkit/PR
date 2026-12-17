import { loadEnv } from '../../config/env.js';
import { createLogger } from '../../core/logger.js';
import { httpJson } from '../../core/http.js';
import { getSmsSettings, type SmsProvider, type SmsSettings } from '../../modules/admin/system-settings.service.js';

/**
 * Multi-provider SMS adapter driven by admin panel settings (`smsEnabled`,
 * `smsProvider`, `smsConfigs`), with SMS.ir REST API v1 (/v1/send/verify &
 * /v1/send/bulk) as the default provider. Never logs API keys, mobiles, or OTPs.
 */

const log = createLogger('sms-provider');

const SMSIR_VERIFY_URL = 'https://api.sms.ir/v1/send/verify';
const SMSIR_BULK_URL = 'https://api.sms.ir/v1/send/bulk';
const KAVENEGAR_BASE = 'https://api.kavenegar.com/v1';
const MELIPAYAMAK_URL = 'https://rest.payamak-panel.com/api/SendSMS/SendSMS';
const GHASEDAK_URL = 'https://api.ghasedak.me/v2/sms/send/simple';

/** SMS.ir Verify API limits each parameter value to 25 characters (error 113). */
export const SMSIR_PARAM_MAX_LEN = 25;

export type SmsTemplatePurpose =
  | 'register_verify'
  | 'two_factor'
  | 'password_reset'
  | 'plan_purchase'
  | 'plan_charge';

export interface SmsTemplateParam {
  name: string;
  value: string;
}

export interface SendSmsInput {
  to: string;
  message: string;
}

export interface SendTemplateSmsInput {
  to: string;
  purpose: SmsTemplatePurpose;
  parameters?: SmsTemplateParam[];
  fallbackText?: string;
}

export interface SendSmsResult {
  ok: boolean;
  reason?: string;
  provider?: SmsProvider;
}

interface SmsIrResponse {
  status?: number;
  message?: string;
  data?: {
    messageId?: number;
    messageIds?: Array<number | null>;
    cost?: number;
  };
}

interface KavenegarResponse {
  return?: { status?: number; message?: string };
}

interface MelipayamakResponse {
  RetStatus?: number;
  StrRetStatus?: string;
  Value?: string;
}

interface GhasedakResponse {
  result?: { code?: number; message?: string };
}

export function normalizeIranMobile(raw: string): string {
  const fa = '۰۱۲۳۴۵۶۷۸۹';
  const ar = '٠١٢٣٤٥٦٧٨٩';
  const digits = raw
    .replace(/[۰-۹]/g, (d) => String(fa.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(ar.indexOf(d)))
    .replace(/[^\d]/g, '');

  if (digits.startsWith('0098') && digits.length === 14) {
    const normalized = `0${digits.slice(4)}`;
    return /^09\d{9}$/.test(normalized) ? normalized : '';
  }
  if (digits.startsWith('98') && digits.length === 12) {
    const normalized = `0${digits.slice(2)}`;
    return /^09\d{9}$/.test(normalized) ? normalized : '';
  }
  if (digits.length === 10 && digits.startsWith('9')) {
    return `0${digits}`;
  }
  return /^09\d{9}$/.test(digits) ? digits : '';
}

export function sanitizeVerifyParamValue(value: string): string {
  const clean = value.replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
  if (!clean) return '-';
  return clean.slice(0, SMSIR_PARAM_MAX_LEN);
}

export function resolveSmsIrTemplateId(
  cfg: Record<string, string> | undefined,
  purpose: SmsTemplatePurpose,
): number | null {
  if (!cfg) return null;
  const otpFallback = (cfg['otpTemplateId'] ?? '').trim();
  let raw = '';
  switch (purpose) {
    case 'register_verify':
      raw = otpFallback;
      break;
    case 'two_factor':
      raw = (cfg['twoFactorTemplateId'] ?? '').trim() || otpFallback;
      break;
    case 'password_reset':
      raw = (cfg['passwordResetTemplateId'] ?? '').trim() || otpFallback;
      break;
    case 'plan_purchase':
      raw = (cfg['planPurchaseTemplateId'] ?? '').trim();
      break;
    case 'plan_charge':
      raw = (cfg['planChargeTemplateId'] ?? '').trim();
      break;
  }
  if (!/^\d{1,12}$/.test(raw)) return null;
  const id = Number.parseInt(raw, 10);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function buildFallbackText(purpose: SmsTemplatePurpose, parameters: SmsTemplateParam[], explicit?: string): string {
  if (explicit && explicit.trim()) return explicit.trim().slice(0, 480);
  const map = new Map(parameters.map((p) => [p.name.toUpperCase(), p.value.trim()]));
  const code = map.get('CODE') ?? '';
  switch (purpose) {
    case 'register_verify':
      return `کد تأیید ثبت‌نام شما در پُست‌یار: ${code}`;
    case 'two_factor':
      return `کد ورود دومرحله‌ای حساب پُست‌یار شما: ${code}`;
    case 'password_reset':
      return `کد بازیابی رمز عبور شما در پُست‌یار: ${code}`;
    case 'plan_purchase':
      return `خرید پلن ${map.get('PLAN') ?? ''} در پُست‌یار به مبلغ ${map.get('AMOUNT') ?? ''} با موفقیت انجام شد. اعتبار تا: ${map.get('DATE') ?? ''}`.trim();
    case 'plan_charge':
      return `شارژ پلن ${map.get('PLAN') ?? ''} در پُست‌یار به مبلغ ${map.get('AMOUNT') ?? ''} با موفقیت انجام شد.`.trim();
  }
}

async function loadEffectiveSmsSettings(): Promise<SmsSettings> {
  const settings = await getSmsSettings();
  const env = loadEnv();
  const smsirKey = (settings.configs.smsir?.['apiKey'] ?? '').trim();
  const kavenegarKey = (settings.configs.kavenegar?.['apiKey'] ?? '').trim();
  const melipayamakUser = (settings.configs.melipayamak?.['username'] ?? '').trim();
  const ghasedakKey = (settings.configs.ghasedak?.['apiKey'] ?? '').trim();

  // Preserve legacy env-only Kavenegar installs when no DB provider key is saved.
  if (!smsirKey && !kavenegarKey && !melipayamakUser && !ghasedakKey && env.SMS_API_KEY?.trim()) {
    const envProvider = (env.SMS_PROVIDER ?? '').trim().toLowerCase();
    if (envProvider === 'smsir') {
      return {
        ...settings,
        provider: 'smsir',
        configs: { ...settings.configs, smsir: { ...settings.configs.smsir, apiKey: env.SMS_API_KEY.trim() } },
      };
    }
    return {
      ...settings,
      provider: 'kavenegar',
      configs: { ...settings.configs, kavenegar: { ...settings.configs.kavenegar, apiKey: env.SMS_API_KEY.trim() } },
    };
  }
  return settings;
}

export async function isSmsConfiguredFor(purpose: SmsTemplatePurpose): Promise<{
  configured: boolean;
  enabled: boolean;
  provider: SmsProvider;
}> {
  const settings = await loadEffectiveSmsSettings();
  if (!settings.enabled) {
    return { configured: false, enabled: false, provider: settings.provider };
  }
  const cfg = settings.configs[settings.provider] ?? {};
  switch (settings.provider) {
    case 'smsir': {
      const hasKey = Boolean((cfg['apiKey'] ?? '').trim());
      const hasTemplate = resolveSmsIrTemplateId(cfg, purpose) !== null;
      const hasLine = Boolean((cfg['line'] ?? '').trim());
      return { configured: hasKey && (hasTemplate || hasLine), enabled: true, provider: 'smsir' };
    }
    case 'melipayamak':
      return {
        configured: Boolean((cfg['username'] ?? '').trim() && (cfg['password'] ?? '').trim() && (cfg['from'] ?? '').trim()),
        enabled: true,
        provider: 'melipayamak',
      };
    case 'kavenegar':
      return { configured: Boolean((cfg['apiKey'] ?? '').trim()), enabled: true, provider: 'kavenegar' };
    case 'ghasedak':
      return { configured: Boolean((cfg['apiKey'] ?? '').trim()), enabled: true, provider: 'ghasedak' };
  }
}

async function sendViaSmsIr(
  cfg: Record<string, string>,
  mobile: string,
  options: { purpose?: SmsTemplatePurpose; parameters?: SmsTemplateParam[]; message: string },
): Promise<SendSmsResult> {
  const apiKey = (cfg['apiKey'] ?? '').trim();
  if (!apiKey) return { ok: false, reason: 'NOT_CONFIGURED', provider: 'smsir' };

  const templateId = options.purpose ? resolveSmsIrTemplateId(cfg, options.purpose) : null;
  if (templateId !== null) {
    const parameters = (options.parameters ?? [])
      .map((p) => ({
        name: p.name.replace(/[^A-Za-z0-9_]/g, '').slice(0, 40),
        value: sanitizeVerifyParamValue(p.value),
      }))
      .filter((p) => p.name.length > 0);

    try {
      const { status, data } = await httpJson<SmsIrResponse>(SMSIR_VERIFY_URL, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
          'x-api-key': apiKey,
        },
        body: JSON.stringify({ mobile, templateId, parameters }),
        timeoutMs: 15_000,
      });
      if (status >= 200 && status < 300 && data?.status === 1) {
        return { ok: true, provider: 'smsir' };
      }
      const reason = `SMSIR_VERIFY_STATUS_${data?.status ?? status}`;
      log.warn({ event: 'smsir_verify_failed', purpose: options.purpose, httpStatus: status, apiStatus: data?.status ?? null }, 'smsir_verify_failed');
      return { ok: false, reason, provider: 'smsir' };
    } catch (err) {
      const reason = err instanceof Error ? err.message.slice(0, 120) : 'SMSIR_VERIFY_ERROR';
      log.warn({ event: 'smsir_verify_transport_error', purpose: options.purpose }, 'smsir_verify_transport_error');
      return { ok: false, reason, provider: 'smsir' };
    }
  }

  const lineRaw = (cfg['line'] ?? '').replace(/[^\d]/g, '');
  if (!lineRaw) {
    log.warn({ event: 'smsir_template_and_line_missing', purpose: options.purpose ?? 'text' }, 'smsir_template_and_line_missing');
    return { ok: false, reason: 'NOT_CONFIGURED', provider: 'smsir' };
  }
  const lineNumber = Number.isSafeInteger(Number(lineRaw)) ? Number(lineRaw) : lineRaw;

  try {
    const { status, data } = await httpJson<SmsIrResponse>(SMSIR_BULK_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        'x-api-key': apiKey,
      },
      body: JSON.stringify({
        lineNumber,
        messageText: options.message.slice(0, 480),
        mobiles: [mobile],
      }),
      timeoutMs: 15_000,
    });
    const firstId = Array.isArray(data?.data?.messageIds) ? data.data.messageIds[0] : undefined;
    if (status >= 200 && status < 300 && data?.status === 1 && firstId !== 0 && firstId !== null) {
      return { ok: true, provider: 'smsir' };
    }
    const reason = firstId === 0 ? 'RECIPIENT_BLOCKED' : `SMSIR_BULK_STATUS_${data?.status ?? status}`;
    log.warn({ event: 'smsir_bulk_failed', httpStatus: status, apiStatus: data?.status ?? null }, 'smsir_bulk_failed');
    return { ok: false, reason, provider: 'smsir' };
  } catch (err) {
    const reason = err instanceof Error ? err.message.slice(0, 120) : 'SMSIR_BULK_ERROR';
    log.warn({ event: 'smsir_bulk_transport_error' }, 'smsir_bulk_transport_error');
    return { ok: false, reason, provider: 'smsir' };
  }
}

async function sendViaKavenegar(cfg: Record<string, string>, mobile: string, message: string): Promise<SendSmsResult> {
  const apiKey = (cfg['apiKey'] ?? '').trim();
  if (!apiKey) return { ok: false, reason: 'NOT_CONFIGURED', provider: 'kavenegar' };
  const sender = (cfg['from'] ?? '').trim();
  const qs = new URLSearchParams({
    receptor: mobile,
    message: message.slice(0, 480),
    ...(sender ? { sender } : {}),
  });
  const url = `${KAVENEGAR_BASE}/${encodeURIComponent(apiKey)}/sms/send.json?${qs.toString()}`;
  try {
    const { status, data } = await httpJson<KavenegarResponse>(url, { timeoutMs: 15_000 });
    const apiStatus = data?.return?.status ?? status;
    if (status === 200 && apiStatus === 200) {
      return { ok: true, provider: 'kavenegar' };
    }
    const reason = `KAVENEGAR_STATUS_${apiStatus ?? 'UNKNOWN'}`;
    log.warn({ event: 'kavenegar_send_failed', httpStatus: status, apiStatus }, 'kavenegar_send_failed');
    return { ok: false, reason, provider: 'kavenegar' };
  } catch (err) {
    log.warn({ event: 'kavenegar_transport_error' }, 'kavenegar_transport_error');
    return { ok: false, reason: err instanceof Error ? err.message.slice(0, 120) : 'SMS_ERROR', provider: 'kavenegar' };
  }
}

async function sendViaMelipayamak(cfg: Record<string, string>, mobile: string, message: string): Promise<SendSmsResult> {
  const username = (cfg['username'] ?? '').trim();
  const password = cfg['password'] ?? '';
  const from = (cfg['from'] ?? '').trim();
  if (!username || !password || !from) return { ok: false, reason: 'NOT_CONFIGURED', provider: 'melipayamak' };
  try {
    const { status, data } = await httpJson<MelipayamakResponse>(MELIPAYAMAK_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ username, password, to: mobile, from, text: message.slice(0, 480), isFlash: false }),
      timeoutMs: 15_000,
    });
    if (status >= 200 && status < 300 && data?.RetStatus === 1) {
      return { ok: true, provider: 'melipayamak' };
    }
    const reason = `MELIPAYAMAK_STATUS_${data?.RetStatus ?? status}`;
    log.warn({ event: 'melipayamak_send_failed', httpStatus: status, retStatus: data?.RetStatus ?? null }, 'melipayamak_send_failed');
    return { ok: false, reason, provider: 'melipayamak' };
  } catch (err) {
    log.warn({ event: 'melipayamak_transport_error' }, 'melipayamak_transport_error');
    return { ok: false, reason: err instanceof Error ? err.message.slice(0, 120) : 'SMS_ERROR', provider: 'melipayamak' };
  }
}

async function sendViaGhasedak(cfg: Record<string, string>, mobile: string, message: string): Promise<SendSmsResult> {
  const apiKey = (cfg['apiKey'] ?? '').trim();
  if (!apiKey) return { ok: false, reason: 'NOT_CONFIGURED', provider: 'ghasedak' };
  const line = (cfg['line'] ?? '').trim();
  const body = new URLSearchParams({
    message: message.slice(0, 480),
    receptor: mobile,
    ...(line ? { linenumber: line } : {}),
  }).toString();
  try {
    const { status, data } = await httpJson<GhasedakResponse>(GHASEDAK_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        accept: 'application/json',
        apikey: apiKey,
      },
      body,
      timeoutMs: 15_000,
    });
    const code = data?.result?.code ?? status;
    if (status >= 200 && status < 300 && code === 200) {
      return { ok: true, provider: 'ghasedak' };
    }
    const reason = `GHASEDAK_STATUS_${code}`;
    log.warn({ event: 'ghasedak_send_failed', httpStatus: status, code }, 'ghasedak_send_failed');
    return { ok: false, reason, provider: 'ghasedak' };
  } catch (err) {
    log.warn({ event: 'ghasedak_transport_error' }, 'ghasedak_transport_error');
    return { ok: false, reason: err instanceof Error ? err.message.slice(0, 120) : 'SMS_ERROR', provider: 'ghasedak' };
  }
}

async function dispatchSms(
  mobileRaw: string,
  options: { purpose?: SmsTemplatePurpose; parameters?: SmsTemplateParam[]; message: string },
  settingsOverride?: SmsSettings,
): Promise<SendSmsResult> {
  const mobile = normalizeIranMobile(mobileRaw);
  if (!mobile) {
    return { ok: false, reason: 'INVALID_MOBILE' };
  }

  let settings: SmsSettings;
  try {
    settings = settingsOverride ?? (await loadEffectiveSmsSettings());
  } catch {
    return { ok: false, reason: 'SETTINGS_UNAVAILABLE' };
  }

  if (!settings.enabled) {
    return { ok: false, reason: 'DISABLED', provider: settings.provider };
  }

  const cfg = settings.configs[settings.provider] ?? {};
  switch (settings.provider) {
    case 'smsir':
      return sendViaSmsIr(cfg, mobile, options);
    case 'melipayamak':
      return sendViaMelipayamak(cfg, mobile, options.message);
    case 'kavenegar':
      return sendViaKavenegar(cfg, mobile, options.message);
    case 'ghasedak':
      return sendViaGhasedak(cfg, mobile, options.message);
  }
}

export async function sendTemplateSms(
  input: SendTemplateSmsInput,
  settingsOverride?: SmsSettings,
): Promise<SendSmsResult> {
  const parameters = input.parameters ?? [];
  const message = buildFallbackText(input.purpose, parameters, input.fallbackText);
  return dispatchSms(input.to, { purpose: input.purpose, parameters, message }, settingsOverride);
}

export async function sendSms(input: SendSmsInput, settingsOverride?: SmsSettings): Promise<SendSmsResult> {
  return dispatchSms(input.to, { message: input.message }, settingsOverride);
}
