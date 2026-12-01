# Design

## Context

`docs/azyboard-wiki` é a fonte única da central de Ajuda e do conteúdo consultado pelo Azy Agent. O guia “Mapear Status nas Colunas” já detalha o fluxo, mas outras páginas gerais ainda usam a regra de `baseStatus` do modo clássico sem qualificar o escopo. A Ajuda remove blocos `<details>` técnicos, portanto as explicações necessárias ao usuário devem ficar fora desses blocos.

## Goals / Non-Goals

**Goals:**
- Tornar coerentes as explicações gerais e o guia dedicado sobre `LEGACY`, `MAPPED` e conversão.
- Atualizar as specs para que seu texto normativo não sugira comportamento incompatível com a implementação documentada.

**Non-Goals:**
- Alterar runtime, API, interface, permissões ou dados.
- Reescrever o guia dedicado de conversão sem necessidade: preservar seu conteúdo correto e ajustar apenas lacunas/editorial.

## Decisions

- Manter `Mapear Status nas Colunas.md` como explicação normativa funcional e criar links para ele nas páginas gerais, em vez de duplicar todo o procedimento.
- Nas explicações gerais, declarar explicitamente quando a regra descreve apenas `LEGACY`; para `MAPPED`, dizer que uma coluna pode aceitar vários status e que o primeiro é o status padrão.
- Atualizar a spec `board-status-mapping` com um propósito claro e qualificar os enunciados gerais de `card-management`, preservando todos os cenários existentes e sem mudar contratos de runtime.
- Usar o requisito delta de `documentation-integrity` para registrar a expectativa de que futuras alterações documentais mantenham essa distinção.

## Risks / Trade-offs

- [Texto divergente entre páginas após a edição] → executar `bun run check:docs` e revisar referências e links internos nas páginas alteradas.
- [Spec sugerir mudança funcional não pretendida] → manter as mesmas regras e cenários, apenas explicitar seu escopo por modo; validar com `bun run openspec:validate`.
