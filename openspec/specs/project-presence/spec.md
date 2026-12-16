# project-presence Specification

## Purpose
Mostrar de forma barata e simples quem está com cada projeto aberto, usando batidas de vida periódicas com expiração automática e um badge de avatares no cabeçalho do projeto.

## Requirements

### Requirement: Registro de presença por projeto
O sistema SHALL manter em `project_presence` uma linha por tenant, projeto e usuário com o instante da última batida. A batida SHALL renovar o instante com o relógio do servidor sem duplicar linhas; registros sem batida há mais de 60 segundos SHALL ser considerados inativos, e usuários inativos SHALL NOT aparecer na presença.

#### Scenario: Batida cria ou renova linha única
- **WHEN** um usuário autorizado envia batidas sucessivas para o mesmo projeto
- **THEN** existe uma única linha para o tenant, projeto e usuário, com o instante atualizado pelo relógio do servidor

#### Scenario: Registro expira após 60 segundos sem batida
- **WHEN** a última batida de um usuário tem mais de 60 segundos
- **THEN** ele deixa de ser considerado online e não aparece na listagem do projeto

#### Scenario: Presença isolada por tenant e projeto
- **WHEN** um usuário registra presença no projeto A
- **THEN** essa presença não aparece na listagem do projeto B nem para usuários de outro tenant

#### Scenario: Usuário inativo não aparece online
- **WHEN** um usuário desativado possui uma linha de presença ainda dentro do TTL
- **THEN** ele é omitido da lista de usuários online

#### Scenario: Exclusão em cascata
- **WHEN** o projeto ou o usuário da linha de presença é excluído
- **THEN** as linhas correspondentes de presença são removidas

### Requirement: Endpoints de presença do projeto
A API SHALL expor `POST` e `GET` em `/api/projects/:projectId/presence`. O `POST` SHALL registrar a batida do usuário autenticado e responder 204; o `GET` SHALL responder 200 com os usuários ativos vistos nos últimos 60 segundos, cada um com `id`, `name` e `avatarUrl`, sem duplicatas e em ordem estável. Ambos SHALL exigir sessão, acesso ao projeto e tenant ativo, ignorando usuário ou tenant enviados pelo cliente.

#### Scenario: Batida de usuário com acesso ao projeto
- **WHEN** um usuário autenticado com acesso ao projeto chama `POST /api/projects/:projectId/presence`
- **THEN** o servidor grava ou renova a presença desse usuário e responde 204

#### Scenario: Listagem dos usuários online
- **WHEN** um usuário autenticado com acesso ao projeto chama `GET /api/projects/:projectId/presence`
- **THEN** o servidor responde 200 com os usuários ativos vistos nos últimos 60 segundos, contendo `id`, `name` e `avatarUrl`, uma entrada por usuário

#### Scenario: Requisição sem sessão
- **WHEN** um cliente chama qualquer um dos endpoints sem sessão válida
- **THEN** o servidor responde 401 e não grava presença

#### Scenario: Projeto de outro tenant ou fora do acesso
- **WHEN** um usuário autenticado chama os endpoints para um projeto de outro tenant ou sem acesso permitido
- **THEN** o servidor nega a resposta sem revelar a existência do projeto e sem gravar presença

#### Scenario: Cliente tenta forjar usuário ou tenant
- **WHEN** a requisição informa `userId` ou `tenantId` no corpo ou na query
- **THEN** o servidor ignora os valores e usa exclusivamente a identidade e o tenant da sessão

### Requirement: Badge de usuários online no cabeçalho do projeto
As telas de projeto SHALL exibir no cabeçalho compartilhado um badge com os avatares dos usuários online no projeto, com nome acessível por usuário. Enquanto a tela estiver montada, o web SHALL enviar batida e atualizar a lista a cada 15 segundos e ao abrir, voltar o foco ou a visibilidade; usuários sem batida há 60 segundos SHALL sumir sem ação manual.

#### Scenario: Exibição dos avatares online
- **WHEN** o projeto possui usuários online na listagem
- **THEN** o cabeçalho exibe seus avatares com nome acessível e dica por usuário, incluindo o próprio usuário quando online

#### Scenario: Excesso de usuários online
- **WHEN** há mais usuários online do que o limite visual de cinco avatares
- **THEN** o badge mostra cinco avatares e um indicador `+N` com a relação acessível dos demais usuários

#### Scenario: Atualização periódica e expiração
- **WHEN** a tela do projeto permanece aberta
- **THEN** o web envia batida e consulta a lista a cada 15 segundos, e um usuário que deixa a lista após 60 segundos sem batida desaparece do badge

#### Scenario: Retorno de foco ou visibilidade
- **WHEN** a janela ou aba do projeto volta a ficar visível ou recebe foco
- **THEN** o web dispara uma atualização imediata sem esperar o próximo ciclo de 15 segundos

#### Scenario: Falha de rede não bloqueia o projeto
- **WHEN** uma batida ou consulta de presença falha
- **THEN** o board continua utilizável sem erro bloqueante e o próximo ciclo tenta novamente

#### Scenario: Saída da tela do projeto
- **WHEN** o usuário sai da tela do projeto ou fecha a aba
- **THEN** o web para de enviar batidas daquela tela e a presença expira no servidor em até 60 segundos, sem exigir chamada de saída
