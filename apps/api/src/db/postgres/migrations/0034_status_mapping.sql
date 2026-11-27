-- 0034: mapeamento de status para colunas no estilo Jira (change mapeamento-status-colunas).
-- Equivalente PostgreSQL de 0059_status_mapping.sql.
-- Aditivo e idempotente: projetos existentes ficam em LEGACY e colunas existentes com
-- statuses nulo (coluna clássica, só o base_status). Projetos novos nascem em MAPPED.
ALTER TABLE projects ADD COLUMN IF NOT EXISTS status_mapping_mode text NOT NULL DEFAULT 'LEGACY';
ALTER TABLE projects DROP CONSTRAINT IF EXISTS projects_status_mapping_mode_check;
ALTER TABLE projects ADD CONSTRAINT projects_status_mapping_mode_check CHECK (status_mapping_mode IN ('LEGACY', 'MAPPED'));
ALTER TABLE columns ADD COLUMN IF NOT EXISTS statuses text;
