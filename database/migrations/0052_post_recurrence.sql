-- ============================================================================
-- PostYar migration 0052 — recurring posts (roadmap 12-6 / P1-2)
-- ----------------------------------------------------------------------------
-- Weekly recurring publishing with an explicit occurrence count. The current
-- scheduler remains the only clock: when a SCHEDULED instance flips to QUEUED
-- the next instance is materialized inside the SAME transaction, so a crash or
-- restart can never duplicate or lose the series. Each instance is an
-- independent post with its own per-target state (existing pipeline, no
-- parallel publishing path).
--   recurrence_json      { "intervalDays": 7, "total": N }  (series contract)
--   recurrence_source_id id of the series root (root row: its own id)
--   recurrence_index     0-based occurrence number (root = 0)
-- Unique key (recurrence_source_id, recurrence_index) makes materialization
-- idempotent; NULL source rows are unaffected (MySQL/MariaDB allow multiple
-- NULLs in a unique index).
-- ============================================================================
SET NAMES utf8mb4;

ALTER TABLE posts
  ADD COLUMN IF NOT EXISTS recurrence_json JSON NULL AFTER scheduled_at,
  ADD COLUMN IF NOT EXISTS recurrence_source_id CHAR(26) NULL AFTER recurrence_json,
  ADD COLUMN IF NOT EXISTS recurrence_index INT NULL AFTER recurrence_source_id;

ALTER TABLE posts
  ADD UNIQUE KEY IF NOT EXISTS uq_posts_recurrence_instance (recurrence_source_id, recurrence_index);
