# Proposal

## Why

A administração de usuários já permite cadastrar, convidar, alterar grupo, trocar foto e redefinir senha, mas não oferece uma forma simples de cortar o acesso de uma pessoa que saiu da equipe ou está temporariamente afastada. Hoje a única saída é excluir ou alterar dados, o que perde histórico e vínculos. Também não há visibilidade de quando cada usuário acessou a conta pela última vez, dificultando saber se um convite foi aceito ou se a conta está realmente em uso.

No contexto do projeto, o board já sincroniza alterações em tempo real, mas não mostra quem está com o projeto aberto naquele momento. Para colaboração leve, falta um indicador barato, que não crie infraestrutura nova nem dependa de conexões persistentes adicionais. A proposta segue a ideia de um único registro por usuário/projeto com batidas periódicas e expiração automática: uma tabela, dois endpoints pequenos e um badge no cabeçalho do projeto.

## What Changes

- Usuários passam a ter estado **ativo/inativo** (`is_active`, padrão ativo) e a data do **último login** (`last_login_at`, opcional), persistidos em SQLite e PostgreSQL por migrations.
- Em **Admin → Usuários**, Admin e Root podem ativar ou desativar usuários do tenant ativo por um controle direto na linha, com estado acessível e feedback de sucesso/erro. A lista ganha a coluna **Último login**, formatada no locale do usuário, com indicação de "Nunca acessou" quando não houver registro.
- Desativar um usuário bloqueia novo login local e integrado, invalida as sessões humanas existentes na próxima requisição e impede que API Keys e conexões MCP OAuth do usuário continuem autenticando. Reativar devolve o acesso; dados, memberships, atribuições e histórico são preservados.
- Proteções administrativas: ninguém ativa/desativa a própria conta; Admin não altera contas `ROOT`; Root não altera a própria conta. A operação é registrada em log de auditoria sem dados sensíveis.
- Novo registro de presença por projeto (`project_presence` com `tenant_id`, `project_id`, `user_id` e `last_seen_at`): uma linha por usuário/projeto, atualizada por batida de vida.
- Dois endpoints pequenos em `/api/projects/:projectId/presence`: `POST` para registrar a batida e `GET` para listar os usuários online (últimos 60 segundos), ambos restritos ao tenant e à autorização de acesso ao projeto. Usuários inativos não aparecem.
- No cabeçalho do projeto, um badge mostra os avatares de quem está com o projeto aberto. A tela envia batidas e consulta a lista a cada ~15 segundos; registros sem batida há 60 segundos somem automaticamente. Não há endpoint de saída nem chamada especial ao fechar a aba; a expiração pelo TTL cobre fechamento e queda de rede.
- Textos novos internacionalizados em PT-BR, EN e ES; testes de API, persistência (SQLite/PostgreSQL), componente e smoke; documentação na wiki.

## Capabilities

### New Capabilities

- `user-account-lifecycle`: estado ativo/inativo do usuário, alternância administrativa, efeitos imediatos sobre login/sessões/credenciais de agente e registro/exibição do último login.
- `project-presence`: presença leve por projeto via batida de vida e consulta periódica, com expiração de 60 segundos e badge de avatares no cabeçalho do projeto.

### Modified Capabilities

- Nenhuma. Os requisitos existentes de `auth`, `integrated-login`, `mcp-permissions`, `user-permissions` e `integrated-app-shell` continuam válidos para usuários ativos; os comportamentos novos de ciclo de vida e presença ficam delimitados nas novas capabilities.

## Impact

- **Banco de dados:** novas colunas em `users` (`is_active` e `last_login_at`) e nova tabela `project_presence` com chaves estrangeiras compostas por tenant, índice de leitura por projeto/período e cascata em projeto/usuário, nas migrations SQLite e PostgreSQL.
- **Persistência (`apps/api`):** modelos, portas de identidade e presença, adapters SQLite/PostgreSQL, testes de paridade e de migration.
- **API (`apps/api`):** `routes/users.ts` (listagem com status/último login, alternância de status), `routes/auth.ts` e `middleware/auth.ts` (bloqueio de conta inativa e gravação do último login), `routes/invitations.ts`, `routes/mcp.ts` e `routes/mcpOAuth.ts` (revalidação de usuário ativo), nova rota `routes/presence.ts` montada em `/api/projects/:projectId/presence` e validação do corpo do toggle.
- **Web (`apps/web`):** `AdminUsersPage` (coluna de último login e controle de ativação/desativação), hook/componente de presença e integração no cabeçalho do projeto (`AppShell` e telas de projeto), chaves i18n e testes de componente.
- **Sem novas dependências obrigatórias, sem worker de fundo e sem alteração no protocolo WebSocket.**
