# Tasks

## 1. Persistência da visão

- [x] 1.1 Testes que reprovam no código anterior: escolher Árvore ou Unificado grava `board-view:{projectId}` e a tela volta nessa visão ao ser montada de novo; voltar para Board também grava (`board-screen-visao-lembrada.test.tsx`).
- [x] 1.2 `readBoardView` e `persistBoardView` em `useBoardPreferences.ts`, com padrão `kanban` para valor ausente ou inválido, `try/catch` na leitura e na gravação e sem gravar com sessão do Azy Agent ativa (`board-view-persistencia.test.ts`).
- [x] 1.3 `BoardScreen` inicia a visão pelo valor gravado, relê na troca de projeto sem desmontar e grava só pelas escolhas do usuário (`chooseView`).

## 2. Verificação

- [x] 2.1 Prova de mutação: 9 mutações na implementação, todas reprovadas pelos testes.
- [x] 2.2 Testes de caracterização do P0 continuam verdes, inclusive a sessão do agente forçando a visão (`useBoardAgentSession-caracterizacao.test.tsx`).
- [x] 2.3 `bun run check`, `bun run openspec:validate` e `bun run check:docs` verdes.
