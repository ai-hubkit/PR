import { describe, expect, it } from 'vitest';
import { sanitizeBrandField } from './brand-profile.service.js';

/**
 * P1-4 brand-profile sanitization — pure logic (no DB). Verifies length caps,
 * control/RTL-override stripping and whitespace collapsing before any value
 * can reach storage or a prompt.
 */

describe('sanitizeBrandField', () => {
  it('returns null for non-strings and empty values', () => {
    expect(sanitizeBrandField(null, 100)).toBeNull();
    expect(sanitizeBrandField(undefined, 100)).toBeNull();
    expect(sanitizeBrandField('', 100)).toBeNull();
    expect(sanitizeBrandField('   ', 100)).toBeNull();
    expect(sanitizeBrandField(42 as unknown as string, 100)).toBeNull();
  });

  it('trims and collapses whitespace', () => {
    expect(sanitizeBrandField('  فروشگاه \n ارگانیک  ', 100)).toBe('فروشگاه ارگانیک');
  });

  it('caps length', () => {
    const long = 'الف'.repeat(700);
    expect(sanitizeBrandField(long, 600)?.length).toBe(600);
  });

  it('strips control characters and RTL override marks', () => {
    const dirty = 'مراقبت\u202Eپوست\u0000 با\u200Fکیفیت';
    const clean = sanitizeBrandField(dirty, 100);
    expect(clean).toBe('مراقبتپوست باکیفیت');
    expect(clean?.includes('\u202E')).toBe(false);
    expect(clean?.includes('\u0000')).toBe(false);
    expect(clean?.includes('\u200F')).toBe(false);
  });

  it('keeps ordinary Persian + Latin content unchanged', () => {
    expect(sanitizeBrandField('PostYar پُست‌یار', 100)).toBe('PostYar پُست‌یار');
  });
});
