---
title: Criar, Mover e Ordenar Cards
type: guide
order: 3
---

# Criar, Mover e Ordenar Cards

Cards podem ser criados diretamente no fluxo, movidos entre etapas e ordenados dentro de uma coluna.

## Criar pela barra de comandos

1. No Kanban, abra o menu **Criar** na barra de comandos e selecione **Task** ou **Bug**.
2. A janela completa do item é aberta.
3. Preencha os campos necessários.
4. Salve.

O novo item utiliza inicialmente a primeira coluna, salvo quando outro contexto de criação já determina a coluna.

## Criar diretamente em uma coluna

Na visualização **Board**:

1. Abra a lane desejada.
2. Expanda a história que deve receber o card.
3. Na parte inferior da coluna, selecione **Adicionar card**.
4. Informe o título.
5. Escolha `Task` ou `Bug`.
6. Confirme.

Essa criação é indicada para registrar rapidamente trabalho já posicionado em uma etapa. Quando realizada dentro de uma lane de história, o novo card recebe automaticamente essa história como pai.

Na visualização **Unificado**:

1. Na coluna desejada, selecione **Adicionar card**.
2. A janela completa do item é aberta já com a coluna escolhida.
3. Escolha a história que será pai do card e preencha os demais campos.
4. Salve.

Como não há lane de história no quadro único, a escolha do pai fica explícita na janela em vez de ser herdada do contexto.

## Editar o título no Board

1. Localize o card.
2. Ative a edição do título.
3. Digite o novo texto.
4. Confirme ou clique fora para salvar.

Abrir o corpo do card apresenta os demais detalhes.

## Mover para outra coluna

1. Confirme que o card possui controle de arraste ativo.
2. Arraste o card pela alça lateral.
3. Posicione-o sobre a coluna de destino.
4. Solte.
5. O card assume o status base da nova coluna.

A atualização aparece imediatamente. Se o salvamento falhar, o card retorna à posição anterior.

## Ordenar dentro da mesma coluna

1. Arraste um card móvel.
2. Posicione-o sobre outro card da mesma coluna.
3. Solte na posição desejada.

A sequência vertical é salva para manter a organização em acessos posteriores.

## Coluna de concluídas: mais recentes no topo

A coluna de status base **Concluída** é ordenada pela data de conclusão: o card concluído por último aparece no topo. No cabeçalho da coluna há dois controles:

- **Ordem**: **Mais recentes** (padrão) ou **Ordem manual**, que volta à sequência salva por arraste.
- **Período**: **Todo o período** (padrão), **Últimos 7 dias**, **Últimas 2 semanas** ou **Últimos 30 dias**. Os dias são contados no calendário do fuso do projeto (America/Sao_Paulo), a partir da meia-noite.

Com um período escolhido, o contador da coluna mostra visíveis/total (ex.: `18/205`) e o fim da coluna informa quantas concluídas ficaram fora do período, com o atalho **Mostrar todas**. O recorte vale só para a coluna: o **Progresso Geral**, os filtros e os demais contadores continuam considerando todos os cards.

A escolha fica salva no seu perfil, separada por projeto: vale ao recarregar a página, em outro navegador ou computador, e nas visualizações **Board** e **Unificado**. Cada pessoa tem a própria escolha.

Enquanto a ordem é **Mais recentes**, arrastar um card para cima ou para baixo dentro da coluna de concluídas não muda nada, porque a posição vem da data. Para organizar à mão, escolha **Ordem manual**.

A data de conclusão é gravada quando o card entra no status **Concluída**, por qualquer caminho (arraste, janela do item, agente ou MCP). Sair desse status apaga a data; concluir de novo grava uma data nova. Arquivar preserva a data e restaurar a devolve. Editar um card já concluído não altera a data. Cards concluídos antes desta funcionalidade receberam a data do histórico de status; sem histórico, a data de fim realizado ou, por último, a data da última alteração.

## Cards que podem ser movidos

- Tasks folha.
- Bugs folha.
- Subtasks folha quando estão visíveis.
- Histórias folha quando o modo **Histórias como cards** está ativo.

Épicos e itens com filhos não podem ser arrastados.

Esses cards não arrastáveis aparecem **atenuados** no quadro: o card inteiro — título, chips e barras — fica com 70% de opacidade, o que dá o aspecto de texto cinza. É só uma indicação visual de que aquele card não é operacional (o status dele vem dos filhos); clicar continua abrindo a janela do item normalmente. Cards **cancelados** aparecem ainda mais discretos (60%), e os **arquivados**, na relação de arquivados, a 40%.

## Mover histórias folha no modo de cards

Histórias sem tasks podem participar diretamente do fluxo quando a exibição está em **Histórias como cards**. Quando ainda não possuem coluna, são exibidas na primeira coluna. O primeiro movimento explícito salva sua coluna e seu status. Na visualização **Board**, histórias funcionam como agrupadores e não são arrastadas entre colunas.

## Arrastar sobre cards ou espaços vazios

Um card pode ser solto:

- Sobre uma coluna vazia.
- No espaço livre de uma coluna.
- Sobre outro card para determinar posição.

A aplicação prioriza o elemento menor sob o cursor para distinguir cards de colunas.

Quando o fluxo não cabe inteiro na tela, segure o card junto à borda para o quadro rolar. A vaga acompanha a coluna que está sob o ponteiro depois da rolagem e é nela que o card é solto — inclusive no layout **Unificado**, de uma única faixa.

## Excluir pelo Board

A ação de exclusão aparece ao posicionar o cursor sobre o card. Antes de excluir, a aplicação solicita confirmação e informa que filhos e conteúdos relacionados também serão removidos.

> [!danger] Exclusão permanente
> Exclusão e arquivamento são ações diferentes. Para retirar um item sem perdê-lo, utilize o arquivamento.

## Permissões

| Ação | Admin | Membro | Visualizador |
|---|---:|---:|---:|
| Criar card | Sim | Sim | Não |
| Editar título | Sim | Sim | Não |
| Mover e ordenar | Sim | Sim | Não |
| Excluir | Sim | Sim | Não |

## Exemplo prático

Uma pessoa cria o bug **Cobrança duplicada** diretamente em **Backlog**. Depois da triagem, arrasta o card para **A Fazer**. Quando o trabalho começa, move para **Fazendo**, atualizando automaticamente o status para em andamento.

## Funcionalidades relacionadas

- [[03 - Estrutura do Trabalho/Leaf Rule e Itens Agregadores|Leaf Rule e itens agregadores]]
- [[04 - Board e Visualizacoes/Arquivar Restaurar e Excluir Itens|Arquivar, restaurar e excluir itens]]
- [[06 - Tasks Bugs e Subtasks/Tasks Bugs e Subtasks|Tasks, Bugs e Subtasks]]

<details>
<summary><strong>Como funciona tecnicamente</strong></summary>

### Drag-and-drop

Cards e colunas utilizam identificadores distintos no contexto de drag. A detecção considera primeiro o ponteiro e depois a interseção dos elementos.

### Movimentação

A interface aplica coluna e status de forma otimista e solicita a movimentação à API. O backend confirma tenant, projeto, papel, tipo, condição de folha e coluna de destino antes de persistir.

### Ordenação

Na mesma coluna, a sequência visível é convertida em posições numéricas. Cards de referência que não existem como itens móveis são excluídos dessa atualização.

### Data de conclusão

O campo `completedAt` do item é mantido por trigger no banco (SQLite e PostgreSQL), não pelo código de cada rota, para que toda escrita de status o atualize. A API o devolve nos itens e aceita `completedAt` na projeção `fields` de `list_tasks`. A coluna de concluídas ordena e recorta no navegador; a posição salva dos cards não muda.

### Atenuação de card não arrastável

O card raiz recebe `opacity-70` quando `isLeaf` é falso; `isLeaf` é derivado de `parentId` (um item é folha se nenhum outro item aponta para ele como pai). Cancelado e arquivado somam `opacity-60` e `opacity-40` pela mesma classe de status. Não existe atenuação por status de fluxo (`NOT_STARTED`, `IN_PROGRESS` etc.) nem por sprint.

</details>
