# Tasks

## 1. Paridade de captura no PostgreSQL

- [x] 1.1 Adicionar helpers transacionais de captura de eventos de item, projeto, menção e escopo de sprint no adapter PostgreSQL, com as mesmas chaves de idempotência e payloads do SQLite.
- [x] 1.2 Chamar a captura em criação/edição/assunção/liberação/movimento/arquivamento/restauração de item, checklists, anexos, links, dependências, logs, projeto arquivado, membros e transições de sprint.
- [x] 1.3 Garantir paridade de captura para `addProjectMembers` e manter os eventos dentro da transação da mutação, com rollback sem evento órfão.

## 2. Escopo de sprint

- [x] 2.1 Emitir `sprint.scope_changed` nos adapters SQLite e PostgreSQL quando um card entra ou sai de uma sprint, incluindo vínculo direto, substituição de sprints, atualização de relações e lote.
- [x] 2.2 Adicionar resumo e resolução de destinatários de `sprint.scope_changed` na expansão de notificações, respeitando membros do projeto e preferências.

## 3. Testes e validação

- [x] 3.1 Adicionar teste de paridade SQLite ↔ PostgreSQL comparando os eventos capturados nas mutações de item, relacionados, projeto, membros e sprint.
- [x] 3.2 Estender os testes de captura e expansão para `sprint.scope_changed`, membros, vínculo de sprint e restauração de card.
- [x] 3.3 Executar `bun run check`, `bun run test:smoke`, `bun run check:docs` e `bun run openspec:validate`.
