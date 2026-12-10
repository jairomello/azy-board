# Spec Delta

## MODIFIED Requirements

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

