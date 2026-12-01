# Proposal

## Why

A change `mapeamento-status-colunas` (PR #35, em produção desde 2026-11-30) deixou todos os
projetos existentes no modo clássico (`LEGACY`) por decisão: nada mudaria neles sem o admin
pedir. Para usar "Colunas e status" (status agrupados por coluna, zonas por status no
arrasto, como no Jira) num projeto que já existe, falta a conversão `LEGACY` → `MAPPED`.

## What Changes

- No aviso de modo clássico da seção "Colunas", o admin ganha **"Converter para colunas e
  status"**, que abre uma prévia antes de gravar.
- Regra da conversão: cada coluna, na ordem do board, recebe o próprio status base. Status
  repetido (ex.: "A Testar" e "Testando" com o mesmo status) fica na primeira coluna; as
  seguintes ficam sem status (alerta "coluna sem status"). Status que nenhuma coluna tem
  ficam em "Status não mapeados".
- **Nenhum card muda de lugar** nem de status: os que ficarem fora da coluna do seu status
  ganham o alerta que o board já mostra no modo mapeado. A prévia diz quantos.
- A conversão grava o modo e os status das colunas na mesma transação; o `baseStatus` não
  muda, então progresso e cores ficam iguais. Prévia desatualizada (colunas mudaram) ou
  projeto já convertido são recusados com 409.
- No editor "Colunas e status", o admin ganha **"Voltar ao modo clássico"**, com
  confirmação: as colunas voltam a aceitar só o status padrão, sem mover cards.
- API: `GET /projects/:id/columns/status-mapping/conversion` (prévia),
  `POST .../convert` e `POST .../revert`, todas de admin.

## Capabilities

### Modified Capabilities

- `board-status-mapping`: o modo deixa de ser fixo para projetos existentes (conversão e
  volta ao clássico por projeto) e o editor/aviso ganham as duas ações.

## Impact

- Domínio: `proposeLegacyConversion` e `sameStatusMapping` em `packages/domain/src/statusMapping.ts`.
- Persistência: `replaceStatusMapping` aceita troca de modo com pré-condições (SQLite e PG).
- API: rotas em `apps/api/src/routes/columns.ts`.
- Web: `LegacyMappingNotice`, novo `LegacyConversionDialog` (chunk lazy), seção Colunas e i18n.
- Sem migração de schema. Sem mudança no MCP.

## Fora do escopo

- Escolher, na prévia, qual coluna fica com o status repetido (resolve-se depois no editor).
- Converter vários projetos de uma vez; ferramenta MCP para converter.
