# Proposal

## Why

Os passos P3 (abrir o card em modal ou em cortina lateral) e P7 (atalhos de
teclado configuráveis) do redesenho de UX do board precisam de preferências
pessoais. Pela decisão Q-1 do dono do produto, essas preferências ficam no
servidor, com uma cópia no navegador para abrir rápido, exatamente como já
acontece com tema, tema do shell e idioma. Assim a escolha acompanha o usuário
em qualquer navegador. É o passo P2: só a base, sem interface nova.

## What Changes

- Duas preferências novas no usuário:
  - `cardOpenMode`: `modal` (padrão, comportamento de hoje) ou `drawer`.
  - `keyboardShortcuts`: `{ enabled, keys }`, com `enabled` ligado por padrão e
    `keys` como mapa parcial ação → tecla. Ações: `create`, `filters`,
    `clearFilters`, `display`, `density`, `viewKanban`, `viewUnified`,
    `viewTree`, `move`, `cardMode`, `agent`, `help`. Padrões: C, F, Shift+F, E,
    D, 1, 2, 3, M, V, A, ?.
- Tecla válida: letra maiúscula A–Z (com ou sem `Shift+`), dígito 0–9 ou um dos
  símbolos `?` `/` `.` `,`. Sem Ctrl, Cmd ou Alt.
- O servidor guarda só as teclas que diferem do padrão. Quem não personalizou
  continua recebendo os padrões, inclusive se eles mudarem numa versão futura.
  Voltar tudo ao padrão deixa a coluna vazia.
- `PATCH /api/users/me` aceita os dois campos, recusa ação desconhecida, tecla
  inválida, formato errado e duas ações com a mesma tecla (medido já com os
  padrões aplicados, então trocar a tecla de duas ações entre si é aceito). O
  corpo continua fechado: campo desconhecido segue recusado.
- Login, aceite de convite, `/api/auth/me`, `PATCH /api/users/me` e as respostas de foto de perfil
  devolvem os dois campos, com o padrão para quem nunca escolheu.
- No web, o `AuthContext` grava a cópia local (`card-open-mode` e
  `keyboard-shortcuts`), expõe as duas preferências com o padrão (ou a cópia
  local) enquanto a API não respondeu e continua otimista. Se o servidor
  recusar uma dessas duas, o valor volta ao anterior. Tema e idioma mantêm o
  comportamento de hoje (a preferência local é mantida).
- Novo hook `useUserPreferences()` para P3 e P7: devolve o modo de abertura,
  os atalhos resolvidos (padrões + trocas) e setters que salvam no servidor.

Lista de ações, padrões e validador ficam num só lugar,
`packages/ui-contracts/src/userPreferences.ts`, usado pela API e pelo web.

## Capabilities

### New Capabilities

Nenhuma.

### Modified Capabilities

- `account-settings`: dois requisitos novos (ADDED), um para o modo de
  abertura do card e outro para os atalhos de teclado guardados no servidor.

## Impact

- Banco: colunas `users.card_open_mode` (texto, não nulo, padrão `modal`,
  CHECK `modal`/`drawer`) e `users.keyboard_shortcuts` (texto JSON, nulo =
  padrão). Migrações `0066_user_card_open_mode_shortcuts.sql` (SQLite) e
  `0041_user_card_open_mode_shortcuts.sql` (PostgreSQL), aditivas, sem
  backfill.
- API: `validation.ts` (`preferencesSchema`, `keyboardShortcutsSchema`),
  `routes/users.ts`, `routes/auth.ts`, `routes/invitations.ts`, modelos e adapters SQLite/PostgreSQL.
- Contrato: `docs/generated/openapi.json` (`PreferencesRequest`).
- Web: `contexts/AuthContext.tsx`, `lib/userPreferencesCopy.ts`,
  `hooks/useUserPreferences.ts`.
- Nenhum texto novo de interface.
