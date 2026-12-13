CREATE TABLE IF NOT EXISTS user_notification_project_exclusions (
  tenant_id text NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  project_id text NOT NULL,
  created_at text NOT NULL DEFAULT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  PRIMARY KEY (tenant_id, user_id, project_id),
  CONSTRAINT user_notification_project_exclusions_user_fk
    FOREIGN KEY (tenant_id, user_id) REFERENCES users(tenant_id, id) ON DELETE CASCADE,
  CONSTRAINT user_notification_project_exclusions_project_fk
    FOREIGN KEY (tenant_id, project_id) REFERENCES projects(tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS user_notification_project_exclusions_user_idx
  ON user_notification_project_exclusions (tenant_id, user_id);
