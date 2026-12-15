# Tasks

## 1. Acesso somente leitura às Configurações

- [ ] 1.1 Permitir que Membros de Equipe vejam o item Configurações e o submenu dos cinco grupos na sidebar e abram a página sem o bloqueio "Acesso negado".
- [ ] 1.2 Separar a permissão de acessar Configurações da permissão de administrá-las: apenas `MANAGER`, `ADMIN` e `ROOT` veem controles de edição, preservando o gating existente nas seções e no modal de planejamento.
- [ ] 1.3 Manter as mutações administrativas negadas no servidor para `TEAM_MEMBER` e evitar que papel local conceda controles de edição a esse grupo.

## 2. Integrações e MCP do projeto

- [ ] 2.1 Em Integrações, manter a URL do MCP do projeto e a ação de copiar disponíveis para Membros de Equipe em modo somente leitura.
- [ ] 2.2 Não consultar a configuração administrativa do Teams nem exibir seus controles para não-administradores, preservando a configuração completa para administradores.

## 3. Testes, documentação e validação

- [ ] 3.1 Atualizar testes de permissões, sidebar, Configurações, Integrações e modal de planejamento para o acesso somente leitura e o MCP do projeto.
- [ ] 3.2 Atualizar a wiki de Configurações do Projeto, Navegação Global, Visibilidade de Projeto, Perfis e Permissões e Configurar o Servidor MCP.
- [ ] 3.3 Executar `bun run check`, `bun run test:smoke`, `bun run check:docs` e `bun run openspec:validate`.
