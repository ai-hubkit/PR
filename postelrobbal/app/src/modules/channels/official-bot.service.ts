import { and, eq, inArray, sql } from 'drizzle-orm';
import { getDb } from '../../db/client.js';
import { channels, channelRegistry, officialBotBindings, users } from '../../db/schema.js';
import { newId, sha256Hex, timingSafeEqualStr } from '../../core/ids.js';
import { AppError, ERR } from '../../core/errors.js';
import { getProvider } from '../../providers/index.js';
import type { Platform } from '../../providers/types.js';
import { getRedis } from '../../queue/connection.js';
import { emitEvent } from '../../core/events.js';
import { audit } from '../../core/audit.js';
import { assertWithinLimit } from '../subscriptions/plan.service.js';
import { createLogger } from '../../core/logger.js';
import { resolveOfficialBotCredentials, resolveOfficialWebhookSecret } from '../admin/system-settings.service.js';
import { loadEnv } from '../../config/env.js';

/**
 * Official PostYar bot connection path (P0-1 + P0-4, roadmap 12-1/12-4).
 *
 * Two messenger flows, both attributed to exactly one tenant through the
 * single-use connect code:
 *   1. BIND   — /start <code> in the private chat (handshake records the
 *               messenger user), the official bot is added as admin to the
 *               channel, then /postyar-connect <code> is sent inside the
 *               channel. A channel_post carrying the code + provider getChat
 *               proof completes the binding (same trust chain as the existing
 *               rubika discovery in channel.service.ts).
 *   2. DISCOVERY — /start <code> in the private chat, then the user forwards
 *               any post from the target channel to the official bot. The
 *               forwarded origin chat id/title is returned so the UI can
 *               pre-fill the manual connect form (P0-4).
 *
 * Security invariants (mirrors §21/§31):
 *   - the official bot token lives only in server env (OFFICIAL_BOT_*_*_TOKEN)
 *     and is never returned to the frontend or written to logs;
 *   - a binding belongs to exactly one tenant; a channel_post is only trusted
 *     when its code resolves to an AWAITING_CHANNEL binding;
 *   - channel_registry keeps the global (platform, channel_ref) claim, so a
 *     channel already claimed by another tenant can never be connected twice;
 *   - binding codes expire (TTL), are single-use (consumed_at) and are guarded
 *     by a Redis lock to make concurrent replays impossible;
 *   - plan quota (`channels`) is enforced inside the bind transaction.
 */

const log = createLogger('official-bot');

export type OfficialBotPlatform = 'telegram' | 'bale' | 'rubika';
const SUPPORTED_PLATFORMS: readonly OfficialBotPlatform[] = ['telegram', 'bale', 'rubika'];

const BINDING_TTL_SECONDS = 15 * 60;
const LOCK_TTL_SECONDS = 60;
const EVENT_DEDUPE_TTL_SECONDS = 120;
/** Alphabet without visually ambiguous characters (0/O/1/I/L). */
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 8;

const DISCOVERY_COMMAND_PREFIX = '/postyar-connect';

export interface OfficialBotAvailability {
  platform: OfficialBotPlatform;
  available: boolean;
  botUsername: string | null;
}

export interface OfficialBindingDto {
  id: string;
  platform: OfficialBotPlatform;
  mode: 'BIND' | 'DISCOVERY';
  connectCode: string;
  status: 'PENDING' | 'AWAITING_CHANNEL' | 'COMPLETED' | 'EXPIRED' | 'CANCELLED';
  channelRef: string | null;
  channelTitle: string | null;
  boundChannelId: string | null;
  lastError: string | null;
  expiresAt: string;
  createdAt: string;
}

type BindingRow = typeof officialBotBindings.$inferSelect;

function assertSupportedPlatform(platform: Platform): asserts platform is OfficialBotPlatform {
  if (!(SUPPORTED_PLATFORMS as readonly string[]).includes(platform)) {
    throw new AppError(ERR.VALIDATION('اتصال با ربات رسمی فقط برای تلگرام، بله و روبیکا در دسترس است.'));
  }
}

async function officialToken(platform: OfficialBotPlatform): Promise<string | null> {
  const creds = await resolveOfficialBotCredentials(platform);
  return creds?.token ?? null;
}

async function officialUsername(platform: OfficialBotPlatform): Promise<string | null> {
  const creds = await resolveOfficialBotCredentials(platform);
  const raw = creds?.username ?? null;
  if (!raw) return null;
  return raw.startsWith('@') ? raw : `@${raw}`;
}

/**
 * Feature availability for the UI. Evaluated purely from server config — no
 * provider network call happens here, and token values never leave the server.
 */
export async function officialBotAvailability(): Promise<OfficialBotAvailability[]> {
  return Promise.all(
    SUPPORTED_PLATFORMS.map(async (platform) => ({
      platform,
      available: (await officialToken(platform)) !== null,
      botUsername: await officialUsername(platform),
    }))
  );
}

function generateConnectCode(): string {
  const bytes = new Uint8Array(CODE_LENGTH);
  crypto.getRandomValues(bytes);
  let code = 'PY';
  for (const byte of bytes) code += CODE_ALPHABET[byte % CODE_ALPHABET.length];
  return code;
}

function isExpired(row: Pick<BindingRow, 'expiresAt' | 'status'>): boolean {
  return row.status !== 'COMPLETED' && row.expiresAt.getTime() <= Date.now();
}

function toDto(row: BindingRow): OfficialBindingDto {
  return {
    id: row.id,
    platform: row.platform,
    mode: row.mode,
    connectCode: row.connectCode,
    status: isExpired(row) && row.status !== 'COMPLETED' ? 'EXPIRED' : row.status,
    channelRef: row.channelRef,
    channelTitle: row.channelTitle,
    boundChannelId: row.boundChannelId,
    lastError: row.lastError,
    expiresAt: row.expiresAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}

export function officialCommandFor(code: string): string {
  return `${DISCOVERY_COMMAND_PREFIX} ${code}`;
}

/** Start a new official-bot binding for a tenant (one active per platform). */
export async function startOfficialBinding(
  tenantId: string,
  input: { platform: Platform; mode: 'BIND' | 'DISCOVERY' }
): Promise<OfficialBindingDto> {
  assertSupportedPlatform(input.platform);
  const token = await officialToken(input.platform);
  if (!token) {
    throw new AppError(ERR.VALIDATION('اتصال با ربات رسمی در حال حاضر فعال نیست. از مسیر ربات شخصی استفاده کنید.'));
  }

  const db = getDb();
  // Anti-abuse: one active binding per tenant+platform; supersede older ones.
  await db
    .update(officialBotBindings)
    .set({ status: 'CANCELLED' })
    .where(
      and(
        eq(officialBotBindings.tenantId, tenantId),
        eq(officialBotBindings.platform, input.platform),
        inArray(officialBotBindings.status, ['PENDING', 'AWAITING_CHANNEL'])
      )
    );

  if (input.mode === 'BIND') {
    // Fail fast on exhausted channel quota; re-checked inside the bind transaction.
    await assertWithinLimit(tenantId, 'channels');
  }

  const now = new Date();
  const id = newId();
  const expiresAt = new Date(now.getTime() + BINDING_TTL_SECONDS * 1000);
  await db.insert(officialBotBindings).values({
    id,
    platform: input.platform,
    tenantId,
    connectCode: generateConnectCode(),
    status: 'PENDING',
    mode: input.mode,
    expiresAt,
  });
  await audit({
    action: 'official_binding.started',
    actorId: tenantId,
    subjectType: 'official_bot_binding',
    subjectId: id,
    meta: { platform: input.platform, mode: input.mode },
  });

  const [row] = await db.select().from(officialBotBindings).where(eq(officialBotBindings.id, id)).limit(1);
  if (!row) throw new AppError(ERR.INTERNAL());
  return toDto(row);
}

export async function getOfficialBinding(tenantId: string, bindingId: string): Promise<OfficialBindingDto> {
  const db = getDb();
  const [row] = await db
    .select()
    .from(officialBotBindings)
    .where(and(eq(officialBotBindings.id, bindingId), eq(officialBotBindings.tenantId, tenantId)))
    .limit(1);
  if (!row) throw new AppError(ERR.NOT_FOUND('درخواست اتصال'));
  return toDto(row);
}

export async function cancelOfficialBinding(tenantId: string, bindingId: string): Promise<OfficialBindingDto> {
  const db = getDb();
  const [row] = await db
    .select()
    .from(officialBotBindings)
    .where(and(eq(officialBotBindings.id, bindingId), eq(officialBotBindings.tenantId, tenantId)))
    .limit(1);
  if (!row) throw new AppError(ERR.NOT_FOUND('درخواست اتصال'));
  if (row.status === 'PENDING' || row.status === 'AWAITING_CHANNEL') {
    await db
      .update(officialBotBindings)
      .set({ status: 'CANCELLED' })
      .where(and(eq(officialBotBindings.id, bindingId), eq(officialBotBindings.tenantId, tenantId)));
    await audit({
      action: 'official_binding.cancelled',
      actorId: tenantId,
      subjectType: 'official_bot_binding',
      subjectId: bindingId,
      meta: { platform: row.platform },
    });
  }
  const [fresh] = await db.select().from(officialBotBindings).where(eq(officialBotBindings.id, bindingId)).limit(1);
  if (!fresh) throw new AppError(ERR.INTERNAL());
  return toDto(fresh);
}

// ---------------------------------------------------------------------------
// Webhook ingestion (official bot events)
// ---------------------------------------------------------------------------

/** Best-effort reply to the messenger user; failures never break ingestion. */
async function replyToChat(platform: OfficialBotPlatform, chatRef: string, text: string): Promise<void> {
  try {
    const token = await officialToken(platform);
    if (!token) return;
    await getProvider(platform).sendText(token, { chatRef, text, parseMode: 'NONE' });
  } catch (err) {
    log.warn({ platform, errorName: (err as Error)?.name ?? 'Error' }, 'official_bot_reply_failed');
  }
}

export function extractPrivateMessage(body: unknown): {
  chatId: string;
  userId: string;
  text: string;
  forwardFromChat: { id: string; title: string | null; username: string | null } | null;
} | null {
  if (!body || typeof body !== 'object') return null;
  const message = (body as { message?: unknown }).message;
  if (!message || typeof message !== 'object') return null;
  const msg = message as Record<string, unknown>;
  const chat = msg.chat as Record<string, unknown> | undefined;
  const from = msg.from as Record<string, unknown> | undefined;
  if (!chat || String(chat.type ?? '') !== 'private') return null;
  const chatId = typeof chat.id === 'string' || typeof chat.id === 'number' ? String(chat.id) : null;
  const userId = from && (typeof from.id === 'string' || typeof from.id === 'number') ? String(from.id) : null;
  if (!chatId || !userId) return null;
  const text = typeof msg.text === 'string' ? msg.text : typeof msg.caption === 'string' ? msg.caption : '';
  const originRaw = (msg.forward_origin ?? msg.forward_from_chat) as Record<string, unknown> | undefined;
  let forwardFromChat: { id: string; title: string | null; username: string | null } | null = null;
  const originChat = (originRaw?.chat ?? originRaw) as Record<string, unknown> | undefined;
  if (originChat && originRaw && (originRaw.type === 'channel' || originChat.is_channel === true || originRaw.type === undefined)) {
    const originId = typeof originChat.id === 'string' || typeof originChat.id === 'number' ? String(originChat.id) : null;
    if (originId && /^-/.test(originId)) {
      forwardFromChat = {
        id: originId,
        title: typeof originChat.title === 'string' ? originChat.title : null,
        username: typeof originChat.username === 'string' ? originChat.username : null,
      };
    }
  }
  return { chatId, userId, text, forwardFromChat };
}

export function extractChannelPost(body: unknown): { chatId: string; title: string | null; username: string | null; type: string | null; text: string } | null {
  if (!body || typeof body !== 'object') return null;
  const post = (body as { channel_post?: unknown }).channel_post;
  if (!post || typeof post !== 'object') return null;
  const p = post as Record<string, unknown>;
  const chat = p.chat as Record<string, unknown> | undefined;
  if (!chat) return null;
  const chatId = typeof chat.id === 'string' || typeof chat.id === 'number' ? String(chat.id) : null;
  if (!chatId) return null;
  return {
    chatId,
    title: typeof chat.title === 'string' ? chat.title : null,
    username: typeof chat.username === 'string' ? chat.username : null,
    type: typeof chat.type === 'string' ? chat.type : null,
    text: typeof p.text === 'string' ? p.text : '',
  };
}

export function extractCode(text: string): string | null {
  const start = text.trim().match(/^\/start(?:@\S+)?\s+([A-Z2-9]{6,16})$/i);
  if (start?.[1]) return start[1].toUpperCase();
  const bare = text.trim().match(/^(PY[A-Z2-9]{8})$/);
  if (bare?.[1]) return bare[1];
  const command = text.trim().match(/^\/postyar-connect(?:@\S+)?\s+(PY[A-Z2-9]{8})$/i);
  if (command?.[1]) return command[1].toUpperCase();
  return null;
}

async function markExpiredIfDue(row: BindingRow): Promise<BindingRow> {
  if (row.status !== 'PENDING' && row.status !== 'AWAITING_CHANNEL') return row;
  if (row.expiresAt.getTime() > Date.now()) return row;
  const db = getDb();
  await db
    .update(officialBotBindings)
    .set({ status: 'EXPIRED' })
    .where(and(eq(officialBotBindings.id, row.id), inArray(officialBotBindings.status, ['PENDING', 'AWAITING_CHANNEL'])));
  return { ...row, status: 'EXPIRED' };
}

export function extractRubikaUpdate(body: unknown): {
  chatId: string;
  text: string;
  type: string | null;
  forwardFromChat: { id: string; title: string | null; username: string | null } | null;
} | null {
  // رویدادهای روبیکا شکل تخت دارند ({ chat_id, type, text, ... }) و بعضی
  // تحویل‌ها پیام را داخل data می‌پیچند. نرمال‌سازی متراکنش — هرگز برای
  // شکل‌های ناشناخته خطا نمی‌اندازد (گیرنده باید ack کند نه retry-loop).
  if (!body || typeof body !== 'object') return null;
  const obj = body as Record<string, unknown>;
  const inner = (obj.data && typeof obj.data === 'object' ? obj.data : obj) as Record<string, unknown>;
  const chatId = typeof inner.chat_id === 'string' || typeof inner.chat_id === 'number' ? String(inner.chat_id) : null;
  if (!chatId || chatId.trim() === '') return null;
  const text = typeof inner.text === 'string' ? inner.text : '';
  const type = typeof inner.type === 'string' ? inner.type : null;
  const forwardRaw = (inner.forwarded_from ?? inner.forward_from ?? null) as unknown;
  let forwardFromChat: { id: string; title: string | null; username: string | null } | null = null;
  const fObj = (forwardRaw && typeof forwardRaw === 'object' ? forwardRaw : null) as Record<string, unknown> | null;
  const fIdFromObj = fObj
    ? typeof fObj.chat_id === 'string' || typeof fObj.chat_id === 'number'
      ? String(fObj.chat_id)
      : typeof fObj.id === 'string' || typeof fObj.id === 'number'
        ? String(fObj.id)
        : null
    : null;
  const fId = fIdFromObj ?? (typeof forwardRaw === 'string' && forwardRaw.trim() !== '' ? forwardRaw.trim() : null);
  if (fId) {
    forwardFromChat = {
      id: fId,
      title: fObj && typeof fObj.title === 'string' ? fObj.title : null,
      username: fObj && typeof fObj.username === 'string' ? fObj.username : null,
    };
  }
  return { chatId: chatId.trim(), text, type, forwardFromChat };
}

async function handlePrivateMessage(platform: OfficialBotPlatform, message: NonNullable<ReturnType<typeof extractPrivateMessage>>): Promise<boolean> {
  const db = getDb();

  // Forward-discovery (P0-4): a forwarded channel post from the handshake user.
  if (message.forwardFromChat) {
    const [binding] = await db
      .select()
      .from(officialBotBindings)
      .where(
        and(
          eq(officialBotBindings.platform, platform),
          eq(officialBotBindings.platformUserId, message.userId),
          eq(officialBotBindings.status, 'AWAITING_CHANNEL')
        )
      )
      .limit(1);
    if (!binding || binding.expiresAt.getTime() <= Date.now()) return true;
    await db
      .update(officialBotBindings)
      .set({
        status: 'COMPLETED',
        consumedAt: new Date(),
        channelRef: message.forwardFromChat.id,
        channelTitle: message.forwardFromChat.title,
        lastError: null,
      })
      .where(and(eq(officialBotBindings.id, binding.id), eq(officialBotBindings.status, 'AWAITING_CHANNEL')));
    await audit({
      action: 'official_binding.discovered',
      actorId: binding.tenantId,
      subjectType: 'official_bot_binding',
      subjectId: binding.id,
      meta: { platform, channelRef: message.forwardFromChat.id, discovery: true },
    });
    await replyToChat(
      platform,
      message.chatId,
      'شناسهٔ کانال استخراج شد. به پنل پُست‌یار برگردید تا فرم اتصال به‌صورت خودکار پر شود.'
    );
    return true;
  }

  const code = extractCode(message.text);
  if (!code) return false;
  const [row] = await db.select().from(officialBotBindings).where(eq(officialBotBindings.connectCode, code)).limit(1);
  if (!row || row.platform !== platform) {
    await replyToChat(platform, message.chatId, 'کد اتصال ناشناخته است. از صفحهٔ کانال‌ها در پنل پُست‌یار یک کد جدید بگیرید.');
    return true;
  }
  const current = await markExpiredIfDue(row);
  if (current.status === 'COMPLETED') {
    await replyToChat(platform, message.chatId, 'این کد قبلاً استفاده شده است. برای اتصال کانال دیگر یک درخواست جدید بسازید.');
    return true;
  }
  if (current.status !== 'PENDING') {
    await replyToChat(platform, message.chatId, 'این درخواست دیگر معتبر نیست. از پنل پُست‌یار یک درخواست جدید بسازید.');
    return true;
  }
  await db
    .update(officialBotBindings)
    .set({ status: 'AWAITING_CHANNEL', platformChatId: message.chatId, platformUserId: message.userId, lastError: null })
    .where(and(eq(officialBotBindings.id, current.id), eq(officialBotBindings.status, 'PENDING')));

  const username = await officialUsername(platform);
  const nextStep =
    current.mode === 'BIND'
      ? 'فقط یک قدم مونده تا اتصال: ربات رسمی پُست‌یار رو به‌عنوان مدیر (Admin) به کانالت اضافه کن، بعد همین کد رو یه بار داخل کانال بفرست تا اتصال کامل بشه.'
      : 'حالا فقط یک پیام از کانالت رو روی همین گفتگو به ربات فوروارد کن تا شناسه‌ی کانالت خودکار استخراج بشه.';
  await replyToChat(
    platform,
    message.chatId,
    `سلام! کدت تأیید شد؛ خوش اومدی به پُست‌یار! ${nextStep}${username ? ` (ربات: ${username})` : ''}`
  );
  return true;
}

async function bindOfficialChannel(
  binding: BindingRow,
  chat: { id: string; title: string | null; username: string | null; type: string | null },
  botUsername: string | null
): Promise<void> {
  const db = getDb();
  const now = new Date();
  const channelRef = chat.id.trim();
  if (!channelRef) throw new AppError(ERR.VALIDATION('شناسهٔ کانال از پلتفرم دریافت نشد.'));
  const displayTitle = (chat.title?.trim() || binding.channelTitle || chat.username?.trim() || 'کانال').slice(0, 190);

  await db.transaction(async (tx) => {
    await tx.select({ id: users.id }).from(users).where(eq(users.id, binding.tenantId)).limit(1).for('update');
    const [existing] = await tx
      .select({ id: channels.id })
      .from(channels)
      .where(and(eq(channels.tenantId, binding.tenantId), eq(channels.platform, binding.platform), eq(channels.channelRef, channelRef)))
      .limit(1);
    if (!existing) await assertWithinLimit(binding.tenantId, 'channels');

    await tx
      .insert(channelRegistry)
      .values({ platform: binding.platform, channelRef, tenantId: binding.tenantId, claimedAt: now })
      .onDuplicateKeyUpdate({
        set: {
          tenantId: sql`IF(${channelRegistry.tenantId} IS NULL OR ${channelRegistry.tenantId} = ${binding.tenantId}, ${binding.tenantId}, ${channelRegistry.tenantId})`,
          claimedAt: sql`IF(${channelRegistry.tenantId} IS NULL OR ${channelRegistry.tenantId} = ${binding.tenantId}, ${now}, ${channelRegistry.claimedAt})`,
          releasedAt: sql`IF(${channelRegistry.tenantId} IS NULL OR ${channelRegistry.tenantId} = ${binding.tenantId}, NULL, ${channelRegistry.releasedAt})`,
        },
      });
    const [claim] = await tx
      .select()
      .from(channelRegistry)
      .where(and(eq(channelRegistry.platform, binding.platform), eq(channelRegistry.channelRef, channelRef)))
      .limit(1);
    if (claim && claim.tenantId && claim.tenantId !== binding.tenantId) {
      throw new AppError(ERR.CONFLICT('این کانال قبلاً توسط کاربر دیگری ثبت شده است.'));
    }

    const health = {
      ok: true,
      verifiedVia: 'official_bot_binding',
      botUsername,
      destinationId: chat.id,
      destinationType: chat.type,
      destinationTitle: chat.title,
      destinationUsername: chat.username,
    };
    if (existing) {
      await tx
        .update(channels)
        .set({ title: displayTitle, botId: null, useOfficialBot: 1, status: 'ACTIVE', type: 'channel', mode: 'bot_admin', healthJson: health, lastVerifiedAt: now, updatedAt: now })
        .where(eq(channels.id, existing.id));
    } else {
      await tx.insert(channels).values({
        id: newId(),
        tenantId: binding.tenantId,
        platform: binding.platform,
        channelRef,
        title: displayTitle,
        type: 'channel',
        mode: 'bot_admin',
        botId: null,
        useOfficialBot: 1,
        status: 'ACTIVE',
        healthJson: health,
        lastVerifiedAt: now,
      });
    }
  });

  const [row] = await db
    .select()
    .from(channels)
    .where(and(eq(channels.tenantId, binding.tenantId), eq(channels.platform, binding.platform), eq(channels.channelRef, channelRef)))
    .limit(1);
  if (!row) throw new AppError(ERR.INTERNAL());
  await emitEvent({ name: 'channel.created', tenantId: binding.tenantId, subjectType: 'channel', subjectId: row.id, props: { platform: binding.platform, officialBot: true } });
  await emitEvent({ name: 'channel.connected', tenantId: binding.tenantId, subjectType: 'channel', subjectId: row.id, props: { platform: binding.platform, officialBot: true } });
  await audit({
    action: 'channel.connect',
    actorId: binding.tenantId,
    subjectType: 'channel',
    subjectId: row.id,
    meta: { platform: binding.platform, officialBot: true, bindingId: binding.id },
  });
}

async function handleChannelPost(platform: OfficialBotPlatform, post: NonNullable<ReturnType<typeof extractChannelPost>>): Promise<boolean> {
  const code = extractCode(post.text);
  if (!code) return false;
  const db = getDb();
  const [row] = await db.select().from(officialBotBindings).where(eq(officialBotBindings.connectCode, code)).limit(1);
  if (!row || row.platform !== platform || row.mode !== 'BIND') return true;
  const binding = await markExpiredIfDue(row);
  if (binding.status !== 'AWAITING_CHANNEL') return true;

  const lockKey = `postyar:official-binding-lock:${binding.id}`;
  const redis = getRedis();
  const lockValue = `${process.pid}:${Date.now()}`;
  if (await redis.set(lockKey, lockValue, 'EX', LOCK_TTL_SECONDS, 'NX') !== 'OK') return true;
  try {
    try {
      const token = await officialToken(platform);
      if (!token) throw new AppError(ERR.PROVIDER_UNAUTHORIZED());
      const username = await officialUsername(platform);
      const chat = await getProvider(platform).getChat(token, post.chatId);
      await bindOfficialChannel(binding, { ...chat, type: chat.type ?? post.type }, username);
      await db
        .update(officialBotBindings)
        .set({
          status: 'COMPLETED',
          consumedAt: new Date(),
          channelRef: chat.id,
          channelTitle: chat.title ?? post.title,
          boundChannelId: null,
          lastError: null,
        })
        .where(and(eq(officialBotBindings.id, binding.id), eq(officialBotBindings.status, 'AWAITING_CHANNEL')));
      const [fresh] = await db.select().from(channels)
        .where(and(eq(channels.tenantId, binding.tenantId), eq(channels.platform, platform), eq(channels.channelRef, chat.id)))
        .limit(1);
      if (fresh) {
        await db
          .update(officialBotBindings)
          .set({ boundChannelId: fresh.id })
          .where(eq(officialBotBindings.id, binding.id));
      }
      await audit({
        action: 'official_binding.completed',
        actorId: binding.tenantId,
        subjectType: 'official_bot_binding',
        subjectId: binding.id,
        meta: { platform, channelRef: chat.id },
      });
    } catch (err) {
      const messageText = err instanceof AppError ? err.message : 'اتصال کانال انجام نشد. دسترسی ربات رسمی را بررسی کنید.';
      await db
        .update(officialBotBindings)
        .set({ lastError: messageText.slice(0, 500) })
        .where(eq(officialBotBindings.id, binding.id));
      log.warn({ platform, errorName: (err as Error)?.name ?? 'Error' }, 'official_binding_failed');
    }
    return true;
  } finally {
    await redis
      .eval("if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end", 1, lockKey, lockValue)
      .catch(() => undefined);
  }
}

/**
 * Ingest one official-bot webhook update. Returns true when the update was
 * recognized (the webhook then acks without further processing). Never throws
 * for unknown/unauthorized shapes — the provider must always get a 2xx unless
 * a durable failure needs a retry.
 */
export async function handleOfficialBotUpdate(
  platform: Platform,
  body: unknown,
  suppliedSecret: { query?: unknown; header?: unknown }
): Promise<boolean> {
  assertSupportedPlatform(platform);
  const expected = await resolveOfficialWebhookSecret();
  if (!expected || !(await officialToken(platform))) return true; // feature disabled: ack silently
  const querySecret = typeof suppliedSecret.query === 'string' ? suppliedSecret.query : '';
  const headerSecret = typeof suppliedSecret.header === 'string' ? suppliedSecret.header : '';
  const supplied = headerSecret || querySecret;
  if (!supplied) return true;
  const suppliedHash = await sha256Hex(supplied);
  const expectedHash = await sha256Hex(expected);
  if (!timingSafeEqualStr(suppliedHash, expectedHash)) return true;

  const updateId = (body as { update_id?: unknown })?.update_id;
  const redis = getRedis();
  if (updateId !== undefined && updateId !== null) {
    const dedupeKey = `postyar:official-ev:${platform}:${String(updateId).slice(0, 64)}`;
    const created = await redis.set(dedupeKey, '1', 'EX', EVENT_DEDUPE_TTL_SECONDS, 'NX');
    if (created !== 'OK') return true; // provider redelivery
  }

  if (platform === 'rubika') {
    // رویدادهای روبیکا شکل مخصوص خود را دارند؛ نرمال‌سازی می‌شوند تا همان
    // ماشین حالت BIND/DISCOVERY ربات رسمی برای روبیکا اجرا شود.
    const rubikaUpdate = extractRubikaUpdate(body);
    if (!rubikaUpdate) return false;
    const isChannel = rubikaUpdate.type !== null && /channel/i.test(rubikaUpdate.type);
    if (isChannel) {
      return handleChannelPost(platform, { chatId: rubikaUpdate.chatId, title: null, username: null, type: rubikaUpdate.type, text: rubikaUpdate.text });
    }
    return handlePrivateMessage(platform, {
      chatId: rubikaUpdate.chatId,
      userId: rubikaUpdate.chatId, // در روبیکا شناسهٔ گفتگوی خصوصی همان شناسهٔ کاربر است
      text: rubikaUpdate.text,
      forwardFromChat: rubikaUpdate.forwardFromChat,
    });
  }
  const privateMessage = extractPrivateMessage(body);
  if (privateMessage) return handlePrivateMessage(platform, privateMessage);
  const channelPost = extractChannelPost(body);
  if (channelPost) return handleChannelPost(platform, channelPost);
  return false;
}


// ==== ITEM2: official-bot webhook registration (admin-triggered) ====
type OfficialWebhookPlatform = 'telegram' | 'bale' | 'rubika';

const OFFICIAL_WEBHOOK_API_BASE: Record<OfficialWebhookPlatform, string> = {
  telegram: 'https://api.telegram.org',
  bale: 'https://tapi.bale.ai',
  rubika: 'https://botapi.rubika.ir/v3',
};

export async function registerOfficialBotWebhook(
  platform: OfficialWebhookPlatform
): Promise<{ platform: OfficialWebhookPlatform; ok: boolean; detail: string }> {
  const creds = await resolveOfficialBotCredentials(platform);
  if (!creds || !creds.token) throw new Error('ابتدا توکن ربات را در همین صفحه ذخیره کنید');
  const secret = await resolveOfficialWebhookSecret();
  if (!secret) throw new Error('ابتدا کلید وب‌هوک را ذخیره کنید');
  const envObj = (await Promise.resolve(loadEnv() as unknown)) as Record<string, unknown>;
  const baseRaw = envObj['APP_URL'];
  const base = (String(baseRaw ?? '').trim() || 'https://postyarhub.ir').replace(/\/+$/, '');
  if (!base) throw new Error('آدرس عمومی سایت تنظیم نشده است');
  const webhookUrl = base + '/api/v1/webhooks/official-bots/' + platform;
  if (platform === 'rubika') {
    // روبیکا از setWebhook تلگرامی استفاده نمی‌کند؛ ثبت با updateBotEndpoints
    const rubikaApi = 'https://botapi.rubika.ir/v3/' + encodeURIComponent(creds.token) + '/updateBotEndpoints';
    const rubikaRes = await fetch(rubikaApi, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url: webhookUrl, type: 'ReceiveUpdate' }),
    });
    const rubikaRaw = await rubikaRes.text();
    let rubikaPayload: { status?: string; message?: string } | null = null;
    try { rubikaPayload = JSON.parse(rubikaRaw) as { status?: string; message?: string }; } catch { rubikaPayload = null; }
    const rubikaStatus = rubikaPayload && rubikaPayload.status ? String(rubikaPayload.status).toUpperCase() : null;
    if (!rubikaRes.ok || (rubikaStatus !== null && rubikaStatus !== 'OK')) {
      const detail = rubikaStatus ? 'status ' + rubikaStatus : 'HTTP ' + String(rubikaRes.status);
      if (rubikaPayload && rubikaPayload.message) throw new Error('ثبت وب‌هوک ناموفق بود: ' + String(rubikaPayload.message).slice(0, 200));
      throw new Error('ثبت وب‌هوک ناموفق بود: ' + detail);
    }
    return { platform, ok: true, detail: 'وب‌هوک روبیکا با updateBotEndpoints ثبت شد: ' + webhookUrl };
  }  const api = OFFICIAL_WEBHOOK_API_BASE[platform] + '/bot' + creds.token + '/setWebhook';
  const res = await fetch(api, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      url: webhookUrl,
      secret_token: secret,
      allowed_updates: ['message', 'channel_post'],
      drop_pending_updates: true,
    }),
  });
  const payload = (await res.json().catch(() => null)) as { ok?: boolean; description?: string } | null;
  const ok = res.status === 200 && payload?.ok === true;
  if (!ok) {
    const detail = payload?.description ? String(payload.description) : 'HTTP ' + String(res.status);
    throw new Error('ثبت وب‌هوک ناموفق بود: ' + detail);
  }
  return { platform, ok: true, detail: 'وب‌هوک ثبت شد: ' + webhookUrl };
}
