# Tasks

## 1. Regra de elegibilidade e leitura do estado

- [x] 1.1 Criar o predicado compartilhado de elegibilidade de projeto para notificações, com `isArchived`, suporte a estado futuro e fallback inelegível; verificar com testes de projeto ativo, arquivado, estado ativo, estado encerrado e estado desconhecido.
- [x] 1.2 Expor `getProjectNotificationState(tenantId, projectId)` no port de expansão, retornando `isArchived` e deixando a decisão para o predicado; verificar com teste de projeto existente, inexistente e de outro tenant no adapter SQLite.
- [x] 1.3 Implementar a mesma leitura no adapter PostgreSQL; verificar com o teste ADVANCED e paridade de comportamento com SQLite.

## 2. Expansão e rotinas

- [x] 2.1 Curto-circuitar `expandEvent` antes de resolver destinatários quando o projeto é inelegível, exceto para `project.archived`; verificar com teste de evento comum em projeto arquivado (sem notificação/entrega), evento de arquivamento (notificação gerada) e evento sem projeto (inalterado).
- [x] 2.2 Adicionar cache de estado por rodada em `expandPendingNotificationEvents` sem persistir entre rodadas; verificar com teste de múltiplos eventos do mesmo projeto e de arquivamento entre rodadas.
- [x] 2.3 Filtrar projetos arquivados na consulta do scanner de prazos; verificar com teste de item vencido em projeto arquivado (nenhum evento) e em projeto ativo (evento emitido).
- [x] 2.4 Excluir notificações de projeto inelegível da composição do boletim, mantendo-as visíveis na lista; verificar com teste de boletim com projeto arquivado (sem envio/entrada) e ativo (incluído).
- [x] 2.5 Revalidar a elegibilidade do projeto por entrega no dispatcher antes de chamar o provedor; verificar com teste de entrega de projeto arquivado marcada como suprimida sem envio e de entrega de projeto ativo enviada.
- [x] 2.6 Garantir que eventos e entregas sem projeto continuem intocados; verificar com teste de alerta operacional e notificação de conta passando pelo fluxo normal.

## 3. Arquivamento, supressão e desarquivamento

- [x] 3.1 Implementar a supressão idempotente em lote das entregas `PENDING` de um projeto, com motivo sanitizado e contagem; verificar com teste de múltiplas entregas, repetição e preservação de `SENT`/`SENDING`.
- [x] 3.2 Chamar a supressão após o arquivamento do projeto e registrar falha sem desfazer o arquivamento; verificar com teste de arquivamento com pendentes, arquivamento sem pendentes e falha simulada.
- [x] 3.3 Validar o desarquivamento: novos eventos voltam a gerar notificação e entregas suprimidas não são reenviadas; verificar com teste de ciclo arquivar → desarquivar → novo evento.
- [x] 3.4 Garantir que a futura lista de filtros por projeto consuma o mesmo predicado; verificar com teste de contrato do predicado e nota em `docs/notifications-project-filters.md`/design da change de filtros.

## 4. Documentação e integração

- [x] 4.1 Documentar a regra de elegibilidade, a exceção de arquivamento, a supressão de pendentes, o histórico preservado e o contrato para estados futuros em `docs/notifications-project-eligibility.md`; verificar com `bun run check:docs`.
- [x] 4.2 Executar a suíte de notificações (expansão, scanner, boletim, dispatcher, centro, preferências, convites e ausência limpa) para regressão; verificar com `bun test --isolate` dos arquivos do módulo.
- [x] 4.3 Rodar `bun run check`, `bun run check:docs` e `bun run openspec:validate`; verificar saída verde.
- [x] 4.4 Rodar o smoke com `SMOKE_NOTIFICATIONS=1` em SIMPLE e o fluxo ADVANCED em PostgreSQL + Valkey, incluindo projeto arquivado sem notificação; verificar ausência de envios e isolamento entre tenants.

## Workflow follow-up

- Arquivar a change com `bunx openspec archive notification-project-eligibility --yes` após aprovação, aplicando os deltas em `openspec/specs/`.
