# Tasks

## 1. Fonte única

- [x] 1.1 `packages/ui-contracts/src/userPreferences.ts`: modos de abertura, lista de ações, padrões, padrão de tecla, validador (`keyboardShortcutIssues`), normalização (só o que difere do padrão), resolução (padrões + trocas) e leitura tolerante do valor salvo.

## 2. Banco

- [x] 2.1 SQLite `0066_user_card_open_mode_shortcuts.sql`: `card_open_mode` não nulo, padrão `modal`, CHECK `modal`/`drawer`; `keyboard_shortcuts` texto nulo (= padrão).
- [x] 2.2 PostgreSQL `0041_user_card_open_mode_shortcuts.sql` equivalente, aditiva e idempotente.
- [x] 2.3 Schemas Drizzle, modelos e adapters SQLite/PostgreSQL leem com padrão e gravam só o que difere.

## 3. API

- [x] 3.1 `preferencesSchema` aceita `cardOpenMode` e `keyboardShortcuts` mantendo `.strict()`; `ALLOWED_FIELDS` atualizado.
- [x] 3.2 Login, aceite de convite, `/auth/me`, `PATCH /users/me` e respostas de foto de perfil devolvem os dois campos.
- [x] 3.3 `docs/generated/openapi.json` regenerado (`bun run generate:docs`).

## 4. Web

- [x] 4.1 `AuthContext`: tipo do usuário, `applyPreferences` grava a cópia local com proteção, exposição com padrão antes da API, otimista com reaplicação e volta ao valor anterior em falha (só para as duas preferências novas).
- [x] 4.2 Hook `useUserPreferences()` para P3 e P7.

## 5. Verificação

- [x] 5.1 Testes antes do código, reprovando no código atual: unitário do validador, API, migração (SQLite e PostgreSQL), paridade de adapters, AuthContext e hook.
- [x] 5.2 Caracterização de `PATCH /users/me` atualizada só na lista exata de campos devolvidos ("P2: mudou de propósito").
- [x] 5.3 Prova de mutação no código novo.
- [x] 5.4 `bun run check`, `bun run test:migrations`, `bun run openspec:validate`, `bun run check:docs`, `bun run check:i18n`, `bun run check:frontend-tests`, `bun run check:persistence`, `bun run check:api-boundary`, `bun run test:e2e`.

## 6. Refutação

- [x] 6.1 Ordem das requisições no `AuthContext`: fila (uma requisição de usuário por vez, na ordem pedida); exposto = confirmado + pendentes; falha sai na hora; troca de atalho recalculada no envio; logout descarta a fila e ignora respostas da conta que saiu.
- [x] 6.2 Respostas de nome e foto atualizam o modo e os atalhos expostos e a cópia local.
- [x] 6.3 `useUserPreferences`: setters estáveis e trocas calculadas sobre o valor mais recente; atalhos iguais mantêm a referência.
- [x] 6.4 Logout volta modo e atalhos ao padrão e apaga a cópia local.
- [x] 6.5 Leitura com conflito descarta só a ação culpada (sem cascata).
- [x] 6.6 Testes: `auth-preferences-ordem.test.tsx`, `userPreferencesCopy.test.ts` (armazenamento bloqueado) e caso novo em `userPreferences.test.ts`.
- [x] 6.7 Snapshot `meta/0066_snapshot.json` do drizzle (sem ele o próximo `db:generate` recriava as colunas) e teste de guarda da última migração.
