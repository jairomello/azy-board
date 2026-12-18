## Purpose

Definir as preferências de aparência e idioma disponíveis na área de conta do usuário.

## Requirements

### Requirement: Preferência de sessão para mostrar projetos ocultos
O sistema SHALL disponibilizar, no dropdown do avatar e na página `/account`, um controle "Mostrar projetos ocultos" que alterna a exibição de projetos ocultos na listagem de projetos. O controle SHALL iniciar desligado em cada sessão, SHALL ser reiniciado para desligado em todo login e logout e SHALL NÃO ser persistido em banco de dados nem em `localStorage`.

#### Scenario: Preferência desligada ao autenticar
- **WHEN** o usuário autentica na aplicação
- **THEN** o controle "Mostrar projetos ocultos" está desligado

#### Scenario: Alternar pelo dropdown do avatar
- **WHEN** o usuário aciona o controle no dropdown do avatar
- **THEN** a preferência é alternada para a sessão atual e a listagem de projetos reflete o novo valor

#### Scenario: Alternar pela página de conta
- **WHEN** o usuário aciona o controle na seção de preferências de `/account`
- **THEN** a preferência é alternada e o valor é o mesmo exibido no dropdown do avatar

#### Scenario: Preferência é reiniciada no login
- **WHEN** o usuário faz logout e autentica novamente
- **THEN** a preferência volta a estar desligada, independentemente do valor anterior

#### Scenario: Armazenamento indisponível
- **WHEN** o navegador bloqueia o acesso ao armazenamento de sessão
- **THEN** a preferência permanece utilizável durante a sessão em memória, a aplicação continua funcional e nenhum erro é exibido ao usuário

### Requirement: Dropdown de perfil no avatar do usuário
O sistema SHALL exibir um menu dropdown ao clicar no `UserAvatar` em qualquer header da aplicação. O dropdown SHALL conter o controle "Mostrar projetos ocultos" e as opções "Configurações da conta" e "Sair".

#### Scenario: Abrir dropdown no header da página de projetos
- **WHEN** o usuário clica no avatar na `ProjectsPage`
- **THEN** um menu dropdown é exibido com o controle "Mostrar projetos ocultos" e as opções "Configurações da conta" e "Sair"

#### Scenario: Abrir dropdown no header do board
- **WHEN** o usuário clica no avatar na `BoardPage`
- **THEN** um menu dropdown é exibido com o controle "Mostrar projetos ocultos" e as opções "Configurações da conta" e "Sair"

#### Scenario: Navegar para configurações de conta
- **WHEN** o usuário clica em "Configurações da conta" no dropdown
- **THEN** o sistema navega para a rota `/account`

#### Scenario: Sair pelo dropdown
- **WHEN** o usuário clica em "Sair" no dropdown
- **THEN** o sistema encerra a sessão e redireciona para a tela de login

#### Scenario: Alternar projetos ocultos pelo dropdown
- **WHEN** o usuário aciona "Mostrar projetos ocultos" no dropdown
- **THEN** o estado do controle é alternado e a listagem de projetos é recarregada considerando o novo valor

### Requirement: Página de configurações de conta
O sistema SHALL disponibilizar a rota `/account` como uma página protegida por autenticação que centraliza as configurações pessoais do usuário. A página SHALL exibir o nome e e-mail do usuário no topo, conter a seção de foto de perfil, a seção de preferências de visibilidade de projetos, a seção de notificações e a seção de API Keys.

#### Scenario: Acesso autenticado à página de conta
- **WHEN** um usuário autenticado navega para `/account`
- **THEN** a página é exibida com nome, e-mail, a seção de foto de perfil, a preferência "Mostrar projetos ocultos", a seção de notificações e a seção de API Keys

#### Scenario: Acesso não autenticado redireciona para login
- **WHEN** um usuário não autenticado acessa `/account`
- **THEN** o sistema redireciona para a tela de login

#### Scenario: Botão de voltar na página de conta
- **WHEN** o usuário clica no botão de voltar
- **THEN** o sistema navega para `/projects`

#### Scenario: Seção de notificações preserva as demais seções
- **WHEN** a seção de notificações é adicionada à página
- **THEN** perfil, senha, aparência, visibilidade de projeto e API Keys continuam presentes e acessíveis na mesma página

### Requirement: Seção de preferências de aparência
A página `/account` SHALL apresentar uma seção **Aparência** antes da seção de API Keys, contendo o modo claro/escuro e os temas estruturais do modo claro.

#### Scenario: Consultar aparência
- **WHEN** o usuário abre `/account`
- **THEN** a seção mostra o modo atual e os presets Petróleo, Oceano, Esmeralda, Grafite e Clássico
- **AND** o preset ativo possui check, nome e preview visual

#### Scenario: Escolher preset por teclado
- **WHEN** o foco está no grupo de presets
- **THEN** o usuário pode percorrer as opções por teclado e confirmar a seleção
- **AND** o controle expõe semântica de radio group ou equivalente acessível

#### Scenario: Escolher preset durante o modo escuro
- **WHEN** o usuário seleciona um preset claro enquanto o modo escuro está ativo
- **THEN** a escolha é salva
- **AND** a interface informa que o preset será aplicado ao retornar ao modo claro

#### Scenario: Falha ao persistir preferência
- **WHEN** a atualização remota falha
- **THEN** o sistema mantém a aplicação utilizável
- **AND** comunica a falha e oferece nova tentativa

### Requirement: Edição da foto de perfil na página de conta
A página `/account` SHALL exibir a foto atual do usuário (ou o avatar por iniciais) acompanhada de controles para alterar e remover a foto. O fluxo de alteração SHALL usar o editor de recorte antes do envio. Os textos novos SHALL estar disponíveis nos três idiomas (pt-BR, en, es) no namespace `settings`, e os controles SHALL ser acessíveis por teclado.

#### Scenario: Alterar a foto
- **WHEN** usuário aciona o controle de alterar foto na seção de perfil
- **THEN** o sistema abre o editor de recorte e, após a confirmação, atualiza a foto exibida sem recarregar a página

#### Scenario: Remover a foto
- **WHEN** usuário aciona o controle de remover foto
- **THEN** a foto é descartada e o avatar por iniciais volta a ser exibido

#### Scenario: Estado sem foto
- **WHEN** usuário não possui foto cadastrada
- **THEN** a seção de perfil exibe o avatar por iniciais com a opção de adicionar foto

#### Scenario: Falha no upload
- **WHEN** o upload ou a normalização falha
- **THEN** o sistema mantém a aplicação utilizável, exibe mensagem de erro e preserva a foto anterior

#### Scenario: Controles acessíveis
- **WHEN** usuário navega por teclado pela seção de perfil
- **THEN** consegue acionar os controles de alterar e remover foto e recebe retorno de foco/estado

### Requirement: Edição do nome de exibição na página de conta
A página `/account` SHALL permitir que o usuário autenticado edite seu próprio nome de exibição, mantendo o e-mail (login) imutável e somente leitura. O nome SHALL ser validado com remoção de espaços nas extremidades e tamanho entre 1 e 200 caracteres; nomes não SHALL ser únicos. A atualização SHALL ser escopada ao usuário autenticado e ao tenant ativo, e os textos novos SHALL existir nos três idiomas (pt-BR, en, es) no namespace `settings`.

#### Scenario: Salvar um novo nome válido
- **WHEN** o usuário altera o nome no campo de exibição e confirma
- **THEN** o sistema persiste o novo nome e o reflete imediatamente no perfil, no avatar por iniciais e demais exibições do usuário, sem exigir novo login

#### Scenario: Rejeitar nome vazio ou acima do limite
- **WHEN** o usuário confirma um nome vazio, apenas espaços ou com mais de 200 caracteres
- **THEN** o sistema rejeita a operação com mensagem de validação e não altera o nome atual

#### Scenario: E-mail permanece imutável
- **WHEN** o usuário abre a página de conta
- **THEN** o e-mail é apresentado como somente leitura e nenhuma requisição enviada pela página pode alterá-lo

#### Scenario: Tentativa de alterar o nome de outro usuário
- **WHEN** uma requisição tenta atualizar o nome de um usuário diferente do autenticado
- **THEN** o sistema ignora o alvo informado, aplica a alteração apenas ao usuário autenticado no tenant ativo e responde sem expor dados de outro usuário

#### Scenario: Falha ao persistir o nome
- **WHEN** a atualização remota do nome falha
- **THEN** o sistema mantém a aplicação utilizável, preserva o valor anterior e comunica a falha com nova tentativa possível

#### Scenario: Campo acessível por teclado
- **WHEN** o usuário navega por teclado pela seção de perfil
- **THEN** consegue focar o campo de nome, editar e acionar o salvamento, recebendo retorno de estado de foco e de sucesso ou erro

### Requirement: Orientação de conexão do MCP na seção de API Keys

A página `/account` SHALL incluir, na seção de API Keys, a orientação de conexão do MCP do Azy Board (explicação da finalidade da chave, URL do MCP e instrução para o code agent), sem alterar as seções existentes de perfil, aparência e visibilidade de projetos.

#### Scenario: Orientação na seção de API Keys

- **WHEN** um usuário autenticado abre `/account`
- **THEN** a seção de API Keys exibe a orientação de conexão do MCP junto das demais seções da página

### Requirement: Seção de senha na página de conta
A página `/account` SHALL apresentar uma seção **Senha** para o usuário alterar a própria senha, com campos de senha atual, nova senha e confirmação, e uma ação de salvar. A seção SHALL ficar visível apenas quando o provedor de autenticação da instalação for local e SHALL exibir, quando o provedor for integrado, uma indicação de que a senha é gerenciada por esse provedor, sem campos de troca.

#### Scenario: Observar a seção com login local
- **WHEN** o usuário autenticado abre `/account` em uma instalação com provedor local
- **THEN** a página mostra a seção Senha com os campos senha atual, nova senha, confirmação e a ação de salvar

#### Scenario: Seção oculta com provedor integrado
- **WHEN** o usuário autenticado abre `/account` em uma instalação com provedor Microsoft ou Google
- **THEN** a página não exibe campos de troca de senha e informa que a senha é gerenciada pelo provedor integrado

#### Scenario: Troca de senha pela página de conta
- **WHEN** o usuário preenche senha atual, nova senha e confirmação válidas e aciona salvar
- **THEN** o sistema envia a troca ao servidor, exibe confirmação de sucesso e limpa os campos do formulário

#### Scenario: Erro exibido no formulário
- **WHEN** o servidor rejeita a troca por senha atual incorreta, política de senha ou confirmação divergente
- **THEN** a página exibe a mensagem de erro correspondente e mantém os campos editáveis

#### Scenario: Estado de envio
- **WHEN** a troca de senha está em andamento
- **THEN** a ação de salvar fica indisponível durante o envio, impedindo envios duplicados

### Requirement: Posição da seção de senha na página de conta

A página `/account` SHALL exibir a seção de senha imediatamente após o bloco de identidade (nome de exibição, e-mail e foto de perfil) e antes da seção de Aparência, mantendo as demais seções e a ordem relativa entre elas. A posição SHALL ser a mesma quando a seção apenas informa que a senha é gerenciada por um provedor de autenticação integrado.

#### Scenario: Senha logo após o bloco de identidade
- **WHEN** um usuário autenticado abre `/account`
- **THEN** a seção de senha aparece imediatamente após o bloco com nome, e-mail e foto de perfil, e antes de Aparência

#### Scenario: Demais seções preservadas
- **WHEN** a seção de senha muda de posição
- **THEN** Aparência, Visibilidade do projeto e Chaves de API continuam presentes e mantêm entre si a ordem anterior

#### Scenario: Mesma posição com provedor integrado
- **WHEN** a instalação usa provedor de autenticação integrado e a seção de senha apenas informa que a senha é gerenciada fora do Azy Board
- **THEN** essa indicação permanece na mesma posição, logo após o bloco de identidade

### Requirement: Seção de notificações na página de conta

A página `/account` SHALL apresentar uma seção **Notificações** dentro das configurações da conta, com submenu ou accordion próprio, exibindo a régua completa, o prazo de retenção e o resumo. A seção SHALL NOT ser item do menu global e SHALL NOT existir com o módulo desabilitado. A seção SHALL indicar quando o e-mail está indisponível, sem impedir o ajuste in-app.

#### Scenario: Consultar a seção de notificações
- **WHEN** o usuário autenticado abre `/account` e acessa a seção Notificações
- **THEN** a seção exibe a régua completa, o resumo das preferências e o prazo de retenção dentro da própria conta

#### Scenario: Abrir a régua completa
- **WHEN** o usuário expande a seção Notificações ou o submenu de conta
- **THEN** todos os itens da régua aparecem agrupados, sem sair da página de conta

#### Scenario: Sem item de menu global
- **WHEN** o usuário percorre o menu global do produto
- **THEN** não existe item de menu “Notificações” para as preferências; o acesso ocorre pela conta ou pelo sino

#### Scenario: Módulo desabilitado
- **WHEN** o módulo de notificações está desabilitado no tenant
- **THEN** a seção Notificações não é exibida em `/account` e as demais seções continuam funcionando

#### Scenario: E-mail indisponível no tenant
- **WHEN** o tenant não possui conta de e-mail configurada e validada
- **THEN** a seção informa que o envio externo está inativo e mantém os controles in-app utilizáveis

#### Scenario: Usuário sem e-mail válido
- **WHEN** o usuário não possui e-mail válido
- **THEN** a seção indica a indisponibilidade do canal de e-mail e preserva as demais preferências

### Requirement: Modo de abertura do card guardado no servidor

O sistema SHALL guardar no usuário autenticado a preferência `cardOpenMode`, que define como o detalhe do card abre: `modal` (centralizado, comportamento atual) ou `drawer` (cortina lateral). O padrão SHALL ser `modal`. A preferência SHALL ser salva por `PATCH /api/users/me` e devolvida no login, no aceite de convite, em `/api/auth/me`, na resposta de `PATCH /api/users/me` e nas respostas de foto de perfil. O web SHALL manter uma cópia em `localStorage['card-open-mode']` para usar antes de a API responder; o servidor SHALL prevalecer sobre a cópia.

#### Scenario: Usuário que nunca escolheu
- **WHEN** um usuário criado antes desta preferência entra ou restaura a sessão
- **THEN** a resposta traz `cardOpenMode = 'modal'`
- **AND** nenhuma migração de dados é necessária para isso

#### Scenario: Salvar o modo de abertura
- **WHEN** o usuário autenticado envia `PATCH /api/users/me` com `cardOpenMode = 'drawer'`
- **THEN** o valor é gravado no usuário da sessão e volta no login e em `/api/auth/me`

#### Scenario: Valor fora da lista
- **WHEN** `PATCH /api/users/me` recebe `cardOpenMode` diferente de `modal` e `drawer`
- **THEN** a API responde 400 e nada é gravado

#### Scenario: Antes de a API responder
- **WHEN** a aplicação abre e `/api/auth/me` ainda não respondeu
- **THEN** o modo de abertura exposto é o da cópia local válida ou, sem ela, `modal`
- **AND** cópia local inválida ou armazenamento indisponível não interrompem a aplicação

#### Scenario: Resposta do servidor grava a cópia local
- **WHEN** o login, `/api/auth/me`, `PATCH /api/users/me` (inclusive a troca de nome) ou a troca de foto de perfil respondem
- **THEN** o valor do servidor passa a ser o exposto e é gravado em `localStorage['card-open-mode']`
- **AND** valor ausente ou inválido vindo do servidor vira `modal`

#### Scenario: Alteração otimista com volta em caso de falha
- **WHEN** o usuário altera o modo de abertura
- **THEN** o novo valor vale imediatamente, antes da resposta, e a resposta do servidor é reaplicada por cima
- **AND** se o servidor recusar ou a chamada falhar, o valor anterior volta (estado e cópia local) e a falha é repassada a quem chamou
- **AND** as requisições que devolvem o usuário (preferências, nome e foto) vão ao servidor uma de cada vez, na ordem em que foram pedidas, para o servidor gravar nessa mesma ordem
- **AND** o valor exposto é o último confirmado pelo servidor com as alterações ainda pendentes por cima; uma alteração que falha sai na hora, mesmo com outras requisições na fila

#### Scenario: Corpo continua fechado
- **WHEN** `PATCH /api/users/me` recebe `cardOpenMode` junto de um campo desconhecido
- **THEN** a API responde 400 e nada é gravado

#### Scenario: Logout
- **WHEN** o usuário sai
- **THEN** o modo de abertura e os atalhos expostos voltam ao padrão, a cópia local dos dois é apagada e respostas ainda em voo da conta que saiu são ignoradas

### Requirement: Atalhos de teclado guardados no servidor

O sistema SHALL guardar no usuário autenticado a preferência `keyboardShortcuts` no formato `{ enabled, keys }`. `enabled` SHALL ser `true` por padrão. `keys` SHALL ser um mapa parcial de ação para tecla, com as ações `create`, `filters`, `clearFilters`, `display`, `density`, `viewKanban`, `viewUnified`, `viewTree`, `move`, `cardMode`, `agent` e `help`, cujos padrões são, nessa ordem, `C`, `F`, `Shift+F`, `E`, `D`, `1`, `2`, `3`, `M`, `V`, `A` e `?`. Uma tecla válida SHALL ser uma letra maiúscula de A a Z, opcionalmente com o prefixo `Shift+`, um dígito de 0 a 9 ou um dos símbolos `?`, `/`, `.` e `,`; combinações com Ctrl, Cmd ou Alt SHALL ser recusadas. O servidor SHALL guardar só as teclas que diferem do padrão e SHALL tratar a ausência de valor como o padrão. A lista de ações, os padrões e o validador SHALL ser os mesmos na API e no web. O web SHALL manter uma cópia em `localStorage['keyboard-shortcuts']`.

#### Scenario: Usuário que nunca escolheu
- **WHEN** um usuário criado antes desta preferência entra ou restaura a sessão
- **THEN** a resposta traz `keyboardShortcuts = { enabled: true, keys: {} }`
- **AND** os atalhos resolvidos são os padrões

#### Scenario: Salvar só o que difere do padrão
- **WHEN** o usuário envia `keyboardShortcuts` com uma tecla igual ao padrão e outra trocada
- **THEN** o servidor grava e devolve só a tecla trocada
- **AND** voltar tudo ao padrão deixa a preferência vazia no banco

#### Scenario: Trocar a tecla de duas ações entre si
- **WHEN** o usuário envia `create = 'F'` e `filters = 'C'`
- **THEN** a API aceita, porque no mapa resolvido cada tecla tem uma só ação

#### Scenario: Duas ações com a mesma tecla
- **WHEN** o usuário envia duas ações com a mesma tecla, ou uma tecla que já é o padrão de outra ação que não foi trocada
- **THEN** a API responde 400 indicando a ação em conflito e nada é gravado

#### Scenario: Ação desconhecida, tecla inválida ou formato errado
- **WHEN** `keyboardShortcuts` traz ação fora da lista, tecla fora do formato (minúscula, Ctrl, Cmd, Alt, `Shift+` com dígito, tecla nomeada), `enabled` ausente ou não booleano, `keys` ausente ou campo extra
- **THEN** a API responde 400 e nada é gravado

#### Scenario: Corpo continua fechado
- **WHEN** `PATCH /api/users/me` recebe `keyboardShortcuts` junto de um campo desconhecido
- **THEN** a API responde 400 e nada é gravado

#### Scenario: Cópia local e padrão antes da API
- **WHEN** a aplicação abre e `/api/auth/me` ainda não respondeu
- **THEN** os atalhos expostos são os da cópia local válida ou, sem ela, os padrões
- **AND** cópia corrompida ou armazenamento indisponível não interrompem a aplicação

#### Scenario: Dado inválido vindo do servidor ou da cópia
- **WHEN** a preferência lida traz ação desconhecida, tecla inválida ou conflito
- **THEN** essas entradas são descartadas e a ação afetada usa o padrão
- **AND** em conflito, só a ação culpada volta ao padrão: a que trocou para a tecla padrão de outra ou, entre duas trocadas para a mesma tecla, a que vem depois na lista de ações; uma troca que só era válida porque a ação culpada estava trocada pode cair junto, mas trocas válidas por si mesmas são mantidas

#### Scenario: Alteração otimista com volta em caso de falha
- **WHEN** o usuário altera os atalhos
- **THEN** o novo valor vale imediatamente e a resposta do servidor é reaplicada por cima
- **AND** se o servidor recusar ou a chamada falhar, o valor anterior volta (estado e cópia local) e a falha é repassada a quem chamou
- **AND** as requisições que devolvem o usuário (preferências, nome e foto) vão ao servidor uma de cada vez, na ordem em que foram pedidas, para o servidor gravar nessa mesma ordem
- **AND** o valor exposto é o último confirmado pelo servidor com as alterações ainda pendentes por cima; uma alteração que falha sai na hora, mesmo com outras requisições na fila

#### Scenario: Validação antes de enviar
- **WHEN** a interface pede uma tecla inválida ou já usada por outra ação
- **THEN** o pedido é recusado no navegador com o mesmo validador do servidor, sem chamar a API

#### Scenario: Duas trocas seguidas
- **WHEN** a interface troca a tecla de duas ações em seguida, antes da primeira resposta
- **THEN** a segunda troca é calculada sobre o valor já alterado pela primeira e nenhuma se perde
- **AND** se a primeira falhar, a segunda é enviada calculada sobre o valor confirmado, sem levar a tecla recusada
