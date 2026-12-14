# card-watching Specification

## Purpose
Permitir que cada usuário marque manualmente cards para acompanhar e receba notificações de toda atividade neles, sem inscrever automaticamente criador ou responsável e respeitando deduplicação e acesso ao projeto.

## Requirements

### Requirement: Seguir e deixar de seguir um card manualmente

O sistema SHALL permitir que um usuário com acesso ao card o marque para seguir e cancele o acompanhamento. A inscrição SHALL ser por usuário e por card, idempotente, persistida com tenant e projeto, e o estado SHALL ser visível na interface do card sem expor a lista de outros seguidores.

#### Scenario: Seguir um card
- **WHEN** o usuário aciona seguir em um card acessível
- **THEN** a inscrição é persistida e o controle passa a indicar que o card é seguido

#### Scenario: Deixar de seguir
- **WHEN** o usuário aciona deixar de seguir um card
- **THEN** a inscrição é removida e novas ocorrências deixam de notificá-lo por esse motivo

#### Scenario: Ação repetida é idempotente
- **WHEN** o usuário tenta seguir um card já seguido ou deixar de seguir um card não seguido
- **THEN** o estado final permanece o esperado, sem duplicar inscrição ou retornar erro

#### Scenario: Estado visível apenas para o próprio usuário
- **WHEN** o usuário abre um card
- **THEN** ele vê se ele mesmo segue o card, sem acessar a lista de seguidores de outros usuários

#### Scenario: Seguir card sem acesso
- **WHEN** um usuário sem acesso ao projeto tenta seguir um card
- **THEN** a operação é negada sem revelar a existência do card

### Requirement: Atividade em card seguido gera notificação

Toda atividade relevante em um card seguido SHALL gerar notificação para seus seguidores, incluindo movimentação de coluna, alteração de campos, comentários, anexos, checklists, dependências e mudanças de responsável. A geração SHALL respeitar a preferência do usuário para o item correspondente da régua e SHALL NOT notificar o próprio autor da ação.

#### Scenario: Card seguido é movido de coluna
- **WHEN** um card seguido é movido para outra coluna
- **THEN** os seguidores recebem notificação com origem, destino e ator, conforme suas preferências

#### Scenario: Comentário em card seguido
- **WHEN** um comentário é publicado em um card seguido
- **THEN** os seguidores são notificados com resumo do comentário e autor, sem exigir abertura do card

#### Scenario: Alteração de campos do card
- **WHEN** título, descrição, prioridade, responsável, datas ou tags de um card seguido mudam
- **THEN** os seguidores recebem notificação com os campos alterados

#### Scenario: Autor da ação não é notificado
- **WHEN** o seguidor é o próprio usuário que executou a ação
- **THEN** ele não recebe notificação daquela ocorrência apenas por seguir o card

#### Scenario: Preferência desativada para acompanhamento
- **WHEN** o seguidor desativou o item de acompanhamento de card na régua
- **THEN** o acompanhamento não gera notificações para ele, mesmo com o card seguido

### Requirement: Destinatários de card seguido são deduplicados

Quando a mesma ocorrência alcança um usuário por mais de um motivo, como seguir o card e ser responsável ou mencionado, o sistema SHALL gerar no máximo uma notificação por destinatário e ocorrência. Apenas usuários com acesso ao projeto no instante do evento SHALL ser considerados destinatários.

#### Scenario: Seguidor também é responsável
- **WHEN** um usuário segue o card e é o responsável, e o card é movido
- **THEN** ele recebe uma única notificação daquela ocorrência

#### Scenario: Seguidor mencionado no comentário
- **WHEN** um seguidor é mencionado no mesmo comentário que gera atividade de acompanhamento
- **THEN** a menção prevalece como motivo e não há notificação duplicada

#### Scenario: Seguidor perdeu acesso antes do evento
- **WHEN** o usuário deixou de ser membro do projeto antes da ocorrência
- **THEN** ele não é incluído como destinatário e nenhum conteúdo é enviado a ele

### Requirement: Ciclo de vida da inscrição

A inscrição em um card SHALL ser removida quando o card é excluído e SHALL deixar de gerar notificações enquanto o card estiver arquivado. A perda de acesso ao projeto SHALL impedir notificações e ocultar o estado de acompanhamento; o retorno do acesso dentro do período de existência do card SHALL restaurar a inscrição existente.

#### Scenario: Card excluído
- **WHEN** um card seguido é excluído
- **THEN** as inscrições daquele card são removidas e nenhuma notificação futura é gerada

#### Scenario: Card arquivado
- **WHEN** um card seguido é arquivado
- **THEN** ele deixa de gerar notificações de acompanhamento enquanto permanecer arquivado

#### Scenario: Usuário removido do projeto
- **WHEN** um seguidor perde acesso ao projeto
- **THEN** ele deixa de receber notificações do card e não vê o estado de acompanhamento

#### Scenario: Acesso restaurado
- **WHEN** o usuário recupera o acesso ao projeto e o card ainda existe
- **THEN** a inscrição anterior volta a valer sem duplicação

### Requirement: Consulta e edição do acompanhamento

O sistema SHALL permitir consultar, para o usuário autenticado, se um card é seguido e SHALL refletir a alteração imediatamente na interface. A consulta e a edição SHALL validar tenant, projeto e acesso ao card em toda operação.

#### Scenario: Consultar estado no card
- **WHEN** o usuário abre o card
- **THEN** o controle exibe corretamente se ele segue aquele card

#### Scenario: Alteração refletida na interface
- **WHEN** o usuário segue ou deixa de seguir o card
- **THEN** o controle é atualizado sem recarregar a página

#### Scenario: Chamada direta sem sessão
- **WHEN** uma requisição sem autenticação tenta consultar ou alterar acompanhamento
- **THEN** a operação é negada sem revelar dados do card

#### Scenario: Card de outro tenant
- **WHEN** a requisição referencia um card de outro tenant
- **THEN** a operação é negada sem efeito colateral
