# Proposal

## Why

A sidebar atual mistura itens de trabalho e globais no mesmo nível e não expressa a hierarquia do projeto: Board, Configurações e Dashboard parecem irmãos. Além disso, a tela de Configurações ganhou, na última entrega, uma navegação interna própria (grupos, atalhos de seção e busca) que duplica a navegação global, ocupa largura e destoa do alinhamento das demais páginas.

## What Changes

- Reorganizar a sidebar para explicitar a hierarquia do projeto: **Board** vira o pai visual de **Configurações** e **Dashboard**, exibidos com recuo.
- Colocar **Configurações** com um submenu dos cinco grupos — Geral, Pessoas, Fluxo de trabalho, Planejamento e entrega, Integrações — no mesmo padrão visual e de expansão do submenu de Admin.
- Levar **Ajuda**, **Admin** e **Conta** para a parte inferior da sidebar, na ordem Ajuda, Admin, Conta, acima do rodapé de projeto/versão; Admin mantém seu submenu e suas permissões.
- **BREAKING** para a navegação interna de Configurações: remover o menu lateral próprio da página, a busca embutida, os contadores de seções e os atalhos de seção. O grupo continua no hash da URL e o conteúdo do grupo escolhido continua exibido em cards abertos, com rascunhos preservados ao trocar de grupo.
- Padronizar a área de conteúdo das Configurações com o alinhamento e o espaçamento das demais páginas de projeto, agora sem a coluna de navegação interna.
- Atualizar testes de componente, contrato, e2e e a documentação da ajuda para a nova navegação.

## Capabilities

### New Capabilities

- Nenhuma capability nova.

### Modified Capabilities

- `integrated-app-shell`: hierarquia Board → Configurações/Dashboard, submenu de Configurações, itens globais na parte inferior e ordem Ajuda/Admin/Conta.
- `settings-accordions`: navegação de grupos passa para a sidebar; remove menu interno, busca, contadores e atalhos de seção; conteúdo e hash permanecem, com alinhamento padronizado.
- `project-dashboard`: o item Dashboard passa a ser filho visual de Board na sidebar, mantendo rota e acesso atuais.

## Impact

- `apps/web/src/components/AppShell.tsx` (estrutura e estado da navegação).
- `apps/web/src/features/project-settings/` (`ProjectSettingsScreen`, `SettingsNavigationLayout`, modelo de grupos, testes e e2e).
- `apps/web/src/pages/ProjectDashboardPage.tsx` e testes de contrato/navegação.
- `e2e/harness.ts` e jornadas de Configurações.
- `docs/azyboard-wiki/07 - Configuracoes do Projeto/Configuracoes do Projeto.md`.
- Textos i18n dos rótulos/submenus em pt-BR, en e es, dentro do orçamento de bundle.
- Um mockup SVG do estado proposto em `openspec/changes/sidebar-navegacao-reorganizada/diagrams/`.
