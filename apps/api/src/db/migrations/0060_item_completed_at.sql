-- 0060: data de conclusão do item (change concluidas-recentes).
-- [DB-SWAP] Equivalente PostgreSQL em postgres/migrations/0035_item_completed_at.sql.
-- `completed_at` guarda quando o item entrou em DONE. Quem mantém o valor são os
-- triggers abaixo, para que toda entrada (UI, REST, MCP, batch, conversão, importação)
-- grave a data sem depender de cada caminho de escrita lembrar dela:
--   * entrou em DONE: grava o instante atual;
--   * saiu de DONE para qualquer status que não ARCHIVED: limpa;
--   * arquivou: preserva; restaurou de ARCHIVED para DONE: devolve a data preservada.
-- Backfill: último STATUS_CHANGED para DONE no histórico; sem evento (item concluído
-- antes da cobertura), a data realizada (`actual_due_date`) e, por fim, `updated_at`.
-- ATENÇÃO: migrations que recriam a tabela `items` (padrão __new_items do drizzle-kit)
-- descartam os triggers e precisam recriá-los; `item-completed-at.test.ts` acusa a perda.
ALTER TABLE `items` ADD `completed_at` text;--> statement-breakpoint
UPDATE `items` SET `completed_at` = COALESCE(
  (SELECT e.occurred_at FROM item_events e
    WHERE e.tenant_id = items.tenant_id AND e.project_id = items.project_id AND e.item_id = items.id
      AND e.event_type = 'STATUS_CHANGED' AND json_valid(e.after_snapshot)
      AND json_extract(e.after_snapshot, '$.status') = 'DONE'
    ORDER BY e.occurred_at DESC, e.sequence DESC LIMIT 1),
  CASE WHEN length(items.actual_due_date) = 10 THEN items.actual_due_date || 'T12:00:00.000Z' ELSE items.actual_due_date END,
  items.updated_at
)
WHERE `completed_at` IS NULL AND (`status` = 'DONE' OR (`status` = 'ARCHIVED' AND `status_before_archive` = 'DONE'));--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `items_completed_at_insert` AFTER INSERT ON `items`
WHEN NEW.status = 'DONE' AND NEW.completed_at IS NULL
BEGIN
  UPDATE items SET completed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  WHERE tenant_id = NEW.tenant_id AND id = NEW.id;
END;--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `items_completed_at_status` AFTER UPDATE OF status ON `items`
WHEN NEW.status IS NOT OLD.status
BEGIN
  UPDATE items SET completed_at = CASE
    WHEN NEW.status = 'DONE' AND OLD.status = 'ARCHIVED' AND OLD.completed_at IS NOT NULL THEN OLD.completed_at
    WHEN NEW.status = 'DONE' THEN strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
    WHEN NEW.status = 'ARCHIVED' THEN OLD.completed_at
    ELSE NULL
  END
  WHERE tenant_id = NEW.tenant_id AND id = NEW.id;
END;
