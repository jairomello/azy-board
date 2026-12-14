# notification-center Specification

## Purpose
Manter um histórico durável de notificações por destinatário, exposto por um sino global com listagem completa, detalhe, estado de leitura e prazo de retenção visível, respeitando isolamento de tenant e acesso ao projeto.

## Requirements

### Requirement: Notificação persistida por destinatário

Toda notificação gerada para um usuário SHALL possuir registro in-app persistido, criado a partir de um snapshot imutável do evento (tipo, ator, projeto, item, resumo e referência de link). O registro SHALL sobreviver à falha de qualquer entrega externa e SHALL ser escopado por tenant e destinatário, sem depender do estado atual do item para renderizar o conteúdo original.

#### Scenario: E-mail enviado possui registro no sino
- **WHEN** uma notificação elegível é entregue por e-mail
- **THEN** existe um registro in-app correspondente ao mesmo evento e destinatário, visível no sino

#### Scenario: Falha de e-mail preserva o registro
- **WHEN** o provedor de e-mail rejeita ou não entrega a mensagem
- **THEN** o registro in-app permanece disponível e a falha é registrada apenas na entrega externa

#### Scenario: Snapshot não muda com o item
- **WHEN** o card é renomeado, movido ou excluído após a notificação
- **THEN** o detalhe continua exibindo o resumo e os dados do instante em que o evento ocorreu

#### Scenario: Evento duplicado não duplica registro
- **WHEN** a mesma ocorrência é processada mais de uma vez para o mesmo destinatário
- **THEN** existe apenas um registro in-app para aquela ocorrência

### Requirement: Sino global de notificações

O shell autenticado SHALL exibir um sino no topo da aplicação, global entre projetos, com contador de notificações não lidas e lista resumida das mais recentes. O sino SHALL ser acionável por teclado, expor rótulo acessível com a contagem, refletir mudanças sem recarregar a página e oferecer atalho para a lista completa.

#### Scenario: Contador de não lidas
- **WHEN** o usuário possui notificações não lidas
- **THEN** o sino exibe a contagem exata, ou um indicador de excesso quando o valor exceder o limite visual

#### Scenario: Abrir o sino
- **WHEN** o usuário aciona o sino
- **THEN** são exibidas as notificações não lidas mais recentes, com atalho para ver todas

#### Scenario: Sem notificações não lidas
- **WHEN** o usuário não possui notificações não lidas
- **THEN** o sino não exibe contagem e apresenta um estado vazio explicativo ao ser aberto

#### Scenario: Atualização sem recarregar
- **WHEN** uma nova notificação é gerada enquanto a aplicação está aberta
- **THEN** o contador e a lista do sino são atualizados sem recarregar a página

#### Scenario: Acessibilidade do sino
- **WHEN** o usuário navega por teclado ou leitor de tela
- **THEN** consegue focar, abrir e percorrer o sino e recebe o rótulo com a quantidade de não lidas

### Requirement: Lista completa com filtros e paginação

A tela de notificações SHALL listar todas as notificações retidas, lidas e não lidas, da mais recente para a mais antiga, com paginação por cursor, filtro por estado de leitura e por projeto. A tela SHALL apresentar estado vazio explicativo e SHALL NOT interromper a navegação quando não houver resultados.

#### Scenario: Lista inclui lidas e não lidas
- **WHEN** o usuário abre a lista completa sem filtro
- **THEN** são exibidas notificações lidas e não lidas em ordem cronológica decrescente

#### Scenario: Filtrar por não lidas
- **WHEN** o usuário seleciona o filtro de não lidas
- **THEN** apenas notificações não lidas são exibidas e o filtro permanece aplicado ao paginar

#### Scenario: Paginação por cursor
- **WHEN** o usuário carrega mais resultados
- **THEN** a próxima página continua a partir do último item exibido, sem repetir ou pular registros

#### Scenario: Filtro por projeto
- **WHEN** o usuário seleciona um projeto
- **THEN** apenas notificações daquele projeto são exibidas, mantendo o filtro de leitura escolhido

#### Scenario: Lista vazia
- **WHEN** não existe notificação para os filtros aplicados
- **THEN** a tela exibe estado vazio explicativo com caminho para remover os filtros

### Requirement: Detalhe da notificação

Cada notificação SHALL permitir abrir seus detalhes quando houver conteúdo adicional, exibindo o resumo do snapshot, ator, projeto, item e data. Quando o item referenciado ainda existir e o usuário mantiver acesso, o detalhe SHALL oferecer link para o card; caso contrário, SHALL informar a indisponibilidade sem quebrar a tela. Texto de origem não confiável SHALL ser exibido de forma segura, sem execução de marcação.

#### Scenario: Abrir detalhe com link disponível
- **WHEN** o usuário abre uma notificação cujo card existe e é acessível
- **THEN** o detalhe exibe os dados do snapshot e um link que abre o card no contexto correto

#### Scenario: Item excluído
- **WHEN** o card referenciado foi excluído
- **THEN** o detalhe exibe o resumo original e informa que o item não está mais disponível, sem link quebrado

#### Scenario: Acesso ao projeto revogado
- **WHEN** o usuário perdeu acesso ao projeto do item
- **THEN** o detalhe não revela o conteúdo do card e informa a indisponibilidade

#### Scenario: Conteúdo não confiável é escapado
- **WHEN** o resumo contém marcação ou script enviados pelo conteúdo do usuário
- **THEN** o detalhe exibe texto seguro, sem interpretar tags ou executar código

#### Scenario: Notificação sem detalhe adicional
- **WHEN** a notificação não possui conteúdo além do resumo
- **THEN** a ação de detalhe não é oferecida e o resumo permanece legível na lista

### Requirement: Estado de leitura por usuário

O sistema SHALL permitir marcar uma notificação como lida e marcar todas como lidas. Abrir o detalhe de uma notificação não lida SHALL marcá-la como lida. As operações SHALL ser idempotentes, restritas ao destinatário autenticado e refletidas imediatamente no contador do sino.

#### Scenario: Marcar uma notificação como lida
- **WHEN** o usuário aciona a marcação de leitura em uma notificação não lida
- **THEN** a notificação passa a lida e o contador do sino é decrementado

#### Scenario: Marcar todas como lidas
- **WHEN** o usuário aciona "marcar todas como lidas"
- **THEN** todas as notificações retidas do usuário passam a lidas e o contador fica zerado

#### Scenario: Abrir o detalhe marca como lida
- **WHEN** o usuário abre o detalhe de uma notificação não lida
- **THEN** ela é marcada como lida e o contador é atualizado

#### Scenario: Operação idempotente
- **WHEN** a mesma marcação de leitura é repetida ou concorrente
- **THEN** o estado permanece lido, sem erro e sem alterar o contador além do esperado

#### Scenario: Marcar notificação de outro usuário
- **WHEN** uma requisição tenta marcar como lida uma notificação de outro destinatário
- **THEN** a operação é negada sem alterar o estado e sem revelar o conteúdo

### Requirement: Expurgo respeitado e visível

As telas de listagem de notificações SHALL informar o prazo máximo de retenção configurado e a data limite de consulta. Notificações expiradas SHALL NOT ser retornadas em listas nem acessíveis por identificador direto, e o expurgo SHALL valer igualmente para lidas e não lidas.

#### Scenario: Aviso de retenção exibido
- **WHEN** o usuário abre a lista completa de notificações
- **THEN** a tela informa por quantos dias as notificações ficam disponíveis e até quando as mais antigas podem ser consultadas

#### Scenario: Notificação expirada fora da lista
- **WHEN** uma notificação ultrapassa a retenção configurada
- **THEN** ela deixa de aparecer na lista e não é contabilizada no sino

#### Scenario: Acesso direto a notificação expurgada
- **WHEN** o usuário tenta abrir pelo identificador uma notificação já expurgada
- **THEN** o sistema responde como não encontrada, sem expor conteúdo residual

#### Scenario: Não lidas também são expurgadas
- **WHEN** uma notificação nunca foi lida e ultrapassa a retenção
- **THEN** ela é removida como qualquer outra, sem bloquear o expurgo

#### Scenario: Retenção alterada pelo administrador
- **WHEN** o administrador reduz a retenção
- **THEN** o aviso exibido ao usuário reflete o novo prazo e as notificações além dele deixam de ser consultáveis

### Requirement: Isolamento e autorização

Toda leitura e escrita de notificações SHALL filtrar por tenant e pelo destinatário autenticado. Notificações vinculadas a um projeto SHALL ser exibidas apenas enquanto o usuário mantiver acesso ao projeto; a revogação SHALL ocultar notificações antigas e negar detalhe e links sem revelar conteúdo.

#### Scenario: Acesso a notificação de outro usuário
- **WHEN** um usuário tenta listar ou abrir notificação de outro destinatário do mesmo tenant
- **THEN** o sistema nega o acesso sem retornar resumo, ator ou link

#### Scenario: Acesso cross-tenant
- **WHEN** uma requisição tenta alcançar notificação de outro tenant
- **THEN** a operação é negada sem qualquer efeito ou vazamento de dados

#### Scenario: Acesso ao projeto revogado
- **WHEN** o usuário deixa de ser membro do projeto da notificação
- **THEN** as notificações daquele projeto deixam de ser listadas e o detalhe é negado

#### Scenario: Acesso restaurado dentro da retenção
- **WHEN** o usuário recupera o acesso ao projeto e a notificação ainda está retida
- **THEN** a notificação volta a ser listada normalmente
