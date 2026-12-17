// The service module instantiates a logger (and the env validator) at import
// time. ESM hoists static imports above plain statements, so the fake env must
// be installed inside vi.hoisted — the same trick the P5 suite uses for mocks.
const envReady = vi.hoisted(() => {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL ||= 'mysql://user:pass@localhost:3306/postyar';
  process.env.REDIS_URL ||= 'redis://localhost:6379';
  process.env.SESSION_SECRET ||= 'test-session-secret-0123456789abcdef0123456789abcdef';
  process.env.CSRF_SECRET ||= 'test-csrf-secret-0123456789abcdef0123456789abcdef';
  process.env.ENCRYPTION_KEY ||= '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  return true;
});
void envReady;

import { describe, expect, it, vi } from 'vitest';
import { extractChannelPost, extractCode, extractPrivateMessage } from './official-bot.service.js';

/**
 * P0-1/P0-4 official-bot event parsing — pure logic only (no DB, no Redis,
 * no network). Covers the trust-chain inputs: private handshake code
 * extraction, forward-origin chat discovery and channel_post code matching.
 */

describe('official bot extractCode', () => {
  it('accepts /start with code', () => {
    expect(extractCode('/start PYABCD23EF')).toBe('PYABCD23EF');
    expect(extractCode('/start@postyar_bot PYABCD23EF')).toBe('PYABCD23EF');
  });

  it('accepts bare code and channel command', () => {
    expect(extractCode('PYABCD23EF')).toBe('PYABCD23EF');
    expect(extractCode('/postyar-connect PYABCD23EF')).toBe('PYABCD23EF');
    expect(extractCode('/postyar-connect@postyar_bot PYABCD23EF')).toBe('PYABCD23EF');
  });

  it('is case-insensitive on the command but normalizes code to upper', () => {
    expect(extractCode('/start pyabcd23ef')).toBe('PYABCD23EF');
  });

  it('rejects unrelated text, wrong prefix, wrong alphabet and partial codes', () => {
    expect(extractCode('hello')).toBeNull();
    expect(extractCode('/start')).toBeNull();
    expect(extractCode('XXABCD23EF')).toBeNull();
    expect(extractCode('PYABC01EF')).toBeNull(); // 0/O/1 are not in the code alphabet
    expect(extractCode('PYABCD23')).toBeNull(); // 6 chars after PY — too short
    expect(extractCode('/postyar-connect PYABCD23EF extra')).toBeNull();
  });
});

describe('official bot extractPrivateMessage', () => {
  it('parses a private text message with user id', () => {
    const parsed = extractPrivateMessage({
      update_id: 1,
      message: { chat: { id: 555, type: 'private' }, from: { id: 777 }, text: '/start PYABCD23EF' },
    });
    expect(parsed).not.toBeNull();
    expect(parsed?.chatId).toBe('555');
    expect(parsed?.userId).toBe('777');
    expect(parsed?.text).toBe('/start PYABCD23EF');
    expect(parsed?.forwardFromChat).toBeNull();
  });

  it('ignores group/private-channel messages (never a handshake)', () => {
    expect(extractPrivateMessage({
      message: { chat: { id: -100123, type: 'channel' }, text: '/start PYABCD23EF' },
    })).toBeNull();
    expect(extractPrivateMessage({})).toBeNull();
    expect(extractPrivateMessage(null)).toBeNull();
  });

  it('extracts forward origin chat for discovery (legacy + Bot API 7 shapes)', () => {
    const legacy = extractPrivateMessage({
      message: {
        chat: { id: 555, type: 'private' },
        from: { id: 777 },
        forward_from_chat: { id: -100999, title: 'خصوصی', username: null },
      },
    });
    expect(legacy?.forwardFromChat?.id).toBe('-100999');
    expect(legacy?.forwardFromChat?.title).toBe('خصوصی');

    const modern = extractPrivateMessage({
      message: {
        chat: { id: 555, type: 'private' },
        from: { id: 777 },
        forward_origin: { type: 'channel', chat: { id: -100888, title: 'news' } },
      },
    });
    expect(modern?.forwardFromChat?.id).toBe('-100888');
  });

  it('ignores forward origins without a negative chat id (not a channel)', () => {
    const parsed = extractPrivateMessage({
      message: {
        chat: { id: 555, type: 'private' },
        from: { id: 777 },
        forward_from_chat: { id: 42 },
      },
    });
    expect(parsed?.forwardFromChat).toBeNull();
  });
});

describe('official bot extractChannelPost', () => {
  it('parses a channel post with chat and text', () => {
    const parsed = extractChannelPost({
      channel_post: { chat: { id: -100777, type: 'channel', title: 'کانال', username: 'mych' }, text: '/postyar-connect PYABCD23EF' },
    });
    expect(parsed?.chatId).toBe('-100777');
    expect(parsed?.title).toBe('کانال');
    expect(parsed?.text).toBe('/postyar-connect PYABCD23EF');
  });

  it('returns null without channel_post', () => {
    expect(extractChannelPost({ message: {} })).toBeNull();
    expect(extractChannelPost(null)).toBeNull();
  });
});
