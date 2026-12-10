## Purpose

Definir os filtros, controles de visualização e regras de ocultação aplicados ao conteúdo do Board.

## Requirements

### Requirement: Filtros e opções no toolbar do board
O sistema SHALL exibir filtros de conteúdo em um painel acionado pelo botão `Filtros` da command bar. O painel SHALL conter Squad, Módulo, Sprint, Responsável, Autor, Centro de Custo, Versão, Prioridade, Status, tipos e tags. Os filtros de Sprint, Versão, Responsável, Autor e Centro de Custo SHALL oferecer duas opções distintas de estado vazio: uma opção neutra de "sem filtro" (`value=""`), rotulada com o nome do campo (`Sprint`, `Versão`, `Responsável`, `Autor`, `Centro de custo`), e uma opção de valor vazio (`value="__empty__"`), rotulada `Sem sprint`, `Sem versão`, `Não atribuído`, `Sem autor` e `Sem centro de custo`, respectivamente. Quando não houver itens de catálogo, os controles SHALL permanecer visíveis exibindo a indicação neutra, sem permitir seleção de valor vazio inexistente. Sprint SHALL listar `PROPOSED`, `OPEN` e `CLOSED` quando houver sprints. Os controles de visualização SHALL estar no menu separado `Exibir` (antigo `Opções`).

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
- **WHEN** o usuário clica em "Limpar filtros" no painel Filtros
- **THEN** os filtros de conteúdo são removidos
- **AND** `showSubtasks`, `storyDisplay`, `moduleViewMode`, `hideEmptyEpics` e `hideEmptyStories` são preservados
- **AND** o `localStorage` é atualizado

#### Scenario: Indicador de filtro ativo
- **WHEN** pelo menos um filtro de conteúdo está ativo
- **THEN** um indicador visual (contagem ou ponto) é exibido no botão Filtros

#### Scenario: Alternar modo de módulos
- **WHEN** o usuário alterna entre `Hierarquia` e `Abas` no menu Exibir
- **THEN** o Board preserva os filtros aplicados e restaura o modo selecionado ao recarregar o projeto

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
