# user-invitations Specification

## Purpose
Permitir que administradores convidem novos usuários por e-mail e que o convidado ative a conta com segurança, definindo a própria senha em autenticação local ou sendo orientado ao login corporativo em OAuth.

## Requirements

### Requirement: Cadastro de usuário com convite opcional

Ao cadastrar um usuário, o administrador SHALL poder escolher entre definir uma senha inicial ou enviar um convite por e-mail. A opção de convite SHALL existir para autenticação local e OAuth. Com convite em autenticação local, o usuário SHALL ser criado sem senha utilizável até o aceite; com OAuth, o convite SHALL orientar o login pelo provedor e SHALL NOT criar senha local.

#### Scenario: Criar usuário enviando convite em autenticação local
- **WHEN** o administrador informa nome, e-mail, grupo e marca "enviar convite"
- **THEN** o usuário é criado no tenant com convite pendente, sem senha conhecida, e o e-mail de convite é enfileirado

#### Scenario: Criar usuário com senha definida pelo administrador
- **WHEN** o administrador desmarca o convite e informa uma senha válida
- **THEN** o usuário é criado com a senha informada e nenhum convite é gerado

#### Scenario: Criar usuário com convite em instalação OAuth
- **WHEN** a instalação usa Microsoft ou Google e o administrador envia convite
- **THEN** o convite explica o login corporativo, não permite criar senha local e o usuário é criado no tenant

#### Scenario: Convite sem e-mail válido
- **WHEN** o administrador tenta enviar convite para endereço inválido ou já cadastrado
- **THEN** o cadastro é rejeitado com mensagem segura, sem criar usuário ou convite duplicado

#### Scenario: Grupo não permitido
- **WHEN** um ADMIN tenta convidar usuário para ROOT ou para grupo acima do seu
- **THEN** a operação é negada e nenhum convite é criado

### Requirement: Token de convite seguro e de uso único

O convite SHALL usar token aleatório de alta entropia, armazenado apenas como hash, com validade padrão de 7 dias, uso único e associação a tenant, usuário e e-mail. O token SHALL NOT aparecer em logs, auditoria, telemetria ou listagens administrativas. Reenviar um convite SHALL invalidar o token anterior.

#### Scenario: Token válido é aceito uma vez
- **WHEN** o convidado abre o link com token válido e conclui o aceite
- **THEN** o convite é marcado como aceito e o mesmo token deixa de funcionar

#### Scenario: Token expirado
- **WHEN** o convidado tenta usar um convite após a validade
- **THEN** o sistema informa a expiração e oferece contato com o administrador, sem criar sessão

#### Scenario: Reenvio invalida o anterior
- **WHEN** o administrador reenvia o convite
- **THEN** um novo token é gerado, o anterior é invalidado e o novo e-mail é enfileirado

#### Scenario: Token não é exposto
- **WHEN** o administrador consulta a lista de usuários ou o histórico do convite
- **THEN** vê apenas status, datas e destinatário, nunca o token ou seu hash

#### Scenario: Token de outro tenant
- **WHEN** um token válido é apresentado fora do tenant de origem
- **THEN** o aceite é negado sem revelar dados do usuário ou da organização

### Requirement: Envio do e-mail de convite

O sistema SHALL enviar o convite usando o provedor de e-mail ativo do tenant, em formato texto e HTML, no idioma do destinatário ou fallback pt-BR, com link absoluto para a página de aceite e prazo de validade. O envio SHALL ser transacional, fora das preferências de notificação e da janela de horário comercial. Falha de envio SHALL ser registrada e reenviável pelo administrador sem duplicar o usuário.

#### Scenario: Convite enviado com sucesso
- **WHEN** o administrador cria o usuário com convite e o provedor está ativo
- **THEN** o e-mail é enfileirado, enviado e o convite aparece como "enviado" na administração

#### Scenario: Provedor de e-mail indisponível
- **WHEN** o provedor não está configurado ou falha no envio
- **THEN** o usuário permanece criado com convite pendente, o status fica "falha no envio" e o administrador pode reenviar

#### Scenario: Convite em outro idioma
- **WHEN** o destinatário tem idioma en ou es
- **THEN** o e-mail é renderizado no idioma dele, com fallback pt-BR em chave ausente

#### Scenario: Link do convite
- **WHEN** o convidado aciona o botão do e-mail
- **THEN** é levado à página de aceite com o token, sem exigir login prévio

#### Scenario: Reenvio não duplica usuário
- **WHEN** o administrador reenvia o convite de um usuário pendente
- **THEN** o mesmo usuário é mantido e apenas um novo convite válido é gerado

### Requirement: Aceite do convite com autenticação local

Na autenticação local, a página de aceite SHALL validar o token, exibir nome e e-mail do convidado, solicitar senha e confirmação conforme a política vigente e ativar a conta. Após o aceite bem-sucedido, o sistema SHALL autenticar o usuário e iniciar a sessão, ou direcioná-lo ao login com confirmação. A senha SHALL ser armazenada como hash e nunca registrada.

#### Scenario: Definição de senha válida
- **WHEN** o convidado informa senha e confirmação que atendem à política
- **THEN** a conta é ativada, o convite é marcado como aceito e o usuário entra na aplicação

#### Scenario: Senha fora da política
- **WHEN** a senha não atende aos requisitos mínimos
- **THEN** o aceite é recusado com mensagem de validação e o convite permanece utilizável

#### Scenario: Confirmação divergente
- **WHEN** a confirmação não coincide com a senha
- **THEN** o sistema rejeita sem alterar a senha ou consumir o convite

#### Scenario: Token inválido ou já usado
- **WHEN** o convidado envia token inexistente, revogado, expirado ou já aceito
- **THEN** o sistema responde com erro genérico e não cria sessão nem altera credenciais

#### Scenario: Senha nunca é exposta
- **WHEN** o aceite é concluído ou falha
- **THEN** a senha não aparece em resposta, log, auditoria ou telemetria

### Requirement: Aceite do convite em instalação OAuth

Em instalações com provedor integrado, a página de aceite SHALL reconhecer o convite, explicar que a autenticação é feita pelo provedor e direcionar ao login corporativo, sem campos de senha local. O convite SHALL ser marcado como aceito quando o usuário autenticar com o e-mail convidado.

#### Scenario: Convite aberto em instalação OAuth
- **WHEN** o convidado abre o link em instalação Microsoft ou Google
- **THEN** a página informa o provedor, não exibe campos de senha e oferece "Continuar com o provedor"

#### Scenario: Login corporativo conclui o convite
- **WHEN** o usuário autentica no provedor com o e-mail convidado
- **THEN** o convite pendente é marcado como aceito e o acesso é liberado no tenant

#### Scenario: E-mail diferente do convite
- **WHEN** o login corporativo retorna e-mail diferente do convite
- **THEN** o convite permanece pendente e o acesso não é vinculado a outro usuário

#### Scenario: Senha local não é criada
- **WHEN** a instalação é OAuth e o convite é aceito
- **THEN** nenhuma senha local é armazenada e a troca de senha continua indisponível na conta

### Requirement: Gestão e ciclo de vida dos convites

O sistema SHALL permitir ao administrador consultar o status do convite (pendente, enviado, falha no envio, aceito, expirado, revogado), reenviar e revogar convites pendentes. Convites expirados ou revogados SHALL NOT permitir acesso. A listagem SHALL respeitar o tenant e o RBAC.

#### Scenario: Consultar status
- **WHEN** o administrador abre a gestão de usuários
- **THEN** vê o status do convite e a data do último envio de cada usuário convidado

#### Scenario: Revogar convite
- **WHEN** o administrador revoga um convite pendente
- **THEN** o token deixa de funcionar imediatamente e o status passa a revogado

#### Scenario: Convite expirado
- **WHEN** o prazo de validade passa sem aceite
- **THEN** o status passa a expirado e o administrador pode gerar novo convite

#### Scenario: Administrador de outro tenant
- **WHEN** um administrador tenta consultar, reenviar ou revogar convite de outro tenant
- **THEN** a operação é negada sem revelar a existência do convite

#### Scenario: Usuário já ativo
- **WHEN** o administrador tenta convidar um usuário já ativo
- **THEN** o sistema recusa o novo convite e mantém a conta atual

### Requirement: Segurança, limite e auditoria de convites

As rotas públicas de aceite SHALL ser limitadas por taxa, resistentes a enumeração, protegidas contra CSRF quando aplicável e SHALL validar token, tenant, status e validade em cada uso. Criação, reenvio, revogação e aceite SHALL ser auditados com ator, destinatário e resultado, sem token nem senha.

#### Scenario: Tentativas repetidas de token
- **WHEN** um cliente tenta muitos tokens inválidos em sequência
- **THEN** as tentativas são limitadas sem revelar se o e-mail existe

#### Scenario: Auditoria de reenvio
- **WHEN** o administrador reenvia um convite
- **THEN** a auditoria registra ator, destinatário, data e resultado, sem token

#### Scenario: Auditoria de aceite
- **WHEN** o convidado aceita o convite
- **THEN** a auditoria registra a ativação da conta e o método usado, sem senha

#### Scenario: Requisição sem autorização administrativa
- **WHEN** um usuário sem perfil ADMIN/ROOT tenta criar, reenviar ou revogar convite
- **THEN** a API responde com acesso negado e não altera convites
