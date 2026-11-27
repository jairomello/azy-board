-- 0059: mapeamento de status para colunas no estilo Jira (change mapeamento-status-colunas).
-- [DB-SWAP] Equivalente PostgreSQL em postgres/migrations/0034_status_mapping.sql.
-- Aditivo: projetos existentes ficam em LEGACY (cada coluna com só o base_status) e as
-- colunas existentes ficam com statuses nulo — nada muda na apresentação nem nos cards.
-- Projetos novos nascem em MAPPED. Os valores do modo são validados na API (o SQLite não
-- aceita CHECK por ALTER TABLE).
ALTER TABLE `columns` ADD `statuses` text;--> statement-breakpoint
ALTER TABLE `projects` ADD `status_mapping_mode` text DEFAULT 'LEGACY' NOT NULL;
