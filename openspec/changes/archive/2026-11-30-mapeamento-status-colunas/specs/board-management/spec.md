## MODIFIED Requirements

### Requirement: Drag-and-drop de cards entre colunas
O sistema SHALL persistir a mudança de coluna de um card ao soltar no destino via `PATCH /projects/:id/items/:id/move`. A posição vertical escolhida na coluna de destino SHALL ser persistida na mesma operação, via `PATCH /projects/:id/items/reorder` com a ordem dos cards móveis da coluna (sem filhos e não arquivados) já com o card movido na posição da vaga; sem uma âncora de card na coluna, o card entra no fim.

#### Scenario: Card fixado na nova coluna após drop
- **WHEN** usuário arrasta card de uma coluna e solta em outra
- **THEN** card aparece na coluna destino e o status resolvido pela coluna (status base no modo clássico; zona, status aceito ou padrão no modo mapeado) é aplicado via `PATCH /items/:id/move`

#### Scenario: Posição escolhida na coluna de destino
- **WHEN** usuário move um card para outra coluna soltando entre dois cards
- **THEN** o sistema envia a ordem da coluna de destino com o card na posição da vaga via `PATCH /items/reorder` e o card permanece nessa posição após soltar

#### Scenario: Destino sem cards
- **WHEN** usuário move um card para uma coluna vazia
- **THEN** a ordem enviada contém somente o card movido e ele ocupa a primeira posição

#### Scenario: Rollback em caso de erro da API
- **WHEN** chamada à API de move ou de reorder falha após o drop
- **THEN** card retorna visualmente para a coluna e a posição originais, as posições dos demais cards da coluna de destino são restauradas e mensagem de erro é exibida

#### Scenario: Zonas por status durante o arrasto
- **WHEN** num projeto `MAPPED` usuário arrasta um card sobre uma coluna com mais de um status, nas lanes ou no unificado
- **THEN** a coluna se divide em uma zona por status, com o nome e a cor da categoria, e soltar numa zona envia `PATCH /items/:id/move` com `columnId` e `status` da zona

#### Scenario: Coluna sem status não recebe cards
- **WHEN** num projeto `MAPPED` usuário solta um card numa coluna sem status
- **THEN** o board não envia o move, mantém o card na origem e explica que a coluna não recebe cards

### Requirement: Colunas customizáveis por projeto
O sistema SHALL permitir que administradores criem, renomeiem, reordenem e excluam colunas do board de um projeto. O status base de uma coluna SHALL ser um de `NOT_STARTED`, `PLANNED`, `IN_PROGRESS`, `IN_HOMOLOGATION`, `BLOCKED`, `DONE`, `CANCELLED`; `ARCHIVED` NÃO SHALL ser status base de coluna. Em projeto `MAPPED`, o status base SHALL ser o status padrão da coluna, sempre um dos status mapeados nela; trocá-lo SHALL apenas reordenar a lista de status da coluna, sem alterar os cards, e uma coluna nova SHALL receber o status pedido só quando ele ainda não tiver coluna (senão nasce sem status).

#### Scenario: Criação de coluna com mapeamento de status
- **WHEN** admin cria coluna informando nome e status base
- **THEN** sistema cria a coluna e qualquer item movido para ela receberá o status base configurado

#### Scenario: Coluna com status base planejado
- **WHEN** admin cria ou edita uma coluna com status base `PLANNED`
- **THEN** o sistema aceita a configuração e todo card movido para essa coluna passa a exibir o status "Planejada", distinto de "Não iniciada"

#### Scenario: Coluna com status base bloqueado ou cancelado
- **WHEN** admin cria uma coluna com status base `BLOCKED` ou `CANCELLED`
- **THEN** o sistema aceita a configuração, em linha com os status base documentados

#### Scenario: Trocar o status base de uma coluna existente
- **WHEN** admin altera o status base de uma coluna que já tem cards
- **THEN** os cards cujo status era igual ao status base anterior passam a ter o novo status na mesma operação, e a resposta reflete a coluna atualizada

#### Scenario: Status divergente é preservado na troca da coluna
- **WHEN** um card na coluna está com status diferente do status base anterior (por exemplo, `BLOCKED`)
- **THEN** a troca do status base da coluna não sobrescreve o status desse card

#### Scenario: Coluna de homologação
- **WHEN** admin cria ou converte uma coluna para o status base `IN_HOMOLOGATION`
- **THEN** os cards movidos para ela passam a exibir "Em homologação" e a coluna participa da faixa do fluxo no avanço

#### Scenario: Reordenar coluna arrastando o header
- **WHEN** usuário arrasta o header de uma coluna para outra posição
- **THEN** nova ordem é salva via `PATCH /projects/:id/columns/reorder` e refletida em tempo real

#### Scenario: Exclusão de coluna com cards
- **WHEN** admin tenta excluir coluna que contém cards
- **THEN** sistema solicita confirmação e move os cards para coluna especificada antes de excluir

#### Scenario: Status padrão de coluna mapeada
- **WHEN** num projeto `MAPPED` admin troca o status base de "Fazendo" para `BLOCKED`, que já está na coluna
- **THEN** `BLOCKED` vira o status padrão, a lista da coluna é reordenada e os cards da coluna mantêm seus status

#### Scenario: Status padrão fora da coluna mapeada
- **WHEN** num projeto `MAPPED` admin tenta definir como status base um status que não está na coluna
- **THEN** o sistema recusa com `STATUS_NOT_IN_COLUMN`

#### Scenario: Coluna nova em projeto mapeado
- **WHEN** num projeto `MAPPED` admin cria uma coluna só com o nome, ou com um status que já está em outra coluna
- **THEN** a coluna é criada sem status e o admin arrasta os status para ela no editor "Colunas e status"
