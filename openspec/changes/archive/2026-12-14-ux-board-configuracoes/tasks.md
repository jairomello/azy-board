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

## 3. Correções da refutação

- [x] 3.1 Caracterização de ações: `revelarSecao` exige que o corpo do card tenha conteúdo do componente da seção, e "as 13 seções existem" procura um controle que só o componente de cada seção desenha (título e descrição vêm da casca). A mutação `{false && <SettingsSection id="sprints">}` volta a reprovar.
- [x] 3.2 Troca de grupo por qualquer caminho (link, hash, voltar/avançar): o conteúdo continua o do grupo anterior por um commit, sem pintura, enquanto o elemento focado nele perde o foco (campos que gravam ao sair gravam) e só então as seções saem e os portais mudam de lugar.
- [x] 3.3 `useSettingsViewLeave`: os blocos de seções fecham como cancelados os diálogos abertos a partir delas (excluir coluna/squad/membro, membro, estrutura, excluir módulo, versão, board simples e ocultar nível) ao trocar de grupo.
- [x] 3.4 Guarda de foco: a montagem dos portais na troca de grupo ou na busca não leva o foco para o conteúdo (ex.: `autoFocus` da coluna em edição); o foco volta para onde estava.
- [x] 3.5 Faixa horizontal: ao abrir e ao trocar de grupo, rola até o grupo ativo (`scrollIntoView` com `inline: 'nearest'`).
- [x] 3.6 Contagem da busca com plural do i18n (`settingsSearchCount_one`/`_other`) em pt-BR, en e es.
- [x] 3.7 `project-settings-navegacao.test.tsx` com `setDefaultTimeout(20000)` e `asyncUtilTimeout` de 5 s, como os outros testes de tela inteira.
- [x] 3.8 Testes novos para cada correção, reprovando antes da correção, e prova de mutação com todas as mutações reprovadas; roteiros no navegador real (voltar/avançar com campo focado, diálogo aberto, foco ao voltar ao grupo, faixa em 390 px).

## 4. Encaixe com o mapeamento de status (#35/#36)

- [x] 4.1 No modo mapeado, a seção de colunas aparece como "Colunas e status" na navegação, no card e na busca, com descrição própria; palavras-chave "mapeamento", "clássico" e "conversão" em pt-BR, en e es.
- [x] 4.2 O editor "Colunas e status" (`ColumnStatusBoard`) carrega sob demanda, fora do chunk `SettingsPage`, que volta a caber no teto de 17,09 KB sem subir o limite.
- [x] 4.3 Testes do modo mapeado e do clássico esperam o editor carregado (não dependem da ordem de execução).


## 5. Refutação depois do rebase sobre o mapeamento de status

- [x] 5.1 Os diálogos "Converter para colunas e status" e "Voltar ao modo clássico" fecham como cancelados ao trocar de grupo por qualquer caminho (`useSettingsViewLeave`); um "Confirmar" que sobrasse sobre outro grupo revertia o projeto.
- [x] 5.2 Rascunhos do editor "Colunas e status" (nome da coluna nova e coluna em edição) ficam em `OrganizationSettingsSections`, como os da lista clássica, e sobrevivem a sair do grupo e voltar.
- [x] 5.3 Testes de tela para cada correção (diálogos de conversão e de revert, revert não gravado, rascunho e edição no modo mapeado, controle no clássico), com prova de mutação: todas as mutações reprovam.

## 6. Segunda refutação (sessão do editor mapeado)

- [x] 6.1 A sessão do editor "Colunas e status" (mapeamento na tela, fila de gravações, aviso de salvo, desfazer, erro e rascunhos) sai do editor para `useColumnStatusSession`, mantida por `OrganizationSettingsSections`: a gravação em andamento e o erro sobrevivem a sair do grupo e voltar.
- [x] 6.2 A sessão e a coluna clássica em edição zeram quando o modo de colunas muda (converter ou voltar ao clássico); gravações da sessão anterior que ainda chegarem são descartadas.
- [x] 6.3 Trocar de projeto remonta as seções: rascunhos e diálogos de um projeto não passam para outro (a partir da seção 8, a tela inteira remonta).
- [x] 6.4 `useSettingsViewLeave` devolve `markView`; a confirmação de excluir módulo, que só abre depois da checagem na API, não abre se o grupo mudou.
- [x] 6.5 Testes de tela (`project-settings-grupos-sessao.test.tsx`) para cada derrubada, com prova de mutação: as seis mutações reprovam.

## 7. Terceira refutação (sessão acompanha o servidor)

- [x] 7.1 `useColumnStatusSession` recebe as colunas e concilia o mapeamento com o servidor mesmo com o editor fora da tela; a tela nunca fica sem mapeamento e o `reset` volta ao servidor atual (o carregamento LEGACY → MAPPED não quebra "Tornar padrão" nem faz a fila desfazer gravações).
- [x] 7.2 Trocar de projeto descarta as confirmações abertas (formato do board, recolher módulos/épicos) e os erros do projeto anterior (depois coberto pela remontagem da seção 8).
- [x] 7.3 Testes de tela (`project-settings-grupos-servidor.test.tsx`) para cada derrubada, com controles; prova de mutação: as mutações das seções 6 e 7 reprovam.

## 8. Quarta refutação (troca de projeto sem sair da tela)

- [x] 8.1 A tela de configurações remonta por projeto (`key` do projeto em volta do conteúdo): formulário, confirmações, erros, rascunhos e sessão do editor são do projeto, e gravações do projeto anterior não escrevem no novo (substitui o `key` no layout e a limpeza durante o render da seção 6/7).
- [x] 8.2 Enquanto o formulário do projeto não tem os dados dele, nada grava a partir dele (primeira versão prendia `isAdmin`; trocada na seção 9).
- [x] 8.3 Testes de tela com o hook de dados real (`project-settings-troca-projeto.test.tsx`), com controles; prova de mutação: as duas mutações reprovam.

## 9. Quinta refutação (carregamento do projeto)

- [x] 9.1 `isAdmin` volta a ser só a permissão: se a consulta do projeto falha ou demora, o admin continua editando colunas, membros e demais seções, e não lê "Somente administradores".
- [x] 9.2 `useProjectSettingsData` expõe `formReady`; as gravações que partem do formulário do projeto (formato, visibilidade, checklists, recolher, planejamento, gerente, aparência) só saem com ele pronto.
- [x] 9.3 ~~O formulário acompanha o servidor nos campos não editados localmente~~ — retirado na seção 10 (abriu as derrubadas da sexta refutação).
- [x] 9.4 Testes com o hook de dados real (`project-settings-carregamento.test.tsx`), com controles; prova de mutação: as quatro mutações reprovam.

## 10. Sexta refutação (formulário do projeto e servidor)

- [x] 10.1 O formulário do projeto é semeado uma vez por projeto e não acompanha consultas refeitas; mudança de outra pessoa aparece ao recarregar, como antes do redesenho.
- [x] 10.2 A resposta do PATCH do projeto é somada ao cache, sem substituí-lo: o gerente (que o PATCH não devolve resolvido) continua, e um gerente novo é resolvido pela lista de membros; o cartão do gerente troca ao salvar.
- [x] 10.3 Consulta do projeto em voo durante uma gravação é refeita depois dela (a resposta velha não vira o cache).
- [x] 10.4 Gravação que falha volta o campo ao valor do servidor (cache), não ao de antes do clique.
- [x] 10.5 Sem os dados do projeto, os campos e controles do formulário do projeto ficam desabilitados (sem o aviso de "somente administradores"); o escopo só abre o editor com os dados.
- [x] 10.6 Gravação de uma tela anterior do mesmo projeto que termina depois de 1 → 2 → 1 entra na tela nova só nos campos que ela mandou e que não foram mexidos ali.
- [x] 10.7 Testes com o hook de dados real (`project-settings-formulario-servidor.test.tsx`, `project-settings-carregamento.test.tsx`), com controles; prova de mutação: as dez mutações reprovam.

## 11. Sétima refutação e orçamento do chunk

- [x] 11.1 Salvar o gerente com a lista de membros carregando ou com erro não tira o gerente do cartão.
- [x] 11.2 Gravação do gerente que falha volta o seletor ao valor do servidor e mostra o erro (`managerSaveError` em pt-BR, en, es); planejamento (datas e estimativas) que falha volta o campo ao valor do servidor.
- [x] 11.3 Aparência gravada entra no formulário: o cabeçalho e o seletor mostram o ícone/cor novos sem recarregar.
- [x] 11.4 `SettingsPage` voltou a caber no teto de 17,09 KB sem subir o limite: Integrações carregam sob demanda (`WhenSettingsSectionShown`), montadas na primeira vez que a seção aparece e mantidas depois.
- [x] 11.5 Testes (`project-settings-formulario-falhas.test.tsx`, `project-settings-navegacao.test.tsx`) com controles; prova de mutação: as mutações da seção 11 reprovam.
- [x] 11.6 Oitava refutação: falha ao carregar o código de Integrações fica no card da seção (`LazyIntegrationSettingsSections`, erro com "Recarregar a página" — o navegador guarda a falha do import dinâmico, então repetir o import não adianta —, `integrationsLoadError`/`integrationsLoadRetry` em pt-BR, en, es); a tela e os rascunhos continuam (`project-settings-integracoes-falha.test.tsx`; a mutação reprova).
- [x] 11.7 Nona refutação: a proteção do card de Integrações trata só falha de carregamento (`isStaleBuildError`); outro erro sobe para o AppErrorBoundary (relato e referência). A falha de carregamento segue a recuperação de versão nova do app (`vite:preloadError` → uma recarga), como "Colunas e status" e os diálogos sob demanda; o card com erro aparece quando a trava impede a recarga (`project-settings-integracoes-erro.test.tsx`; as mutações reprovam).
- [x] 11.8 Décima refutação: no build, a recuperação de versão nova cancela o `vite:preloadError` e o import resolve sem o módulo; isso também conta como falha de carregamento, e o card mostra o erro quando a trava impede a recarga (`project-settings-integracoes-falha-build.test.tsx`; a mutação reprova).

