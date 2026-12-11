## Purpose

Definir os filtros, controles de visualização e regras de ocultação aplicados ao conteúdo do Board.

## Requirements

### Requirement: Filtros e opções no toolbar do board
O sistema SHALL exibir filtros de conteúdo em um popover em dois níveis acionado pelo botão `Filtros` da command bar. O popover SHALL oferecer os campos Squad, Módulo, Sprint, Responsável, Versão, Prioridade, Autor, Centro de Custo, Alterados, Status, Tipo e Tags, nesta ordem, com as mesmas regras de disponibilidade do painel anterior: Squad, Módulo e Tags só com catálogo (Módulo também oculto quando o nível de módulos está oculto no projeto), Responsável e Autor só com membros, os demais sempre. Os campos Sprint, Versão, Responsável, Autor e Centro de Custo SHALL distinguir o estado neutro (campo sem valor, `''`, alcançado ao desmarcar o valor ou acionar "Limpar" do campo) da opção de valor vazio (`value="__empty__"`), rotulada `Sem sprint`, `Sem versão`, `Não atribuído`, `Sem autor` e `Sem centro de custo`, respectivamente. Quando não houver itens de catálogo de Sprint, Versão ou Centro de Custo, o campo SHALL continuar disponível com a indicação neutra do catálogo vazio (`Nenhuma sprint cadastrada`, `Nenhuma versão cadastrada`, `Nenhum centro de custo cadastrado`), que não é selecionável. Sprint SHALL listar `PROPOSED`, `OPEN` e `CLOSED` quando houver sprints. Os controles de visualização SHALL estar no menu separado `Exibir` (antigo `Opções`).

#### Scenario: Filtro por módulo
- **WHEN** o usuário seleciona um módulo no painel Filtros
- **THEN** apenas cards cujos épicos pertencem ao módulo selecionado são exibidos

#### Scenario: Filtro por sprint
- **WHEN** o usuário seleciona um sprint no painel Filtros
- **THEN** apenas cards associados ao sprint selecionado são exibidos

#### Scenario: Filtro por responsável
- **WHEN** o usuário seleciona um responsável no painel Filtros
- **THEN** apenas cards atribuídos ao responsável selecionado são exibidos

#### Scenario: Filtro por autor
- **WHEN** o usuário seleciona um autor no painel Filtros
- **THEN** apenas cards cujo `authorId` corresponde ao autor selecionado são exibidos

#### Scenario: Filtro por Centro de Custo
- **WHEN** o usuário seleciona um Centro de Custo no painel Filtros
- **THEN** apenas itens cujo `costCenterId` corresponde ao Centro selecionado são exibidos

#### Scenario: Filtro por versão
- **WHEN** o usuário seleciona uma versão no painel Filtros
- **THEN** apenas itens cujo `versionId` corresponde à versão selecionada são exibidos

#### Scenario: Filtro por prioridade ou status
- **WHEN** o usuário seleciona uma prioridade ou marca um ou mais status no painel Filtros
- **THEN** apenas cards com a prioridade selecionada ou com qualquer um dos status marcados são exibidos (OR entre status)

#### Scenario: Filtro por tipo de card
- **WHEN** o usuário seleciona um ou mais tipos (`TASK`, `BUG`) no painel Filtros
- **THEN** apenas cards dos tipos selecionados são exibidos

#### Scenario: Filtro por tag
- **WHEN** o usuário seleciona uma ou mais tags no painel Filtros
- **THEN** apenas cards que possuem pelo menos uma das tags selecionadas são exibidos

#### Scenario: Filtros sem cadastro
- **WHEN** o usuário abre o painel em projeto sem Centros de Custo, versões ou sprints
- **THEN** os controles permanecem visíveis com suas indicações neutras e sem opção de valor vazio selecionável

#### Scenario: Filtro de sprint fechada para consulta histórica
- **WHEN** o usuário seleciona uma sprint `CLOSED`
- **THEN** o Board exibe os cards historicamente associados sem permitir novas associações

#### Scenario: Múltiplos filtros ativos
- **WHEN** mais de um filtro está ativo simultaneamente
- **THEN** os filtros são combinados com AND entre dimensões e OR entre tags selecionadas da mesma dimensão

#### Scenario: Item sem vínculo correspondente
- **WHEN** um filtro de Centro de Custo, versão, autor ou tag está ativo e um item não possui esse vínculo
- **THEN** o item não é exibido

#### Scenario: Filtros no modo simples
- **WHEN** o usuário aplica filtros em projeto `SIMPLE`
- **THEN** os filtros compatíveis continuam filtrando os cards do fluxo único sem exigir módulo ou épico

#### Scenario: Limpar filtros
- **WHEN** o usuário aciona "Limpar tudo" no painel Filtros
- **THEN** os filtros de conteúdo são removidos
- **AND** `showSubtasks`, `storyDisplay`, `moduleViewMode`, `hideEmptyEpics` e `hideEmptyStories` são preservados
- **AND** o `localStorage` é atualizado

#### Scenario: Indicador de filtro ativo
- **WHEN** pelo menos um filtro de conteúdo está ativo
- **THEN** um indicador visual (contagem ou ponto) é exibido no botão Filtros

#### Scenario: Alternar modo de módulos
- **WHEN** o usuário alterna entre `Hierarquia` e `Abas` no menu Exibir
- **THEN** o Board preserva os filtros aplicados e restaura o modo selecionado ao recarregar o projeto

#### Scenario: Estado neutro de um campo de um valor
- **WHEN** o usuário desmarca o valor escolhido de um campo de um valor ou aciona "Limpar" no nível 2 do campo
- **THEN** o campo volta a `''` (sem filtro), distinto do sentinela de valor vazio

### Requirement: Filtros aplicados client-side
Os filtros SHALL ser aplicados sobre a lista de tasks em memória (`displayedTasks`), sem re-fetch da API ao mudar filtros, usando os atributos já carregados ou derivados do projeto.

#### Scenario: Alterar filtro sem recarregar itens
- **WHEN** o usuário altera qualquer filtro do Board
- **THEN** a lista visível é recalculada a partir dos itens já carregados
- **AND** nenhuma nova consulta de itens é necessária

---

### Requirement: Filtro por valor vazio em campos anuláveis
O Board SHALL permitir filtrar cards pelos campos anuláveis Sprint, Versão, Responsável, Autor e Centro de Custo no estado "sem valor", usando um sentinela distinto do estado neutro `''`. O filtro por valor vazio SHALL ser aplicado client-side sobre os itens carregados. Campos `NOT NULL` (`priority`, `status`, `type`) SHALL NOT oferecer opção de valor vazio.

#### Scenario: Filtrar cards sem sprint
- **WHEN** o usuário seleciona a opção `Sem sprint` no filtro de Sprint
- **THEN** apenas cards sem nenhum vínculo em `itemSprints` são exibidos

#### Scenario: Filtrar cards sem versão
- **WHEN** o usuário seleciona a opção `Sem versão` no filtro de Versão
- **THEN** apenas cards com `versionId` nulo são exibidos

#### Scenario: Filtrar cards não atribuídos
- **WHEN** o usuário seleciona a opção `Não atribuído` no filtro de Responsável
- **THEN** apenas cards com `assigneeId` nulo são exibidos

#### Scenario: Filtrar cards sem autor
- **WHEN** o usuário seleciona a opção `Sem autor` no filtro de Autor
- **THEN** apenas cards com `authorId` nulo são exibidos

#### Scenario: Filtrar cards sem centro de custo
- **WHEN** o usuário seleciona a opção `Sem centro de custo` no filtro de Centro de Custo
- **THEN** apenas cards com `costCenterId` nulo são exibidos

#### Scenario: Estado neutro difere do valor vazio
- **WHEN** o filtro do campo está no estado neutro (sem filtro)
- **THEN** cards com e sem valor são exibidos
- **AND** esse estado não é confundido com a opção de valor vazio

#### Scenario: Valor vazio combinado com outro filtro
- **WHEN** o filtro `Sem sprint` está ativo junto de outro filtro de conteúdo
- **THEN** os critérios são combinados com AND e apenas cards sem sprint que também satisfazem o outro filtro são exibidos

#### Scenario: Remover filtro de valor vazio
- **WHEN** o usuário volta o campo ao estado neutro
- **THEN** os cards com e sem valor voltam a ser exibidos conforme os demais filtros ativos

#### Scenario: Campos não anuláveis sem opção vazia
- **WHEN** o usuário abre os filtros de Prioridade, Status ou Tipo
- **THEN** não há opção de valor vazio, pois esses campos sempre possuem valor

### Requirement: Filtro por janela de última alteração

O sistema SHALL oferecer, no painel `Filtros`, uma dimensão "Alterados" com as opções: último dia, últimos 2, 3 e 5 dias, última semana, sprint atual e último mês. As opções de tempo SHALL selecionar cards cujo `updatedAt` seja igual ou posterior ao início do dia da janela, no fuso do projeto (America/Sao_Paulo), e SHALL ser aplicadas client-side sobre os itens já carregados.

#### Scenario: Opção "último dia"

- **WHEN** o usuário seleciona "último dia"
- **THEN** apenas cards cuja última alteração ocorreu desde 00:00 de ontem (fuso do projeto) são exibidos

#### Scenario: Opções numéricas de dias

- **WHEN** o usuário seleciona 2, 3 ou 5 dias
- **THEN** apenas cards alterados desde 00:00 do dia correspondente (N dias atrás) são exibidos

#### Scenario: Opção "última semana" e "último mês"

- **WHEN** o usuário seleciona "última semana" ou "último mês"
- **THEN** a janela corresponde a 7 ou 30 dias-calendário para trás, respectivamente

#### Scenario: Opção "sprint atual"

- **WHEN** o usuário seleciona "sprint atual"
- **THEN** apenas cards vinculados à sprint vigente (sprint `OPEN` cujo intervalo contém o dia atual; menor `createdAt` em empate) são exibidos, independentemente da janela de tempo

#### Scenario: Combinação com outros filtros

- **WHEN** o filtro de alteração está ativo junto de outro filtro de conteúdo
- **THEN** os critérios são combinados por AND e apenas cards que satisfazem ambos são exibidos

#### Scenario: Card sem alteração recente

- **WHEN** o filtro de alteração está ativo e um card tem `updatedAt` anterior à janela
- **THEN** o card não é exibido

#### Scenario: Limpar o filtro de alteração

- **WHEN** o usuário volta a dimensão "Alterados" ao estado neutro
- **THEN** o filtro deixa de recortar cards e os demais filtros permanecem inalterados

#### Scenario: Contabilizado no indicador de filtros ativos

- **WHEN** o filtro de alteração está ativo
- **THEN** ele conta como filtro ativo no indicador do toolbar e no resumo do cabeçalho compacto

### Requirement: Opção de status em homologação no filtro

O filtro de Status do board SHALL oferecer a opção `IN_HOMOLOGATION`, rotulada "Em homologação" em pt-BR, com o mesmo rótulo usado na coluna de status da grade.

#### Scenario: Filtrar cards em homologação

- **WHEN** o usuário marca a opção "Em homologação" no filtro de Status
- **THEN** apenas cards com `status = IN_HOMOLOGATION` são exibidos

#### Scenario: Rótulo consistente

- **WHEN** o idioma é pt-BR, en ou es
- **THEN** o rótulo do filtro é idêntico ao da coluna de status da grade para o mesmo idioma

### Requirement: Ação de limpar filtros visível com contador
O sistema SHALL exibir a ação de limpar filtros de forma visível no board e na Tree View quando houver filtros ativos, acompanhada da contagem de filtros ativos. A ação SHALL limpar os filtros de população, SHALL preservar `showSubtasks`, `storyDisplay`, `moduleViewMode`, as ocultações de lanes vazias e o modo de visualização atual, e SHALL atualizar o `localStorage`.

#### Scenario: Contador acompanha filtros ativos
- **WHEN** o usuário ativa filtros de conteúdo
- **THEN** a ação de limpar exibe a contagem de filtros ativos

#### Scenario: Limpar pela command bar
- **WHEN** o usuário aciona limpar filtros na command bar do board
- **THEN** os filtros de conteúdo são removidos e as preferências de exibição permanecem

#### Scenario: Limpar na Tree View
- **WHEN** o usuário aciona limpar filtros na Tree View
- **THEN** os filtros são removidos e a visualização continua na Tree View

#### Scenario: Sem filtros ativos
- **WHEN** não há filtros aplicados
- **THEN** a ação de limpar não é exibida ou fica desabilitada

### Requirement: Paridade dos controles de exibição entre as visualizações
O menu `Exibir` (antigo `Opções`) SHALL estar disponível em todas as visualizações do board e SHALL exibir
somente os controles com efeito na visão atual, cada um com rótulo, agrupados em Layout, Mostrar e Cronograma e dados. A densidade SHALL ficar neste menu, e o menu SHALL oferecer "Restaurar padrão" quando alguma preferência de exibição diferir do padrão. O `Board` SHALL manter todos os controles
de exibição. O `Unificado` SHALL oferecer **Mostrar subtasks** e **Histórias como cards**,
sem os controles exclusivos de lane. A `Árvore` SHALL oferecer **Ocultar épicos vazios** e
**Ocultar histórias vazias**, sem os controles de lane, de subtasks ou de histórias como
cards. **Recalcular datas** e **Exportar dados** SHALL estar disponíveis nas três visões; o
**Caminho crítico** SHALL ser oferecido apenas no Kanban, onde há destaque visual.

#### Scenario: Painel Opções na árvore
- **WHEN** a pessoa abre a visualização `Árvore`
- **THEN** o botão `Exibir` está disponível e abre com os controles aplicáveis à grade

#### Scenario: Vazios na árvore
- **WHEN** a pessoa ativa **Ocultar épicos vazios** ou **Ocultar histórias vazias** na árvore
- **THEN** épicos sem descendentes ou histórias sem filhos visíveis deixam de ser exibidos, considerando os demais filtros ativos

#### Scenario: Controles de lane no Unificado
- **WHEN** a pessoa abre `Exibir` no `Unificado`
- **THEN** **Mostrar subtasks** e **Histórias como cards** estão disponíveis
- **AND** abas de módulo, expandir/recolher e ocultar épicos/histórias vazios não são exibidos

#### Scenario: Board preservado
- **WHEN** a pessoa abre `Exibir` no `Board`
- **THEN** todos os controles continuam disponíveis como antes

#### Scenario: Cronograma e exportação
- **WHEN** a pessoa abre `Exibir` em qualquer visualização
- **THEN** **Recalcular datas** e **Exportar dados** permanecem acessíveis

#### Scenario: Caminho crítico fora do Kanban
- **WHEN** a visualização é `Árvore`
- **THEN** o toggle de caminho crítico não é oferecido, porque a grade não desenha o destaque

#### Scenario: Restaurar padrão
- **WHEN** alguma preferência de exibição (módulos, histórias, subtasks, vazios ou densidade) difere do padrão e a pessoa aciona "Restaurar padrão" no menu Exibir
- **THEN** as preferências de exibição voltam ao padrão e os filtros de conteúdo permanecem como estavam

#### Scenario: Restaurar padrão oculto no padrão
- **WHEN** todas as preferências de exibição estão no padrão
- **THEN** a ação "Restaurar padrão" não é exibida

### Requirement: Opções de filtro alinhadas quando quebram linha

Os grupos de opções do painel `Filtros` (Status, Tipo e Tags) SHALL manter as opções em um contêiner de quebra próprio, separado do rótulo do grupo. Quando as opções não couberem em uma linha, as linhas seguintes SHALL começar no mesmo eixo horizontal da primeira opção, nunca sob o rótulo nem com recuo diferente. O rótulo do grupo SHALL NOT encolher e SHALL ficar alinhado ao topo do bloco de opções.

#### Scenario: Status quebra para a segunda linha
- **WHEN** a largura do painel não comporta todas as opções de Status em uma linha
- **THEN** as opções restantes passam para a linha seguinte alinhadas sob a primeira opção

#### Scenario: Rótulo do grupo permanece estável
- **WHEN** as opções de Status ocupam mais de uma linha
- **THEN** o rótulo `STATUS` permanece na coluna do rótulo, alinhado à primeira linha

#### Scenario: Grupos com muitas tags ou tipos
- **WHEN** os chips de Tipo ou Tags quebram linha
- **THEN** as linhas seguintes também começam no mesmo eixo da primeira opção do grupo

### Requirement: Preferência "Ocultar épicos vazios" no menu Exibir
O sistema SHALL oferecer um toggle "Ocultar épicos vazios" no menu `Exibir` do board, como preferência de exibição e não como filtro. Quando ativado, épicos que não possuem nenhum item visível (não-arquivado, após aplicação dos filtros ativos) são ocultados da visualização do board e da tree view. O toggle é desligado por padrão.

#### Scenario: Toggle desligado — todos os épicos visíveis (padrão)
- **WHEN** toggle "Ocultar épicos vazios" está desativado
- **THEN** todos os épicos não-arquivados são exibidos no board, incluindo os que não possuem cards dentro

#### Scenario: Toggle ligado — épicos sem cards visíveis são ocultados
- **WHEN** usuário ativa o toggle "Ocultar épicos vazios"
- **THEN** sistema filtra client-side a lista de épicos, ocultando aqueles que não possuem nenhum item descendente na lista carregada (`displayedTasks`) após aplicação dos demais filtros ativos

#### Scenario: Interação com outros filtros ativos
- **WHEN** filtro por responsável está ativo E toggle "Ocultar épicos vazios" está ativo
- **THEN** épicos que não possuem cards do responsável selecionado são também ocultados, pois "vazio" é avaliado após a aplicação dos demais filtros

#### Scenario: Toggle fora do indicador de filtro ativo
- **WHEN** toggle "Ocultar épicos vazios" está ativado
- **THEN** o indicador de filtros ativos no toolbar não conta esse toggle, porque ele é preferência de exibição

#### Scenario: Limpar filtros preserva o toggle
- **WHEN** usuário clica em "Limpar filtros"
- **THEN** toggle "Ocultar épicos vazios" continua como estava

#### Scenario: Restaurar padrão desativa o toggle
- **WHEN** usuário aciona "Restaurar padrão" no menu Exibir
- **THEN** toggle "Ocultar épicos vazios" volta a desligado

### Requirement: Preferência "Ocultar histórias vazias" no menu Exibir
O sistema SHALL oferecer `hideEmptyStories` no menu `Exibir`, como preferência de exibição, somente quando `storyDisplay = lanes` ou na Árvore. Quando ativado, lanes de STORY sem cards visíveis após os filtros SHALL ser omitidas. O toggle SHALL iniciar desligado.

#### Scenario: Controle disponível no modo de lanes
- **WHEN** `storyDisplay = lanes`
- **THEN** o menu Exibir exibe o controle "Ocultar histórias vazias"

#### Scenario: Controle indisponível no modo de cards
- **WHEN** `storyDisplay = cards`
- **THEN** o controle "Ocultar histórias vazias" não é exibido e não contribui para a contagem de filtros ativos

#### Scenario: Ocultar história sem cards visíveis
- **WHEN** usuário ativa `hideEmptyStories`
- **THEN** cada STORY com zero cards após os demais filtros é omitida

#### Scenario: Limpar filtros preserva histórias vazias
- **WHEN** usuário limpa os filtros
- **THEN** `hideEmptyStories` continua como estava e não entra na contagem de filtros ativos

#### Scenario: Restaurar padrão restaura histórias vazias
- **WHEN** usuário aciona "Restaurar padrão" no menu Exibir
- **THEN** `hideEmptyStories` retorna a `false`

### Requirement: Nível 1 do popover Filtros
O popover `Filtros` SHALL abrir no nível 1, com foco numa busca "Filtrar por campo ou valor…" e as seções **Em uso** (campos com valor e o resumo), **Rápidos** (Atribuídos a mim, Atualizados no último dia, Bloqueados) e **Campos** (os demais). Com texto, SHALL listar os campos e os valores que casam, sem diferenciar maiúsculas nem acentos, cada valor como "Campo › Valor". O rodapé SHALL trazer a dica de teclado e, com filtro ativo, "Limpar tudo".

#### Scenario: Abrir no nível 1
- **WHEN** o usuário aciona o botão `Filtros`
- **THEN** o popover abre no nível 1 com o foco na busca e as seções Em uso (se houver), Rápidos e Campos

#### Scenario: Atribuídos a mim
- **WHEN** o usuário logado é membro do projeto e aciona "Atribuídos a mim"
- **THEN** o Responsável passa a ser o próprio usuário; acionar de novo desmarca

#### Scenario: Atualizados no último dia e Bloqueados
- **WHEN** o usuário aciona "Atualizados no último dia" ou "Bloqueados"
- **THEN** a janela de alteração passa a "último dia" (substituindo outra janela) ou o status `BLOCKED` é somado aos status marcados, respectivamente; acionar de novo desmarca

#### Scenario: Buscar valor sem trocar de nível
- **WHEN** o usuário digita parte do rótulo de um valor e aciona a linha "Campo › Valor"
- **THEN** o valor é alternado no campo e o popover continua no nível 1 com a busca preservada

### Requirement: Nível 2 do popover Filtros
Ao escolher um campo, o popover SHALL abrir o nível 2 num submenu **ao lado** do nível 1, que SHALL continuar aberto e interativo, com a linha do campo aberto destacada. O campo SHALL abrir ao passar o mouse sobre a linha por um instante (cerca de 150 ms; cruzar a linha sem parar não abre) ou ao acioná-la (clique, toque ou Enter); passar o mouse ou acionar outro campo SHALL trocar o submenu, e acionar o campo já aberto SHALL mantê-lo aberto. Marcar valores no submenu SHALL atualizar na hora o resumo do campo e os Rápidos do nível 1. A busca do nível 1 SHALL ser preservada ao abrir um campo. O submenu SHALL mostrar Voltar (que o fecha), o nome do campo, "vários valores" ou "um valor", "Limpar" quando o campo tem valor, busca interna quando há mais de 6 opções e os valores com caixa (vários) ou rádio (um). Num campo de um valor, escolher outro SHALL substituir o atual e escolher o mesmo SHALL desmarcá-lo. O estado gravado SHALL ser idêntico ao que o painel anterior gravava para a mesma escolha, e o rótulo visível de cada valor SHALL ser o mesmo do painel anterior.

#### Scenario: Escolher campo
- **WHEN** o usuário aciona um campo no nível 1
- **THEN** o nível 2 daquele campo abre ao lado, com os valores, o estado de cada um e o "Limpar" do campo quando ele tem valor
- **AND** o nível 1 continua visível, com o campo destacado e a busca preservada

#### Scenario: Abrir pelo hover
- **WHEN** o usuário para o mouse sobre um campo do nível 1
- **THEN** depois de um instante o nível 2 daquele campo abre ao lado; passar sobre outro campo troca o submenu
- **AND** cruzar uma linha sem parar não abre nada, e clicar no campo já aberto não o fecha

#### Scenario: Marcar com o nível 1 ao lado
- **WHEN** o usuário marca um valor no submenu
- **THEN** o resumo do campo e os Rápidos do nível 1 refletem a mudança sem trocar de nível

#### Scenario: Campo de vários valores
- **WHEN** o usuário marca valores de Status, Tipo ou Tags no nível 2
- **THEN** os valores se acumulam na ordem do clique e desmarcar um valor remove só ele

#### Scenario: Busca interna
- **WHEN** o campo tem mais de 6 opções
- **THEN** o nível 2 mostra uma busca "Buscar em …" com foco, que filtra os valores

#### Scenario: Paridade com o painel anterior
- **WHEN** o usuário aplica qualquer valor de qualquer campo pelo popover, partindo de qualquer estado
- **THEN** o estado de filtros gravado é idêntico ao que o painel anterior de selects e caixas gravava para a mesma escolha
- **AND** cada valor tem o mesmo rótulo visível que tinha no painel anterior, na mesma ordem

#### Scenario: Centro de Custo sem cadastro
- **WHEN** o projeto não tem Centros de Custo e o usuário abre o campo Centro de Custo
- **THEN** o nível 2 mostra `Sem centro de custo` (selecionável) e a indicação neutra `Nenhum centro de custo cadastrado` (não selecionável)

### Requirement: Campo com valor fora da lista de Campos
Um campo com valor gravado que não é oferecido em **Campos** (por exemplo, Módulo com o nível de módulos oculto no projeto e `moduleId` aplicado pelo Azy Agent) SHALL aparecer em **Em uso** e abrir no nível 2 pelo chip, com o valor marcado e o "Limpar"; sem valor, ele SHALL continuar fora do popover.

#### Scenario: Campo com valor fora da lista de Campos
- **WHEN** o projeto oculta o nível de módulos, há um módulo gravado nos filtros e o usuário clica no chip "Módulo"
- **THEN** o popover abre no nível 2 de Módulo com o valor marcado e o "Limpar", e o campo aparece em "Em uso" no nível 1

#### Scenario: Campo oculto sem valor
- **WHEN** o projeto oculta o nível de módulos e não há módulo gravado
- **THEN** Módulo não aparece no popover Filtros

### Requirement: Teclado e posição do popover Filtros
O popover SHALL responder a ↑/↓ (linha ativa), Enter (aciona), → no nível 1 (abre o campo da linha ativa), ← ou Backspace com busca vazia no submenu (fecha o submenu e devolve o foco à busca do nível 1) e Esc (fecha tudo e devolve o foco ao botão `Filtros`). Com o submenu aberto, o foco fica nele. SHALL ser desenhado no `<body>` com posição fixa a partir do botão; o submenu SHALL ficar à direita do nível 1, alinhado à linha do campo, ou à esquerda quando não couber, e em telas estreitas (menos de 640 px) sobre o nível 1. Os dois painéis SHALL ficar dentro da tela em qualquer largura e acima do board e do Azy Agent, e SHALL ser exclusivo com o menu Exibir.

#### Scenario: Teclado
- **WHEN** o usuário usa ↑/↓, Enter, →, ← e Backspace no popover
- **THEN** ↑/↓ movem a linha ativa (com volta), Enter aciona a linha ativa, → abre o campo ativo no submenu e ← ou Backspace com a busca vazia no submenu o fecham, com o foco de volta na busca do nível 1

#### Scenario: Posição do submenu
- **WHEN** o submenu abre numa tela larga
- **THEN** fica à direita do nível 1, com o topo alinhado à linha do campo, ou à esquerda quando não cabe à direita
- **AND** numa tela estreita (menos de 640 px) fica sobre o nível 1

#### Scenario: Esc devolve o foco
- **WHEN** o usuário pressiona Esc em qualquer nível
- **THEN** o popover fecha e o foco volta ao botão `Filtros`

#### Scenario: Teclado depois de Limpar
- **WHEN** o usuário aciona "Limpar" no nível 2 ou "Limpar tudo" no rodapé (o botão some) ou clica numa área sem foco do popover
- **THEN** o foco continua no popover (busca ou lista), ↑/↓ e Enter seguem valendo e Esc fecha o popover e devolve o foco ao botão `Filtros`

#### Scenario: Esc não fecha o que está atrás
- **WHEN** há um modal, lightbox ou drawer aberto atrás do popover Filtros e o usuário pressiona Esc no popover
- **THEN** só o popover fecha

#### Scenario: Dentro da tela
- **WHEN** o popover abre numa tela estreita (menos de 640 px)
- **THEN** ocupa a largura com 16 px de margem e termina 16 px antes do fim da tela, com rolagem só na lista
- **AND** em telas largas alinha ao botão sem passar da borda direita

#### Scenario: Clique dentro e fora
- **WHEN** o usuário clica dentro do popover (nível 1 ou submenu)
- **THEN** o popover continua aberto
- **AND** clicar fora dele (exceto num chip ou em "+ Filtro") o fecha

#### Scenario: Exclusivo com Exibir
- **WHEN** o popover Filtros abre, pela barra ou por um chip, com o menu Exibir aberto
- **THEN** o menu Exibir fecha; abrir o Exibir fecha o popover Filtros

### Requirement: Contagem de cards por valor
Nas visões Board e Unificado, cada valor, rápido e linha "Campo › Valor" SHALL mostrar a contagem **por faceta**: quantos cards a tela mostraria com aquele valor no lugar do valor atual do campo (nos campos de vários valores, só aquele valor), considerando os OUTROS campos como estão e exatamente a população e a composição que a tela mostra naquele momento. Valores com zero SHALL ficar esmaecidos e clicáveis; a contagem SHALL ser memoizada enquanto o popover está aberto, compartilhada entre o nível 1 e os submenus, e SHALL ser refeita ao reabrir o popover ou quando a população da tela muda.

#### Scenario: Mesma população da tela
- **WHEN** há recorte fixado do Azy Agent, busca no cabeçalho ou preferências de exibição fora do padrão
- **THEN** a contagem considera os mesmos cards que a tela mostra (recorte, busca, visibilidade e preferências)

#### Scenario: Contagem com os demais filtros
- **WHEN** há uma prioridade filtrada e o usuário abre o campo Status
- **THEN** cada status mostra quantos cards daquela prioridade têm aquele status

#### Scenario: Busca do cabeçalho
- **WHEN** há texto na busca do cabeçalho do board
- **THEN** a contagem considera só os cards que a busca deixa

#### Scenario: Período da coluna de concluídas
- **WHEN** a coluna de concluídas está recortada por período (por exemplo, últimos 7 dias) e há concluídas mais antigas
- **THEN** a contagem desconta as concluídas que o período esconde, e escolher o valor deixa na tela exatamente o número mostrado

#### Scenario: Valor sem cards
- **WHEN** um valor traria zero cards
- **THEN** a linha aparece esmaecida e continua podendo ser marcada

#### Scenario: Faceta num campo de vários valores
- **WHEN** o status "Em andamento" está marcado e o usuário abre o campo Status
- **THEN** "Concluída" mostra quantos cards concluídos a tela mostraria considerando os outros filtros, e não a soma com os cards em andamento
- **AND** o rótulo acessível diz "N cards com este valor, considerando os outros filtros"

#### Scenario: Módulos em abas
- **WHEN** Exibir › Módulos está em Abas e o usuário abre um campo
- **THEN** a contagem considera só os cards da aba de módulo ativa

#### Scenario: Histórias como cards
- **WHEN** Exibir › Histórias está em Cards
- **THEN** as histórias exibidas como card entram na contagem, e escolher o valor deixa na tela exatamente o número mostrado

#### Scenario: Alternar valores do campo aberto
- **WHEN** o usuário marca e desmarca valores do campo aberto no nível 2
- **THEN** as contagens não são recalculadas, porque não dependem do valor atual do próprio campo

#### Scenario: Voltar a um campo já aberto
- **WHEN** o usuário abre um campo, passa a outro e volta ao primeiro sem fechar o popover nem mudar a população
- **THEN** as contagens do primeiro campo não são recalculadas

#### Scenario: Reabrir o popover
- **WHEN** o usuário fecha e reabre o popover Filtros
- **THEN** as contagens são refeitas

### Requirement: Sem contagem por valor na Árvore
Na visão Árvore o popover Filtros SHALL NOT mostrar contagem por valor, porque as linhas da árvore (pais e subtasks) são outra população e o número seria enganoso; nas visões Board e Unificado a contagem SHALL aparecer.

#### Scenario: Sem contagem na Árvore
- **WHEN** a visão é Árvore e o usuário abre um campo no popover Filtros
- **THEN** os valores aparecem sem número e sem esmaecimento; nas visões Board e Unificado a contagem aparece
