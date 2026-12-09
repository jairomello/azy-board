-- 0036: preferências do Board por usuário e projeto (change concluidas-recentes).
-- Equivalente PostgreSQL de 0061_user_project_preferences.sql. Idempotente.
CREATE TABLE IF NOT EXISTS user_project_preferences (
  tenant_id text NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  project_id text NOT NULL,
  preferences text NOT NULL DEFAULT '{}',
  updated_at text NOT NULL DEFAULT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  PRIMARY KEY (tenant_id, user_id, project_id),
  CONSTRAINT user_project_preferences_user_fk FOREIGN KEY (tenant_id, user_id) REFERENCES users(tenant_id, id) ON DELETE CASCADE,
  CONSTRAINT user_project_preferences_project_fk FOREIGN KEY (tenant_id, project_id) REFERENCES projects(tenant_id, id) ON DELETE CASCADE
);
