# board-card-focus Specification

## Purpose
Permitir que o board localize e destaque um ou mais cards de forma transitória, para que links de notificação e futuras integrações apontem exatamente o item relevante sem exigir busca manual.

## Requirements

### Requirement: Contrato de foco por URL e evento

O board SHALL aceitar um foco de um ou mais cards por parâmetro de URL `focus`, com IDs separados por vírgula, e SHALL oferecer um evento de UI equivalente para integrações em tempo de execução. O foco SHALL ser transitório, SHALL NOT alterar dados do projeto e SHALL NOT ser persistido em `localStorage` ou nas preferências do board. IDs inválidos, repetidos ou de outro projeto SHALL ser descartados.

#### Scenario: Foco único por URL
- **WHEN** o board abre com `?focus=<cardId>` de um card do projeto
- **THEN** o card é localizado e destacado

#### Scenario: Foco múltiplo por URL
- **WHEN** o board abre com `?focus=<id1>,<id2>`
- **THEN** os cards válidos são destacados e a interface informa quantos estão em foco

#### Scenario: IDs repetidos ou inválidos
- **WHEN** a URL contém IDs repetidos, malformados ou de outro projeto
- **THEN** entradas inválidas são ignoradas sem erro e sem revelar dados de outro projeto

#### Scenario: Evento de UI
- **WHEN** uma integração dispara o evento de foco com uma lista de cards
- **THEN** o board aplica o mesmo comportamento da URL, sem recarregar a página

#### Scenario: Sem persistência
- **WHEN** o usuário recarrega o board após dispensar o foco
- **THEN** nenhum destaque é restaurado automaticamente

### Requirement: Localização e ajuste automático da visão

Ao receber um foco, o board SHALL garantir que os cards alvo estejam visíveis: limpar busca e filtros conflitantes, remover recorte fixado que os exclua, abrir coluna recolhida quando aplicável e, se a visão atual não suportar o destaque, alternar temporariamente para o Kanban. Os ajustes SHALL ser temporários e revertidos ao dispensar o foco, preservando a configuração anterior do usuário. O board SHALL informar quando precisou ajustar a visão.

#### Scenario: Card oculto por busca
- **WHEN** o card alvo não aparece por causa da busca atual
- **THEN** a busca é suspensa temporariamente, o card aparece e o ajuste é informado

#### Scenario: Card oculto por filtro
- **WHEN** o card alvo é excluído por um filtro do board
- **THEN** os filtros conflitantes são suspensos temporariamente e o card é exibido

#### Scenario: Recorte fixado
- **WHEN** um recorte fixado de resultado não inclui o card alvo
- **THEN** o recorte é suspenso temporariamente para permitir o foco

#### Scenario: Coluna recolhida
- **WHEN** o card alvo está em uma coluna recolhida
- **THEN** a coluna é aberta para exibir o card

#### Scenario: Visão sem suporte a destaque
- **WHEN** o board está em uma visão que não exibe o destaque e recebe um foco
- **THEN** alterna temporariamente para o Kanban, destaca os cards e restaura a visão anterior ao dispensar

#### Scenario: Restauração ao dispensar
- **WHEN** o foco é dispensado
- **THEN** busca, filtros, recorte, visão e colunas voltam ao estado anterior ao foco

### Requirement: Destaque visual e navegação entre cards

O board SHALL rolar até o primeiro card focado e aplicar destaque visual distinto em todos os alvos, com contador e controles para navegar entre eles. O destaque SHALL NOT abrir o modal automaticamente nem alterar o card. A interface SHALL anunciar o foco para tecnologias assistivas e SHALL respeitar `prefers-reduced-motion`, reduzindo ou removendo animações sem perder a indicação visual.

#### Scenario: Rolar até o card
- **WHEN** o foco é aplicado
- **THEN** o board rola até o primeiro card e o mantém visível

#### Scenario: Destaque sem modal
- **WHEN** um card é focado
- **THEN** ele recebe o destaque visual, mas o modal de detalhe permanece fechado até o usuário abrir o card

#### Scenario: Navegação em foco múltiplo
- **WHEN** há mais de um card em foco
- **THEN** o usuário pode avançar e voltar entre os alvos, com indicação de posição e rolagem para o card atual

#### Scenario: Movimento reduzido
- **WHEN** o usuário prefere movimento reduzido
- **THEN** o foco é aplicado sem animação de pulso, mantendo contorno, rótulo e rolagem instantânea

#### Scenario: Leitor de tela
- **WHEN** o foco é aplicado ou alterado
- **THEN** uma região acessível anuncia o card e a posição no conjunto

### Requirement: Dispensa do foco

O foco SHALL ser dispensado com `Esc`, com clique fora dos cards em foco ou por ação explícita de fechar. A dispensa SHALL remover o destaque, limpar o parâmetro `focus` da URL sem recarregar a página e restaurar a visão anterior. Interações dentro do card focado SHALL NOT dispensar o foco.

#### Scenario: Esc
- **WHEN** o usuário pressiona `Esc` com o foco ativo e nenhum modal aberto
- **THEN** o foco é removido e a visão anterior é restaurada

#### Scenario: Clique fora
- **WHEN** o usuário clica em uma área do board fora dos cards em foco
- **THEN** o foco é removido sem abrir ou alterar cards

#### Scenario: Clique no card
- **WHEN** o usuário interage com o próprio card focado
- **THEN** o foco permanece ativo

#### Scenario: Modal aberto
- **WHEN** um modal está aberto e o usuário pressiona `Esc`
- **THEN** o `Esc` pertence ao modal e o foco do board é preservado

### Requirement: Alvos indisponíveis

Se um card alvo não existir, estiver arquivado, tiver sido removido ou não estiver acessível ao usuário, o board SHALL ignorá-lo, manter o foco nos alvos válidos e informar quantos não puderam ser exibidos, sem revelar título ou conteúdo de card inacessível. Se nenhum alvo for válido, o board SHALL informar que o card não foi encontrado e SHALL NOT ajustar a visão.

#### Scenario: Um alvo inválido entre vários
- **WHEN** parte dos IDs não corresponde a cards visíveis
- **THEN** os válidos são focados e a interface informa quantos ficaram de fora

#### Scenario: Nenhum alvo válido
- **WHEN** todos os IDs são inválidos ou inacessíveis
- **THEN** nenhum destaque é aplicado, a visão não muda e o usuário recebe uma mensagem genérica

#### Scenario: Card arquivado
- **WHEN** o card alvo está arquivado
- **THEN** ele não é exibido pelo foco e a mensagem não revela seu conteúdo

### Requirement: Integração com notificações

O link de “abrir o card” das notificações SHALL apontar para o foco do card no board. Ao abrir uma notificação com card, o board SHALL aplicar o foco definido nesta capability sem abrir o modal automaticamente. O parâmetro legado `itemId` SHALL continuar abrindo o modal para compatibilidade com links existentes.

#### Scenario: Abrir notificação de menção
- **WHEN** o usuário clica em “abrir o card” em uma notificação com card
- **THEN** o board abre no projeto, rola até o card e o destaca

#### Scenario: Link antigo
- **WHEN** uma URL antiga usa `itemId`
- **THEN** o comportamento anterior de abrir o modal é preservado

#### Scenario: Notificação sem card
- **WHEN** a notificação não referencia um card
- **THEN** o comportamento atual do link é mantido

### Requirement: Contrato para integrações futuras

O evento de UI e o parâmetro `focus` SHALL ser documentados como contrato público para integrações, incluindo limite de IDs, formato e descarte de alvos inválidos. O Azy Agent SHALL NOT receber tool ou comando nesta change; a integração futura SHALL reutilizar o mesmo contrato.

#### Scenario: Documentação do contrato
- **WHEN** um desenvolvedor consulta a documentação do board
- **THEN** encontra formato, limite e comportamento do foco e do evento

#### Scenario: Sem tool de agente
- **WHEN** o usuário interage com o Azy Agent nesta versão
- **THEN** nenhuma nova tool de foco é exposta; a integração fica para uma change futura
