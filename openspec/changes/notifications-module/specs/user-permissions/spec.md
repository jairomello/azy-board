# Spec Delta

## MODIFIED Requirements

### Requirement: Administração de usuários por Admin
O sistema SHALL exibir um grupo de menu `Admin` e disponibilizar nele a listagem e o cadastro de usuários do tenant para Admin e Root. Admin SHALL poder definir os grupos `TEAM_MEMBER`, `MANAGER` e `ADMIN`, mas SHALL não poder atribuir `ROOT`. O cadastro de usuário SHALL validar o e-mail como identidade global, SHALL rejeitar endereço já existente em qualquer tenant e SHALL permitir senha inicial ou convite por e-mail.

#### Scenario: Admin visualiza menu e usuários
- **WHEN** um Admin acessa a aplicação
- **THEN** o menu lateral exibe `Admin` e a área exibe usuários do tenant ativo

#### Scenario: Membro não visualiza Administração
- **WHEN** um Membro de Equipe ou Gerente acessa a aplicação
- **THEN** o menu `Admin` não é exibido e a rota retorna 403 se acessada diretamente

#### Scenario: Admin cadastra usuário
- **WHEN** um Admin cadastra um usuário e escolhe um grupo não Root
- **THEN** o sistema cria o usuário no tenant ativo com o grupo escolhido

#### Scenario: Admin cadastra e-mail já existente em outro tenant
- **WHEN** um Admin tenta cadastrar um e-mail que já pertence a um usuário de outro tenant
- **THEN** o sistema retorna 409 com mensagem explícita e não cria o usuário

#### Scenario: Admin tenta atribuir Root
- **WHEN** um Admin tenta criar ou alterar um usuário para o grupo `ROOT`
- **THEN** o sistema retorna 403 e não persiste a alteração

#### Scenario: Admin cadastra usuário enviando convite
- **WHEN** um Admin cadastra um usuário com a opção de convite marcada
- **THEN** o usuário é criado com convite pendente, o status aparece na listagem e o e-mail de convite é enfileirado

#### Scenario: Admin cadastra usuário com senha inicial
- **WHEN** um Admin cadastra um usuário sem convite e informa senha válida
- **THEN** o usuário é criado com a senha definida e pode autenticar imediatamente

#### Scenario: Status do convite na listagem
- **WHEN** um Admin consulta a lista de usuários
- **THEN** vê quais usuários têm convite pendente, aceito, expirado, revogado ou com falha de envio

#### Scenario: Reenvio e revogação pelo Admin
- **WHEN** um Admin reenvia ou revoga um convite pendente
- **THEN** o status e o token do convite são atualizados conforme o ciclo de vida, sem duplicar o usuário

#### Scenario: Cadastro em instalação OAuth com convite
- **WHEN** a instalação usa Microsoft ou Google e o Admin marca convite
- **THEN** o usuário é criado e o convite orienta o login corporativo, sem senha local

#### Scenario: Falha no envio do convite
- **WHEN** o provedor de e-mail falha ao enviar o convite
- **THEN** o usuário permanece criado no tenant com status de falha e o Admin pode reenviar
