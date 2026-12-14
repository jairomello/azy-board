# notification-project-eligibility Specification

## Purpose
Definir quais projetos participam das notificações e das rotinas do módulo, garantindo que apenas projetos ativos/vigentes gerem avisos e que arquivados ou equivalentes fiquem fora sem afetar o histórico.

## Requirements

### Requirement: Regra única de elegibilidade de projeto

O sistema SHALL classificar cada projeto como elegível ou inelegível para notificações por uma única regra de domínio compartilhada. Projetos arquivados SHALL ser inelegíveis. Projetos sem classificação conhecida SHALL ser tratados como inelegíveis (fail-closed). A regra SHALL ser a única fonte usada por expansão, scanner de prazos, boletim, dispatcher e listas de filtro por projeto.

#### Scenario: Projeto ativo
- **WHEN** o projeto não está arquivado e não possui estado que o encerre
- **THEN** ele é elegível e participa normalmente das notificações

#### Scenario: Projeto arquivado
- **WHEN** o projeto está arquivado
- **THEN** ele é inelegível para novas notificações e para as rotinas do módulo

#### Scenario: Estado desconhecido
- **WHEN** um projeto apresenta estado que a regra não reconhece como ativo/vigente
- **THEN** ele é tratado como inelegível, sem gerar notificações

#### Scenario: Regra consistente entre superfícies
- **WHEN** a elegibilidade é consultada pela expansão, scanner, boletim, dispatcher ou lista de filtros
- **THEN** todas usam a mesma classificação e chegam ao mesmo resultado para o mesmo projeto

### Requirement: Arquivamento com aviso final e silêncio posterior

O arquivamento de um projeto SHALL permitir apenas o aviso de que o projeto foi arquivado como última notificação do projeto. Depois desse evento, nenhuma nova notificação, entrega ou alerta de projeto SHALL ser gerado para ninguém. Entregas de e-mail ainda pendentes do projeto no momento do arquivamento SHALL ser suprimidas, sem envio, e as já enviadas SHALL permanecer no histórico. A supressão SHALL ser idempotente e registrar motivo sanitizado.

#### Scenario: Aviso de arquivamento
- **WHEN** um projeto elegível é arquivado
- **THEN** o evento de arquivamento pode gerar a última notificação aos envolvidos, conforme a régua vigente

#### Scenario: Evento posterior ao arquivamento
- **WHEN** qualquer outro evento notificável ocorre em projeto já arquivado
- **THEN** nenhuma notificação ou entrega é criada para ele

#### Scenario: Entrega pendente no arquivamento
- **WHEN** o projeto é arquivado com entregas de e-mail pendentes
- **THEN** essas entregas são marcadas como suprimidas e não são enviadas

#### Scenario: Repetição da supressão
- **WHEN** o arquivamento ou a supressão é repetido
- **THEN** o resultado permanece o mesmo, sem duplicar registros ou enviar e-mail

#### Scenario: Falha na supressão
- **WHEN** a limpeza de pendentes falha durante o arquivamento
- **THEN** o projeto continua inelegível e o dispatcher ainda impede o envio ao revalidar a elegibilidade

### Requirement: Rotinas ignoram projetos inelegíveis

A expansão de eventos SHALL descartar eventos de projeto inelegível antes de resolver destinatários e preferências, exceto o evento de arquivamento. O scanner de prazos SHALL NOT varrer itens de projeto inelegível. O boletim SHALL NOT incluir notificações de projeto inelegível. O dispatcher SHALL revalidar a elegibilidade do projeto antes de cada envio e suprimir a entrega quando o projeto estiver inelegível.

#### Scenario: Expansão de evento em projeto arquivado
- **WHEN** um evento pendente de projeto arquivado é expandido
- **THEN** ele é marcado como processado sem criar notificações nem entregas

#### Scenario: Scanner de prazos
- **WHEN** o scanner executa com projetos arquivados que possuem itens vencidos
- **THEN** nenhum evento de prazo é emitido para esses projetos

#### Scenario: Boletim
- **WHEN** o boletim é composto para um usuário com notificações antigas de projeto agora arquivado
- **THEN** essas notificações não entram no boletim

#### Scenario: Dispatcher
- **WHEN** uma entrega de projeto arquivado chega à rodada de envio
- **THEN** ela é suprimida sem chamar o provedor de e-mail

#### Scenario: Evento sem projeto
- **WHEN** o evento é de escopo de tenant/conta, sem projeto associado
- **THEN** ele não é afetado pela elegibilidade de projeto

### Requirement: Histórico, desarquivamento e filtros por projeto

Notificações já recebidas de projeto arquivado SHALL permanecer visíveis, contadas e consultáveis até o expurgo, sem alteração retroativa. Desarquivar SHALL tornar o projeto novamente elegível para novos eventos; entregas suprimidas SHALL NOT ser reenviadas automaticamente. A lista de filtros por projeto SHALL exibir apenas projetos elegíveis, e alternar um projeto inelegível SHALL responder como inexistente.

#### Scenario: Histórico após arquivamento
- **WHEN** o usuário abre o sino ou a lista após o projeto ser arquivado
- **THEN** as notificações existentes daquele projeto continuam visíveis e contadas

#### Scenario: Desarquivamento
- **WHEN** o projeto é desarquivado
- **THEN** novos eventos do projeto voltam a gerar notificações conforme a régua e o filtro do usuário

#### Scenario: Entregas suprimidas não voltam
- **WHEN** o projeto é desarquivado após ter entregas suprimidas
- **THEN** essas entregas não são reenviadas automaticamente

#### Scenario: Lista de filtros
- **WHEN** o usuário abre a lista de projetos para configurar notificações
- **THEN** apenas projetos elegíveis aparecem, inclusive após um projeto ser arquivado

#### Scenario: Alternância em projeto inelegível
- **WHEN** o usuário tenta ligar ou desligar um projeto arquivado
- **THEN** a API responde como recurso inexistente, sem revelar dados do projeto

### Requirement: Preparação para estados futuros de projeto

A classificação SHALL ser extensível por um único ponto de domínio. Quando o projeto passar a ter status ou situação, somente estados explicitamente classificados como ativos/vigentes serão elegíveis; estados concluídos, paralisados, cancelados, arquivados e equivalentes serão inelegíveis. Adicionar um novo estado SHALL exigir apenas atualizar essa classificação e seus testes, sem alterar expansão, scanner, boletim ou dispatcher.

#### Scenario: Novo estado ativo
- **WHEN** um novo estado de projeto é classificado como ativo/vigente
- **THEN** projetos nesse estado passam a ser elegíveis sem mudanças nas rotinas

#### Scenario: Novo estado encerrado
- **WHEN** um novo estado de projeto é classificado como concluído, paralisado, cancelado ou equivalente
- **THEN** projetos nesse estado ficam inelegíveis e deixam de gerar notificações

#### Scenario: Estado não mapeado
- **WHEN** um estado novo aparece sem classificação explícita
- **THEN** ele é inelegível por padrão e não gera notificações até ser classificado
