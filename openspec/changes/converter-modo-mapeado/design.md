# Design

## Proposta de conversão

`proposeLegacyConversion(columns)` (domínio, pura) percorre as colunas na ordem do board
(`position`, desempate por id) e dá a cada uma `[baseStatus]`, a menos que o status já
tenha dono — então a coluna fica com `[]`. Devolve o mapeamento e a lista de repetidos
(`status`, coluna que ficou com ele, colunas esvaziadas). Como o primeiro dono mantém o
`baseStatus` e as esvaziadas também (`applyMapping` preserva o `baseStatus` sem status),
o progresso por coluna e as cores do cabeçalho não mudam.

Alternativas descartadas:

- **Realocar os cards das colunas esvaziadas para a coluna dona do status** (o que o `PUT`
  do mapeamento faz): mudaria o board do time sem aviso; a decisão foi "nenhum card muda de
  lugar". O alerta do card e o editor deixam o ajuste com o admin.
- **Trocar o status dos cards das colunas esvaziadas** (ex.: dar Planejado à "A Fazer"):
  altera dados de cards e métricas; fica para uma evolução com escolha explícita na prévia.

## Concorrência

A prévia devolve o mapeamento proposto; o `convert` recebe esse mapeamento, recalcula a
proposta e recusa com `STATUS_MAPPING_CONVERSION_STALE` (409) se for diferente
(`sameStatusMapping`, que ignora a ordem das colunas). Na transação, o adapter exige que o
projeto ainda esteja no modo de origem (`STATUS_MAPPING_MODE_CHANGED`) e que as colunas
gravadas sejam exatamente as atuais (`STATUS_MAPPING_COLUMNS_CHANGED`); no PostgreSQL a
leitura do modo usa `FOR UPDATE`. A rota traduz os dois erros para o mesmo 409.

## Volta ao clássico

`revert` grava `statuses = NULL` em todas as colunas e o modo `LEGACY`, na mesma
transação e com as mesmas pré-condições. Cada coluna volta a aceitar só o `baseStatus`
(o status padrão do modo mapeado). Nenhum card muda de lugar.

## Tempo real

Modo e colunas mudam no adapter, que emite `project.metadata.changed` para `project` e
`columns` no mesmo commit (outbox). As Configurações abertas por outro admin e o board
recarregam pelas seções já existentes; quem converte invalida `columns` e `project`
(a invalidação de `columns` já leva o board junto).
