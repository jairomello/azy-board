# Spec Delta

## MODIFIED Requirements

### Requirement: Recorte da coluna de concluídas por período
O sistema SHALL permitir recortar a coluna de concluídas por **Todo o período** (padrão), **Últimos 7 dias**, **Últimas 2 semanas** ou **Últimos 30 dias**, contados em dias-calendário no fuso do projeto a partir da meia-noite. Com recorte ativo, o contador da coluna SHALL mostrar visíveis/total e a coluna SHALL informar quantas concluídas ficaram fora do período, com atalho para mostrar todas. O recorte SHALL NOT alterar o progresso geral, os filtros do Board nem os demais contadores, exceto a contagem por valor do popover Filtros, que mostra o que a tela mostraria e por isso desconta as concluídas fora do período (decisão Q-7 do redesenho do board, 2026-12-10).

#### Scenario: Últimas 2 semanas
- **WHEN** o usuário escolhe **Últimas 2 semanas**
- **THEN** a coluna mostra só os cards concluídos desde a meia-noite de 14 dias atrás e o contador exibe visíveis/total

#### Scenario: Mostrar todas
- **WHEN** há concluídas fora do período e o usuário aciona **Mostrar todas**
- **THEN** o período volta para **Todo o período**

#### Scenario: Progresso inalterado
- **WHEN** um período está ativo
- **THEN** o Progresso Geral continua contando todos os cards concluídos

#### Scenario: Contagem do popover Filtros segue a tela
- **WHEN** um período está ativo e o usuário abre um campo no popover Filtros
- **THEN** a contagem de cada valor desconta as concluídas que o período esconde, enquanto os filtros aplicados e o Progresso Geral não mudam
