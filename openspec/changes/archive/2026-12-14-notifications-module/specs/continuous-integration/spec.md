# Spec Delta

## ADDED Requirements

### Requirement: Matriz de notificações no CI

O CI SHALL validar o módulo de notificações com o flag desabilitado e habilitado, nos perfis SIMPLE e ADVANCED, sem enviar e-mails reais. A suíte SHALL usar provedor fake/in-memory, cobrir captura, preferências, fila, retry, boletim, expurgo, convites, incidentes, tools MCP, ajuda e ausência limpa, além de regressão dos fluxos afetados. Falha em qualquer cenário SHALL reprovar o job.

#### Scenario: Flag desabilitado em SIMPLE
- **WHEN** o CI executa a suíte SIMPLE com o flag desabilitado
- **THEN** valida ausência de rotas, UI, workers, tools, ajuda e convites sem exigir serviços externos

#### Scenario: Flag habilitado em SIMPLE
- **WHEN** o CI executa a suíte SIMPLE com o flag habilitado
- **THEN** valida captura, preferências, fila, boletim e convites usando provedor de e-mail fake

#### Scenario: Matriz ADVANCED
- **WHEN** o CI executa o gate ADVANCED
- **THEN** repete os cenários de flag ligado/desligado sobre PostgreSQL e coordenação, sem SMTP ou Graph reais

#### Scenario: Nenhum e-mail real
- **WHEN** qualquer teste de notificação é executado
- **THEN** o provedor fake é injetado e tentativas de rede para SMTP/Graph falham de forma explícita

#### Scenario: Regressão dos fluxos afetados
- **WHEN** a suíte de regressão é executada
- **THEN** cobre login, cadastro/convite, shell, conta, admin, permissões, MCP e realtime, comparando o comportamento com o flag ligado e desligado

#### Scenario: Contratos e ajuda
- **WHEN** o CI valida contratos
- **THEN** verifica OpenAPI, catálogo MCP, i18n, módulo de ajuda condicionado ao flag e migrations SQLite/PostgreSQL
