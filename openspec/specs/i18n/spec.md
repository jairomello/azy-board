## Purpose

Definir o suporte a múltiplos idiomas (PT-BR, EN e ES), a arquitetura expansível e a formatação por locale.

## Requirements

### Requirement: Suporte a múltiplos idiomas (PT-BR, EN, ES)
O sistema SHALL suportar os idiomas Português do Brasil (PT-BR), Inglês (EN) e Espanhol (ES). PT-BR SHALL ser o idioma padrão. Toda string de produto visível na UI SHALL ser internacionalizada — nenhum texto fixo de produto pode permanecer em componentes, páginas, modais, toasts, validações, tooltips ou mensagens de acessibilidade. Conteúdo fornecido pelo usuário, identificadores técnicos e nomes próprios SHALL ser preservados.

#### Scenario: Seleção de idioma pelo usuário
- **WHEN** usuário seleciona um idioma no seletor de idioma
- **THEN** interface muda para o idioma selecionado imediatamente sem recarregar a página, incluindo shell, navegação, ações, estados vazios, feedbacks e conteúdo de acessibilidade

#### Scenario: Idioma persistido por usuário
- **WHEN** usuário autenticado altera o idioma
- **THEN** preferência é salva no banco (campo `language` do usuário) e carregada automaticamente em próximas sessões

#### Scenario: Fallback para PT-BR em chave ausente
- **WHEN** uma chave de tradução não existe no idioma selecionado
- **THEN** sistema exibe o texto em PT-BR como fallback, sem quebrar a UI, e o check de cobertura identifica a chave ausente durante o desenvolvimento

#### Scenario: Paridade de recursos de tradução
- **WHEN** os recursos de tradução são verificados localmente
- **THEN** cada namespace usado pela UI possui as mesmas chaves estruturais em PT-BR, EN e ES, salvo exceções explicitamente documentadas

#### Scenario: Conteúdo de usuário não é traduzido
- **WHEN** usuário seleciona outro idioma
- **THEN** nomes de projetos, cards, tags, descrições e Markdown armazenados permanecem inalterados

---

### Requirement: Arquitetura expansível para novos idiomas
O sistema SHALL organizar as traduções em namespaces por feature (`common`, `board`, `auth`, `settings`, `dashboard`, `assistant`) de forma que adicionar um novo idioma exija apenas criar novos arquivos JSON de tradução e registrar o locale, sem alteração de código de negócio. Componentes SHALL usar o namespace correspondente e não duplicar traduções em strings literais.

#### Scenario: Adição de novo idioma futuro
- **WHEN** desenvolvedor adiciona arquivos de tradução para um novo idioma (ex: FR) e registra o locale
- **THEN** o novo idioma aparece automaticamente no seletor de idioma da aplicação

#### Scenario: Chave no namespace correto
- **WHEN** uma feature renderiza texto de produto
- **THEN** componente consulta uma chave do namespace da feature, com interpolação e pluralização suportadas quando aplicável

#### Scenario: Auditoria de texto literal
- **WHEN** o check de internacionalização é executado
- **THEN** ocorrências conhecidas de texto de produto fora dos recursos de tradução são reportadas para correção, sem reportar conteúdo de usuário ou identificadores técnicos

---

### Requirement: Datas e números formatados por locale

O sistema SHALL formatar datas, horas, números, percentuais e mensagens relativas de acordo com o locale do idioma selecionado pelo usuário. Componentes SHALL usar helpers de formatação compartilhados ou APIs equivalentes baseadas no locale atual, sem formatos fixos para texto de produto. Valores de data sem hora SHALL ser formatados na data civil que representam, sem deslocamento de fuso; instantes com hora SHALL ser formatados no fuso do usuário.

#### Scenario: Data formatada em PT-BR

- **WHEN** usuário com idioma PT-BR visualiza uma data
- **THEN** data é exibida no formato `DD/MM/AAAA`

#### Scenario: Data formatada em EN

- **WHEN** usuário com idioma EN visualiza a mesma data
- **THEN** data é exibida no formato `MM/DD/YYYY`

#### Scenario: Data sem hora não desloca de dia

- **WHEN** um valor de data sem hora (`YYYY-MM-DD`) é exibido em um fuso a oeste de UTC
- **THEN** a data exibida é exatamente a do valor, sem adiantar nem atrasar um dia

#### Scenario: Instante com hora usa o fuso do usuário

- **WHEN** um valor com data e hora é exibido
- **THEN** a data e a hora correspondem ao instante no fuso do usuário

#### Scenario: Números e percentuais formatados

- **WHEN** usuário alterna entre PT-BR, EN e ES e visualiza pontos, contagens ou percentuais
- **THEN** separadores e convenções numéricas correspondem ao locale selecionado

#### Scenario: Formatação atualizada após troca de idioma

- **WHEN** usuário troca o idioma enquanto uma data ou número está visível
- **THEN** valor é reformatado imediatamente sem recarregar a página

### Requirement: Auditoria de texto de produto nos módulos de adaptação

A auditoria de internacionalização SHALL cobrir também os módulos de adaptação e utilitários do web (arquivos `.ts` que produzem rótulos, unidades e séries exibidas), e SHALL NOT se limitar aos componentes. Textos de produto nesses módulos SHALL vir dos recursos de tradução, e a auditoria SHALL reportar literais exibidos que não estejam excecionados.

#### Scenario: Literal de rótulo em módulo de adaptação reprova

- **WHEN** um módulo de adaptação define um rótulo exibido em um gráfico sem passar pela tradução
- **THEN** a auditoria reporta o arquivo e o literal

#### Scenario: Rótulo traduzido passa

- **WHEN** o rótulo exibido vem de uma chave de tradução presente nos três idiomas
- **THEN** a auditoria conclui com sucesso

#### Scenario: Conteúdo e identificadores não são reportados

- **WHEN** o módulo usa identificadores técnicos, nomes próprios ou dados do usuário
- **THEN** eles não são reportados como texto de produto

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
