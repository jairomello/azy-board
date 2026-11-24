# Spec Delta

## MODIFIED Requirements

### Requirement: Densidade do Board controla cabeçalho e cards
O Board SHALL manter uma preferência única de densidade com os estados Confortável e Compacta. Confortável SHALL usar a composição visual alinhada ao protótipo; Compacta SHALL reduzir espaçamento e altura do cabeçalho e dos cards sem mudar a identidade visual, ocultar controles ou alterar filtros e visualização. O controle SHALL ficar no menu `Exibir` da barra do board, como opções Confortável e Compacta com `aria-pressed` e rótulos traduzidos em PT-BR, EN e ES.

#### Scenario: Padrão preservado
- **WHEN** usuário abre o Board sem preferência de densidade definida
- **THEN** cabeçalho, canvas, colunas e cards usam o layout confortável alinhado ao protótipo

#### Scenario: Acionar densidade compacta
- **WHEN** usuário alterna para Compacta
- **THEN** o cabeçalho e os cards ficam mais densos em conjunto, conservando filtros, visualização e paleta ativa

#### Scenario: Retornar a Confortável
- **WHEN** usuário alterna para Confortável
- **THEN** espaçamentos e regiões completas retornam sem perder filtros ou estado de visualização

#### Scenario: Controle no menu Exibir
- **WHEN** usuário abre o menu Exibir em qualquer visualização
- **THEN** a densidade aparece com as opções Confortável e Compacta, e a barra não tem mais um botão separado de densidade
