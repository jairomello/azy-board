# Design

## Contexto

Pesquisa nas docs da Atlassian (Jira Cloud): cada status pertence a uma categoria (To Do,
In Progress, Done; cinza, azul, verde); em Board settings > Columns o admin arrasta status
entre colunas, uma coluna pode ter vários status e status sem coluna ficam em "Unmapped"
(e somem do board). O Jira não valida categoria × coluna: presume To Do na coluna da
esquerda, Done na da direita e In Progress no meio. Ao arrastar para uma coluna com vários
status, a coluna se divide em uma seção por status.

## Decisões

1. **Catálogo fixo + categoria.** Mantemos os 7 status do produto, cada um com categoria
   fixa. Status customizados por projeto exigiriam trocar o enum repetido em banco, API,
   MCP e web; fica fora.
2. **Um status, uma coluna.** Como no Jira, `status → coluna` deixa de ser ambíguo. A
   unicidade é validada no domínio e garantida pela gravação do mapeamento inteiro numa
   transação.
3. **Zonas por status no arrasto.** A camada de zonas não recebe eventos
   (`pointer-events: none`) para não disputar a detecção de colisão do dnd-kit nem a
   prévia por ponteiro do board (T89). Na soltura, a zona é lida pelo retângulo sob o
   ponteiro e só vale se for da mesma lane/coluna do destino.
4. **Status sem coluna continua visível.** Diferente do Jira, o card não some: fica na
   coluna atual com alerta, e as configurações mostram quantos cards há em cada status
   sem coluna.
5. **Alertas não bloqueiam.** O admin pode deixar um mapeamento "errado" de propósito.
   Como no Jira, cada soltura no editor grava na hora, com "Desfazer" no lugar de uma
   confirmação: um botão "Salvar" separado deixava o mapeamento só no rascunho (o board
   não recebia a coluna nova) e era inconsistente com as ações de coluna, que já gravam
   na hora. A prévia (`/status-mapping/preview`) continua na API para integrações.
6. **Armazenamento.** Em vez de uma tabela nova, `columns.statuses` guarda um array JSON
   (nulo = coluna clássica). Excluir uma coluna deixa os status dela sem coluna, como no
   Jira, sem precisar de cascata. `baseStatus` continua existindo como status padrão,
   então progresso, cor do cabeçalho, dashboard e leitores antigos seguem funcionando.
7. **Criação.** No modo mapeado, o card nasce com o status padrão da coluna de destino
   (o status do corpo continua ignorado na criação). Assim o "+" da coluna Fazendo cria
   um card Em andamento, sem divergência.
8. **Projetos existentes.** Ficam em `LEGACY` com todas as regras anteriores (inclusive
   B22, "primeira coluna compatível"). Nenhuma migração de dados.

## Riscos

- **Arrasto:** a zona depende da geometria lida na soltura. Mitigação: só vale se a zona
  for da coluna/lane do destino da prévia; sem zona, vale o status aceito ou o padrão.
- **Concorrência na gravação:** a realocação usa o status como pré-condição
  (`UPDATE ... WHERE status = ?`), então um card que mudou de status entre a prévia e a
  gravação não é movido por engano.
