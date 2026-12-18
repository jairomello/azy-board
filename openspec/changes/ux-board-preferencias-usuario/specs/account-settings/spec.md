# Spec Delta

## ADDED Requirements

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
