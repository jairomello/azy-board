# notification-default-preferences Specification

## Purpose
Definir os valores padrão da régua de notificações por item, garantindo que a configuração aprovada valha para quem nunca personalizou, sem sobrescrever escolhas explícitas.

## Requirements

### Requirement: Padrões de fábrica por item da régua

O catálogo compartilhado SHALL definir os seguintes padrões para novos usuários e tenants sem override:

- `card.assigned`: sino ligado, e-mail ligado, imediato.
- `card.unassigned`: sino ligado, e-mail ligado, imediato.
- `card.due_soon`: sino ligado, e-mail **desligado**, imediato.
- `card.overdue`: sino ligado, e-mail **desligado**, imediato.
- `card.followed.activity`: sino ligado, e-mail ligado, boletim.
- `card.followed.comment`: sino ligado, e-mail ligado, imediato.
- `card.archived`: sino ligado, e-mail desligado, imediato.
- `mention.created`: sino ligado, e-mail ligado, imediato.
- `sprint.started`: sino **desligado**, e-mail **desligado**, boletim.
- `sprint.finished`: sino **desligado**, e-mail **desligado**, imediato.
- `sprint.scope_changed`: sino **desligado**, e-mail **desligado**, boletim.
- `project.member_added`: sino ligado, e-mail **desligado**, boletim.
- `project.member_removed`: sino ligado, e-mail **desligado**, imediato.
- `project.member_role_changed`: sino ligado, e-mail ligado, imediato.
- `project.archived`: sino ligado, e-mail ligado, imediato.

#### Scenario: Novo usuário sem preferências
- **WHEN** um usuário nunca ajustou a régua
- **THEN** a tela e a resolução efetiva mostram exatamente os padrões acima

#### Scenario: Prazo sem e-mail
- **WHEN** `card.due_soon` ou `card.overdue` ocorre para um usuário sem preferência
- **THEN** a notificação aparece no sino e nenhuma entrega de e-mail é enfileirada

#### Scenario: Sprint silenciosa
- **WHEN** uma sprint inicia, termina ou muda de escopo para um usuário sem preferência
- **THEN** nenhuma notificação in-app ou entrega é gerada por esses itens

#### Scenario: Membros com e-mail contido
- **WHEN** um membro entra ou sai de um projeto para um usuário sem preferência
- **THEN** o sino recebe o aviso e o e-mail não é enviado

#### Scenario: Itens inalterados
- **WHEN** um item fora da lista de mudanças é resolvido sem preferência
- **THEN** mantém os padrões anteriores

### Requirement: Aplicação a quem não personalizou

Os novos padrões SHALL valer para usuários e tenants existentes que não tenham preferência ou override explícito, sem exigir migração ou reinstalação. A mudança SHALL NOT criar linhas de preferência em massa. O fuso padrão do tenant SHALL permanecer `America/Sao_Paulo`.

#### Scenario: Usuário existente sem escolha
- **WHEN** a versão é atualizada e o usuário nunca salvou preferências
- **THEN** ele passa a resolver os novos padrões na próxima consulta

#### Scenario: Sem backfill
- **WHEN** a atualização é aplicada
- **THEN** nenhuma linha de preferência é criada para usuários que não personalizaram

#### Scenario: Fuso preservado
- **WHEN** o tenant não configurou fuso
- **THEN** continua usando `America/Sao_Paulo`

### Requirement: Preservação de escolhas explícitas

Preferência individual salva SHALL prevalecer sobre o padrão do catálogo. Override administrativo do tenant SHALL prevalecer sobre o padrão do catálogo e continuar sendo respeitado após a atualização. A mudança SHALL NOT resetar itens obrigatórios nem apagar escolhas existentes.

#### Scenario: Usuário personalizou
- **WHEN** o usuário já desligou ou trocou o momento de um item
- **THEN** a escolha salva continua valendo após a atualização

#### Scenario: Administrador configurou o tenant
- **WHEN** o tenant possui override de catálogo para um item
- **THEN** o override continua prevalecendo sobre o novo default

#### Scenario: Item obrigatório
- **WHEN** um item é marcado como obrigatório no tenant
- **THEN** a obrigatoriedade e o comportamento de in-app permanecem inalterados

### Requirement: Reflexo na tela de preferências

A seção de notificações em `/account` SHALL exibir os novos estados para quem não personalizou, incluindo os controles de sino/e-mail desligados e o momento correspondente. O resumo “no sino / por e-mail” SHALL ser recalculado a partir dos valores efetivos.

#### Scenario: Tela sem personalização
- **WHEN** o usuário abre Conta → Notificações sem preferências salvas
- **THEN** vê os novos padrões e o resumo coerente

#### Scenario: Contagem
- **WHEN** os padrões mudam
- **THEN** a contagem de itens no sino e por e-mail reflete somente os itens efetivamente ligados

#### Scenario: Restaurar padrões
- **WHEN** o usuário usa “Restaurar padrões”
- **THEN** volta a ver exatamente os novos padrões de fábrica
