import { eq } from 'drizzle-orm';
import { getDb } from '../../db/client.js';
import { tenantBrandProfile } from '../../db/schema.js';
import { audit } from '../../core/audit.js';

/**
 * P1-4 (roadmap 12-8) — tenant "brand memory".
 *
 * A tenant-owned profile (business summary, audience, tone, content rules)
 * injected into the four AI content tasks. Security invariants:
 *   - the profile belongs to exactly one tenant; reads are primary-key scoped
 *     so another tenant's data can never reach a prompt;
 *   - every field is trimmed, control-character-stripped and length-capped
 *     before storage and again before prompt injection;
 *   - an empty profile injects nothing — the legacy AI behavior is untouched.
 */

export interface BrandProfileInput {
  businessSummary?: string | null;
  audience?: string | null;
  toneNotes?: string | null;
  contentNotes?: string | null;
}

export interface BrandProfileDto {
  businessSummary: string | null;
  audience: string | null;
  toneNotes: string | null;
  contentNotes: string | null;
  updatedAt: string | null;
}

const LIMITS: Record<keyof Omit<BrandProfileInput, never>, number> = {
  businessSummary: 600,
  audience: 300,
  toneNotes: 300,
  contentNotes: 500,
};

/** Strip control chars (incl. RTL overrides) and cap length. Exported for tests. */
export function sanitizeBrandField(value: string | null | undefined, max: number): string | null {
  if (typeof value !== 'string') return null;
  const cleaned = value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
  return cleaned.length ? cleaned : null;
}

function sanitizeInput(input: BrandProfileInput): BrandProfileInput {
  return {
    businessSummary: sanitizeBrandField(input.businessSummary, LIMITS.businessSummary),
    audience: sanitizeBrandField(input.audience, LIMITS.audience),
    toneNotes: sanitizeBrandField(input.toneNotes, LIMITS.toneNotes),
    contentNotes: sanitizeBrandField(input.contentNotes, LIMITS.contentNotes),
  };
}

type ProfileRow = typeof tenantBrandProfile.$inferSelect;

function toDto(row: ProfileRow): BrandProfileDto {
  return {
    businessSummary: row.businessSummary,
    audience: row.audience,
    toneNotes: row.toneNotes,
    contentNotes: row.contentNotes,
    updatedAt: row.updatedAt ? row.updatedAt.toISOString() : null,
  };
}

export async function getBrandProfile(tenantId: string): Promise<BrandProfileDto> {
  const [row] = await getDb()
    .select()
    .from(tenantBrandProfile)
    .where(eq(tenantBrandProfile.tenantId, tenantId))
    .limit(1);
  if (!row) {
    return { businessSummary: null, audience: null, toneNotes: null, contentNotes: null, updatedAt: null };
  }
  return toDto(row);
}

export async function upsertBrandProfile(tenantId: string, input: BrandProfileInput): Promise<BrandProfileDto> {
  const clean = sanitizeInput(input);
  const db = getDb();
  const hasAnyValue = Object.values(clean).some((value) => value !== null);
  if (!hasAnyValue) {
    // Saving an all-empty profile clears the stored row (explicit delete).
    await db.delete(tenantBrandProfile).where(eq(tenantBrandProfile.tenantId, tenantId));
    await audit({ action: 'ai.brand_profile.cleared', actorId: tenantId, subjectType: 'brand_profile', subjectId: tenantId });
    return { businessSummary: null, audience: null, toneNotes: null, contentNotes: null, updatedAt: null };
  }
  await db
    .insert(tenantBrandProfile)
    .values({ tenantId, ...clean })
    .onDuplicateKeyUpdate({
      set: {
        businessSummary: clean.businessSummary,
        audience: clean.audience,
        toneNotes: clean.toneNotes,
        contentNotes: clean.contentNotes,
      },
    });
  await audit({ action: 'ai.brand_profile.updated', actorId: tenantId, subjectType: 'brand_profile', subjectId: tenantId });
  return getBrandProfile(tenantId);
}

/**
 * Compact Persian context block for prompt injection; empty fields are
 * omitted. Returns '' when nothing is configured so prompts stay byte-identical
 * to the pre-feature behavior.
 */
export async function buildBrandContext(tenantId: string): Promise<string> {
  const profile = await getBrandProfile(tenantId);
  const lines: string[] = [];
  if (profile.businessSummary) lines.push(`معرفی کسب‌وکار: ${profile.businessSummary}`);
  if (profile.audience) lines.push(`مخاطب هدف: ${profile.audience}`);
  if (profile.toneNotes) lines.push(`لحن پایه: ${profile.toneNotes}`);
  if (profile.contentNotes) lines.push(`قواعد واژگان/محتوا: ${profile.contentNotes}`);
  if (!lines.length) return '';
  return `زمینهٔ برند کاربر (به‌صورت پایدار ثبت شده و باید رعایت شود):\n${lines.map((line) => `- ${line}`).join('\n')}`;
}
