---
title: Tipos, Status e Prioridades
type: reference
order: 2
---

# Tipos, Status e Prioridades

## Tipos de item

| Tipo | Uso principal |
|---|---|
| Épico | Organizar um objetivo amplo dentro de um módulo e formar uma swimlane. |
| História | Descrever uma necessidade funcional e seus critérios de aceitação. |
| Task | Representar trabalho operacional ou técnico. |
| Bug | Representar um defeito que precisa ser investigado e corrigido. |
| Subtask | Dividir uma task ou bug em partes menores; tecnicamente continua sendo task ou bug. |

## Status de item

| Status | Significado |
|---|---|
| Não iniciada | O trabalho ainda não começou e não está priorizado (backlog). |
| Planejada | O trabalho foi priorizado, mas ainda não começou. Mesmo peso de avanço de "não iniciada". |
| Em andamento | O item está sendo executado. |
| Em homologação | O trabalho de desenvolvimento terminou e a entrega aguarda o aceite de quem pediu. Ainda não é concluída. |
| Bloqueada | Existe um impedimento para continuar. |
| Concluída | O resultado esperado foi entregue. |
| Cancelada | O item não será mais executado. |
| Arquivada | O item foi retirado das visualizações ativas, mas pode ser restaurado. |

## Status de coluna

O comportamento depende do modo do projeto:

- No modo **Clássico** (`LEGACY`), cada coluna tem um único status base, aplicado ao card quando ele é movido para a coluna.
- No modo **Mapeado** (`MAPPED`), cada coluna pode aceitar um ou mais status. O primeiro é o **status padrão**, não o único status aceito. Ao mover um card para uma coluna, ele mantém o status atual se a coluna o aceitar; caso contrário, recebe o status padrão. Se o arrasto escolher uma zona de status, vale o status dessa zona.

As categorias fixas dos status são **A fazer** (Não iniciada e Planejada), **Em andamento** (Em andamento, Em homologação e Bloqueada) e **Concluído** (Concluída e Cancelada). O arquivamento não é uma etapa do fluxo, mas um ciclo de vida separado.

"Em homologação" (`IN_HOMOLOGATION`) representa uma entrega pronta que aguarda o aceite de quem pediu. É da categoria **Em andamento**, não de `DONE`, e costuma ficar antes de **Concluídas**.

"Planejada" (`PLANNED`) indica trabalho priorizado que ainda não começou; "Não iniciada" (`NOT_STARTED`) fica reservado ao trabalho ainda não priorizado, como o **Backlog**. Ambos têm peso de avanço 0; a diferença aparece no status do card e nos filtros.

Veja [[07 - Configuracoes do Projeto/Mapear Status nas Colunas|Mapear status nas colunas]] para configurar o modo mapeado e consultar as regras completas.

## Prioridades

| Prioridade | Uso sugerido |
|---|---|
| Baixa | Trabalho com pouca urgência ou impacto limitado. |
| Média | Prioridade padrão para trabalho regular. |
| Alta | Trabalho relevante que exige atenção antecipada. |
| Crítica | Trabalho urgente ou com alto impacto operacional. |

## Status de sprint

| Status | Significado |
|---|---|
| Planejada | Sprint preparada, mas ainda não iniciada. |
| Ativa | Sprint corrente do projeto. |
| Concluída | Sprint encerrada. |

## Status de versão

| Status | Significado |
|---|---|
| Planejada | Entrega definida, ainda fora de desenvolvimento. |
| Em desenvolvimento | Entrega em preparação. |
| Lançada | Entrega disponibilizada. |
| Cancelada | Entrega descontinuada. |
