# Tasks

## 1. Navegação por grupos

- [x] 1.1 `model/settingsNavigation.ts` com os cinco grupos e a ordem das seções, Módulos só em board hierárquico, grupo a partir do hash e busca sem caixa e sem acento com destaque.
- [x] 1.2 `SettingsNavigationLayout` com navegação lateral (grupos com contagem, links de seção sob o grupo ativo), cards abertos com título e descrição, busca com resultados por grupo e mensagem de nada encontrado.
- [x] 1.3 Grupo ativo no hash da URL (link direto e voltar do navegador); hash inválido abre Geral.
- [x] 1.4 Abaixo de `md` (768 px) a navegação vira faixa horizontal rolável acima do conteúdo; links de seção só na lateral.
- [x] 1.5 `SettingsSection` leva o conteúdo por portal até o card da seção; os blocos `*SettingsSections` mantêm lógica, ações e gating, só trocando `AccordionSection` por `SettingsSection`.
- [x] 1.6 Remoção de `AccordionToolbar` e do estado `openSections` da tela.
- [x] 1.7 Textos novos em pt-BR, en e es (`bun run check:i18n`).

## 2. Verificação

- [x] 2.1 `project-settings-navegacao-atual-caracterizacao.test.tsx` (navegação antiga) substituído por `project-settings-navegacao.test.tsx` (grupos, ordem, Módulos, busca, hash, links de seção, tela estreita, acesso negado e gating de admin por grupo); testes puros em `model/settings-navigation.test.ts`.
- [x] 2.2 `revelarSecao` da caracterização de ações passa a escolher o grupo, sem perder asserções; contrato de checklists lê a seção no grupo Fluxo.
- [x] 2.3 Prova de mutação na casca nova, com todas as mutações reprovadas.
- [x] 2.4 Jornadas do navegador (`e2e/`) ajustadas ao novo caminho e verificação visual em 1440 e 390 px.
- [x] 2.5 `bun run check`, `bun run openspec:validate`, `bun run check:docs`, `bun run check:i18n` e `bun run check:frontend-tests` verdes.
