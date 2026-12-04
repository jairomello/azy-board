## ADDED Requirements

### Requirement: Traduções baixadas só para o idioma em uso

O web SHALL embutir no chunk inicial apenas as traduções do idioma padrão (PT-BR), que também é o de reserva. As traduções de EN e ES SHALL ficar em chunks próprios, baixados quando o idioma é detectado na abertura ou escolhido pelo usuário. A interface SHALL abrir já no idioma inicial do usuário, sem mostrar PT-BR antes, esperando no máximo 3 segundos pelas traduções; SHALL continuar utilizável em PT-BR se elas não puderem ser baixadas; e, em trocas seguidas, SHALL terminar no último idioma escolhido.

#### Scenario: Chunk inicial só com PT-BR

- **WHEN** o web é carregado
- **THEN** o chunk inicial contém as traduções de PT-BR e não contém as de EN nem de ES

#### Scenario: Idioma escolhido baixado sob demanda

- **WHEN** o usuário escolhe EN ou ES no seletor de idioma
- **THEN** as traduções desse idioma são baixadas e a interface muda para ele sem recarregar a página, sem baixar o outro idioma

#### Scenario: Abertura em idioma não padrão sem piscar

- **WHEN** o usuário com idioma salvo EN ou ES abre o web
- **THEN** a primeira tela já aparece no idioma salvo, sem exibir PT-BR antes

#### Scenario: Sessão restaurada com idioma da conta não baixado

- **WHEN** o usuário abre o web num dispositivo sem idioma salvo e a conta dele está em EN ou ES
- **THEN** a tela de carregamento segue até as traduções do idioma da conta chegarem e a sessão abre já nesse idioma, sem exibir PT-BR antes

#### Scenario: Trocas seguidas de idioma

- **WHEN** o usuário escolhe um idioma que ainda está sendo baixado e, em seguida, outro idioma
- **THEN** a interface termina no último idioma escolhido, o mesmo que fica salvo na preferência

#### Scenario: Idioma do dispositivo não sobrepõe a escolha

- **WHEN** o idioma detectado no dispositivo ainda está sendo baixado e chega depois de a preferência da conta ou do seletor ser aplicada
- **THEN** a interface permanece no idioma da preferência

#### Scenario: Idioma salvo no navegador vale na abertura

- **WHEN** o navegador tem EN ou ES salvo como idioma e o web é aberto, inclusive direto na tela de login
- **THEN** a interface abre nesse idioma e a escolha salva continua a mesma

#### Scenario: Primeira abertura usa o idioma do navegador

- **WHEN** não há idioma salvo e o navegador informa EN ou ES
- **THEN** a interface abre nesse idioma e ele passa a ser o idioma salvo

#### Scenario: Idioma salvo inválido

- **WHEN** o idioma salvo no navegador é um valor sem tradução, inclusive um nome reservado como `constructor`
- **THEN** a interface abre em PT-BR sem esperar o limite de carregamento

#### Scenario: Variante regional do navegador

- **WHEN** o idioma detectado é uma variante regional sem tradução própria, como `en-US`
- **THEN** a interface usa as traduções do idioma base (EN)

#### Scenario: Traduções indisponíveis

- **WHEN** as traduções do idioma escolhido não podem ser baixadas
- **THEN** a troca de idioma termina e a interface segue exibindo os textos em PT-BR, sem quebrar e sem ficar em branco

#### Scenario: Traduções lentas

- **WHEN** as traduções do idioma inicial demoram mais de 3 segundos para chegar
- **THEN** a interface abre em PT-BR e muda para o idioma quando as traduções chegam
