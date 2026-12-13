# Convites de usuário

Convites permitem que o administrador crie a conta sem definir a senha: o
usuário recebe um link, escolhe a própria senha (autenticação local) ou entra
com a conta corporativa (Microsoft/Google). O módulo só existe com a flag de
notificações habilitada no tenant.

## Fluxo

1. `POST /api/users` com `sendInvite: true` cria o usuário com um hash de senha
   aleatório e inutilizável (ninguém conhece a senha) e um convite `PENDING`.
2. Se o tenant tem provedor de e-mail ativo, o convite é enviado na hora; se
   não, permanece na fila e pode ser reenviado pelo administrador.
3. O usuário abre `/accept-invite?token=...`.
   - **Local:** informa senha e confirmação; a conta é ativada e a sessão é
     aberta automaticamente.
   - **OAuth:** a página orienta o login corporativo; ao autenticar com o mesmo
     e-mail do convite, o convite é marcado como aceito.
4. O administrador acompanha o status em `/admin/users` e pode reenviar ou
   revogar enquanto o convite estiver pendente.

## Regras de segurança

- Token aleatório de 256 bits; apenas o hash SHA-256 é armazenado. O token
  bruto existe só no e-mail e nunca aparece em log, API ou listagem.
- Validade de 7 dias, uso único e vínculo a tenant, usuário e e-mail.
- Reenviar revoga o convite anterior (token antigo deixa de funcionar).
- Respostas públicas não diferenciam token inexistente, expirado, revogado ou
  já usado: sempre `404` genérico. Requisições levam `Referrer-Policy:
  no-referrer` e `Cache-Control: no-store`.
- Limite em memória por IP (consulta e aceite) e por IP + token (falhas de
  senha), com `429` e `Retry-After`. Ajustável por ambiente:
  - `INVITATION_MAX_REQUESTS_PER_IP` (padrão 60)
  - `INVITATION_MAX_ATTEMPTS` (padrão 10)
  - `INVITATION_ATTEMPT_WINDOW_MS` (padrão 15 min)
- Senha local segue a política vigente (mínimo 8, maiúscula, número e símbolo)
  e é gravada como hash.
- Criação, reenvio, revogação e aceite registram ator, destinatário e método,
  nunca token nem senha.

## Endpoints

| Método | Rota | Acesso |
| --- | --- | --- |
| `POST` | `/api/users` (`sendInvite: true`) | ADMIN |
| `GET` | `/api/users` (campo `invitation`) | ADMIN |
| `POST` | `/api/users/:userId/invitation/resend` | ADMIN |
| `DELETE` | `/api/users/:userId/invitation` | ADMIN |
| `GET` | `/api/invitations/:token` | público |
| `POST` | `/api/invitations/:token/accept` | público |

Com a flag desligada, o cadastro não exibe a opção de convite, as rotas
administrativas respondem `404` e as rotas públicas também respondem como
inexistentes.

## Fila de e-mail

`runInvitationEmailRound` processa convites `PENDING`/`FAILED` vencidos,
ignora tenants com a flag desligada e agenda retry crescente (5 min ×
tentativa). Convites são transacionais: não respeitam janela comercial nem
preferências de notificação. Os testes usam `FakeEmailProvider`; nenhum e-mail
real é enviado.
