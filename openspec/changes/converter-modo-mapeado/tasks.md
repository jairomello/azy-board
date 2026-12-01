# Tasks

Board ref: a definir (card do Azy Board do mapeamento de status).

## 1. Domínio

- [x] 1.1 `proposeLegacyConversion` e `sameStatusMapping` em `packages/domain/src/statusMapping.ts`.
- [x] 1.2 Testes unitários: ordem do board, repetidos, alertas depois da conversão, comparação.

## 2. Persistência

- [x] 2.1 `StatusMappingWrite.modeChange` com pré-condições de modo e de colunas; `statuses: null` para a volta ao clássico.
- [x] 2.2 Adapters SQLite e PG; teste de paridade da conversão.
- [x] 2.3 Realocação da gravação do mapeamento registrada no histórico do card ("Movido de ... pelo mapeamento de status"), nos dois adapters, com paridade.

## 3. API

- [x] 3.1 `GET /columns/status-mapping/conversion`, `POST /convert` e `POST /revert` (admin), com 409 para prévia desatualizada e modo já aplicado.
- [x] 3.2 Testes de rota (`status-mapping.test.ts`) e cobertura de tempo real.

## 4. Web

- [x] 4.1 Botão de conversão no aviso de modo clássico (admin) e diálogo de prévia em chunk lazy.
- [x] 4.2 "Voltar ao modo clássico" no editor, com confirmação.
- [x] 4.3 Mensagens em pt-BR, en e es; testes de componente.
- [x] 4.4 Prévia avisa que a primeira alteração do mapeamento leva os cards com alerta à coluna do status.

## 5. Documentação e validação

- [x] 5.1 Wiki "Mapear Status nas Colunas".
- [x] 5.2 Jornada E2E da conversão.
- [ ] 5.3 Validação local do Lincoln.
