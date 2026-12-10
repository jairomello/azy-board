# Spec Delta

## MODIFIED Requirements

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

## ADDED Requirements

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
Ao escolher um campo, o popover SHALL mostrar Voltar, o nome do campo, "vários valores" ou "um valor", "Limpar" quando o campo tem valor, busca interna quando há mais de 6 opções e os valores com caixa (vários) ou rádio (um). Num campo de um valor, escolher outro SHALL substituir o atual e escolher o mesmo SHALL desmarcá-lo. O estado gravado SHALL ser idêntico ao que o painel anterior gravava para a mesma escolha, e o rótulo visível de cada valor SHALL ser o mesmo do painel anterior.

#### Scenario: Escolher campo
- **WHEN** o usuário aciona um campo no nível 1
- **THEN** o popover passa ao nível 2 daquele campo com os valores, o estado de cada um e o "Limpar" do campo quando ele tem valor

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
O popover SHALL responder a ↑/↓ (linha ativa), Enter (aciona), Backspace com busca vazia (volta ao nível 1) e Esc (fecha e devolve o foco ao botão `Filtros`). SHALL ser desenhado no `<body>` com posição fixa a partir do botão, dentro da tela em qualquer largura e acima do board e do Azy Agent, e SHALL ser exclusivo com o menu Exibir.

#### Scenario: Teclado
- **WHEN** o usuário usa ↑/↓, Enter e Backspace no popover
- **THEN** ↑/↓ movem a linha ativa (com volta), Enter aciona a linha ativa e Backspace com a busca vazia no nível 2 volta ao nível 1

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
- **WHEN** o usuário clica dentro do popover
- **THEN** o popover continua aberto
- **AND** clicar fora dele (exceto num chip ou em "+ Filtro") o fecha

#### Scenario: Exclusivo com Exibir
- **WHEN** o popover Filtros abre, pela barra ou por um chip, com o menu Exibir aberto
- **THEN** o menu Exibir fecha; abrir o Exibir fecha o popover Filtros

### Requirement: Contagem de cards por valor
Nas visões Board e Unificado, cada valor, rápido e linha "Campo › Valor" SHALL mostrar a contagem **por faceta**: quantos cards a tela mostraria com aquele valor no lugar do valor atual do campo (nos campos de vários valores, só aquele valor), considerando os OUTROS campos como estão e exatamente a população e a composição que a tela mostra naquele momento. Valores com zero SHALL ficar esmaecidos e clicáveis; a contagem SHALL ser memoizada por abertura de nível.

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

### Requirement: Sem contagem por valor na Árvore
Na visão Árvore o popover Filtros SHALL NOT mostrar contagem por valor, porque as linhas da árvore (pais e subtasks) são outra população e o número seria enganoso; nas visões Board e Unificado a contagem SHALL aparecer.

#### Scenario: Sem contagem na Árvore
- **WHEN** a visão é Árvore e o usuário abre um campo no popover Filtros
- **THEN** os valores aparecem sem número e sem esmaecimento; nas visões Board e Unificado a contagem aparece
