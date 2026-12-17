import type { ResolvedDeliveryButton } from './delivery-buttons.js';

export type BaleDisplayMode = 'inline_keyboard' | 'caption_links';

/**
 * Default Bale link delivery to native Markdown caption/body links unless
 * `inline_keyboard` is explicitly requested: attaching `reply_markup` wraps
 * the message in `templateMessage` (`TEMPLATE_MESSAGE`), which hides Edit,
 * Add-to-Story, and Magazine Upvote in web.bale.ai and prevents unified albums.
 */
export function resolveBaleDisplayMode(mode?: unknown): BaleDisplayMode {
  return mode === 'inline_keyboard' ? 'inline_keyboard' : 'caption_links';
}

function decodeBasicHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

function sanitizeMarkdownLinkLabel(label: string): string {
  return label
    .replace(/[\r\n]+/g, ' ')
    .replace(/[\[\]]/g, '')
    .trim();
}

function sanitizeMarkdownLinkUrl(url: string): string {
  return url
    .trim()
    .replace(/\s+/g, '')
    .replace(/\(/g, '%28')
    .replace(/\)/g, '%29');
}

/**
 * Convert HTML markup (e.g. from shared Telegram/multi-channel posts) into
 * Bale's native Markdown syntax ([label](url), *bold*, _italic_), so links and
 * emphasis remain clickable and formatted on Bale instead of losing URLs.
 */
export function convertHtmlToBaleMarkdown(input: string): string {
  let out = input
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h\d)>/gi, '\n')
    .replace(/<a\s+[^>]*href=(?:"([^"]+)"|'([^']+)')[^>]*>([\s\S]*?)<\/a>/gi, (_m, qUrl: string | undefined, sUrl: string | undefined, inner: string) => {
      const url = decodeBasicHtmlEntities((qUrl ?? sUrl ?? '').trim());
      const label = sanitizeMarkdownLinkLabel(decodeBasicHtmlEntities(inner.replace(/<[^>]+>/g, '')));
      if (!/^https?:\/\//i.test(url)) return label || url;
      const safeLabel = label || url;
      return `[${safeLabel}](${sanitizeMarkdownLinkUrl(url)})`;
    })
    .replace(/<(?:b|strong)\b[^>]*>([\s\S]*?)<\/(?:b|strong)>/gi, (_m, inner: string) => {
      const text = inner.replace(/<[^>]+>/g, '').trim();
      return text ? ` *${text}* ` : '';
    })
    .replace(/<(?:i|em)\b[^>]*>([\s\S]*?)<\/(?:i|em)>/gi, (_m, inner: string) => {
      const text = inner.replace(/<[^>]+>/g, '').trim();
      return text ? ` _${text}_ ` : '';
    })
    .replace(/<code\b[^>]*>([\s\S]*?)<\/code>/gi, (_m, inner: string) => {
      const text = inner.replace(/<[^>]+>/g, '').trim();
      return text ? ` \`${text}\` ` : '';
    })
    .replace(/<[^>]+>/g, '');

  out = decodeBasicHtmlEntities(out)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return out;
}

/**
 * Adapt generic Markdown input to Bale's single-delimiter Markdown syntax
 * (*bold*, _italic_, [label](url)) while preserving clickable Markdown links.
 */
export function normalizeBaleMarkdown(input: string): string {
  return input
    .replace(/\*\*(.+?)\*\*/g, ' *$1* ')
    .replace(/__(.+?)__/g, ' _$1_ ')
    .replace(/\\([_*[\]()~`>#+=|{}.!-])/g, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function formatBaleCaptionLinksBlock(buttons: readonly ResolvedDeliveryButton[]): string {
  const linkLines = buttons
    .filter((b): b is ResolvedDeliveryButton & { url: string } => typeof b.url === 'string' && b.url.length > 0)
    .map((b) => {
      const label = sanitizeMarkdownLinkLabel(b.label) || 'مشاهده لینک';
      const safeUrl = sanitizeMarkdownLinkUrl(b.url);
      return `🔹 [${label}](${safeUrl})`;
    });
  return linkLines.join('\n');
}

/**
 * Append native Bale Markdown links directly onto caption/body without
 * reply_markup, keeping the message as PHOTO/ALBUM/TEXT instead of
 * TEMPLATE_MESSAGE so Edit, Add-to-Story, and Magazine Upvote stay active in
 * web.bale.ai.
 */
export function composeBaleCaptionWithLinks(
  baseText: string,
  buttons: readonly ResolvedDeliveryButton[],
  maxLength: number,
): { unifiedText: string; overflowText?: string; fitsUnified: boolean } {
  const trimmedBase = baseText.trim();
  const linksBlock = formatBaleCaptionLinksBlock(buttons);
  if (!linksBlock) {
    if (trimmedBase.length <= maxLength) {
      return { unifiedText: trimmedBase, fitsUnified: true };
    }
    return { unifiedText: '', overflowText: trimmedBase, fitsUnified: false };
  }

  const combined = trimmedBase ? `${trimmedBase}\n\n${linksBlock}` : linksBlock;
  if (combined.length <= maxLength) {
    return { unifiedText: combined, fitsUnified: true };
  }

  if (trimmedBase.length > 0 && trimmedBase.length <= maxLength && linksBlock.length <= 4096) {
    return { unifiedText: trimmedBase, overflowText: linksBlock, fitsUnified: false };
  }

  if (combined.length <= 4096) {
    return { unifiedText: '', overflowText: combined, fitsUnified: false };
  }

  return {
    unifiedText: trimmedBase.slice(0, maxLength),
    overflowText: linksBlock.slice(0, 4096),
    fitsUnified: false,
  };
}
