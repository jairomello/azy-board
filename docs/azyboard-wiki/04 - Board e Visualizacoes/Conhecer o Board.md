---
title: Conhecer o Board
type: guide
order: 1
---

# Conhecer o Board

O Board é o ambiente operacional principal do projeto. Ele pode combinar o fluxo Kanban com a hierarquia **Épico → História → Cards** ou apresentar um fluxo simples com uma história fixa e cards de trabalho.

## Onde encontrar

1. Acesse a página **Projetos**.
2. Selecione um projeto.
3. A aplicação abre o Board na visualização Kanban.

O cabeçalho contextual mostra **Nome do projeto • Board**. A navegação entre áreas fica na barra lateral fixa.

## Estrutura da tela

O Board é dividido em cinco áreas:

1. Barra lateral de navegação (Projetos; Board, com Configurações e Dashboard logo abaixo; e, na parte inferior, Ajuda, Administração e Conta, conforme permissões). Configurações abre um submenu com os grupos da página.
2. Cabeçalho contextual com idioma, tema e menu do perfil.
3. Barra de comandos com visualização, filtros, opções e criação.
4. Seletor com as três visualizações: **Board**, **Unificado** e **Árvore**.
5. Colunas do fluxo: lanes de épico e história no **Board**, uma faixa com todos os cards do recorte no **Unificado**, ou a grade hierárquica na **Árvore**.

## Navegação e cabeçalho

- A barra lateral mantém as áreas do projeto acessíveis a qualquer momento; em telas estreitas ela vira um menu de gaveta.
- O cabeçalho contextual confirma o projeto atual e reúne o seletor de idioma, o alternador de tema e o menu do perfil (conta, projetos ocultos e sair).
- Quando o projeto está aberto, o cabeçalho também mostra um badge com os avatares das pessoas online naquele projeto. A relação completa de nomes fica disponível na dica e para leitores de tela; com mais de cinco pessoas, aparecem cinco avatares e um indicador `+N`.
- O botão flutuante do Azy Agent fica disponível em todas as telas protegidas.

## Barra de comandos

A barra de comandos reúne os controles do Board.

### Visualização

- Alternância segmentada entre **Board**, **Unificado** e **Árvore**.
- Seletor rápido de squad.
- Alternância de densidade (confortável ou compacta).
- Consulta de itens arquivados (botão de ícone).

### Filtros

- Painel suspenso **Filtros** com squad, módulo, sprint, responsável, autor, centro de custo, versão, prioridade, status, tipo, tags e última alteração.
- O botão exibe um contador de filtros ativos.

### Opções

- Painel suspenso **Opções** (disponível nas três visualizações): mostrar ou ocultar subtasks, alternar histórias entre lanes e cards, ocultar épicos vazios e ocultar histórias vazias — cada visão exibe só o que tem efeito nela. Também reúne cronograma e exportação.

### Criar

- Menu suspenso **Criar** com **Módulo, Épico, História, Task e Bug**.
- Disponível na visualização Kanban e na Tree View.
- Na árvore, ações adicionais por linha permitem criar filhos no contexto do módulo, épico, história, task ou bug selecionado.

### Modo de exibição dos módulos

Em projetos hierárquicos, no layout **Por épico**, os módulos podem ser exibidos em **Hierarquia** (lanes aninhadas contínuas) ou em **Abas** (um módulo por vez). A escolha fica na barra de comandos e é persistida por projeto.

### As três visualizações

- **Board** (inicial): o Kanban em lanes de módulo, épico e história, descrito abaixo. É a visão que sempre existiu e não muda ao usar o Unificado.
- **Unificado**: uma única faixa de colunas com todos os cards do recorte. Os filtros definem o que aparece e cada card mantém, no breadcrumb, o épico e a história de origem. Indicado para ver o trabalho todo de uma vez e recortar por sprint, responsável, status ou tag.
- **Árvore**: a grade hierárquica com edição por célula.

No **Unificado**, os controles de abas de módulo, expandir/recolher e ocultar épicos ou histórias vazias não são exibidos, porque não existem lanes a recolher ou ocultar. **Filtros**, **Opções** (cronograma e exportação), **Criar** e a densidade continuam disponíveis. A visualização escolhida vale para a aba atual; ao reabrir o projeto, o Board inicia em **Board**.

## Lanes de épico e história

No layout **Por épico**, cada épico forma uma faixa horizontal principal. Seu cabeçalho apresenta:

- Nome do épico.
- Quantidade de histórias e cards visíveis.
- Progresso dos cards descendentes.
- Controle para expandir ou recolher.
- Ação de edição do épico.

Por padrão, cada história forma uma segunda lane dentro do épico. A indentação, a linha hierárquica e a cor de apoio deixam explícito que ela pertence à lane principal. O cabeçalho da história apresenta título, quantidade de cards, progresso, accordion independente e ação de edição.

No layout **Unificado** essas lanes dão lugar a uma única sequência de colunas. O épico e a história continuam rastreáveis pelo breadcrumb do card, e a contagem de cada coluna soma todos os cards do recorte.

Cards com épico, mas sem história ancestral, são reunidos em **Sem história**. Tasks e bugs sem épico são agrupados em **Sem épico**.

O controle de histórias pode trocar essa representação pelo modo de cards. Nesse modo, histórias folha voltam a participar das colunas como cards móveis e histórias agregadoras aparecem como referências não arrastáveis, preservando o comportamento anterior.

## Fluxo simples

No modo **Simples**, o Board exibe uma única história fixa e as colunas do projeto. Módulos, épicos e os controles de expandir/recolher swimlanes não aparecem. TASKs e BUGs vinculados à história fixa são exibidos diretamente no fluxo único; filtros de sprint, responsável, tipo e tags continuam disponíveis.

## Colunas

As colunas representam etapas do fluxo. No layout **Por épico**, a mesma ordem é repetida em todas as lanes para permitir a comparação entre épicos e histórias. No layout **Unificado**, a sequência aparece uma única vez e reúne todo o recorte.

O cabeçalho de uma coluna mostra:

- Nome da etapa.
- Quantidade de cards naquela etapa e agrupamento.
- Área de arraste para reordenar a coluna.

Existe um espaço de respiro entre o cabeçalho da coluna e o primeiro card. Esse afastamento separa visualmente a identificação da etapa do conteúdo operacional.

## Cards

Um card pode apresentar:

- Breadcrumb.
- Título.
- Tags.
- Etiqueta com o status do card, ao lado do tipo; em âmbar, com a dica "Status diferente da coluna", quando o status não combina com a coluna em que o card está.
- Barra de avanço no fluxo, com progresso de checklist quando existir.
- Tipo e prioridade.
- Pontos.
- Quantidade de filhos.
- Responsável humano ou agente de IA.
- Ações de arquivamento e exclusão.

O controle lateral do card indica se ele pode ser arrastado.

A barra de avanço fica entre as tags/tipo e o rodapé e só aparece quando o avanço é maior que zero. O percentual vem do **status** do card, com a coluna refinando dentro da faixa: um card concluído vale 100% mesmo fora da coluna final, um card em homologação fora da coluna de homologação vale o peso dela, e um card cancelado não exibe barra. Ela usa um trilho arredondado com marcas a cada 25% e preenchimento em gradiente derivado dos tokens do tema: a família de avanço no parcial e o token de concluído em 100%. O contador de checklist, quando existir, aparece junto da barra. A transição de largura é curta e é desativada quando a pessoa prefere movimento reduzido.

## Estados do Board

### Carregamento

Enquanto os dados do projeto são preparados, a aplicação apresenta um indicador central.

### Épico sem cards

No layout **Por épico**, uma lane de épico pode continuar visível mesmo vazia. Isso ajuda a identificar épicos cadastrados que ainda não foram detalhados.

### História sem cards

No layout **Por épico**, com histórias como lanes, uma história vazia continua visível e oferece as colunas para criação contextual. O filtro **Ocultar histórias vazias** pode removê-la temporariamente.

### Recorte sem cards

No layout **Unificado**, quando nenhum card satisfaz os filtros, as colunas continuam visíveis e o cabeçalho do quadro informa que o recorte atual está vazio.

### Projeto simples sem itens

As colunas e a história fixa permanecem disponíveis para a criação dos primeiros cards.

### Projeto sem itens

As colunas e os épicos existentes permanecem disponíveis para a criação dos primeiros cards.

## Presença no projeto

Enquanto uma tela de projeto (Board, Dashboard ou Configurações) está aberta, a aplicação envia uma batida de presença e atualiza a lista de pessoas online a cada 15 segundos; ao abrir a tela ou voltar o foco/visibilidade, a atualização é imediata.

- A presença vale para o projeto como um todo, não por filtro ou card, e inclui a própria pessoa.
- Quem fica 60 segundos sem batida sai da lista automaticamente; fechar a aba não exige chamada de saída.
- Falhas de rede na presença são silenciosas e não bloqueiam o Board; o próximo ciclo tenta novamente.
- O badge aparece apenas em telas de projeto; Admin, Conta e a lista de Projetos não registram presença.
- Páginas e perfis de outro tenant não veem a presença do projeto, e usuários desativados não aparecem.

## Permissões

| Ação | Admin | Membro | Visualizador |
|---|---:|---:|---:|
| Consultar Board | Sim | Sim | Sim |
| Usar filtros locais | Sim | Sim | Sim |
| Criar e editar itens | Sim | Sim | Não |
| Mover e ordenar cards | Sim | Sim | Não |
| Configurar colunas | Sim | Não | Não |
| Ver e aparecer na presença do projeto | Sim | Sim | Sim |

## Exemplo prático

No Board de **Portal do Cliente**, a pessoa expande o épico **Cobrança recorrente**, abre a história **Renovar assinatura**, verifica dois cards em **Fazendo** e um em **A Testar** e abre o card bloqueado para consultar seus detalhes.

## Funcionalidades relacionadas

- [[04 - Board e Visualizacoes/Swimlanes e Colunas|Swimlanes e colunas]]
- [[04 - Board e Visualizacoes/Criar Mover e Ordenar Cards|Criar, mover e ordenar cards]]
- [[04 - Board e Visualizacoes/Filtros do Board|Filtros do Board]]
- [[06 - Tasks Bugs e Subtasks/Tasks Bugs e Subtasks|Tasks, Bugs e Subtasks]]

<details>
<summary><strong>Como funciona tecnicamente</strong></summary>

### Carregamento

A página carrega em paralelo colunas, itens, módulos, tags, sprints, membros, versões, centros de custo, squads e dados do projeto. A interface deriva histórias, épicos, folhas, grupos e cards visíveis a partir desse estado.

### Agrupamento

O ancestry path de cada item permite localizar os ancestrais épico e história. No layout **Por épico**, o frontend utiliza essa informação para construir os dois níveis de lanes, o agrupamento **Sem história** e a lane **Sem épico**. No layout **Unificado**, o mesmo recorte é exibido em uma lista única por coluna.

### Interação

O Board utiliza contextos de drag-and-drop para cards e colunas. Mutações bem-sucedidas são persistidas pela API e comunicadas aos participantes conectados.

### Presença

O `AppShell` consulta `POST /api/projects/:projectId/presence` e `GET /api/projects/:projectId/presence` a cada 15 segundos enquanto a tela de projeto está montada. O servidor guarda uma linha por tenant/projeto/usuário em `project_presence` (chave composta, FKs com cascata e índice por `last_seen_at`), considera online quem teve batida nos últimos 60 segundos e omite usuários inativos. O `POST` remove de forma best-effort linhas do mesmo projeto com mais de 24 horas; a identidade e o tenant vêm sempre da sessão, nunca do corpo ou da query. A presença é deliberadamente separada do WebSocket de sincronização.

</details>
