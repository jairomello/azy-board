---
title: Administrar Usuários do Tenant
type: guide
order: 5
---

# Administrar Usuários do Tenant

A administração de usuários permite listar as contas do tenant, criar novas contas e ajustar o grupo global de cada pessoa. A tela está disponível somente para contas `ADMIN` e `ROOT`.

## Onde encontrar

1. Selecione **Administração** na barra lateral.
2. Abra **Usuários**.

A URL da tela é `/admin/users`. Contas `TEAM_MEMBER` e `MANAGER` não veem o menu nem acessam a rota.

## Consultar os usuários

A listagem apresenta as contas do tenant atual com nome, e-mail, grupo global, estado (**Ativo** ou **Desativado**) e o **Último login**. Quando a pessoa nunca entrou, a coluna mostra **Nunca acessou**. O grupo global é o nível de privilégio da conta, na ordem cumulativa:

| Grupo | Escopo |
|---|---|
| `TEAM_MEMBER` | Participa de projetos e opera conteúdo; sem acesso à administração. |
| `MANAGER` | Além das capacidades de membro de equipe, pode criar projetos. |
| `ADMIN` | Além das capacidades de gerente, administra usuários do tenant. |
| `ROOT` | Nível máximo, reservado a funções de plataforma. |

## Criar um usuário

1. Acione a ação de criação.
2. Informe nome, e-mail e senha inicial.
3. Escolha o grupo global da conta.
4. Confirme.

A senha inicial é definida no momento da criação; não existe fluxo de autoatendimento de recuperação de senha. Compartilhe a credencial inicial por canal seguro e oriente a pessoa a guardá-la.

## Ativar e desativar usuários

Cada linha da listagem tem um controle de status:

1. Localize a conta desejada.
2. Acione o controle **Desativar** ou **Ativar**.
3. Confirme pelo aviso de sucesso exibido na tela.

Regras e efeitos:

- Desativar preserva a conta, memberships, tarefas atribuídas, comentários e histórico; apenas o acesso é bloqueado.
- Uma conta desativada não consegue entrar pelo login local nem pelo login integrado (Microsoft/Google) e não pode concluir o aceite de um convite.
- As sessões humanas existentes são encerradas na próxima requisição e um cookie antigo não volta a funcionar quando a conta é reativada — é necessário um novo login.
- Enquanto a conta estiver desativada, API Keys e conexões MCP OAuth dessa pessoa são recusadas; ao reativar, as credenciais não revogadas voltam a funcionar e o acesso por login é restaurado.
- Ninguém pode desativar a própria conta.
- Um Admin não consegue ativar nem desativar uma conta `ROOT`.
- Operações em usuários são limitadas ao tenant ativo; tentar alterar uma conta de outro tenant retorna erro sem revelar sua existência.
- Toda alternância de status é registrada em log de auditoria com executor, usuário alvo e novo estado, sem dados sensíveis.

## Ajustar o grupo global

1. Localize a conta na listagem.
2. Acione a edição do grupo.
3. Escolha o novo grupo e confirme.

Regras aplicadas:

- Admin pode atribuir somente `TEAM_MEMBER`, `MANAGER` ou `ADMIN`.
- A atribuição de `ROOT` é reservada ao Root.
- Uma conta não pode alterar o próprio grupo; o controle aparece desabilitado para a conta autenticada.
- As regras são aplicadas no servidor; a interface apenas reflete o que a API autoriza.

## Regras e comportamentos

- A listagem e as mutações são limitadas ao tenant da conta autenticada.
- Alterar o grupo global afeta imediatamente as áreas visíveis na navegação e as autorizações do servidor.
- O último login registra apenas a criação de uma nova sessão humana (login local, login integrado ou aceite de convite local); navegação, renovação de sessão e ações administrativas não alteram o valor.
- Remover o acesso de uma pessoa a projetos específicos continua sendo feito pelas configurações de cada projeto, em **Membros**.

## Funcionalidades relacionadas

- [[10 - Referencia/Perfis e Permissoes|Perfis e permissões]]
- [[01 - Acesso e Navegacao/Entrar e Manter a Sessao|Entrar e manter a sessão]]
- [[07 - Configuracoes do Projeto/Gerenciar Membros e Papeis|Gerenciar membros e papéis]]

<details>
<summary><strong>Como funciona tecnicamente</strong></summary>

As rotas de administração exigem grupo global `ADMIN` ou superior (`GET /users`, `POST /users`, `PATCH /users/:id/group`, `PATCH /users/:id/status`). A atribuição de `ROOT` por um Admin é recusada com `403`; apenas o Root pode criar ou promover outra conta `ROOT`. O grupo global integra o token de sessão e é reavaliado a cada requisição.

O status fica persistido em `users.is_active`, com padrão ativo; o último login humano em `users.last_login_at`; e a desativação grava `users.sessions_invalidated_at` para que sessões emitidas antes do corte não voltem a valer após a reativação. `GET /users` devolve `isActive` e `lastLoginAt`, e `PATCH /users/:id/status` recebe `{ "active": true | false }`. O servidor bloqueia a própria conta, Admin em `ROOT` e alvos de outro tenant, e rela as regras de status em login, middleware de sessão, API Keys e MCP OAuth.

</details>
