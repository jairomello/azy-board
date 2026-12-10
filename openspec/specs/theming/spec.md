## Purpose

Definir temas claro e escuro, presets estruturais claros e a persistência das preferências visuais.

## Requirements

### Requirement: Toggle de tema claro/escuro
O sistema SHALL oferecer toggle de tema claro e escuro acessível em toda a aplicação. Todos os componentes de UI SHALL suportar ambos os modos sem exceção.

#### Scenario: Ativar tema escuro
- **WHEN** usuário clica no toggle de tema
- **THEN** sistema aplica a classe `dark` no elemento raiz `<html>` e todos os componentes mudam para o esquema de cores escuro imediatamente

#### Scenario: Preferência persistida em localStorage
- **WHEN** usuário altera o tema
- **THEN** preferência é salva em `localStorage` e aplicada automaticamente na próxima abertura da aplicação, antes do primeiro render (sem flash de tema errado)

#### Scenario: Preferência sincronizada com o banco
- **WHEN** usuário autenticado altera o tema
- **THEN** preferência é salva no campo `theme` do usuário no banco para sincronizar entre dispositivos

#### Scenario: Preferência do SO usada como ponto de partida na primeira visita
- **WHEN** usuário acessa a aplicação pela primeira vez sem preferência salva no `localStorage`
- **THEN** sistema detecta a preferência do SO via `prefers-color-scheme`, aplica o tema correspondente E o persiste imediatamente em `localStorage`
- **AND** mudanças posteriores na preferência do SO não afetam o tema da aplicação

#### Scenario: Tema não muda com alteração da preferência do SO
- **WHEN** o usuário já possui uma entrada salva em `localStorage['theme']`
- **AND** a preferência do sistema operacional muda (ex.: agendamento automático)
- **THEN** o tema da aplicação permanece inalterado
- **AND** o tema só muda quando o usuário clicar explicitamente no toggle

### Requirement: Temas estruturais do modo claro
O sistema SHALL permitir que o usuário escolha um preset de cor para sidebar e header no modo claro, independentemente da preferência claro/escuro.

Os presets suportados SHALL ser `petroleum`, `ocean`, `emerald`, `graphite`, `classic`, `ruby`, `amber`, `amethyst`, `rose` e `silver`, com `petroleum` como fallback e valor padrão.

A grade de seleção de presets SHALL exibir os dez presets com rótulo traduzido e amostra de cor coerente. Cada preset SHALL definir sidebar, header, borda, texto, item ativo, acento e texto sobre acento para o modo claro, mantendo contraste legível nos controles do shell.

#### Scenario: Selecionar tema Petróleo
- **WHEN** o usuário seleciona Petróleo nas preferências de aparência
- **THEN** sidebar e header recebem os tokens do preset `petroleum` imediatamente
- **AND** o conteúdo do Board permanece no esquema claro

#### Scenario: Selecionar outro preset claro
- **WHEN** o usuário seleciona Oceano, Esmeralda, Grafite ou Clássico
- **THEN** o shell é atualizado sem reload
- **AND** textos, ícones, foco e item ativo mantêm contraste WCAG AA

#### Scenario: Selecionar um dos novos presets
- **WHEN** o usuário seleciona Vermelho, Laranja, Roxo, Rosa ou Prata
- **THEN** o shell é atualizado sem reload para os tokens do preset escolhido
- **AND** o preset permanece legível e distinguível dos demais na grade

#### Scenario: Alternar para modo escuro e retornar
- **WHEN** o usuário possui um preset selecionado, alterna para o modo escuro e depois retorna ao claro
- **THEN** o modo escuro aplica a variante escura do mesmo preset
- **AND** ao retornar ao claro, os tokens claros do preset são restaurados sem reload

#### Scenario: Valor inválido ou desconhecido
- **WHEN** o valor vindo do banco ou `localStorage` não corresponde a um preset suportado
- **THEN** o sistema aplica `petroleum`
- **AND** não interrompe a renderização da aplicação

### Requirement: Persistência do tema estrutural claro
O sistema SHALL persistir o preset escolhido no `localStorage` e no usuário autenticado para sincronização entre dispositivos. O mesmo valor SHALL governar as variantes clara e escura; nenhum campo adicional de preferência é criado.

#### Scenario: Persistência local antes do render
- **WHEN** a aplicação inicia e existe `localStorage['light-shell-theme']`
- **THEN** o sistema aplica `data-light-shell-theme` no `<html>` antes do primeiro render do React
- **AND** não exibe flash com outro preset no modo claro nem no escuro

#### Scenario: Persistência no banco
- **WHEN** um usuário autenticado altera o preset
- **THEN** o sistema salva `lightShellTheme` por `PATCH /api/users/me`
- **AND** a resposta atualiza o estado do usuário no frontend

#### Scenario: Sincronização após login
- **WHEN** o usuário entra em outro dispositivo
- **THEN** o preset retornado pelo servidor substitui o bootstrap local
- **AND** passa a ser o valor salvo no `localStorage`

#### Scenario: Um único campo para os dois modos
- **WHEN** o usuário alterna entre claro e escuro mantendo o mesmo preset
- **THEN** nenhuma preferência adicional é gravada no `localStorage` nem no banco

### Requirement: Tema automático por horário

O sistema SHALL oferecer, nas preferências do usuário, um controle "Tema automático por horário", desligado por padrão. Quando desligado, o tema efetivo SHALL ser o tema manual salvo; quando ligado, o sistema SHALL determinar o tema efetivo pela hora local do computador, usando o tema claro durante o dia e o escuro à noite. As faixas padrão SHALL ser dia de `06:00` a `17:59:59` e noite de `18:00` a `05:59:59`, definidas como constantes configuráveis. O modo automático SHALL NOT sobrescrever a preferência manual salva.

#### Scenario: Toggle desligado por padrão
- **WHEN** o usuário acessa as preferências sem nunca ter ativado o modo automático
- **THEN** o controle "Tema automático por horário" aparece desligado
- **AND** o tema aplicado é o tema manual salvo, sem consulta de horário

#### Scenario: Ativar o modo automático durante o dia
- **WHEN** o usuário liga o controle e a hora local está entre `06:00` e `17:59:59`
- **THEN** o sistema aplica o tema claro imediatamente, sem reload

#### Scenario: Ativar o modo automático durante a noite
- **WHEN** o usuário liga o controle e a hora local está entre `18:00` e `05:59:59`
- **THEN** o sistema aplica o tema escuro imediatamente, sem reload

#### Scenario: Acesso ao sistema com o modo automático ligado
- **WHEN** o usuário abre a aplicação com o modo automático já ativo
- **THEN** o tema correspondente à hora local é aplicado antes do primeiro render, sem flash de tema errado

#### Scenario: Preferência manual preservada
- **WHEN** o modo automático está ligado e o tema efetivo é calculado pelo horário
- **THEN** o valor de `localStorage['theme']` e o campo `theme` do usuário permanecem com a preferência manual anterior

#### Scenario: Desligar o modo automático
- **WHEN** o usuário desliga o controle
- **THEN** o sistema restaura imediatamente o tema manual salvo
- **AND** volta a não consultar o horário

#### Scenario: Sincronização entre dispositivos
- **WHEN** um usuário autenticado altera o controle
- **THEN** o sistema persiste a preferência por `PATCH /api/users/me` e o valor retorna no login e em `/api/auth/me`
- **AND** em outro dispositivo a preferência do servidor prevalece e é espelhada no `localStorage`

#### Scenario: Reavaliação na virada de faixa
- **WHEN** o modo automático está ligado e a hora local cruza o limite entre dia e noite com a aplicação aberta (por exemplo, `17:59` para `18:00`)
- **THEN** o sistema aplica o novo tema sem reload, reavaliando ao menos ao carregar, quando a aba volta a ficar visível/recebe foco e em intervalo periódico curto

#### Scenario: Seletor manual desabilitado enquanto o automático está ativo
- **WHEN** o modo automático está ligado
- **THEN** o seletor manual Claro/Escuro fica desabilitado com dica de que o horário está no comando
- **AND** o valor manual escolhido continua exibido para restauração posterior

#### Scenario: Valor ausente ou inválido
- **WHEN** a preferência não existe no `localStorage` nem no servidor, ou contém valor inesperado
- **THEN** o sistema trata o modo automático como desligado sem interromper a renderização

### Requirement: Indicação do modo automático no botão de tema do header
Quando o "Tema automático por horário" estiver ligado, o botão de tema do header SHALL ficar desabilitado, SHALL exibir um ícone combinado de claro/escuro e SHALL apresentar, ao passar o mouse, a dica localizada de que a troca manual está desabilitada porque o modo automático está selecionado. Quando o modo automático estiver desligado, o botão SHALL manter o comportamento atual de alternância manual.

#### Scenario: Modo automático ligado desabilita o botão do header
- **WHEN** o modo automático por horário está ligado
- **THEN** o botão de tema do header fica desabilitado e exibe o ícone combinado de claro/escuro
- **AND** acionar o botão não altera o tema nem a preferência manual

#### Scenario: Dica ao passar o mouse
- **WHEN** o usuário posiciona o mouse sobre o botão de tema do header com o modo automático ligado
- **THEN** é exibida a dica "Desabilitado - modo automático selecionado." no idioma ativo

#### Scenario: Modo automático desligado mantém o botão ativo
- **WHEN** o modo automático está desligado
- **THEN** o botão de tema do header permanece habilitado, mostrando o ícone de claro/escuro correspondente ao tema atual
- **AND** clicar no botão alterna o tema como antes

#### Scenario: Estado compreensível sem mouse
- **WHEN** o usuário navega por teclado ou usa leitor de tela com o modo automático ligado
- **THEN** o botão expõe estado desabilitado e um rótulo acessível que comunica o motivo da indisponibilidade

### Requirement: Variantes escuras por preset de shell
Cada preset suportado SHALL definir uma variante escura completa de tokens globais, do shell e do Board, aplicada quando o tema efetivo for escuro. O preset selecionado SHALL governar shell e Board nos dois modos, sem preferência separada, e `petroleum` SHALL permanecer como padrão e fallback.

#### Scenario: Preset escolhido vale nos dois modos
- **WHEN** o usuário seleciona um preset com o tema escuro ativo
- **THEN** sidebar, cabeçalho, canvas, colunas e cards assumem a variante escura desse preset
- **AND** ao retornar ao tema claro, os tokens claros do mesmo preset são aplicados

#### Scenario: Dez variantes escuras distintas
- **WHEN** o usuário percorre os dez presets com o tema escuro ativo
- **THEN** cada preset aplica uma paleta escura própria e distinguível das demais
- **AND** nenhum preset cai na paleta azulada fixa usada antes desta mudança

#### Scenario: Padrão e fallback
- **WHEN** não há preset salvo ou o valor recebido não é um preset suportado
- **THEN** o sistema aplica `petroleum` nos dois modos sem interromper a renderização

#### Scenario: Troca sem reload
- **WHEN** o usuário troca o preset estando no modo escuro
- **THEN** shell e Board refletem a nova variante escura imediatamente, sem recarregar a página

### Requirement: Cores semânticas estáveis nas variantes escuras
As cores de status e das séries do Dashboard SHALL preservar seu significado em todas as variantes escuras — andamento em azul, revisão em violeta, concluído em verde e bloqueado em vermelho — ajustando apenas luminosidade e saturação ao fundo. Nenhuma variante SHALL trocar o matiz semântico por decoração do preset.

#### Scenario: Status distinguíveis em qualquer variante escura
- **WHEN** o Board é exibido no modo escuro com qualquer preset
- **THEN** as colunas e os indicadores de status mantêm o mesmo significado de cor
- **AND** permanecem distinguíveis entre si e legíveis sobre as superfícies escuras

#### Scenario: Séries do Dashboard preservadas
- **WHEN** o Dashboard é exibido no modo escuro com qualquer preset
- **THEN** as séries mantêm os matizes semânticos atuais e apenas se ajustam ao fundo

### Requirement: Seletor de Aparência coerente com os dois modos
O seletor de presets SHALL apresentar cada preset como escolha de aparência dos dois modos, com rótulo que não o restrinja ao modo claro e amostra que reflita o modo efetivo ativo.

#### Scenario: Rótulo sem restrição ao modo claro
- **WHEN** o usuário abre as preferências de Aparência em qualquer idioma suportado
- **THEN** o seletor de presets não se apresenta como exclusivo do shell claro

#### Scenario: Amostra acompanha o modo efetivo
- **WHEN** o tema efetivo é escuro
- **THEN** as amostras dos presets exibem a variante escura correspondente
- **WHEN** o tema efetivo é claro
- **THEN** as amostras exibem a variante clara correspondente

#### Scenario: Navegação por teclado preservada
- **WHEN** o usuário navega pela grade de presets com as setas
- **THEN** a seleção muda de preset, a escolha é persistida e o anel de foco continua visível nos dois modos

### Requirement: Indicadores de progresso derivam cores do tema
Barras de progresso SHALL derivar trilho, preenchimento, marcas e brilho dos tokens do tema ativo, incluindo os modos claro e escuro, sem cores fixas no componente. O preenchimento parcial SHALL usar a família de cor de avanço e o preenchimento completo SHALL usar o token de concluído. A troca de tema SHALL refletir nos indicadores sem recarregar a página e sem perder o valor exibido.

#### Scenario: Alternar tema com barras visíveis
- **WHEN** o usuário alterna entre claro e escuro com cards e projetos na tela
- **THEN** as barras atualizam suas cores imediatamente e continuam legíveis

#### Scenario: Preset claro selecionado
- **WHEN** o usuário escolhe um preset estrutural claro
- **THEN** as barras permanecem coerentes com o conteúdo e legíveis, sem depender das cores do shell

#### Scenario: Contraste do trilho e do preenchimento
- **WHEN** a barra está em 0%, parcial ou 100%
- **THEN** trilho e preenchimento são distinguíveis entre si e do fundo do card nos dois temas

### Requirement: Controles nativos seguem o esquema do tema
A aplicação SHALL declarar `color-scheme: light` no tema claro e `color-scheme: dark` no tema escuro, para que os controles nativos do navegador — popup de `<select>`, calendário de `<input type="date">`, checkboxes e barras de rolagem — sejam pintados no esquema correspondente em qualquer preset de shell. A troca de tema SHALL refletir nos controles sem recarregar a página.

#### Scenario: Controle nativo no tema escuro
- **WHEN** o tema escuro está ativo, em qualquer preset
- **THEN** o popup de um `<select>` e o calendário de uma data são renderizados com fundo escuro e texto claro

#### Scenario: Controle nativo no tema claro
- **WHEN** o tema claro está ativo
- **THEN** os mesmos controles nativos são renderizados com fundo claro e texto escuro

#### Scenario: Troca de tema com controle aberto
- **WHEN** o usuário alterna entre claro e escuro
- **THEN** o esquema dos controles nativos acompanha a troca imediatamente, sem recarregar
