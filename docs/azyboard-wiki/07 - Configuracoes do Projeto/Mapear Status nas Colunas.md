---
title: Mapear Status nas Colunas
type: guide
order: 2
---

# Mapear Status nas Colunas

O mapeamento de status define quais status ficam em cada coluna do Board, da mesma forma que no Jira. Ele evita situações sem sentido, como um card na coluna **Backlog** com status **Em homologação**.

Projetos novos já nascem mapeados. Projetos criados antes do mapeamento continuam no **modo clássico** (um status base por coluna), sem nenhuma alteração, até um admin convertê-los (veja [Converter um projeto clássico](#converter-um-projeto-clássico)).

## Categorias de status

Cada status pertence a uma categoria fixa:

| Categoria | Cor | Status |
|---|---|---|
| A fazer | Cinza | Não iniciada, Planejada |
| Em andamento | Azul | Em andamento, Em homologação, Bloqueada |
| Concluído | Verde | Concluída, Cancelada |

A convenção, também usada pelo Jira, é: colunas de **A fazer** à esquerda, de **Em andamento** no meio e de **Concluído** à direita.

## Regras do mapeamento

- Uma coluna pode ter vários status. O primeiro é o **status padrão**.
- Cada status fica em **uma única** coluna.
- Uma coluna pode ficar sem status; nesse caso ela não recebe cards.
- Um status pode ficar sem coluna. Os cards nesse status continuam visíveis onde estão, com um alerta no card.

## Onde configurar

1. Abra o projeto e acesse **Configurações**.
2. Abra a seção **Colunas e status**. Nos projetos mapeados, ela substitui a seção **Colunas**: colunas e status ficam num único editor, como no Jira.
3. O editor mostra o painel **Status não mapeados** à esquerda e as colunas na ordem do Board. Então:
   - arraste um status para a coluna em que ele deve aparecer (se ele estava em outra coluna, sai de lá). A mudança é gravada assim que você solta o status, como no Jira;
   - arraste um status para **Status não mapeados** para tirá-lo de todas as colunas;
   - reordene os status dentro da coluna arrastando, ou use a estrela: o primeiro status é o **padrão**;
   - pelo teclado, foque a alça do status, pressione espaço ou Enter, use as setas e pressione espaço ou Enter de novo.
4. No mesmo editor, crie colunas (só com o nome; a coluna nasce sem status), renomeie, exclua e ajuste o peso. Essas ações também gravam na hora. Ao excluir uma coluna, os status dela ficam sem coluna.
5. Se mudou algo por engano, selecione **Desfazer** logo abaixo do editor: o mapeamento anterior é gravado de novo.

Não há botão de salvar: cada mudança vale assim que é feita, e o Board já mostra as colunas e os status novos ao ser aberto. Uma coluna nova só recebe cards depois que algum status for arrastado para ela.

O editor mostra os **alertas** enquanto você edita. Eles não impedem a gravação:

| Alerta | Quando aparece |
|---|---|
| Categorias misturadas | A coluna tem status de categorias diferentes (ex.: Backlog com Em homologação). |
| Ordem das categorias | A coluna está à direita de outra de categoria mais avançada. |
| Status sem coluna | Algum status não está em nenhuma coluna; a mensagem mostra quantos cards estão nele. |
| Coluna sem status | A coluna não tem status e não recebe cards. |

A cada mudança, a aplicação informa quantos cards mudaram de coluna: os cards que estão fora da coluna do seu status são movidos para ela na mesma operação, e o histórico de cada um registra "Movido de 'X' para 'Y' pelo mapeamento de status". **Desfazer** devolve esses cards à coluna anterior.

## Converter um projeto clássico

Num projeto clássico, a seção **Colunas** mostra o aviso de modo clássico. Para o admin, o aviso traz o botão **Converter para colunas e status**:

1. Selecione **Converter para colunas e status**. A aplicação mostra uma prévia, sem gravar nada:
   - o status que cada coluna vai receber: o status base que ela já tem hoje;
   - as colunas que ficam **sem status**: quando duas colunas têm o mesmo status (ex.: **A Testar** e **Testando**), ele fica na primeira, e as seguintes ficam sem status até você arrastar um para elas;
   - quantos cards vão ficar com o alerta de status fora da coluna.
2. Selecione **Converter**. A seção vira o editor **Colunas e status**, e o Board passa a seguir as regras do mapeamento.
3. Ajuste o mapeamento no editor: arraste status para as colunas que ficaram sem status, ou exclua as que não fazem mais sentido.

A conversão **não move nenhum card e não muda o status de nenhum card**. Os cards que ficarem fora da coluna do seu status (por exemplo, um card **Em homologação** no **Backlog**, ou os cards de uma coluna que ficou sem status) continuam onde estão, com o alerta no card.

Na **primeira gravação de uma alteração do mapeamento de status** (por exemplo, ao arrastar ou reordenar um status, ou torná-lo padrão), vale a regra de sempre: cards com alerta cujo status tem coluna vão para essa coluna; os cards cujo status ficou sem coluna continuam onde estão. A prévia da conversão já avisa quantos cards podem ser realocados. Ações que não alteram o mapeamento de status, como renomear uma coluna ou ajustar seu peso, não disparam essa realocação por si só.

Se alguém mudar as colunas entre a prévia e a confirmação, a conversão é recusada e a prévia é recalculada.

Para desfazer, use **Voltar ao modo clássico**, abaixo do editor, e confirme. Cada coluna volta a aceitar só o seu status padrão, e nenhum card muda de lugar.

## Efeitos no Board

- **Mudar o status de um card** (modal, árvore, edição em lote ou agentes) leva o card para a coluna do status. Se a coluna atual já aceita o status, o card fica onde está.
- **Arrastar para uma coluna com vários status** divide a coluna em uma zona por status: solte o card na zona do status desejado. Sem escolher zona, o card mantém o status se a coluna o aceitar; senão recebe o status padrão.
- **Criar um card** numa coluna aplica o status padrão dela.
- **Liberar a atribuição** mantém o status quando a coluna o aceita.
- Vale para a visualização por lanes e para o Kanban unificado.

## Permissões

| Ação | Admin | Membro | Visualizador |
|---|---:|---:|---:|
| Consultar o mapeamento | Sim | Sim | Sim |
| Alterar o mapeamento | Sim | Não | Não |
| Converter o projeto clássico e voltar ao clássico | Sim | Não | Não |

## Funcionalidades relacionadas

- [[07 - Configuracoes do Projeto/Gerenciar Colunas do Board|Gerenciar colunas do Board]]
- [[04 - Board e Visualizacoes/Criar Mover e Ordenar Cards|Criar, mover e ordenar cards]]
- [[10 - Referencia/Tipos Status e Prioridades|Tipos, status e prioridades]]

<details>
<summary><strong>Como funciona tecnicamente</strong></summary>

O projeto guarda o modo (`statusMappingMode`: `LEGACY` ou `MAPPED`) e cada coluna guarda a lista `statuses`. A prévia (`POST /projects/:id/columns/status-mapping/preview`) devolve erros, alertas e cards a realocar sem gravar; a gravação (`PUT /projects/:id/columns/status-mapping`) troca o mapeamento inteiro e realoca os cards na mesma transação. O move aceita `status` opcional, também disponível na ferramenta MCP `move_task`.

A conversão tem prévia (`GET /projects/:id/columns/status-mapping/conversion`), gravação (`POST /projects/:id/columns/status-mapping/convert`, com o mapeamento da prévia) e volta (`POST /projects/:id/columns/status-mapping/revert`). A gravação troca o modo e as listas de status na mesma transação, sem realocar cards, e recusa com 409 uma prévia desatualizada ou um projeto já convertido.

</details>
