import { count, desc, inArray, sql } from 'drizzle-orm';
import { getDb } from '../../db/client.js';
import { notifications } from '../../db/schema.js';

/**
 * Broadcast history (P4) — one aggregated row per distinct admin-sent
 * notification, for the «اعلان‌های ارسالی» popup in اطلاع‌رسانی.
 *
 * Source: the existing `notifications` table — no schema change. Every admin
 * send writes in-app rows via notifyTenant():
 *   - BROADCAST         → پیام همگانی from اطلاع‌رسانی (subject_id NULL)
 *   - ONBOARDING_ADMIN  → admin-authored onboarding notification (P3)
 * Grouping by (kind, title_fa, body_fa) equals "one send": a re-send with the
 * exact same text merges into the same row with an updated recipient total,
 * which is the right presentation for a history list.
 */

export interface BroadcastHistoryItem {
  kind: 'BROADCAST' | 'ONBOARDING_ADMIN';
  titleFa: string;
  bodyFa: string;
  /** distinct recipients that have this notification (rows in the group) */
  recipients: number;
  /** recipients who have not read it yet (read_at IS NULL) */
  unread: number;
  firstSentAt: string | null;
  lastSentAt: string | null;
}

export interface BroadcastHistory {
  items: BroadcastHistoryItem[];
}

export async function getBroadcastHistory(limit = 50): Promise<BroadcastHistory> {
  const db = getDb();
  const rows = await db
    .select({
      kind: notifications.kind,
      titleFa: notifications.titleFa,
      bodyFa: notifications.bodyFa,
      recipients: count(),
      unread: sql<number>`SUM(${notifications.readAt} IS NULL)`.mapWith(Number),
      firstSentAt: sql<string | null>`MIN(${notifications.createdAt})`,
      lastSentAt: sql<string | null>`MAX(${notifications.createdAt})`,
    })
    .from(notifications)
    .where(inArray(notifications.kind, ['BROADCAST', 'ONBOARDING_ADMIN']))
    .groupBy(notifications.kind, notifications.titleFa, notifications.bodyFa)
    .orderBy(desc(sql`MAX(${notifications.createdAt})`))
    .limit(limit);
  return {
    items: rows.map((r) => ({
      kind: r.kind === 'ONBOARDING_ADMIN' ? 'ONBOARDING_ADMIN' : 'BROADCAST',
      titleFa: r.titleFa,
      bodyFa: r.bodyFa,
      recipients: Number(r.recipients),
      unread: Number(r.unread ?? 0),
      firstSentAt: r.firstSentAt,
      lastSentAt: r.lastSentAt,
    })),
  };
}
