# Proposal

## Why

A página de Configurações do projeto é uma lista de 13 sanfonas soltas, com
"Expandir tudo"/"Recolher tudo" e o estado aberto só em memória. Achar uma
configuração exige abrir e fechar seções, não há como mandar o link de uma
parte da página e, no celular, a lista vira uma rolagem longa. É o passo P9 do
redesenho de UX do board (protótipo aprovado em 2026-11-24).

## What Changes

- A página passa a ter uma navegação lateral com cinco grupos, nesta ordem:
  Geral (Formato do board, Aparência, Visibilidade do projeto), Pessoas
  (Gerente Geral do Projeto, Membros & Squads), Fluxo de trabalho (Colunas,
  Checklists detalhados), Planejamento e entrega (Planejamento, Módulos,
  Sprints, Versões, Centros de Custo) e Integrações (Integrações). Módulos
  continua aparecendo só em board hierárquico.
- O grupo escolhido mostra as suas seções abertas, em cards com título e
  descrição, sem sanfona. Sob o grupo ativo, a navegação traz links que rolam
  até cada seção.
- A busca "Buscar configuração" filtra seções de todos os grupos pelo título,
  pela descrição e por palavras-chave, sem diferenciar caixa nem acento,
  destaca o termo e avisa quando nada é encontrado.
- O grupo ativo fica no hash da URL (`#geral`, `#pessoas`, `#fluxo`,
  `#entrega`, `#integracoes`): dá para mandar o link direto, e o voltar do
  navegador devolve o grupo anterior. Hash ausente ou inválido abre Geral.
- Abaixo de 768 px a navegação vira uma faixa horizontal rolável acima do
  conteúdo, sem nada sair da tela.
- Saem "Expandir tudo", "Recolher tudo" e o estado de sanfona da página.

Sem mudança de comportamento nas seções: mesmas ações, endpoints,
confirmações, aviso "Somente administradores…", invalidação por seção e
WebSocket. O bloqueio de Membro de Equipe continua igual.

## Capabilities

### Modified Capabilities

- `settings-accordions`: os requisitos de sanfonas e do contador do
  `AccordionToolbar` na página de configurações são substituídos pelos
  requisitos da navegação por grupos, busca, hash e tela estreita.
- `project-checklist-settings`: a seção de checklists aparece no grupo Fluxo de
  trabalho, aberta, em vez de numa sanfona.
- `project-planning-fields`: a seção Planejamento passa a abrir o grupo
  Planejamento e entrega, em vez de ficar entre Visibilidade e Colunas.
- `project-management`: a seção Módulos passa a ficar no grupo Planejamento e
  entrega, logo após Planejamento.

## Impact

- `apps/web/src/features/project-settings/ProjectSettingsScreen.tsx`: troca o
  `AccordionToolbar` e o estado `openSections` pela casca
  `SettingsNavigationLayout`.
- `apps/web/src/features/project-settings/components/SettingsNavigationLayout.tsx`
  (novo) e `model/settingsNavigation.ts` (novo): grupos, hash, busca e cards.
- `apps/web/src/features/project-settings/components/SettingsSection.tsx`: na
  tela, leva o conteúdo da seção por portal até o card aberto; isolada (testes
  de componente), continua sendo a sanfona de antes. Os blocos
  `*SettingsSections.tsx` só trocam `AccordionSection` por `SettingsSection`.
- i18n `settings` nos três idiomas (chaves `settingsNav*`, `settingsSearch*`,
  `settingsGroup*` e `settingsSection*`).
- Jornadas e regressão visual do navegador (`e2e/`) passam a escolher o grupo
  antes de agir numa seção. A baseline `settings.png` da regressão visual
  precisa ser regenerada no ambiente controlado.
- Wiki de ajuda "Configurações do Projeto" atualizada.
