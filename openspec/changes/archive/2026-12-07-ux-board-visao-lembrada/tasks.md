# Tasks

## 1. Persistência da visão

- [x] 1.1 Testes que reprovam no código anterior: escolher Árvore ou Unificado grava `board-view:{projectId}` e a tela volta nessa visão ao ser montada de novo; voltar para Board também grava (`board-screen-visao-lembrada.test.tsx`).
- [x] 1.2 `readBoardView` e `persistBoardView` em `useBoardPreferences.ts`, com padrão `kanban` para valor ausente ou inválido e `try/catch` na leitura e na gravação (`board-view-persistencia.test.ts`).
- [x] 1.3 `BoardScreen` inicia a visão pelo valor gravado, deriva a visão do novo projeto no mesmo render da troca (sem montar a visão anterior) e grava só pelas escolhas do usuário (`chooseView`); comandos do Azy Agent usam `setView` e não gravam.
- [x] 1.4 Correções da refutação: escolha na barra grava mesmo com sessão do agente ativa; faixa de lacunas ("Ver na árvore" e "Voltar à visão anterior") navega só na aba; troca de projeto sem visão intermediária nem `GET /items/tree` desnecessário.

## 2. Verificação

- [x] 2.1 Prova de mutação: 11 mutações na implementação (inclusive as 3 que a refutação mostrou passarem verdes na primeira versão), todas reprovadas pelos testes.
- [x] 2.2 Testes de caracterização do P0 continuam verdes, inclusive a sessão do agente forçando a visão (`useBoardAgentSession-caracterizacao.test.tsx`).
- [x] 2.3 `bun run check`, `bun run openspec:validate` e `bun run check:docs` verdes.
