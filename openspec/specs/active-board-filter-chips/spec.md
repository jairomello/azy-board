## Purpose

Definir a visualização e a remoção individual dos filtros ativos no Board.

## Requirements

### Requirement: Exibir filtros ativos
O Board SHALL exibir os filtros de conteúdo ativos de forma legível e removível individualmente. Preferências de exibição (ocultar épicos/histórias vazios, mostrar subtasks, histórias como cards, módulos em abas) SHALL NOT gerar tag: elas ficam no menu Exibir, de modo que as tags, o resumo do cabeçalho compacto e o contador do botão Filtros indicam a mesma quantidade quando cada campo tem um único valor. No layout de cabeçalho completo, SHALL exibir uma linha de tags compactas entre a barra de controles e o conteúdo do Board. No modo de cabeçalho compacto, SHALL resumir os filtros ativos em um controle na barra de controles que, ao ser acionado, apresenta a lista completa com a mesma remoção individual.

#### Scenario: Nenhum filtro ativo
- **WHEN** todos os filtros estão no estado padrão
- **THEN** nenhuma linha ou resumo de filtros ativos é renderizado e o espaçamento/visual do Board permanece como antes

#### Scenario: Filtros ativos no layout completo
- **WHEN** um ou mais filtros de conteúdo estão aplicados com o cabeçalho completo
- **THEN** a linha exibe uma tag para cada filtro ativo com nome legível e indicação do valor vigente

#### Scenario: Filtros ativos no cabeçalho compacto
- **WHEN** há filtros ativos e o cabeçalho compacto está ligado
- **THEN** a barra mostra um resumo com a quantidade de filtros ativos e a lista completa fica acessível sob demanda

#### Scenario: Preferências de exibição não geram tag
- **WHEN** só preferências de exibição estão fora do padrão (por exemplo, ocultar épicos vazios ou histórias como cards)
- **THEN** nenhuma tag nem resumo de filtros é exibido e o botão Filtros não mostra contador

#### Scenario: Contagens coerentes
- **WHEN** há filtros de conteúdo ativos, cada campo com um único valor, e preferências de exibição fora do padrão
- **THEN** a quantidade de tags, o número do resumo compacto e o contador do botão Filtros são iguais e consideram só os filtros de conteúdo

#### Scenario: Campo com vários valores
- **WHEN** um campo de vários valores (status, tipos ou tags) tem mais de um valor marcado
- **THEN** as tags e o resumo compacto mostram um item por valor e o contador do botão Filtros conta o campo uma vez, como antes desta change; a change `ux-board-filtros-dois-niveis` passa a um chip por campo e iguala as três contagens

### Requirement: Remover filtro individual
Cada tag SHALL ter um botão acessível para remover somente o filtro representado, sem limpar filtros ou opções restantes, tanto no layout completo quanto na lista acessada pelo resumo do cabeçalho compacto.

#### Scenario: Remover uma tag
- **WHEN** usuário ativa o botão `x` de uma tag
- **THEN** somente o filtro daquela tag é limpo, o Board é recalculado e as demais tags continuam visíveis

#### Scenario: Remover último filtro
- **WHEN** usuário remove a última tag ativa
- **THEN** a linha ou o resumo desaparece e o Board retorna ao estado sem filtros

#### Scenario: Remover pelo resumo compacto
- **WHEN** usuário abre o resumo de filtros no cabeçalho compacto e remove uma tag
- **THEN** somente aquele filtro é limpo e o resumo passa a refletir a nova contagem

### Requirement: Catálogos, persistência e idiomas
As tags SHALL usar nomes dos catálogos disponíveis, refletir a persistência por projeto e possuir textos traduzidos em PT-BR, EN e ES.

#### Scenario: Filtro de catálogo
- **WHEN** usuário filtra por módulo, sprint, versão, squad, responsável, autor, tag ou centro de custo
- **THEN** a tag mostra o nome legível do catálogo e a remoção limpa apenas esse valor

#### Scenario: Remoção persistida
- **WHEN** usuário remove uma tag e sai do projeto
- **THEN** ao retornar o filtro removido continua limpo e os demais filtros são restaurados

#### Scenario: Navegação por teclado
- **WHEN** usuário navega pela linha ou pelo resumo usando teclado
- **THEN** cada botão `x` e o controle de resumo possuem foco visível e rótulo acessível com filtro e valor que serão removidos

### Requirement: Chip para filtro por valor vazio
Os filtros de valor vazio aplicados (Sprint, Versão, Responsável, Autor ou Centro de Custo) SHALL ser exibidos como chip com rótulo legível do estado vazio (`Sem sprint`, `Sem versão`, `Não atribuído`, `Sem autor`, `Sem centro de custo`), tanto na linha quanto no resumo do cabeçalho compacto. O estado neutro (sem filtro) SHALL NOT gerar chip.

#### Scenario: Chip de sprint vazia
- **WHEN** o filtro de Sprint está no estado de valor vazio
- **THEN** é exibido um chip com o rótulo `Sem sprint` e botão acessível de remoção

#### Scenario: Remover chip de valor vazio
- **WHEN** o usuário remove o chip de valor vazio de um campo
- **THEN** somente esse campo volta ao estado neutro, o Board é recalculado e os demais chips permanecem

#### Scenario: Estado neutro sem chip
- **WHEN** o filtro de um campo está no estado neutro
- **THEN** nenhum chip é exibido para esse campo

#### Scenario: Múltiplos filtros de valor vazio
- **WHEN** mais de um campo está no estado de valor vazio
- **THEN** é exibido um chip para cada campo, cada um removível independentemente

### Requirement: Chip do filtro de última alteração

O filtro de alteração ativo SHALL ser exibido como chip removível com o rótulo legível da janela selecionada (por exemplo, "Alterados: último dia"), tanto na linha de filtros ativos quanto no resumo do cabeçalho compacto, com textos em PT-BR, EN e ES. O estado neutro SHALL NOT gerar chip.

#### Scenario: Chip exibido com rótulo da janela

- **WHEN** uma janela de alteração está aplicada
- **THEN** um chip com o rótulo legível da janela é exibido com botão acessível de remoção

#### Scenario: Remover o chip

- **WHEN** o usuário aciona o botão de remoção do chip
- **THEN** somente o filtro de alteração volta ao estado neutro, o Board é recalculado e os demais chips permanecem

#### Scenario: Estado neutro sem chip

- **WHEN** a dimensão de alteração está no estado neutro
- **THEN** nenhum chip de alteração é exibido

#### Scenario: Fuso e idioma

- **WHEN** o chip é renderizado em qualquer idioma suportado
- **THEN** o rótulo da janela é traduzido sem expor detalhes internos de cálculo
