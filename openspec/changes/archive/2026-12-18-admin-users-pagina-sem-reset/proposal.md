# Proposal

## Why

O CI da main falhou depois do merge do PR #45 no teste `admin-users-list.test.tsx` ("mostra a primeira página e avança para a próxima"). A causa não é o teste: em **Admin → Usuários**, o debounce da busca rodava também na montagem da página e, ao vencer (250 ms), voltava para a primeira página mesmo sem a busca ter mudado. Um clique em **Próximo** dentro dessa janela era desfeito: a lista mostrava a página 2 e voltava para a 1. No CI a primeira resposta chega antes do debounce vencer, e o teste às vezes caía nessa janela.

## What Changes

- O debounce da busca só volta para a primeira página quando o termo (sem espaços nas pontas) muda de fato. Abrir a página e avançar logo em seguida mantém a página escolhida.
- Teste que reproduz o caso de forma determinística (avançar e esperar o debounce vencer).

## Capabilities

### Modified Capabilities

- `user-permissions`: a listagem administrativa de usuários ganha a regra de paginação com busca.

## Impact

- `apps/web/src/pages/AdminUsersPage.tsx` (efeito do debounce).
- `apps/web/src/pages/admin-users-list.test.tsx` (teste novo).
- Sem mudança de API, dado ou texto.
