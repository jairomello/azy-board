# Design

## Context

Os padrões vivem no catálogo compartilhado `packages/domain/src/notifications.ts` e são resolvidos por `resolveNotificationPreference` na ordem usuário → override do tenant → default do catálogo. A tela de `/account` apenas exibe o resultado efetivo. O tenant pode ter overrides em `notification_catalog_settings`, que incluem um snapshot dos defaults no momento em que o override foi salvo. Não há backfill de preferências. Ver `proposal.md` e a spec `notification-default-preferences`.

## Goals / Non-Goals

**Goals:**

- Atualizar apenas os defaults de catálogo acordados.
- Fazer a mudança valer para quem não personalizou, sem tocar em escolhas explícitas.
- Manter UI, contagem e resolução consistentes.
- Cobrir a tabela de defaults com testes de contrato.

**Non-Goals:**

- Migrar ou criar linhas de preferência.
- Resetar overrides administrativos.
- Alterar catálogo, eventos, canais ou obrigatoriedade.
- Implementar o filtro de projetos (change `notification-project-filters`).

## Decisions

### 1. Alterar o catálogo como fonte única

Atualizar em `NOTIFICATION_CATALOG` somente:

| Item | enabled | email | timing |
| --- | --- | --- | --- |
| `card.due_soon` | true | **false** | IMMEDIATE |
| `card.overdue` | true | **false** | IMMEDIATE |
| `sprint.started` | **false** | **false** | DIGEST |
| `sprint.finished` | **false** | **false** | IMMEDIATE |
| `sprint.scope_changed` | **false** | **false** | DIGEST |
| `project.member_added` | true | **false** | DIGEST |
| `project.member_removed` | true | **false** | IMMEDIATE |

Os demais itens permanecem exatamente como estão. Nenhuma lista paralela é criada; API, web, agente e MCP continuam consumindo o catálogo.

Alternativa descartada: sobrescrever preferências no banco. Criaria linhas em massa, impediria futuras mudanças de default e apagaria a distinção entre escolha explícita e padrão.

### 2. Bump da versão do catálogo

Incrementar `NOTIFICATION_CATALOG_VERSION` para `2`. A versão é informativa/contratual e ajuda a distinguir os defaults antigos dos novos em logs, administração e testes. Não há persistência de versão nem migração de dados; a resolução usa o código atual.

### 3. Preservação de overrides e escolhas

A precedência existente permanece:

1. preferência do usuário para o item;
2. override do tenant (incluindo o snapshot `default*` salvo quando o admin configurou);
3. default do catálogo.

Consequências esperadas:

- Usuário sem linha para um item muda para o novo default.
- Usuário com linha própria mantém a escolha.
- Tenant com override do item mantém o override e o snapshot antigo; um override novo salvo depois passa a capturar os novos defaults.
- Itens sem override usam os novos defaults.

Nenhum `UPDATE`/`DELETE` é executado. O rollback é a reversão do código.

### 4. UI e contagem derivam do efetivo

`getNotificationPreferences` já resolve item a item. A tela e o resumo continuam calculando a partir desse resultado; não há constante de contagem. Com isso, os números “no sino / por e-mail” mudam automaticamente para quem não personalizou. O botão “Restaurar padrões” apaga preferências do usuário e volta ao catálogo/override vigente.

### 5. Testes de contrato dos defaults

Adicionar/ajustar:

- teste que congela a tabela completa de defaults por item;
- matriz de resolução: sem preferência, preferência do usuário, override do tenant e obrigatório;
- teste de API/UI garantindo que a tela e a contagem refletem os novos defaults;
- regressão do módulo para garantir que e-mail de prazo/sprint/membro deixou de ser enfileirado sem preferência.

## Risks / Trade-offs

- **Usuários existentes percebem itens desligados** → intencional; a mudança só atinge quem nunca escolheu e a UI permite religar.
- **Perda de e-mails de prazo por padrão** → decisão de produto; o sino continua avisando e o usuário pode ligar e-mail item a item.
- **Override antigo mantém snapshot antigo** → coerente com “preservar overrides”; o administrador pode salvar novamente para capturar os novos defaults.
- **Divergência entre documentação e defaults** → teste de contrato congela a tabela e a documentação referencia a spec.

## Migration Plan

1. Atualizar o catálogo e a versão.
2. Publicar API e web juntas; sem migração de banco.
3. Validar a matriz de resolução e a tela em SIMPLE/ADVANCED.
4. Rollback: reverter o código; preferências e overrides permanecem intactos.

## Open Questions

Nenhuma pendente.
