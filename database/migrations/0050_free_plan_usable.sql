-- ============================================================================
-- PostYar migration 0050 — free plan usable (roadmap 12-2 / P0-2)
-- ----------------------------------------------------------------------------
-- The free plan was seeded with max_bots=0 while every channel-connection path
-- requires one ACTIVE tenant bot (resolveSingleActiveBot), so a free user could
-- never connect a channel nor reach the first successful publish.
-- One personal bot is now allowed on the free plan. Connecting a channel via
-- the official PostYar bot (migration 0051) does NOT consume this quota.
-- Additive, idempotent, no DROP / TRUNCATE; all other free-plan limits
-- (2 channels, 10 posts, 3 schedules, 0 AI, 50 MB) stay unchanged.
-- ============================================================================
SET NAMES utf8mb4;

UPDATE plans
SET limits_json = JSON_SET(limits_json, '$.max_bots', 1)
WHERE code = 'free'
  AND JSON_VALID(limits_json)
  AND JSON_UNQUOTE(JSON_EXTRACT(limits_json, '$.max_bots')) = '0';
