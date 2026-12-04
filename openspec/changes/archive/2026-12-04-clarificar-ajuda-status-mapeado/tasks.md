# Tasks

## 1. Alinhar a Ajuda com os dois modos

- [x] 1.1 Atualizar `02 - Projetos/Estrutura Inicial de um Projeto.md` para distinguir status padrão no modo `MAPPED` da regra de status base no modo `LEGACY`, e conferir que o link para o guia dedicado está visível; validar os links com `bun run check:docs`.
- [x] 1.2 Atualizar `10 - Referencia/Tipos Status e Prioridades.md` para explicar que o status base é o padrão da coluna mapeada e não necessariamente o único status aceito; conferir a clareza com leitura do trecho atualizado.
- [x] 1.3 Atualizar `02 - Projetos/Criar um Projeto.md` e `07 - Configuracoes do Projeto/Configuracoes do Projeto.md` para mencionar que projetos novos nascem mapeados e apontar para “Mapear status nas colunas”; validar os links com `bun run check:docs`.
- [x] 1.4 Revisar `07 - Configuracoes do Projeto/Mapear Status nas Colunas.md` contra o fluxo real dos PRs #35 e #36, preservando as explicações corretas sobre prévia, status repetidos, cards preservados, alertas, primeira alteração e reversão; verificar a página integralmente.

## 2. Alinhar as specs

- [x] 2.1 Substituir o propósito `TBD` em `openspec/specs/board-status-mapping/spec.md` por uma descrição concisa da capacidade; confirmar que nenhuma requirement ou scenario foi removida.
- [x] 2.2 Qualificar em `openspec/specs/card-management/spec.md` as afirmações gerais sobre status base, drag-and-drop, claim e release para separar regras `LEGACY` e `MAPPED`; preservar todos os cenários e confirmar consistência com `board-status-mapping`.
- [x] 2.3 Verificar que o delta `documentation-integrity` cobre os critérios documentais e executar `bun run openspec:validate`.

## 3. Validação antes de publicar

- [x] 3.1 Executar `bun run check:docs` e `bun run openspec:validate`; corrigir quaisquer falhas de links ou specs.
- [x] 3.2 Executar `bun run check` e `bun run test:smoke` conforme os gates do projeto; ambos foram executados, com falhas registradas: `check` teve deadlock/timeouts nos testes de paridade PostgreSQL e `test:smoke` não pôde iniciar sem as variáveis `SMOKE_ADMIN_EMAIL/PASSWORD` e `SMOKE_SECONDARY_ADMIN_EMAIL/PASSWORD`.

## Workflow follow-up

- Arquivar a change após revisão/aprovação e após o merge, conforme o fluxo OpenSpec do projeto.
- Publicar a versão somente depois das verificações locais e da autorização explícita para subir/publicar.
