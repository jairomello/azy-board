ALTER TABLE users
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS last_login_at text,
  ADD COLUMN IF NOT EXISTS sessions_invalidated_at text;

CREATE TABLE IF NOT EXISTS project_presence (
  tenant_id text NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  project_id text NOT NULL,
  user_id text NOT NULL,
  last_seen_at text NOT NULL DEFAULT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  PRIMARY KEY (tenant_id, project_id, user_id),
  CONSTRAINT project_presence_project_fk FOREIGN KEY (tenant_id, project_id) REFERENCES projects(tenant_id, id) ON DELETE CASCADE,
  CONSTRAINT project_presence_user_fk FOREIGN KEY (tenant_id, user_id) REFERENCES users(tenant_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS project_presence_tenant_project_last_seen_idx
  ON project_presence (tenant_id, project_id, last_seen_at);
