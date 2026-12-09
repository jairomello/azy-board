-- 0035: data de conclusão do item (change concluidas-recentes).
-- Equivalente PostgreSQL de 0060_item_completed_at.sql (mesmas regras):
--   * entrou em DONE: grava o instante atual (ISO UTC com milissegundos);
--   * saiu de DONE para qualquer status que não ARCHIVED: limpa;
--   * arquivou: preserva; restaurou de ARCHIVED para DONE: devolve a data preservada.
-- Backfill: último STATUS_CHANGED para DONE; sem evento, `actual_due_date`; por fim `updated_at`.
-- Idempotente: pode ser reaplicada sem duplicar coluna, função ou trigger.
ALTER TABLE items ADD COLUMN IF NOT EXISTS completed_at text;

UPDATE items i SET completed_at = COALESCE(
  (SELECT e.occurred_at FROM item_events e
    WHERE e.tenant_id = i.tenant_id AND e.project_id = i.project_id AND e.item_id = i.id
      AND e.event_type = 'STATUS_CHANGED'
      AND (e.after_snapshot::jsonb ->> 'status') = 'DONE'
    ORDER BY e.occurred_at DESC, e.sequence DESC LIMIT 1),
  CASE WHEN length(i.actual_due_date) = 10 THEN i.actual_due_date || 'T12:00:00.000Z' ELSE i.actual_due_date END,
  i.updated_at
)
WHERE i.completed_at IS NULL AND (i.status = 'DONE' OR (i.status = 'ARCHIVED' AND i.status_before_archive = 'DONE'));

CREATE OR REPLACE FUNCTION items_track_completed_at() RETURNS trigger LANGUAGE plpgsql AS $fn$
DECLARE
  agora text := to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'DONE' AND NEW.completed_at IS NULL THEN
      NEW.completed_at := agora;
    END IF;
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NEW.status = 'DONE' THEN
      NEW.completed_at := CASE WHEN OLD.status = 'ARCHIVED' AND OLD.completed_at IS NOT NULL THEN OLD.completed_at ELSE agora END;
    ELSIF NEW.status = 'ARCHIVED' THEN
      NEW.completed_at := OLD.completed_at;
    ELSE
      NEW.completed_at := NULL;
    END IF;
  END IF;
  RETURN NEW;
END
$fn$;

DROP TRIGGER IF EXISTS items_completed_at ON items;
CREATE TRIGGER items_completed_at BEFORE INSERT OR UPDATE OF status ON items
  FOR EACH ROW EXECUTE FUNCTION items_track_completed_at();
