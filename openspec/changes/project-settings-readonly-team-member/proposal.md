# Proposal

## Why

Membros de Equipe (`TEAM_MEMBER`) são bloqueados na interface antes mesmo de abrir a página de Configurações: o item não aparece na sidebar e o acesso direto mostra "Acesso negado". Com isso, não conseguem chegar ao grupo **Integrações** para copiar a URL do MCP do projeto e configurar o code agent, mesmo sendo membros do projeto.

Os componentes das seções já suportam o modo não-administrativo (ocultando ou desabilitando controles de edição e exibindo dados em leitura), e as mutações administrativas continuam protegidas no servidor. Falta apenas liberar o acesso à página em modo somente leitura, incluindo a URL do MCP do projeto, sem expor controles administrativos.

## What Changes

- Permitir que usuários de qualquer grupo global definido acessem a página de Configurações do projeto em modo somente leitura, incluindo o item **Configurações** e o submenu dos cinco grupos na sidebar.
- Manter os controles de edição restritos aos grupos que administram configurações (`MANAGER`, `ADMIN`, `ROOT`), conforme o papel no projeto e as regras já aplicadas pelo servidor; `TEAM_MEMBER` nunca recebe controles de edição, mesmo que tenha papel local diferente.
- Em **Integrações**, manter a **URL do MCP deste projeto** visível e copiável para membros do projeto, sem consultar a configuração administrativa do Microsoft Teams nem exibir os controles administrativos para não-administradores.
- Manter as mutações administrativas de configuração negadas pelo servidor para `TEAM_MEMBER` (403), sem alterar as regras de Gerente/Admin/Root.
- Atualizar testes de componente, permissões, sidebar, modal de planejamento e documentação da wiki.

## Capabilities

### New Capabilities

- Nenhuma capability nova.

### Modified Capabilities

- `settings-accordions`: seções e navegação por grupos acessíveis em modo somente leitura para Membros de Equipe, preservando o gating administrativo; Integrações mantém o MCP do projeto copiável.
- `user-permissions`: Membros de Equipe podem consultar configurações do projeto em modo somente leitura, mas continuam sem permissão para alterá-las e sem acesso ao módulo Administração.
- `project-members-ui`: a seção Membros & Squads fica visível em modo somente leitura para Membros de Equipe, com os controles de gestão restritos a quem administra o projeto.
- `integrated-app-shell`: Configurações e seu submenu ficam visíveis na sidebar para Membros de Equipe com projeto em contexto.

## Impact

- `apps/web/src/permissions.ts`, `apps/web/src/features/project-settings/model/behavior.ts`, `apps/web/src/features/project-settings/hooks/useProjectSettingsData.ts` e `apps/web/src/components/ProjectPlanningModal.tsx`: acesso em leitura e separação entre acessar e administrar configurações.
- `apps/web/src/features/project-settings/ProjectSettingsScreen.tsx`: remoção do bloqueio de `TEAM_MEMBER`.
- `apps/web/src/features/project-settings/components/IntegrationSettingsSections.tsx`: não consultar configurações administrativas do Teams para não-admin, mantendo a URL do MCP do projeto.
- Testes de permissões, sidebar, Configurações, Integrações e modal de planejamento.
- Documentação da wiki: Configurações do Projeto, Navegação Global, Visibilidade de Projeto, Perfis e Permissões e Configurar o Servidor MCP.
