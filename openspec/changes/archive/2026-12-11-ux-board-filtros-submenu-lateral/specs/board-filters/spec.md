# Spec Delta

## MODIFIED Requirements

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
