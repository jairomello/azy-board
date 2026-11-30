# Tasks

Board ref: a definir (card do Azy Board da feature de mapeamento de status).

## 1. Domínio

- [x] 1.1 `packages/domain/src/statusMapping.ts`: categorias, status da coluna, coluna do status, status no arrasto, reconciliação mapeada, diagnóstico, validação, realocação, alerta do card e colunas padrão.
- [x] 1.2 Avanço (`progress.ts`) considera os status aceitos pela coluna.
- [x] 1.3 Testes unitários (`statusMapping.test.ts`).

## 2. Persistência

- [x] 2.1 Migrações aditivas `0058_status_mapping` (SQLite) e `0033_status_mapping` (PG).
- [x] 2.2 Modelos e portas: `statusMappingMode`, `statuses`, `replaceStatusMapping`, status em move/claim/release.
- [x] 2.3 Adapters SQLite e PG com paridade; troca do status padrão de coluna mapeada não altera cards.

## 3. API

- [x] 3.1 Criação de projeto em `MAPPED` com 5 colunas; `LEGACY` explícito.
- [x] 3.2 Reconciliação mapeada em edição, move (com `status`), lote, claim, release, criação e board.md.
- [x] 3.3 `POST /columns/status-mapping/preview` e `PUT /columns/status-mapping`; regras de coluna nova e status padrão.
- [x] 3.4 Testes (`status-mapping.test.ts`) e testes antigos fixados em `LEGACY`.

## 4. MCP

- [x] 4.1 `move_task` com `status` opcional; `complete_task` pela coluna que aceita `DONE`; descrições atualizadas.

## 5. Web

- [x] 5.1 Editor "Colunas e status" (modo mapeado) com arrasto de status no estilo do Jira, não mapeados à esquerda, alertas ao vivo; cada soltura grava na hora, com "Desfazer".
- [x] 5.2 Colunas (criar só com nome, renomear, excluir, peso) no mesmo editor; uma mudança de colunas durante a gravação é conciliada. Mudar colunas invalida o cache do board. Modo clássico mantém a seção "Colunas" com aviso.
- [x] 5.3 Zonas por status no arrasto (lanes e unificado) e alerta de status sem coluna no card.
- [x] 5.4 i18n pt-BR, en e es; testes de componente e de interação; jornada E2E do arrasto no editor.

## 6. Verificação

- [x] 6.1 `bun run check`, `bun run openspec:validate` e `bun run check:docs`.
- [x] 6.2 Validação local do Lincoln antes de qualquer push/PR.
- [x] 6.3 Arquivar a change no próprio PR (`bunx openspec archive mapeamento-status-colunas --yes`), para não exigir um PR só de arquivamento.
