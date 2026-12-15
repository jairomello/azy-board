## MODIFIED Requirements

### Requirement: Captura transacional de eventos notificáveis

Toda mutação que origina notificação SHALL gravar, na mesma transação da mutação, um registro durável de evento notificável com tenant, projeto, tipo do catálogo, ator, referência do item, resumo e chave de idempotência. Se a gravação falhar, a mutação SHALL falhar, sem evento fantasma. A expansão para destinatários SHALL ocorrer após o commit, de forma assíncrona e idempotente. A captura SHALL ter paridade equivalente entre os adapters SQLite (SIMPLE) e PostgreSQL (ADVANCED).

#### Scenario: Mutação confirmada gera evento notificável
- **WHEN** uma movimentação de card ou comentário é confirmada
- **THEN** o evento notificável existe com o mesmo commit da mutação e referencia o tenant, projeto e item corretos

#### Scenario: Rollback não deixa evento órfão
- **WHEN** a mutação é revertida após preparar a notificação
- **THEN** nenhum evento notificável é persistido e nenhum destinatário é notificado

#### Scenario: Reprocessamento do mesmo evento
- **WHEN** a expansão do evento é executada mais de uma vez
- **THEN** a chave de idempotência impede destinatários, registros e entregas duplicados

#### Scenario: Falha de captura bloqueia mutação
- **WHEN** a gravação do evento notificável falha durante a transação
- **THEN** a mutação não é confirmada e o erro é reportado, preservando a consistência

#### Scenario: Mutações de item capturam os mesmos eventos nos dois adapters
- **WHEN** um card é criado com responsável ou menção na descrição, editado, assumido, liberado, movido, arquivado ou restaurado em SQLite ou PostgreSQL
- **THEN** cada adapter grava os eventos correspondentes (`card.assigned`, `card.unassigned`, `card.followed.activity`, `card.archived` e `mention.created`) com payload e título equivalentes

#### Scenario: Relacionados do card capturam atividade nos dois adapters
- **WHEN** são criados ou alterados checklist, anexo, link, dependência ou apontamento de trabalho de um card em SQLite ou PostgreSQL
- **THEN** os dois adapters gravam `card.followed.activity` e, no log com menção, `card.followed.comment` e `mention.created`

#### Scenario: Projeto, membros e sprint capturam eventos nos dois adapters
- **WHEN** um projeto é arquivado, membros são adicionados, têm o papel alterado ou são removidos, ou uma sprint é iniciada ou concluída em SQLite ou PostgreSQL
- **THEN** os dois adapters gravam `project.archived`, `project.member_added`, `project.member_role_changed`, `project.member_removed`, `sprint.started` e `sprint.finished` com os mesmos dados relevantes

#### Scenario: Mudança de escopo de sprint gera evento
- **WHEN** um card entra ou sai de uma sprint por vínculo direto, substituição de sprints, atualização de relações ou operação em lote em SQLite ou PostgreSQL
- **THEN** o adapter grava `sprint.scope_changed` com o card, a sprint e a ação de entrada ou saída

### Requirement: Expansão de destinatários com preferências

Após o commit, o sistema SHALL resolver os destinatários aplicando acesso atual ao projeto, preferências vigentes, itens obrigatórios e regras de acompanhamento, e SHALL criar o registro in-app e as entregas externas elegíveis por destinatário. Usuário sem acesso ao projeto, ator da própria ação e destinatário sem e-mail válido SHALL ser tratados sem interromper os demais.

#### Scenario: Destinatários elegíveis
- **WHEN** um evento é expandido
- **THEN** cada usuário elegível recebe no máximo um registro in-app e as entregas externas compatíveis com sua preferência

#### Scenario: Ator não é notificado da própria ação
- **WHEN** o usuário que executou a ação também seria destinatário
- **THEN** ele é excluído daquela ocorrência, salvo menção explícita a ele mesmo

#### Scenario: Destinatário sem e-mail válido
- **WHEN** o destinatário não possui e-mail válido
- **THEN** o registro in-app é criado e a entrega externa é omitida com motivo registrado, sem falhar o evento

#### Scenario: Ausência de destinatários
- **WHEN** nenhum usuário atende às regras do evento
- **THEN** o evento é encerrado sem criar entregas e sem erro

#### Scenario: Escopo de sprint alterado segue preferências do projeto
- **WHEN** um evento `sprint.scope_changed` é expandido
- **THEN** os membros do projeto com o item habilitado nas preferências recebem a notificação com o título do card, a ação de entrada ou saída e o nome da sprint no resumo, e os demais não recebem
