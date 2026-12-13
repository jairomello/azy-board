-- 0037: módulo de notificações (change notifications-module).
-- Equivalente PostgreSQL de 0062_tired_proteus.sql. Idempotente.
-- O módulo é opcional por tenant; as tabelas existem mesmo com o flag desligado.

ALTER TABLE users ADD COLUMN IF NOT EXISTS timezone text;

CREATE TABLE IF NOT EXISTS notification_events (
  id text PRIMARY KEY,
  tenant_id text NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  project_id text,
  event_key text NOT NULL,
  actor_id text,
  actor_kind text NOT NULL DEFAULT 'SYSTEM',
  item_id text,
  item_title_snapshot text,
  payload_json text NOT NULL DEFAULT '{}',
  occurred_at text NOT NULL,
  idempotency_key text NOT NULL,
  status text NOT NULL DEFAULT 'PENDING',
  attempts integer NOT NULL DEFAULT 0,
  last_error text,
  expanded_at text,
  created_at text NOT NULL DEFAULT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  CONSTRAINT notification_events_actor_check CHECK (actor_kind IN ('USER','AGENT','SYSTEM','API_KEY')),
  CONSTRAINT notification_events_status_check CHECK (status IN ('PENDING','EXPANDED','FAILED')),
  CONSTRAINT notification_events_attempts_check CHECK (attempts >= 0),
  CONSTRAINT notification_events_project_fk FOREIGN KEY (tenant_id, project_id) REFERENCES projects(tenant_id, id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS notification_events_tenant_idempotency_unique ON notification_events (tenant_id, idempotency_key);
CREATE INDEX IF NOT EXISTS notification_events_queue_scan_idx ON notification_events (status, occurred_at);
CREATE INDEX IF NOT EXISTS notification_events_tenant_project_date_idx ON notification_events (tenant_id, project_id, occurred_at);
CREATE INDEX IF NOT EXISTS notification_events_tenant_item_idx ON notification_events (tenant_id, item_id);

CREATE TABLE IF NOT EXISTS notifications (
  id text PRIMARY KEY,
  tenant_id text NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  event_id text NOT NULL,
  event_key text NOT NULL,
  project_id text,
  item_id text,
  title text NOT NULL,
  body text NOT NULL,
  payload_json text NOT NULL DEFAULT '{}',
  reason_code text,
  link_url text,
  dedupe_key text NOT NULL,
  read_at text,
  expires_at text NOT NULL,
  created_at text NOT NULL DEFAULT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  CONSTRAINT notifications_user_fk FOREIGN KEY (tenant_id, user_id) REFERENCES users(tenant_id, id) ON DELETE CASCADE,
  CONSTRAINT notifications_project_fk FOREIGN KEY (tenant_id, project_id) REFERENCES projects(tenant_id, id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS notifications_tenant_user_dedupe_unique ON notifications (tenant_id, user_id, dedupe_key);
CREATE INDEX IF NOT EXISTS notifications_tenant_user_created_idx ON notifications (tenant_id, user_id, created_at);
CREATE INDEX IF NOT EXISTS notifications_tenant_user_read_idx ON notifications (tenant_id, user_id, read_at);
CREATE INDEX IF NOT EXISTS notifications_tenant_project_created_idx ON notifications (tenant_id, project_id, created_at);

CREATE TABLE IF NOT EXISTS notification_deliveries (
  id text PRIMARY KEY,
  tenant_id text NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  notification_id text NOT NULL,
  user_id text NOT NULL,
  channel text NOT NULL DEFAULT 'EMAIL',
  status text NOT NULL DEFAULT 'PENDING',
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at text NOT NULL,
  lease_owner text,
  lease_expires_at text,
  last_error_code text,
  last_error_at text,
  sent_at text,
  created_at text NOT NULL DEFAULT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  updated_at text NOT NULL DEFAULT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  CONSTRAINT notification_deliveries_channel_check CHECK (channel = 'EMAIL'),
  CONSTRAINT notification_deliveries_status_check CHECK (status IN ('PENDING','SENDING','SENT','FAILED','DEAD_LETTER','SUPPRESSED','PAUSED')),
  CONSTRAINT notification_deliveries_attempts_check CHECK (attempts >= 0)
);
CREATE UNIQUE INDEX IF NOT EXISTS notification_deliveries_notification_channel_unique ON notification_deliveries (notification_id, channel);
CREATE INDEX IF NOT EXISTS notification_deliveries_queue_scan_idx ON notification_deliveries (status, next_attempt_at);
CREATE INDEX IF NOT EXISTS notification_deliveries_lease_idx ON notification_deliveries (status, lease_expires_at);
CREATE INDEX IF NOT EXISTS notification_deliveries_tenant_user_idx ON notification_deliveries (tenant_id, user_id, created_at);

CREATE TABLE IF NOT EXISTS notification_digest_runs (
  id text PRIMARY KEY,
  tenant_id text NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  local_date text NOT NULL,
  status text NOT NULL DEFAULT 'PENDING',
  attempts integer NOT NULL DEFAULT 0,
  item_count integer NOT NULL DEFAULT 0,
  next_attempt_at text NOT NULL,
  lease_owner text,
  lease_expires_at text,
  last_error text,
  sent_at text,
  created_at text NOT NULL DEFAULT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  updated_at text NOT NULL DEFAULT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  CONSTRAINT notification_digest_runs_status_check CHECK (status IN ('PENDING','SENDING','SENT','EMPTY','FAILED')),
  CONSTRAINT notification_digest_runs_attempts_check CHECK (attempts >= 0)
);
CREATE UNIQUE INDEX IF NOT EXISTS notification_digest_runs_tenant_user_date_unique ON notification_digest_runs (tenant_id, user_id, local_date);
CREATE INDEX IF NOT EXISTS notification_digest_runs_queue_scan_idx ON notification_digest_runs (status, next_attempt_at);

CREATE TABLE IF NOT EXISTS item_watchers (
  id text PRIMARY KEY,
  tenant_id text NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  project_id text NOT NULL,
  item_id text NOT NULL,
  user_id text NOT NULL,
  created_at text NOT NULL DEFAULT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  CONSTRAINT item_watchers_user_fk FOREIGN KEY (tenant_id, user_id) REFERENCES users(tenant_id, id) ON DELETE CASCADE,
  CONSTRAINT item_watchers_project_fk FOREIGN KEY (tenant_id, project_id) REFERENCES projects(tenant_id, id) ON DELETE CASCADE,
  CONSTRAINT item_watchers_item_fk FOREIGN KEY (tenant_id, item_id) REFERENCES items(tenant_id, id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS item_watchers_tenant_item_user_unique ON item_watchers (tenant_id, item_id, user_id);
CREATE INDEX IF NOT EXISTS item_watchers_tenant_user_idx ON item_watchers (tenant_id, user_id);

CREATE TABLE IF NOT EXISTS user_notification_preferences (
  id text PRIMARY KEY,
  tenant_id text NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  event_key text NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  email_enabled boolean NOT NULL DEFAULT true,
  email_timing text NOT NULL DEFAULT 'IMMEDIATE',
  updated_at text NOT NULL DEFAULT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  CONSTRAINT user_notification_preferences_user_fk FOREIGN KEY (tenant_id, user_id) REFERENCES users(tenant_id, id) ON DELETE CASCADE,
  CONSTRAINT user_notification_preferences_timing_check CHECK (email_timing IN ('IMMEDIATE','DIGEST','BOTH'))
);
CREATE UNIQUE INDEX IF NOT EXISTS user_notification_preferences_tenant_user_event_unique ON user_notification_preferences (tenant_id, user_id, event_key);

CREATE TABLE IF NOT EXISTS notification_catalog_settings (
  tenant_id text NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  event_key text NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  mandatory boolean NOT NULL DEFAULT false,
  default_enabled boolean NOT NULL DEFAULT true,
  default_email_enabled boolean NOT NULL DEFAULT true,
  default_email_timing text NOT NULL DEFAULT 'IMMEDIATE',
  updated_at text NOT NULL DEFAULT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  PRIMARY KEY (tenant_id, event_key),
  CONSTRAINT notification_catalog_settings_timing_check CHECK (default_email_timing IN ('IMMEDIATE','DIGEST','BOTH'))
);

CREATE TABLE IF NOT EXISTS tenant_notification_settings (
  tenant_id text PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  queue_interval_minutes integer NOT NULL DEFAULT 5,
  max_attempts integer NOT NULL DEFAULT 5,
  batch_size integer NOT NULL DEFAULT 50,
  business_days text NOT NULL DEFAULT '1,2,3,4,5',
  business_start_minutes integer NOT NULL DEFAULT 480,
  business_end_minutes integer NOT NULL DEFAULT 1080,
  digest_time_minutes integer NOT NULL DEFAULT 1080,
  retention_days integer NOT NULL DEFAULT 90,
  purge_interval_hours integer NOT NULL DEFAULT 24,
  timezone text NOT NULL DEFAULT 'America/Sao_Paulo',
  digest_item_limit integer NOT NULL DEFAULT 50,
  last_purge_at text,
  last_purge_removed integer NOT NULL DEFAULT 0,
  updated_at text NOT NULL DEFAULT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  CONSTRAINT tenant_notification_settings_queue_interval_check CHECK (queue_interval_minutes BETWEEN 1 AND 1440),
  CONSTRAINT tenant_notification_settings_attempts_check CHECK (max_attempts BETWEEN 1 AND 20),
  CONSTRAINT tenant_notification_settings_batch_check CHECK (batch_size BETWEEN 1 AND 500),
  CONSTRAINT tenant_notification_settings_business_check CHECK (business_start_minutes BETWEEN 0 AND 1439 AND business_end_minutes BETWEEN 1 AND 1440),
  CONSTRAINT tenant_notification_settings_digest_time_check CHECK (digest_time_minutes BETWEEN 0 AND 1439),
  CONSTRAINT tenant_notification_settings_retention_check CHECK (retention_days BETWEEN 1 AND 3650),
  CONSTRAINT tenant_notification_settings_purge_check CHECK (purge_interval_hours BETWEEN 1 AND 168),
  CONSTRAINT tenant_notification_settings_digest_limit_check CHECK (digest_item_limit BETWEEN 10 AND 200)
);

CREATE TABLE IF NOT EXISTS tenant_email_settings (
  tenant_id text PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  provider text,
  enabled boolean NOT NULL DEFAULT false,
  from_address text,
  from_name text,
  reply_to text,
  smtp_host text,
  smtp_port integer,
  smtp_secure boolean NOT NULL DEFAULT true,
  smtp_user text,
  graph_tenant_id text,
  graph_client_id text,
  graph_sender text,
  secret_ciphertext text,
  secret_version integer,
  validation_status text NOT NULL DEFAULT 'UNVALIDATED',
  validated_at text,
  last_tested_at text,
  paused_at text,
  pause_reason text,
  updated_at text NOT NULL DEFAULT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  CONSTRAINT tenant_email_settings_provider_check CHECK (provider IS NULL OR provider IN ('SMTP','MICROSOFT_GRAPH')),
  CONSTRAINT tenant_email_settings_status_check CHECK (validation_status IN ('UNVALIDATED','VALID','INVALID'))
);

CREATE TABLE IF NOT EXISTS user_invitations (
  id text PRIMARY KEY,
  tenant_id text NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  email text NOT NULL,
  token_hash text NOT NULL,
  status text NOT NULL DEFAULT 'PENDING',
  expires_at text NOT NULL,
  sent_at text,
  accepted_at text,
  revoked_at text,
  email_attempts integer NOT NULL DEFAULT 0,
  email_next_attempt_at text,
  email_lease_owner text,
  email_lease_expires_at text,
  last_error text,
  created_by text,
  created_at text NOT NULL DEFAULT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  updated_at text NOT NULL DEFAULT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  CONSTRAINT user_invitations_user_fk FOREIGN KEY (tenant_id, user_id) REFERENCES users(tenant_id, id) ON DELETE CASCADE,
  CONSTRAINT user_invitations_status_check CHECK (status IN ('PENDING','SENT','FAILED','ACCEPTED','EXPIRED','REVOKED')),
  CONSTRAINT user_invitations_attempts_check CHECK (email_attempts >= 0)
);
CREATE UNIQUE INDEX IF NOT EXISTS user_invitations_token_hash_unique ON user_invitations (token_hash);
CREATE UNIQUE INDEX IF NOT EXISTS user_invitations_pending_user_unique ON user_invitations (tenant_id, user_id) WHERE status IN ('PENDING','SENT','FAILED');
CREATE INDEX IF NOT EXISTS user_invitations_email_queue_idx ON user_invitations (status, email_next_attempt_at);
CREATE INDEX IF NOT EXISTS user_invitations_tenant_email_idx ON user_invitations (tenant_id, email);

CREATE TABLE IF NOT EXISTS notification_incidents (
  id text PRIMARY KEY,
  tenant_id text NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  kind text NOT NULL,
  status text NOT NULL DEFAULT 'OPEN',
  consecutive_failures integer NOT NULL DEFAULT 0,
  cause_code text,
  opened_at text NOT NULL,
  resolved_at text,
  last_alert_at text,
  alert_count integer NOT NULL DEFAULT 0,
  created_at text NOT NULL DEFAULT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  updated_at text NOT NULL DEFAULT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  CONSTRAINT notification_incidents_kind_check CHECK (kind IN ('DELIVERY_FAILURE','PROVIDER_PAUSED')),
  CONSTRAINT notification_incidents_status_check CHECK (status IN ('OPEN','RESOLVED')),
  CONSTRAINT notification_incidents_failures_check CHECK (consecutive_failures >= 0)
);
CREATE UNIQUE INDEX IF NOT EXISTS notification_incidents_open_unique ON notification_incidents (tenant_id, kind) WHERE status = 'OPEN';
CREATE INDEX IF NOT EXISTS notification_incidents_tenant_status_idx ON notification_incidents (tenant_id, status, opened_at);
