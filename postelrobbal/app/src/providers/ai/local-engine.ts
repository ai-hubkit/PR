/**
 * PostYar Native Persian Smart Engine (موتور هوشمند محلی و اختصاصی پُست‌یار)
 * 100% Offline, Zero External Cost, Zero Downtime, Zero Latency.
 * Designed specifically for Persian Social Media Content Generation:
 * - Smart Caption Generator (Hook + Body + Topic + CTA + Targeted Hashtags)
 * - Text Polisher & Rewriter (Friendly & Professional Tone)
 * - Intelligent Persian Hashtag Extractor
 * - Key Points Summarizer
 *
 * P5 (AI-QUAL-01): honest output only — no invented claims ("trending",
 * "explore reach", "high-traffic"), platform-appropriate hashtags (the product
 * publishes to Telegram/Bale/Rubika — no Instagram/Explore tags), deterministic
 * hook/CTA selection via a stable content hash (reproducible, no Math.random),
 * and light Persian keyword stemming.
 *
 * P5 (AI-TASK-01): the canonical Persian task instructions below are the single
 * source of truth shared with ai.service.ts — the service composes input_text
 * from these exact phrases and the engine detects tasks by exact prefix,
 * replacing the fragile client-side keyword-prefix contract.
 */

export const LOCAL_SMART_MODEL = 'postyar-smart-fa';

export const REWRITE_INSTRUCTION_FA = 'متن زیر را با لحنی روان، گیرا و بدون اشکال نگارشی بازنویسی کن:';
export const HASHTAG_INSTRUCTION_FA = 'برای موضوع یا متن زیر، فهرست هشتگ‌های موضوعی مرتبط پیشنهاد کن:';
export const SUMMARY_INSTRUCTION_FA = 'متن زیر را خلاصه کن و نکات کلیدی آن را به‌صورت فهرست خوانا بیان کن:';

export interface LocalAiInput {
  system?: string;
  user: string;
  maxTokens?: number;
  /** Structured task hint (P5): 'caption' | 'rewrite' | 'hashtags' | 'summary'. */
  task?: string;
}

export interface LocalAiResult {
  text: string;
  promptTokens: number;
  completionTokens: number;
}

/** Deterministic 32-bit FNV-1a hash — reproducible selection instead of Math.random. */
function stableHash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

const PERSIAN_STOP_WORDS = new Set([
  'از', 'به', 'با', 'در', 'که', 'این', 'آن', 'برای', 'اگر', 'یا', 'تا', 'چون',
  'پس', 'را', 'هم', 'چه', 'بی', 'بر', 'و', 'است', 'شد', 'بود', 'شدند', 'بودند',
  'دارد', 'دارند', 'روی', 'زیر', 'جلو', 'قبل', 'بعد', 'مثل', 'مانند', 'یک', 'یکی',
  'من', 'تو', 'او', 'ما', 'شما', 'آنها', 'ایشان', 'خود', 'دیگر', 'همه', 'هیچ',
  'هر', 'چند', 'خیلی', 'بسیار', 'کمی', 'فقط', 'تنها', 'اما', 'ولی', 'لیکن',
  'لطفا', 'لطفاً', 'کلا', 'اصلا', 'باید', 'شاید', 'می', 'نمی', 'کرد', 'کرده',
  'کنید', 'کن', 'کند', 'کردن', 'باشید', 'باشد', 'باش', 'بودن', 'شدن', 'هستند',
  'هست', 'نیست', 'نیستند', 'بوده', 'شده', 'بخش', 'ترین', 'ترینها', 'ترین‌ها',
  'شود', 'دهد', 'شدهٔ', 'امده', 'آمده'
]);

function normalizeFa(text: string): string {
  return text
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/ة/g, 'ه')
    .replace(/[\u200B\uFEFF]/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\t/g, ' ')
    .trim();
}

/** Light Persian stemming for keyword frequency (P5): strips ها/های/تر/ترین. */
function stemFa(word: string): string {
  const stripped = word
    .replace(/ترین$/, '')
    .replace(/های$/, '')
    .replace(/ها$/, '')
    .replace(/تر$/, '');
  return stripped.length >= 3 ? stripped : word;
}

function extractKeywords(text: string, count = 8): string[] {
  const clean = normalizeFa(text)
    .replace(/[\u200c]/g, ' ')
    .replace(/[.,!?;:()[\]{}'"`«»/\\-]/g, ' ')
    .replace(/\s+/g, ' ');

  const words = clean.split(' ').map(w => w.trim()).filter(w => w.length >= 3);
  const freq = new Map<string, number>();

  for (const w of words) {
    if (!PERSIAN_STOP_WORDS.has(w) && !/^\d+$/.test(w)) {
      const key = stemFa(w);
      if (key.length >= 3 && !PERSIAN_STOP_WORDS.has(key)) {
        freq.set(key, (freq.get(key) ?? 0) + 1);
      }
    }
  }

  return [...freq.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, count)
    .map(e => e[0]);
}

type TopicDomain = 'shop' | 'tech' | 'business' | 'beauty' | 'gold' | 'edu' | 'general';

function detectDomain(text: string): TopicDomain {
  const t = text.toLowerCase();
  if (/طلا|سکه|دلار|ارز|بورس|تومان|ریال|گرم|عیار|انس/.test(t)) return 'gold';
  if (/تخفیف|فروشگاه|خرید|قیمت|حراج|سفارش|ارسال|پست|محصول|کالا/.test(t)) return 'shop';
  if (/سایت|اپلیکیشن|برنامه|کد|سئو|دیجیتال|هوش مصنوعی|وب|نرم‌افزار/.test(t)) return 'tech';
  if (/پوست|مو|زیبایی|آرایشی|لباس|پوشاک|استایل|مد|سلامت|رژیم/.test(t)) return 'beauty';
  if (/کسب و کار|درآمد|استارتاپ|بازاریابی|سرمایه|مدیریت|فروش|تبلیغات/.test(t)) return 'business';
  if (/آموزش|یادگیری|دوره|کلاس|نکته|ترفند|مهارت|کتاب/.test(t)) return 'edu';
  return 'general';
}

function getDomainHooks(domain: TopicDomain): string[] {
  switch (domain) {
    case 'shop':
      return [
        '🔥 فرصت فوق‌العاده‌ای که منتظرش بودید بالاخره رسید!',
        '✨ این پیشنهاد جذاب رو اصلاً از دست ندید!',
        '🛍️ تخفیف ویژه و استثنایی برای همراهان همیشگی پُست‌یار:'
      ];
    case 'tech':
      return [
        '🚀 یک ابزار و ترفند کاربردی که کارتون رو ده‌برابر ساده‌تر می‌کنه:',
        '💡 دنیای دیجیتال هر روز در حال تغییره؛ شما چقدر به‌روز هستید؟',
        '⚡ میان‌برهای هوشمندانه‌ای که هر فعال دیجیتال باید بلد باشه:'
      ];
    case 'gold':
      return [
        '📊 نگاهی به تغییرات اخیر بازار طلا و ارز و نکات تصمیم‌گیری:',
        '💰 بررسی داده‌های بازار سکه و طلا در یک قالب خوانا:',
        '📈 تحلیلی سریع از روند اخیر بازار برای تصمیم‌گیری آگاهانه‌تر:'
      ];
    case 'beauty':
      return [
        '✨ رازی ساده برای درخشندگی و طراوت بیشتر که کمتر کسی می‌دونه:',
        '🌸 زیباتر دیده‌شدن یک انتخابه، نه اتفاق! با این نکات همراه ما باشید:',
        '🌿 مراقبت اصولی و حرفه‌ای؛ قدم به قدم تا بهترین نتیجه:'
      ];
    case 'business':
      return [
        '💼 ۳ قانون طلایی برای رشد سریع‌تر کسب‌وکار و افزایش فروش:',
        '📈 چطور از رقبا چند قدم جلوتر باشیم؟ پاسخ توی این چند نکته‌ست:',
        '🎯 اگر به دنبال پیشرفت جدی هستید، این استراتژی رو به کار ببندید:'
      ];
    case 'edu':
      return [
        '🎓 یادگیری این نکته می‌تونه ساعت‌ها در وقت و انرژی شما صرفه‌جویی کنه:',
        '📚 خلاصه‌ای از مهم‌ترین آموخته‌ها که هر علاقه‌مندی باید بدونه:',
        '💡 قدم‌به‌قدم با این راهنمای کاربردی همراه باشید:'
      ];
    default:
      return [
        '🌟 ایده‌ای جذاب که ارزش یک بار امتحان کردن رو داره!',
        '✨ مطلبی خواندنی و مفید برای کسانی که به پیشرفت اهمیت می‌دن:',
        '🚀 یک نگاه متفاوت به موضوعی که هر روز باهاش سر و کار داریم:'
      ];
  }
}

function getDomainHashtags(domain: TopicDomain, keywords: string[]): string[] {
  const baseTags = keywords.slice(0, 5).map(k => `#${k.replace(/\s+/g, '_')}`);
  // P5 (AI-QUAL-01): platform-appropriate topic tags only — the product
  // publishes to Telegram/Bale/Rubika; no Instagram/Explore discovery tags,
  // no invented "trending/high-traffic" claims.
  const domainSpecific: Record<TopicDomain, string[]> = {
    shop: ['#خرید_آنلاین', '#تخفیف_ویژه', '#فروشگاه_اینترنتی', '#پیشنهاد_ویژه', '#خرید_مطمئن'],
    tech: ['#هوش_مصنوعی', '#تکنولوژی', '#فناوری_روز', '#ترفند_کاربردی', '#دیجیتال'],
    gold: ['#قیمت_طلا', '#بازار_طلا', '#سکه', '#سرمایه_گذاری', '#تحلیل_بازار'],
    beauty: ['#زیبایی_پوست', '#مراقبت_پوست', '#استایل', '#سلامت_زیبایی', '#مراقبت_روزانه'],
    business: ['#کسب_و_کار', '#رشد_کسب_و_کار', '#بازاریابی', '#کارآفرینی', '#مدیریت'],
    edu: ['#آموزش', '#یادگیری', '#توسعه_فردی', '#نکات_آموزشی', '#مهارت'],
    general: ['#محتوای_جذاب', '#ایده_نو', '#پست_جدید', '#محتوای_کاربردی', '#همراه_شو']
  };

  const domainTags = domainSpecific[domain] || domainSpecific.general;
  const generalTags = ['#پُست_یار', '#پیشنهاد_موضوعی'];

  return [...new Set([...baseTags, ...domainTags, ...generalTags])].slice(0, 14);
}

const CTA_POOL_FA = [
  '💬 شما در این مورد چه تجربه‌ای دارید؟ نظرتان را برای ما بنویسید.',
  '📥 این پست را ذخیره کنید تا سر فرصت بهش دسترسی داشته باشید.',
  '🔗 اگر این مطلب برایتان مفید بود، آن را با دوستانتان به اشتراک بگذارید.',
  '❓ کدام نکته برای شما کاربردی‌تر بود؟ در نظرات بنویسید.'
];

/** Strips the server-composed caption parameter directive (tone/length) — an
 * exact-prefix contract between two server-side files (ai.service.ts composes
 * it, the engine strips it); only the leading line is ever removed. */
function stripParamDirective(text: string): string {
  const lines = text.split('\n');
  if (lines.length > 1 && /^\s*(لحن|خروجی)\s/.test(lines[0] ?? '')) {
    return lines.slice(1).join('\n').trim();
  }
  return text.trim();
}

/** Removes the canonical task instruction plus its optional parameter
 * parenthetical so the raw user text reaches the generators. */
function stripCanonicalDirective(text: string, base: string): string {
  if (!text.startsWith(base)) return text.trim();
  let out = text.slice(base.length);
  out = out.replace(/^\s*\([^)]*\)\.?\s*/, '\n');
  return out.trim();
}

function generateCaption(rawText: string): string {
  const text = normalizeFa(stripParamDirective(rawText));
  const keywords = extractKeywords(text, 6);
  const domain = detectDomain(text);
  const hooks = getDomainHooks(domain);
  const hook = hooks[stableHash(text) % hooks.length];
  const hashtags = getDomainHashtags(domain, keywords);

  // Clean lines of the input text
  const cleanLines = text
    .split('\n')
    .map(l => l.trim())
    .filter(l => l.length > 5 && !l.includes('لطفاً') && !l.includes('کپشن'));

  const coreBody = cleanLines.length > 0
    ? cleanLines.slice(0, 3).join('\n\n')
    : text.slice(0, 250);

  const topicLine = keywords.length > 0
    ? `📌 موضوع اصلی: ${keywords.slice(0, 3).join('، ')}`
    : '';
  const cta = CTA_POOL_FA[stableHash(`${text}|cta`) % CTA_POOL_FA.length];

  return [
    hook,
    '',
    coreBody,
    ...(topicLine ? ['', topicLine] : []),
    '',
    cta,
    '',
    hashtags.join(' ')
  ].join('\n');
}

function generateRewrite(rawText: string): string {
  const text = normalizeFa(rawText);
  const cleanInput = text
    .replace(/^لطفاً\s+متن\s+زیر\s+را.*?\n+/s, '')
    .trim();

  const paragraphs = cleanInput
    .split(/\n{2,}|\.\s+/)
    .map(p => p.trim())
    .filter(p => p.length > 10);

  const keywords = extractKeywords(cleanInput, 4);
  const domain = detectDomain(cleanInput);
  const hashtags = getDomainHashtags(domain, keywords).slice(0, 8);

  const polished = paragraphs.map((p, i) => {
    const emojis = ['✨', '🔹', '💡', '🎯', '🚀'];
    const emoji = emojis[i % emojis.length];
    return `${emoji} ${p}`;
  }).join('\n\n');

  return [
    '✨ نسخهٔ بازنویسی‌شده و روان:',
    '',
    polished || cleanInput,
    '',
    '📌 این متن ساختارمند و آمادهٔ انتشار در شبکه‌های اجتماعی تنظیم شده است.',
    '',
    hashtags.join(' ')
  ].join('\n');
}

function generateHashtags(rawText: string): string {
  const text = normalizeFa(rawText);
  const keywords = extractKeywords(text, 10);
  const domain = detectDomain(text);
  const tags = getDomainHashtags(domain, keywords);

  return [
    '#️⃣ هشتگ‌های پیشنهادی موضوعی بر اساس متن شما:',
    '',
    '🎯 هشتگ‌های کلیدی مستقیم:',
    tags.slice(0, 5).join(' '),
    '',
    '📌 هشتگ‌های مکمل مرتبط:',
    tags.slice(5, 10).join(' '),
    '',
    '🧩 هشتگ‌های عمومی برای متنوع‌سازی:',
    tags.slice(10).join(' '),
    '',
    '💡 راهنما: این فهرست یک پیشنهاد موضوعی است؛ متناسب با کانال و مخاطب خود آن را تنظیم کنید.'
  ].join('\n');
}

function generateSummary(rawText: string): string {
  const text = normalizeFa(rawText);
  const clean = text.replace(/^لطفاً\s+متن\s+زیر\s+را.*?\n+/s, '').trim();

  const sentences = clean
    .split(/[.!\n؟]+/g)
    .map(s => s.trim())
    .filter(s => s.length > 12);

  const bullets = sentences.slice(0, 5).map((s, idx) => {
    const icons = ['📌', '💡', '🔹', '⚡', '🎯'];
    return `${icons[idx % icons.length]} ${s}`;
  });

  return [
    '📋 خلاصهٔ مهم‌ترین نکات:',
    '',
    bullets.length > 0 ? bullets.join('\n\n') : `🔹 ${clean.slice(0, 300)}...`,
    '',
    '✅ برای پیگیری مؤثر، همین نکات را مبنای اقدام بعدی خود قرار دهید.'
  ].join('\n');
}

/**
 * Main Entry Point for Local PostYar Smart Engine.
 * Task resolution is deterministic: explicit structured hint → canonical
 * server-composed prefix → legacy keyword fallback (in-flight jobs only).
 */
export function generateLocalAi(input: LocalAiInput): LocalAiResult {
  const text = input.user || '';
  const sys = input.system || '';
  const combined = `${sys} ${text}`.toLowerCase();
  const normalized = normalizeFa(text);

  const task = input.task
    ?? (normalized.startsWith(REWRITE_INSTRUCTION_FA) ? 'rewrite'
      : normalized.startsWith(HASHTAG_INSTRUCTION_FA) ? 'hashtags'
        : normalized.startsWith(SUMMARY_INSTRUCTION_FA) ? 'summary'
          : undefined);

  let output = '';

  if (task === 'hashtags' || (!task && (combined.includes('هشتگ') || combined.includes('hashtag')))) {
    output = generateHashtags(stripCanonicalDirective(normalized, HASHTAG_INSTRUCTION_FA));
  } else if (task === 'rewrite' || (!task && (combined.includes('بازنویسی') || combined.includes('بهبود لحن') || combined.includes('زیباتر')))) {
    output = generateRewrite(stripCanonicalDirective(normalized, REWRITE_INSTRUCTION_FA));
  } else if (task === 'summary' || (!task && (combined.includes('خلاصه') || combined.includes('خلاصه‌سازی') || combined.includes('نکات کلیدی')))) {
    output = generateSummary(stripCanonicalDirective(normalized, SUMMARY_INSTRUCTION_FA));
  } else {
    // Default: Professional Caption Generator
    output = generateCaption(text);
  }

  const promptTokens = Math.ceil(text.length / 4);
  const completionTokens = Math.ceil(output.length / 4);

  return {
    text: output,
    promptTokens,
    completionTokens,
  };
}
