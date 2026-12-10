# Proposal

## Why

A change `concluidas-recentes` (PR #39, arquivada em 2026-12-09) introduziu a
exceção de runtime: na coluna de status base `DONE` com ordem **Mais recentes**,
arrastar um card dentro da coluna não grava posição — o `PATCH
/projects/:id/items/reorder` não é chamado e a ordem continua vindo de
`completedAt`. A spec nova `done-column-recency` documenta esse comportimento
("Reordenar com ordem por data: nenhuma posição é gravada").

Porém o requirement **"Persistência deposição vertical de cards na coluna"** de
`openspec/specs/board-management/spec.md` continuou dizendo, sem exceção, que o
sistema SHALL persistir a posição de qualquer card arrastado em qualquer coluna,
com cenário exigindo o `PATCH` após o drop. Os dois requirements se contradizem:
o spec de board-management descreve um runtime que não existe mais nesse caso.
A PR #39 deveria ter trazido o delta `MODIFIED` e não trouxe — este change
retroativo fecha o gap.

## What Changes

- Delta `MODIFIED` no requirement "Persistência deposição vertical de cards na
  coluna" de `board-management`: o requisito passa a declarar a exceção da
  coluna de concluídas ordenada por data (nenhum reorder é enviado; a ordem é
  de `completedAt`), mantendo intactos os demais comportamentos.
- Todos os cenários existentes do requirement são copiados sem mudança, mais o
  novo cenário de exceção.
- Sem mudança de runtime, contrato de API, UI ou dado: o código já se comporta
  assim desde o merge do PR #39; este change apenas alinha o spec ao runtime.

Fora do escopo: qualquer ajuste no comportamento de reorder das demais colunas
(seguem persistindo normalmente) e a spec `done-column-recency` (já correta).

## Capabilities

### Modified Capabilities

- `board-management`: requirement de persistência de posição vertical ganha a
  exceção da coluna de concluídas ordenada por data.

## Impact

- Somente documentação de contrato: `openspec/specs/board-management/spec.md`
  após arquivamento do delta.
- Nenhum arquivo de código, migration ou teste é alterado.
