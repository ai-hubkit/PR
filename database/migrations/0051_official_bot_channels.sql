-- ============================================================================
-- PostYar migration 0051 — official PostYar bot connection path (roadmap 12-1
-- and 12-4 / P0-1 + P0-4, telegram & bale)
-- ----------------------------------------------------------------------------
-- Adds the binding table for the shared official bot plus the channel flag
-- that lets the existing delivery worker resolve the official bot token
-- server-side. Additive only: no applied migration is renamed or removed,
-- no existing column is dropped or renumbered, no parallel publishing path.
--
-- Safety model (tenant scoping):
--   * A binding row belongs to exactly one tenant_id; the connect code is the
--     single-use capability that links messenger events back to that tenant.
--   * A private-chat handshake (code sent to the official bot) records the
--     messenger user/chat; channel binding additionally requires the code to
--     appear inside a channel_post (official bot is admin there) and the
--     provider getChat proof, mirroring the rubika discovery pattern.
--   * channel_registry keeps the global (platform, channel_ref) claim so a
--     channel can never be bound to two tenants.
-- ============================================================================
SET NAMES utf8mb4;

ALTER TABLE channels
  ADD COLUMN IF NOT EXISTS use_official_bot TINYINT NOT NULL DEFAULT 0 AFTER bot_id;

CREATE TABLE IF NOT EXISTS official_bot_bindings (
  id CHAR(26) NOT NULL PRIMARY KEY,
  platform ENUM('telegram','bale') NOT NULL,
  tenant_id CHAR(26) NOT NULL,
  connect_code VARCHAR(32) NOT NULL,
  status ENUM('PENDING','AWAITING_CHANNEL','COMPLETED','EXPIRED','CANCELLED') NOT NULL DEFAULT 'PENDING',
  mode ENUM('BIND','DISCOVERY') NOT NULL DEFAULT 'BIND',
  bound_channel_id CHAR(26) NULL,
  channel_ref VARCHAR(190) NULL,
  channel_title VARCHAR(190) NULL,
  platform_chat_id VARCHAR(190) NULL,
  platform_user_id VARCHAR(190) NULL,
  last_error VARCHAR(500) NULL,
  expires_at DATETIME NOT NULL,
  consumed_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_official_binding_code (connect_code),
  KEY idx_official_binding_tenant (tenant_id, status),
  KEY idx_official_binding_chat (platform, platform_chat_id, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
