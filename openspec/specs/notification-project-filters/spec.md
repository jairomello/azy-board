# notification-project-filters Specification

## Purpose
Permitir que o usuário limite globalmente de quais projetos deseja receber notificações, com padrão em todos os projetos em que participa e uma lista simples de ligar/desligar por projeto.

## Requirements

### Requirement: Filtro global de projetos com padrão habilitado

O sistema SHALL manter, por usuário e tenant, uma seleção global de projetos para recebimento de notificações. A mesma seleção SHALL valer para todos os itens da régua e para todos os canais suportados, sem configuração projeto × evento. Ausência de escolha SHALL significar todos os projetos em que o usuário participa habilitados. Projetos em que o usuário passa a participar depois SHALL entrar habilitados automaticamente.

#### Scenario: Usuário sem configuração
- **WHEN** o usuário nunca ajustou o filtro de projetos
- **THEN** ele recebe notificações de todos os projetos em que participa

#### Scenario: Desligar um projeto
- **WHEN** o usuário desliga um projeto na lista
- **THEN** novas notificações daquele projeto deixam de ser geradas para ele, mantendo os demais projetos inalterados

#### Scenario: Religar um projeto
- **WHEN** o usuário religa um projeto previamente desligado
- **THEN** novas notificações daquele projeto voltam a ser geradas para ele

#### Scenario: Novo projeto ou nova participação
- **WHEN** o usuário passa a participar de um projeto que nunca configurou
- **THEN** o projeto aparece habilitado por padrão e não exige ação do usuário

#### Scenario: Seleção vale para todos os itens
- **WHEN** o usuário desliga um projeto
- **THEN** a decisão vale para todos os itens da régua naquele projeto, sem exceção por evento

### Requirement: Aplicação do filtro no sino e no e-mail

O filtro SHALL ser aplicado no momento em que uma nova notificação é gerada. Projeto desligado SHALL NOT criar notificação in-app nem entrega de e-mail. Notificações já recebidas de um projeto desligado SHALL permanecer visíveis e consultáveis até o expurgo, sem alteração de leitura ou contador retroativo. O filtro SHALL NOT afetar notificações de escopo de conta, segurança ou alertas operacionais do tenant que não pertençam a um projeto.

#### Scenario: Evento de projeto desligado
- **WHEN** ocorre um evento notificável em projeto desligado pelo usuário
- **THEN** nenhuma notificação in-app e nenhuma entrega de e-mail são criadas para ele

#### Scenario: Evento de projeto habilitado
- **WHEN** ocorre um evento notificável em projeto habilitado e o item da régua permite o canal
- **THEN** a notificação in-app é criada e, se o e-mail estiver ativo, a entrega é enfileirada

#### Scenario: Histórico permanece
- **WHEN** o usuário desliga um projeto que já possui notificações
- **THEN** as notificações existentes continuam na lista, no contador e no detalhe até o expurgo

#### Scenario: Boletim
- **WHEN** o boletim é composto após o projeto ser desligado
- **THEN** notificações antigas daquele projeto não são incluídas em novos boletins, pois nenhuma nova notificação foi gerada

#### Scenario: Alerta operacional
- **WHEN** um incidente operacional do tenant gera alerta sem projeto associado
- **THEN** o alerta chega a ADMIN/ROOT independentemente do filtro de projetos

### Requirement: Interação com itens obrigatórios e acesso

Itens marcados como obrigatórios SHALL seguir o filtro de projetos: projeto desligado não gera notificação obrigatória daquele projeto. O filtro SHALL NOT conceder acesso: o usuário só pode listar e alternar projetos em que participa como membro ou gestor, e eventos continuam sujeitos à membership e às permissões vigentes. Perder a participação SHALL impedir novas notificações do projeto; recuperar a participação SHALL restaurar o estado anterior do filtro.

#### Scenario: Item obrigatório em projeto desligado
- **WHEN** um item obrigatório ocorre em projeto que o usuário desligou
- **THEN** nenhuma notificação é gerada para ele naquele projeto

#### Scenario: Projeto sem participação
- **WHEN** o usuário tenta listar ou alternar um projeto do qual não participa
- **THEN** a API responde como recurso inexistente, sem revelar nome, existência ou configuração do projeto

#### Scenario: Participação removida
- **WHEN** o usuário deixa de participar de um projeto
- **THEN** novas notificações daquele projeto não são geradas e o projeto sai da lista elegível

#### Scenario: Participação restaurada
- **WHEN** o usuário volta a participar do mesmo projeto
- **THEN** o projeto reaparece na lista com o estado de filtro anteriormente escolhido

### Requirement: Gestão do filtro na conta

A seção de notificações em `/account` SHALL exibir um bloco **Projetos** em accordion, iniciado recolhido, com a lista carregada somente na primeira abertura. A lista SHALL ter paginação ou rolagem infinita e SHALL mostrar apenas projetos em que o usuário participa. A interface SHALL apresentar resumo do estado, estado vazio, erro recuperável e confirmação visual ao alternar, com acessibilidade por teclado e textos em pt-BR, en e es. A seção e a lista SHALL existir apenas com o módulo de notificações habilitado.

#### Scenario: Accordion recolhido
- **WHEN** o usuário abre a seção de notificações na conta
- **THEN** o bloco Projetos aparece recolhido e nenhuma consulta de lista é disparada

#### Scenario: Abrir a lista
- **WHEN** o usuário expande o bloco Projetos pela primeira vez
- **THEN** a lista é carregada sob demanda, mostra os projetos em que participa e o resumo de habilitados

#### Scenario: Recolher e reabrir
- **WHEN** o usuário recolhe e reabre o bloco
- **THEN** a lista já carregada é reaproveitada sem nova consulta desnecessária

#### Scenario: Muitos projetos
- **WHEN** o usuário participa de muitos projetos
- **THEN** a lista carrega em páginas ou sob demanda, sem exigir todos os registros de uma vez

#### Scenario: Alternância
- **WHEN** o usuário desliga ou religa um projeto
- **THEN** o controle reflete o novo estado e a mudança passa a valer para novas notificações

#### Scenario: Falha ao salvar
- **WHEN** a alteração falha
- **THEN** a interface informa o erro, mantém o estado anterior e permite tentar novamente

#### Scenario: Nenhum projeto elegível
- **WHEN** o usuário não participa de nenhum projeto
- **THEN** a lista mostra um estado vazio explicativo, sem erro

#### Scenario: Módulo desabilitado
- **WHEN** o flag de notificações está desligado
- **THEN** a seção, a lista e as rotas do filtro não aparecem e respondem como inexistentes

### Requirement: API do filtro de projetos

A API autenticada SHALL expor a listagem paginada de projetos elegíveis com o estado do filtro e a operação de ligar/desligar um projeto. A listagem SHALL ser isolada por tenant e usuário, aceitar paginação por cursor ou página e retornar apenas projetos ativos em que o usuário participa. A operação de alternância SHALL ser idempotente, validar a participação e não aceitar identificador de outro usuário.

#### Scenario: Listar projetos elegíveis
- **WHEN** o usuário consulta o filtro
- **THEN** recebe apenas projetos ativos em que participa, com nome, identificador e estado habilitado/desabilitado

#### Scenario: Paginação estável
- **WHEN** a lista é paginada
- **THEN** o próximo lote não repete nem omite projetos, mesmo com nomes iguais

#### Scenario: Alternar projeto elegível
- **WHEN** o usuário alterna um projeto em que participa
- **THEN** a operação é aplicada ao seu próprio filtro no tenant ativo e o novo estado é retornado

#### Scenario: Idempotência
- **WHEN** o usuário repete a mesma alternância
- **THEN** o estado final permanece o mesmo, sem duplicar registros

#### Scenario: Cross-tenant ou cross-user
- **WHEN** a requisição tenta usar projeto ou usuário de outro tenant
- **THEN** a operação é negada sem efeito e sem vazamento de dados

### Requirement: Persistência e ciclo de vida do filtro

O filtro SHALL ser persistido por usuário e tenant, preservando a escolha entre sessões e dispositivos. A remoção do projeto SHALL descartar o estado correspondente sem afetar outros projetos. O estado SHALL NOT ser exposto a outros usuários, ao administrador do tenant, ao Azy Agent ou ao MCP nesta versão.

#### Scenario: Persistência entre sessões
- **WHEN** o usuário sai e entra novamente
- **THEN** os projetos desligados continuam desligados

#### Scenario: Projeto excluído
- **WHEN** um projeto é excluído
- **THEN** o estado do filtro daquele projeto é descartado e a lista segue funcional

#### Scenario: Privacidade do estado
- **WHEN** outro usuário ou administrador consulta dados do tenant
- **THEN** não visualiza o filtro pessoal de projetos de terceiros
