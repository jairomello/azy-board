# Design

## Context

Ver `proposal.md - Why` para a motivação. Hoje `AppShell` monta uma lista plana de `NavItem` e usa um único `adminExpanded` para qualquer item com filhos. `SettingsNavigationLayout` concentra a navegação interna de Configurações, a busca, os contadores, os atalhos de seção e o mecanismo de portais que mantém as seções montadas.

A feature de Configurações já possui `SETTINGS_GROUPS`, que define a ordem dos grupos e das seções, e o hash (`#geral`, `#pessoas`, `#fluxo`, `#entrega`, `#integracoes`) é a fonte do grupo ativo. Testes de componente, `e2e/harness.ts` e a wiki dependem do menu interno atual.

Mockup: `diagrams/sidebar-proposta.svg`.

## Goals / Non-Goals

**Goals:**
- Explicitar Board → Configurações/Dashboard na sidebar em desktop, sidebar compacta e drawer mobile.
- Reutilizar o padrão do submenu de Admin para o submenu de Configurações, sem duplicar a lista de grupos.
- Remover a navegação interna e a busca de Configurações sem perder hash, conteúdo por grupo, rascunhos, foco/leave e carregamento sob demanda de Integrações.
- Manter itens globais (Ajuda, Admin, Conta) na base, acessíveis e com as permissões atuais.

**Non-Goals:**
- Não alterar endpoints, persistência, RBAC ou dados de Configurações.
- Não redesenhar o conteúdo das seções, formulários, cards ou o dashboard.
- Não implementar busca global/substitua a busca removida.
- Não mudar a rota ou o contrato público de `AppShell`.

## Decisions

1. **NavItem hierárquico com expansão independente.**
   `NavItem` passa a expressar filhos, posição (`main`/`bottom`) e se os filhos são sempre visíveis (Board) ou expansíveis (Configurações/Admin). O estado de expansão deixa de ser um único `adminExpanded` e vira um conjunto/mapa por chave de item, inicializado aberto quando a rota ativa pertence ao item. Isso evita que abrir Configurações afete o submenu de Admin e permite as duas expansões simultâneas.

2. **Board como pai navegável, não como botão de sanfona.**
   Board continua sendo link para o board; Configurações e Dashboard são renderizados como filhos recuados sempre que há projeto atual. Configurações só entra se `canAccessProjectSettings` permitir. Na rail compacta, os filhos continuam acionáveis como ícones com tooltip, para não perder destinos que hoje são itens de primeiro nível.

3. **Submenu de Configurações reutiliza o modelo de grupos.**
   Extrair a lista de grupos para um módulo compartilhado (ids, ordem e chaves de tradução) consumido tanto pela feature de Configurações quanto pelo `AppShell`. O submenu usa os rótulos já existentes em `settings:settingsGroup*`; não há contadores, busca nem terceiro nível de atalhos. A opção ativa é o grupo do hash atual. O submenu abre automaticamente em qualquer rota `/projects/:projectId/settings` e pode ser recolhido sem navegar.

4. **Configurações com conteúdo, sem menu interno.**
   `SettingsNavigationLayout` é reduzido a um `SettingsContentLayout` (ou equivalente) que mantém `SettingsSectionSlotsContext`, `SettingsViewLeaveContext`, o título/descrição do grupo e os cards das seções do grupo ativo. O hash continua sendo a fonte do grupo; a troca de grupo continua disparando blur/gravação e fechamento de diálogos. A busca, a lista de grupos, os contadores e os atalhos de seção saem do DOM. O wrapper de conteúdo usa a mesma largura/alinhamento das demais páginas de projeto (`max-w-6xl`, padding e cabeçalho consistentes), agora sem a coluna de 240 px.

5. **Itens globais em uma região inferior própria.**
   Ajuda, Admin e Conta passam a ser uma lista `bottom` renderizada com `mt-auto` acima do rodapé de projeto/versão/collapse. Admin preserva o submenu e a permissão; Conta é sempre visível. A ordem visual é Ajuda, Admin, Conta. A navegação superior fica com os itens de workspace/projeto.

6. **Drawer mobile.**
   O drawer reutiliza a mesma árvore e o mesmo estado de expansão. Fechar ao navegar deixa de depender só de `pathname`: links de grupo do submenu de Configurações também fecham o drawer ao mudar o hash. O submenu de Configurações e o de Admin ficam disponíveis no drawer; a página de Configurações não renderiza faixa horizontal nem busca.

7. **Testes e documentação acompanham a nova fonte de navegação.**
   `e2e/harness.ts` passa a abrir o grupo pelo submenu da sidebar, não por uma navegação interna. Testes de caracterização/navegação que consultam `Seções de configuração` e `Buscar configuração` são substituídos por testes do submenu da sidebar e de ausência do menu interno. A wiki de Configurações remove a descrição da busca/faixa horizontal e explica o submenu.

## Risks / Trade-offs

- **Perda da busca interna** → aceita explicitamente pelo usuário; os grupos ficam no submenu e a documentação orienta a navegação.
- **Sidebar mais alta com submenus** → a área superior de navegação ganha `min-h-0`/scroll; o grupo inferior e o rodapé permanecem visíveis, e o drawer mobile mantém seu próprio scroll.
- **Testes e e2e presos ao menu interno** → atualização coordenada de helpers, testes de caracterização e wiki; a suíte de Configurações deve continuar cobrindo hash, leave/foco, rascunhos e lazy de Integrações.
- **Regressão de acesso em rail compacta** → filhos do Board continuam como itens acionáveis com tooltip; testes de contrato cobrem a presença dos destinos.
- **Duplicação de rótulos de grupos** → mitigada por um único módulo compartilhado de grupos/chaves de tradução.

## Migration Plan

Não há migração de dados nem alteração de API. A entrega é uma mudança de frontend + documentação, com rollback por revert do commit. O hash dos grupos existentes continua válido; links antigos para `#geral` etc. seguem abrindo o grupo correto.

## Open Questions

Nenhuma pendente que altere os specs ou o recorte técnico.
