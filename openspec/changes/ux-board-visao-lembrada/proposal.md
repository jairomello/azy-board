# Proposal

## Why

A spec `board-view-state-per-project` já exige que o modo de visualização do
Board seja gravado e restaurado por projeto, mas o runtime nunca implementou
essa parte: o `BoardScreen` sempre abre em Board, e quem trabalha na Árvore ou
no Unificado precisa trocar de visão a cada visita. Esta change fecha a
diferença entre spec e runtime. É o passo P1 do redesenho de UX do board
(protótipo aprovado em 2026-11-24).

## What Changes

- A escolha entre Board, Unificado e Árvore feita pelo usuário na barra do
  board é gravada em `localStorage["board-view:{projectId}"]`.
- Ao abrir o board, e ao trocar de projeto sem recarregar, a visão gravada do
  projeto é restaurada antes da primeira renderização útil.
- Valor ausente, inválido ou `localStorage` indisponível usam Board, sem erro.
- Comandos do Azy Agent continuam podendo trocar a visão, mas não gravam
  preferência. A escolha feita na barra grava mesmo com sessão do agente ativa.
- Os botões da faixa de um recorte do agente ("Ver na árvore" e "Voltar à visão
  anterior") são navegação dentro do recorte e não mudam a preferência. A
  refutação mostrou que gravar só o primeiro fazia o F5 abrir na Árvore depois
  de o usuário ter voltado para Board.

Fora do escopo: a densidade continua global (`board-density`) e o módulo ativo
continua sem persistência; os dois cenários da spec que tratam disso seguem como
estão.

## Capabilities

### Modified Capabilities

- `board-view-state-per-project`: o requisito "Persistir preferências visuais por
  projeto" ganha cenários explícitos para as três visões, para a restauração na
  troca de projeto e para a convivência com a sessão do Azy Agent.

## Impact

- `apps/web/src/features/board/hooks/useBoardPreferences.ts`: `readBoardView` e
  `persistBoardView`.
- `apps/web/src/features/board/BoardScreen.tsx`: estado inicial da visão,
  releitura na troca de projeto e `chooseView` para as escolhas do usuário.
- Sem mudança de API, banco ou textos.
