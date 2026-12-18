-- P2 — preferências do usuário no servidor (change ux-board-preferencias-usuario).
-- [DB-SWAP] Equivalente PostgreSQL em 0041_user_card_open_mode_shortcuts.sql.
-- Aditiva: usuários existentes recebem `modal` (comportamento de hoje) pelo
-- DEFAULT e `keyboard_shortcuts` nulo, que significa "padrão" — sem backfill.
-- `keyboard_shortcuts` guarda JSON `{ enabled, keys }` só com o que difere do
-- padrão; o formato e as teclas são validados na API pelo validador
-- compartilhado (packages/ui-contracts/src/userPreferences.ts).
ALTER TABLE `users` ADD COLUMN `card_open_mode` text DEFAULT 'modal' NOT NULL CHECK (`card_open_mode` IN ('modal', 'drawer'));--> statement-breakpoint
ALTER TABLE `users` ADD COLUMN `keyboard_shortcuts` text;
