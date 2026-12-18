-- P2 — preferências do usuário no servidor (change ux-board-preferencias-usuario).
-- Equivalente PostgreSQL de 0066_user_card_open_mode_shortcuts.sql. Aditiva e
-- idempotente: usuários existentes recebem `modal` pelo DEFAULT e
-- `keyboard_shortcuts` nulo (= padrão), sem backfill.
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "card_open_mode" text NOT NULL DEFAULT 'modal';
ALTER TABLE "users" DROP CONSTRAINT IF EXISTS "users_card_open_mode_check";
ALTER TABLE "users" ADD CONSTRAINT "users_card_open_mode_check" CHECK ("users"."card_open_mode" IN ('modal', 'drawer'));
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "keyboard_shortcuts" text;
