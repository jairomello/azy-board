# Spec Delta

## REMOVED Requirements

### Requirement: Exibir filtros ativos
**Reason**: A linha passa a ter um chip por campo, e não um por valor: "a linha exibe uma tag para cada filtro ativo" deixa de valer para campos de vários valores (status, tipos e tags).
**Migration**: Substituído pelo requisito "Exibir filtros ativos por campo", que mantém os cenários de linha vazia, cabeçalho compacto, preferências de exibição sem tag e contagens coerentes.

### Requirement: Remover filtro individual
**Reason**: O × do chip passa a remover o campo inteiro (todos os valores dele), com "Desfazer" no toast; remover um valor só de um campo de vários valores passa a ser feito no nível 2 do popover Filtros.
**Migration**: Substituído pelos requisitos "Remover o campo pelo chip com Desfazer" e "Chip abre o campo no popover". O estado salvo em `board-filters:{projectId}` não muda.

### Requirement: Catálogos, persistência e idiomas
**Reason**: O cenário "Filtro de catálogo" dizia que a remoção limpa "apenas esse valor"; com um chip por campo, a remoção limpa o campo, e o chip de tags mostra todas as tags do campo.
**Migration**: Substituído pelo requisito "Catálogos, persistência e idiomas dos chips por campo", com os mesmos cenários de catálogo, persistência e teclado ajustados ao chip por campo.

## ADDED Requirements

### Requirement: Exibir filtros ativos por campo
O Board SHALL exibir os filtros de conteúdo ativos com **um chip por campo** ("Campo: valor 1, valor 2"), na ordem dos campos do popover Filtros, numa linha entre a barra e o conteúdo; no cabeçalho compacto, SHALL resumi-los num controle da barra que apresenta os mesmos chips. Preferências de exibição SHALL NOT gerar chip, de modo que chips, resumo compacto e contador do botão Filtros indicam a mesma quantidade.

#### Scenario: Nenhum filtro ativo
- **WHEN** todos os filtros estão no estado padrão
- **THEN** nenhuma linha ou resumo de filtros ativos é renderizado e o espaçamento/visual do Board permanece como antes

#### Scenario: Um chip por campo no layout completo
- **WHEN** um ou mais filtros de conteúdo estão aplicados com o cabeçalho completo
- **THEN** a linha exibe um chip para cada campo com valor, com o nome legível do campo e os valores vigentes

#### Scenario: Vários valores no mesmo chip
- **WHEN** dois status estão marcados
- **THEN** a linha exibe um único chip de Status com os dois valores, e não dois chips

#### Scenario: Muitos valores
- **WHEN** a lista de valores de um campo não cabe no chip
- **THEN** o chip mostra "N selecionados" e a lista completa fica no título e no nome acessível

#### Scenario: Filtros ativos no cabeçalho compacto
- **WHEN** há filtros ativos e o cabeçalho compacto está ligado
- **THEN** a barra mostra um resumo com a quantidade de campos filtrados e os mesmos chips por campo ficam acessíveis sob demanda

#### Scenario: Resumo compacto dentro da tela
- **WHEN** o usuário abre o resumo compacto em qualquer largura de tela (inclusive 768 e 1024 px)
- **THEN** a caixa é desenhada com posição fixa a partir do botão, sem passar da borda direita (em telas estreitas, com 16 px de margem), e todos os chips, botões `x`, "+ Filtro" e "Limpar tudo" ficam alcançáveis

#### Scenario: Preferências de exibição não geram tag
- **WHEN** só preferências de exibição estão fora do padrão (por exemplo, ocultar épicos vazios ou histórias como cards)
- **THEN** nenhum chip nem resumo de filtros é exibido e o botão Filtros não mostra contador

#### Scenario: Contagens coerentes
- **WHEN** há filtros de conteúdo ativos e preferências de exibição fora do padrão
- **THEN** a quantidade de chips, o número do resumo compacto e o contador do botão Filtros são iguais e consideram só os campos de conteúdo com valor

### Requirement: Chip abre o campo no popover
Clicar num chip SHALL abrir o popover Filtros diretamente no nível 2 do campo daquele chip. Clicar de novo no chip do campo aberto SHALL fechar o popover, e clicar no chip de outro campo SHALL trocar o campo sem fechar. O clique num chip SHALL NOT contar como "clique fora" do popover.

#### Scenario: Editar pelo chip
- **WHEN** o usuário clica no chip "Status: Não iniciada"
- **THEN** o popover Filtros abre no nível 2 de Status, com "Não iniciada" marcado

#### Scenario: Fechar pelo mesmo chip
- **WHEN** o popover está aberto no campo de um chip e o usuário clica nesse chip
- **THEN** o popover fecha

#### Scenario: Editar pelo resumo compacto
- **WHEN** o usuário abre o resumo compacto e clica num chip
- **THEN** o resumo fecha e o popover Filtros abre no nível 2 daquele campo

### Requirement: Remover o campo pelo chip com Desfazer
Cada chip SHALL ter um botão × acessível que remove o campo inteiro (todos os valores dele), sem tocar nos demais campos nem nas preferências de exibição, tanto na linha quanto no resumo compacto. Após a remoção, o sistema SHALL mostrar um toast com "Desfazer", que devolve só aquele campo ao valor anterior, por cima do estado atual. O "Desfazer" SHALL valer só no projeto de origem e enquanto o board dele estiver aberto: ao trocar de projeto ou sair do board (por exemplo, para o Dashboard) o toast é descartado e o "Desfazer" não grava nada em nenhum projeto.

#### Scenario: Remover um campo
- **WHEN** o usuário aciona o × do chip de Status com dois status marcados
- **THEN** o filtro de Status volta ao neutro, o Board é recalculado e os demais chips continuam visíveis

#### Scenario: Desfazer a remoção
- **WHEN** o usuário aciona "Desfazer" no toast depois de remover um campo e de mudar outro filtro
- **THEN** só o campo removido volta ao valor anterior; a outra mudança permanece

#### Scenario: Desfazer restrito ao projeto de origem
- **WHEN** o usuário remove um campo no projeto A, vai para o projeto B e aciona o "Desfazer" (ou ele chega atrasado)
- **THEN** o toast do projeto A é descartado na troca, e nada é gravado no projeto B nem no A

#### Scenario: Desfazer descartado ao sair do board
- **WHEN** o usuário remove um campo, sai do board (por exemplo, para o Dashboard) e aciona o "Desfazer" (ou volta ao board)
- **THEN** o toast é descartado ao sair, nada é gravado e o campo continua removido ao voltar

#### Scenario: Remover último filtro
- **WHEN** o usuário remove o último chip
- **THEN** a linha ou o resumo desaparece e o Board retorna ao estado sem filtros

#### Scenario: Remover pelo resumo compacto
- **WHEN** o usuário abre o resumo de filtros no cabeçalho compacto e remove um chip
- **THEN** somente aquele campo é limpo e o resumo passa a refletir a nova contagem

### Requirement: Adicionar filtro e Limpar tudo na linha de chips
Ao fim da linha de chips, o sistema SHALL oferecer "+ Filtro", que abre o popover Filtros no nível 1, e "Limpar tudo", que limpa todos os filtros de conteúdo preservando as preferências de exibição e oferece "Desfazer" no toast. O "Desfazer" do "Limpar tudo" SHALL devolver só os campos de conteúdo (preferências de Exibir mudadas depois continuam como estão) e SHALL valer só no projeto de origem.

#### Scenario: Mais um filtro
- **WHEN** o usuário aciona "+ Filtro"
- **THEN** o popover Filtros abre no nível 1 com o foco na busca

#### Scenario: Limpar tudo com Desfazer
- **WHEN** o usuário aciona "Limpar tudo" na linha de chips e depois "Desfazer" no toast
- **THEN** os filtros de conteúdo são limpos e depois restaurados, sem mudar as preferências de exibição

#### Scenario: Desfazer do Limpar tudo depois de mudar o Exibir
- **WHEN** o usuário aciona "Limpar tudo", muda uma preferência no menu Exibir e depois aciona "Desfazer"
- **THEN** os filtros de conteúdo voltam e a preferência mudada depois continua como o usuário deixou

### Requirement: Catálogos, persistência e idiomas dos chips por campo
Os chips SHALL usar nomes dos catálogos disponíveis (pessoas em duas partes, com o nome completo no título), refletir a persistência por projeto e possuir textos traduzidos em PT-BR, EN e ES.

#### Scenario: Filtro de catálogo
- **WHEN** usuário filtra por módulo, sprint, versão, squad, responsável, autor, tag ou centro de custo
- **THEN** o chip mostra o nome legível do catálogo e a remoção limpa apenas esse campo

#### Scenario: Remoção persistida
- **WHEN** usuário remove um chip e sai do projeto
- **THEN** ao retornar o campo removido continua limpo e os demais filtros são restaurados

#### Scenario: Navegação por teclado
- **WHEN** usuário navega pela linha ou pelo resumo usando teclado
- **THEN** cada chip, cada botão `x`, "+ Filtro", "Limpar tudo" e o controle de resumo possuem foco visível e rótulo acessível com o campo e os valores
