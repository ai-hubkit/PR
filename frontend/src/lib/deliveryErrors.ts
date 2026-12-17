/**
 * P1-3 — Delivery error narrative (roadmap 12-7).
 *
 * The backend already classifies provider failures and stores a Persian
 * `errorMessage` per target; this module adds the user-facing narrative:
 * what each error code means, what the user should do next, and whether the
 * failure can be retried. Guidance strings are static, contain no secrets and
 * never expose raw provider payloads.
 */

export interface DeliveryErrorGuide {
  title: string;
  guidance: string;
  /** When false the row shows guidance only; manual retry is pointless. */
  manualRetryUseful: boolean;
}

const GUIDES: Record<string, DeliveryErrorGuide> = {
  CHANNEL_DISABLED: {
    title: 'کانال غیرفعال است',
    guidance: 'این کانال از صفحهٔ «کانال‌ها» قطع شده است. آن را دوباره متصل کنید و بعد تلاش مجدد بزنید.',
    manualRetryUseful: false,
  },
  NO_BOT: {
    title: 'ربات فعال پیدا نشد',
    guidance: 'برای این مقصد ربات فعال یا پیکربندی ربات رسمی در دسترس نیست. از صفحهٔ «ربات‌ها» ربات فعال بسازید یا کانال را با ربات رسمی دوباره متصل کنید.',
    manualRetryUseful: false,
  },
  UNAUTHORIZED: {
    title: 'توکن ربات نامعتبر است',
    guidance: 'توکن ربات باطل شده یا عوض شده است. در صفحهٔ «ربات‌ها» توکن تازه بگیرید و ربات را دوباره متصل کنید.',
    manualRetryUseful: false,
  },
  RATE_LIMITED: {
    title: 'محدودیت نرخ پیام‌رسان',
    guidance: 'پیام‌رسان موقتاً ارسال‌های زیاد را محدود کرده است. سامانه خودکار طبق فاصلهٔ پیشنهادی پیام‌رسان تلاش می‌کند؛ نیازی به اقدام نیست.',
    manualRetryUseful: false,
  },
  TRANSIENT: {
    title: 'اختلال موقت شبکه یا سرور پیام‌رسان',
    guidance: 'مشکل از سمت پلتفرم مقصد است و خودکار تلاش مجدد می‌شود. اگر چند بار تکرار شد، چند دقیقه بعد دوباره امتحان کنید.',
    manualRetryUseful: true,
  },
  NOT_FOUND: {
    title: 'مقصد پیدا نشد یا ربات عضو آن نیست',
    guidance: 'آدرس کانال را بررسی کنید و مطمئن شوید ربات همچنان عضو همان کانال است. بعد از اصلاح، تلاش مجدد بزنید.',
    manualRetryUseful: true,
  },
  BLOCKED: {
    title: 'دسترسی ربات کافی نیست',
    guidance: 'ربات حذف شده یا اجازهٔ ارسال پیام در کانال ندارد. ربات را دوباره Admin کنید و اجازهٔ ارسال پیام بدهید.',
    manualRetryUseful: true,
  },
  VALIDATION: {
    title: 'محتوای پیام برای این پلتفرم معتبر نیست',
    guidance: 'دکمه، لینک یا رسانهٔ پیام با قواعد این پلتفرم سازگار نیست. محتوای پست را اصلاح و دوباره منتشر کنید.',
    manualRetryUseful: true,
  },
  MEDIA_TOO_LARGE: {
    title: 'حجم رسانه بیشتر از حد مجاز',
    guidance: 'حجم تصویر یا ویدیو برای این پلتفرم زیاد است. فایل کوچک‌تری بارگذاری کنید و بعد تلاش مجدد بزنید.',
    manualRetryUseful: false,
  },
  MEDIA_ALBUM_TOO_LARGE: {
    title: 'حجم مجموع آلبوم بیش از حد مجاز',
    guidance: 'مجموع حجم تصاویر آلبوم برای این پلتفرم زیاد است. تعداد یا حجم تصاویر را کم کنید.',
    manualRetryUseful: false,
  },
  MEDIA_COUNT_INVALID: {
    title: 'تعداد رسانه‌های آلبوم خارج از بازه',
    guidance: 'آلبوم باید بین ۲ تا ۱۰ تصویر داشته باشد؛ تعداد تصاویر را اصلاح کنید.',
    manualRetryUseful: false,
  },
  MEDIA_MIX_INVALID: {
    title: 'ترکیب رسانه‌ها مجاز نیست',
    guidance: 'ویدئو باید به‌تنهایی ارسال شود و با تصاویر ترکیب نشود.',
    manualRetryUseful: false,
  },
  MEDIA_UNAVAILABLE: {
    title: 'رسانهٔ پیوست در دسترس نیست',
    guidance: 'فایل پیوست حذف یا منتقل شده است. رسانه را دوباره بارگذاری کنید.',
    manualRetryUseful: false,
  },
  UNSUPPORTED_MEDIA: {
    title: 'نوع رسانه پشتیبانی نمی‌شود',
    guidance: 'این نوع فایل برای انتشار پشتیبانی نمی‌شود؛ فقط تصویر یا MP4 مجاز است.',
    manualRetryUseful: false,
  },
  POST_TEXT_TOO_LONG: {
    title: 'متن پیام بلندتر از حد پلتفرم',
    guidance: 'متن پست برای این پلتفرم بلند است. متن را کوتاه‌تر کنید یا به شرح ادامه دهید.',
    manualRetryUseful: false,
  },
  TARGET_PAYLOAD_MISMATCH: {
    title: 'ناهماهنگی وضعیت مقصد',
    guidance: 'وضعیت این مقصد همزمان تغییر کرده است. صفحه را تازه کنید و بعد تلاش مجدد بزنید.',
    manualRetryUseful: true,
  },
  WORKER_STALE: {
    title: 'ارسال در وضعیت نامشخص متوقف شد',
    guidance: 'برای جلوگیری از ارسال تکراری، ارسال متوقف شد. ابتدا مطمئن شوید پیام تکراری در کانال منتشر نشده، بعد تلاش مجدد بزنید.',
    manualRetryUseful: true,
  },
  UNKNOWN: {
    title: 'خطای نامشخص',
    guidance: 'جزئیات دقیق در دسترس نیست. یک بار تلاش مجدد بزنید؛ اگر تکرار شد از پشتیبانی کمک بگیرید.',
    manualRetryUseful: true,
  },
};

const FALLBACK: DeliveryErrorGuide = {
  title: 'ارسال ناموفق',
  guidance: 'این مقصد ارسال نشد. دلیل دقیق در همان ردیف نمایش داده می‌شود؛ بعد از رفع مشکل تلاش مجدد بزنید.',
  manualRetryUseful: true,
};

export function deliveryErrorGuide(errorCode: string | null | undefined): DeliveryErrorGuide | null {
  if (!errorCode) return null;
  const key = errorCode.startsWith('PROVIDER_') ? errorCode.slice('PROVIDER_'.length) : errorCode;
  return GUIDES[key] ?? { ...FALLBACK, title: `خطای ارسال (${errorCode})` };
}
