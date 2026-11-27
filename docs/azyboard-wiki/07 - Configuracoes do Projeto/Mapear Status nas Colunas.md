---
title: Mapear Status nas Colunas
type: guide
order: 2
---

# Mapear Status nas Colunas

O mapeamento de status define quais status ficam em cada coluna do Board, da mesma forma que no Jira. Ele evita situações sem sentido, como um card na coluna **Backlog** com status **Em homologação**.

Vale para projetos novos. Projetos criados antes do mapeamento continuam no **modo clássico** (um status base por coluna), sem nenhuma alteração.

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
2. Abra a seção **Status e colunas**, logo depois de **Colunas**.
3. Em cada coluna:
   - use **Adicionar status…** para incluir um status (se ele estava em outra coluna, sai de lá);
   - use a estrela para tornar um status o padrão;
   - use o **×** para tirar o status da coluna.
4. Selecione **Salvar mapeamento**.

A seção mostra os **alertas** enquanto você edita. Eles não impedem salvar:

| Alerta | Quando aparece |
|---|---|
| Categorias misturadas | A coluna tem status de categorias diferentes (ex.: Backlog com Em homologação). |
| Ordem das categorias | A coluna está à direita de outra de categoria mais avançada. |
| Status sem coluna | Algum status não está em nenhuma coluna; a mensagem mostra quantos cards estão nele. |
| Coluna sem status | A coluna não tem status e não recebe cards. |

Ao salvar, a aplicação mostra os alertas e quantos cards mudarão de coluna. Se você quiser manter o mapeamento mesmo assim, confirme em **Salvar mesmo assim**. Os cards cujo status passou para outra coluna são movidos na mesma operação.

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
| Alterar e salvar | Sim | Não | Não |

## Funcionalidades relacionadas

- [[07 - Configuracoes do Projeto/Gerenciar Colunas do Board|Gerenciar colunas do Board]]
- [[04 - Board e Visualizacoes/Criar Mover e Ordenar Cards|Criar, mover e ordenar cards]]
- [[10 - Referencia/Tipos Status e Prioridades|Tipos, status e prioridades]]

<details>
<summary><strong>Como funciona tecnicamente</strong></summary>

O projeto guarda o modo (`statusMappingMode`: `LEGACY` ou `MAPPED`) e cada coluna guarda a lista `statuses`. A prévia (`POST /projects/:id/columns/status-mapping/preview`) devolve erros, alertas e cards a realocar sem gravar; a gravação (`PUT /projects/:id/columns/status-mapping`) troca o mapeamento inteiro e realoca os cards na mesma transação. O move aceita `status` opcional, também disponível na ferramenta MCP `move_task`.

</details>
