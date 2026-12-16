# Tasks

## 1. Persistência, migrations e modelo de dados

- [x] 1.1 Adicionar `is_active` (default ativo), `last_login_at` e `sessions_invalidated_at` em `users` e criar a tabela `project_presence` com PK composta, FKs compostas por tenant, cascata e índice de leitura/período em `apps/api/src/db/schema.ts`, `apps/api/src/db/postgres/schema.ts`, migration SQLite e migration PostgreSQL; verificar com `bun run test:migrations`.
- [x] 1.2 Atualizar modelos e portas de identidade (`UserCredentialRecord`, `PublicUserRecord`, `IdentityPort`) e implementar nos adapters SQLite e PostgreSQL a leitura dos novos campos, a alternância de status com corte de sessão e o registro de `lastLoginAt`; verificar com `bun run --cwd apps/api typecheck` e testes de adapter/paridade dos dois dialetos.
- [x] 1.3 Criar porta de presença e implementações SQLite/PostgreSQL para gravar batida com upsert, listar usuários ativos vistos no corte de 60 s (join com `users` filtrando `is_active`), aplicar isolamento por tenant/projeto e limpeza best-effort de linhas antigas; verificar com testes de paridade SQLite/PostgreSQL.
- [x] 1.4 Cobrir em testes de migration/integridade que usuários existentes migram ativos, campos novos são nulos quando aplicável, a tabela `project_presence` rejeita vínculo cross-tenant e remove linhas em cascata ao excluir projeto ou usuário; verificar com `bun run test:migrations`.

## 2. Autenticação, sessões e credenciais de agente

- [x] 2.1 Rejeitar usuário inativo no login local (após verificar a senha, sem emitir sessão e com `403 ACCOUNT_DISABLED`) e no login integrado Microsoft/Google, e verificar status ativo antes de concluir aceite de convite local; cobrir com testes de login local, OAuth e convite.
- [x] 2.2 Gravar `lastLoginAt` somente na criação de sessão humana bem-sucedida (login local, callback OAuth e aceite de convite local), sem atualizar em renovação, `GET /auth/me` ou operações administrativas; verificar com testes de API que comparam o valor antes/depois em cada fluxo.
- [x] 2.3 Rejeitar sessão humana de usuário inativo no `authMiddleware` e comparar o `authTime` do JWT com `sessions_invalidated_at`, garantindo que cookie antigo não volte a valer após reativação; verificar com teste de sessão/reativação.
- [x] 2.4 Revalidar usuário ativo em API Keys (`authMiddleware`) e no MCP OAuth (`activeUser`, autorização, troca de código, refresh e resolução de access token), retornando 401/invalid_grant sem executar operação; verificar com testes de API Key, MCP e OAuth.
- [x] 2.5 Atualizar a documentação de acesso/login e de credenciais de agente para explicar o bloqueio de conta inativa e a necessidade de novo login após reativação; verificar com `bun run check:docs`.

## 3. Administração de usuários: API e UI

- [x] 3.1 Implementar `PATCH /api/users/:userId/status` com corpo estrito `{ active: boolean }`, autorização Admin/Root no tenant ativo, bloqueio de autoalteração, Admin sem alterar `ROOT`, `404` para alvo de outro tenant/inexistente, registro em log de auditoria e chamada ao adapter; verificar com testes de API cobrindo cada regra e permissão.
- [x] 3.2 Incluir `isActive` e `lastLoginAt` na resposta de `GET /users` sem quebrar busca, filtro por grupo e paginação; verificar com `apps/api/src/users-list.test.ts` atualizado e cenário de usuário nunca logado.
- [x] 3.3 Atualizar `AdminUsersPage` com a coluna **Último login** (data/hora formatada no locale ou “Nunca acessou”), indicador de estado e controle acessível de ativar/desativar por linha, com estado de salvamento, invalidação do cache apenas após sucesso e erro sem perda do estado anterior; verificar com testes de componente de listagem, toggle, acessibilidade e i18n (PT-BR/EN/ES).
- [x] 3.4 Atualizar a wiki de administração de usuários, perfis/permissões e login para documentar status ativo/inativo, proteção da própria conta/Root, último login e efeito nas credenciais; verificar com `bun run check:docs`.

## 4. Presença do projeto: API

- [x] 4.1 Criar `routes/presence.ts` com `POST /` (batida do usuário autenticado, upsert por tenant/projeto/usuário, resposta 204, sem aceitar identidade do cliente) e `GET /` (lista dos ativos nos últimos 60 s com `id`, `name`, `avatarUrl`, deduplicado e ordenado), montado em `/api/projects/:projectId/presence` com `authMiddleware` e `requireRole('VIEWER')`; verificar com testes de API.
- [x] 4.2 Cobrir em testes de API os cenários de batida repetida sem duplicar linha, expiração após 60 s, omissão de usuário inativo, 401 sem sessão, negação para projeto de outro tenant/sem acesso e tentativa de forjar `userId`/`tenantId`; verificar com `bun test` dos novos testes de presença.
- [x] 4.3 Garantir que as queries de presença usem `[TENANT]` e índices adequados, que o `POST` faça a limpeza best-effort de linhas antigas do mesmo projeto e que o relógio de referência venha sempre do servidor; verificar por revisão de código e testes de banco/paridade.

## 5. Presença do projeto: web

- [x] 5.1 Criar modelo/helper de presença com constantes de 15 s de batida/polling e 60 s de TTL, limite visual de avatares e ordenação estável, e o hook `useProjectPresence(projectId)` com batida + consulta ao montar, intervalo, atualização imediata em foco/visibilidade, cancelamento de requisição no unmount/troca de projeto, prevenção de sobreposição e falhas silenciosas; verificar com testes de lógica e de hook usando fake timers.
- [x] 5.2 Criar `ProjectPresenceBadge` exibindo até 5 `UserAvatar`, indicador `+N` e relação acessível dos nomes, com textos i18n em PT-BR/EN/ES; verificar com testes de componente de exibição, excesso de usuários e acessibilidade.
- [x] 5.3 Integrar o hook e o badge no `AppShell` apenas quando `projectId` estiver presente, de modo que Board, Dashboard e Configurações registrem presença e páginas globais/Admin não registrem; verificar com testes de componente verificando requests e ausência de polling fora do projeto.
- [x] 5.4 Documentar na wiki do Board a presença de usuários online, o badge de avatares, o intervalo de atualização, a expiração de 60 s e o comportamento em queda de rede; verificar com `bun run check:docs`.

## 6. Integração e validação final

- [x] 6.1 Executar `bun run check` e corrigir typecheck, lint, testes e build até ficar verde, incluindo os testes novos e a cobertura de paridade/migration.
- [x] 6.2 Executar `bun run test:smoke`, `bun run check:docs`, `bun run check:i18n`, `bun run check:bundle` e `bun run openspec:validate` e registrar os resultados.
- [x] 6.3 Validar em banco existente temporário que a migration mantém todos os usuários como ativos e que a API anterior continua compatível com o schema novo (colunas com default/nulas e tabela adicional); verificar por execução de migration + leitura dos registros.

## Workflow follow-up

- Após aprovação, teste local e merge, arquivar a change com `bunx openspec archive admin-users-lifecycle-and-presence --yes` e confirmar que os specs principais foram atualizados.
- Publicar em produção somente após autorização explícita, seguindo o fluxo de deploy vigente e verificando probes de saúde e logs.
