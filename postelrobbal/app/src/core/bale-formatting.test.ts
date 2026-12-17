import { describe, expect, it } from 'vitest';
import {
  composeBaleCaptionWithLinks,
  convertHtmlToBaleMarkdown,
  formatBaleCaptionLinksBlock,
  normalizeBaleMarkdown,
  resolveBaleDisplayMode,
} from './bale-formatting.js';

describe('Bale native Markdown & caption links', () => {
  it('converts HTML links, bold, and italic into Bale Markdown without dropping URLs', () => {
    const html = '<p>سلام <b>تخفیف ویژه</b></p><p><i>همین الان ببینید:</i> <a href="https://example.com/p/1">خرید محصول</a></p>';
    const md = convertHtmlToBaleMarkdown(html);
    expect(md).toContain('*تخفیف ویژه*');
    expect(md).toContain('_همین الان ببینید:_');
    expect(md).toContain('[خرید محصول](https://example.com/p/1)');
    expect(md).not.toContain('<b>');
  });

  it('normalizes double-asterisk Markdown into Bale single-delimiter syntax and preserves links', () => {
    const md = '**مهم**: برای مشاهده روی [وب\\-سایت](https://example.com/a) بزنید.';
    const out = normalizeBaleMarkdown(md);
    expect(out).toContain('*مهم*');
    expect(out).toContain('[وب-سایت](https://example.com/a)');
  });

  it('formats caption links block using Bale Markdown links', () => {
    const block = formatBaleCaptionLinksBlock([
      { label: 'کانال [اصلی]', url: 'https://ble.ir/postyar?x=(1)' },
      { label: 'تماس', url: 'https://postyarhub.ir/api/v1/public/phone/989120000000' },
    ]);
    expect(block).toBe(
      '🔹 [کانال اصلی](https://ble.ir/postyar?x=%281%29)\n'
      + '🔹 [تماس](https://postyarhub.ir/api/v1/public/phone/989120000000)'
    );
  });

  it('keeps unified post when combined caption and links fit within Bale limit', () => {
    const res = composeBaleCaptionWithLinks(
      'متن آگهی فروش طلا',
      [{ label: 'سفارش آنلاین', url: 'https://example.com/order' }],
      1024,
    );
    expect(res.fitsUnified).toBe(true);
    expect(res.unifiedText).toContain('متن آگهی فروش طلا');
    expect(res.unifiedText).toContain('🔹 [سفارش آنلاین](https://example.com/order)');
    expect(res.overflowText).toBeUndefined();
  });

  it('splits cleanly to links follow-up if album caption + links exceeds 1024 chars', () => {
    const body = 'آ'.repeat(980);
    const res = composeBaleCaptionWithLinks(
      body,
      [{ label: 'مشاهده کامل محصول در فروشگاه', url: 'https://example.com/very-long-product-url-path-for-album' }],
      1024,
    );
    expect(res.fitsUnified).toBe(false);
    expect(res.unifiedText).toBe(body);
    expect(res.overflowText).toContain('https://example.com/very-long-product-url-path-for-album');
  });

  it('defaults Bale display mode to caption_links unless inline_keyboard is explicitly set', () => {
    expect(resolveBaleDisplayMode(undefined)).toBe('caption_links');
    expect(resolveBaleDisplayMode(null)).toBe('caption_links');
    expect(resolveBaleDisplayMode('')).toBe('caption_links');
    expect(resolveBaleDisplayMode('caption_links')).toBe('caption_links');
    expect(resolveBaleDisplayMode('inline_keyboard')).toBe('inline_keyboard');
  });
});
