# Tasks

## 1. Metadados compartilhados da navegação

- [x] 1.1 Extrair a lista ordenada dos grupos de Configurações e suas chaves de tradução para um módulo compartilhado consumido pela feature de Configurações e pelo `AppShell`, sem duplicar a ordem dos grupos. Verificar com teste unitário do modelo e `bun run --cwd apps/web typecheck`.
- [x] 1.2 Estender o modelo de `NavItem` para representar filhos, posição `main`/`bottom`, filhos sempre visíveis (Board) ou expansíveis (Configurações/Admin) e estado de expansão independente por item. Verificar com testes unitários/contrato da navegação e `bun run --cwd apps/web typecheck`.

## 2. Sidebar hierárquica

- [x] 2.1 Reorganizar a lista de navegação do `AppShell`: Board como pai navegável de Configurações e Dashboard, Configurações condicionada a `canAccessProjectSettings`, Dashboard à leitura do projeto, e itens Ajuda/Admin/Conta no grupo inferior na ordem definida. Verificar com testes de componente da sidebar para ADMIN, ROOT, MEMBER/MANAGER e usuário sem projeto.
- [x] 2.2 Renderizar os filhos do Board com recuo, o submenu de Configurações com os cinco grupos (sem contadores, busca ou atalhos de seção), os submenus expansíveis no padrão do Admin, o item ativo por rota/hash e o controle de expansão acessível. Verificar com testes de teclado, `aria-expanded`/`aria-current`, rail compacta e drawer mobile.
- [x] 2.3 Garantir que a navegação por grupos no drawer feche ao mudar o hash e que a área superior da sidebar comporte os submenus sem esconder o rodapé. Verificar com teste de componente do drawer e inspeção visual em viewport estreita.
- [x] 2.4 Atualizar os testes estruturais e de contrato da sidebar (`app-shell-layout-contract.test.ts`, `help-nav.test.tsx`, `dashboard-contract.test.ts` e testes correlatos) para a nova hierarquia e ordem dos itens. Verificar com `bun test --isolate apps/web/src/*shell* apps/web/src/help-nav.test.tsx apps/web/src/dashboard-contract.test.ts`.

## 3. Configurações sem menu interno

- [x] 3.1 Substituir `SettingsNavigationLayout` por uma camada de conteúdo sem busca, lista de grupos, contadores ou atalhos de seção, mantendo título/descrição do grupo ativo, cards abertos, portais, hash, foco/leave, rascunhos e carregamento sob demanda de Integrações. Verificar com testes de componente do grupo, hash, troca de grupo e Integrações sob demanda.
- [x] 3.2 Padronizar o contêiner das Configurações com o alinhamento, largura e espaçamento das demais páginas de projeto, agora sem a coluna de 240 px. Verificar por inspeção visual, teste de ausência de navegação interna e `bun run --cwd apps/web typecheck`.
- [x] 3.3 Atualizar os testes de caracterização que consultam `Seções de configuração`/`Buscar configuração` para a navegação pela sidebar e para a ausência do menu interno, incluindo os testes de ações, grupos, sessão, carregamento e falhas de Integrações. Verificar com `bun test --isolate apps/web/src/features/project-settings`.
- [x] 3.4 Atualizar `e2e/harness.ts` e as jornadas de Configurações para abrir grupos pelo submenu da sidebar. Verificar com `bun run test:e2e` (ou a suíte e2e disponível no ambiente) e pela atualização intencional da referência visual de Configurações, se o layout mudar.

## 4. Documentação e i18n

- [x] 4.1 Atualizar a wiki `docs/azyboard-wiki/07 - Configuracoes do Projeto/Configuracoes do Projeto.md` e referências de navegação relacionadas: remover busca, faixa horizontal e menu interno, explicar o submenu da sidebar e a nova ordem dos itens globais. Verificar com `bun run check:docs`.
- [x] 4.2 Ajustar os rótulos/aria-labels de i18n necessários em pt-BR, en e es, reutilizando as chaves de grupos existentes quando possível, e verificar `bun run check:i18n` e `bun run check:bundle`.

## 5. Integração e fechamento

- [x] 5.1 Executar `bun run check` e corrigir regressões de typecheck, lint, testes e build.
- [x] 5.2 Executar `bun run test:smoke`, `bun run check:bundle`, `bun run check:docs` e `bun run openspec:validate`; registrar o resultado no card/entrega.
- [x] 5.3 Validar manualmente a hierarquia em desktop expandido, rail compacta e drawer mobile, incluindo Ajuda/Admin/Conta na base, submenu de Configurações, hash direto e ausência de menu interno.

## Workflow follow-up

- Arquivar a change após o merge e a validação em produção.
