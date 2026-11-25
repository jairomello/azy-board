# Tasks

## 1. Traduções por idioma

- [x] 1.1 Reunir os namespaces de cada idioma em `src/i18n/resources/<idioma>.ts`, com `dashboard` somado às descrições do dashboard.
- [x] 1.2 Embutir só o pt-BR no `i18n/index.ts` (`partialBundledLanguages`) e carregar en/es por um backend com `import()` dinâmico.
- [x] 1.3 Variantes regionais sem arquivo próprio respondem vazio e caem no idioma base e depois no pt-BR.

## 2. Primeiro render

- [x] 2.1 Exportar `i18nReady` (a promessa do `init`) e montar a aplicação em `main.tsx` só depois dela, com limite de `LANGUAGE_WAIT_MS`.
- [x] 2.2 No `AuthContext`, liberar a sessão restaurada só depois do idioma da conta (mesmo limite); o login não espera.
- [x] 2.3 `changeLanguageTo`: caminho único de troca (detecção, conta e seletor); baixa o chunk antes e ignora a troca que já não é a última pedida.
- [x] 2.4 Desligar o Suspense do react-i18next (`react.useSuspense: false`).
- [x] 2.5 Inicializar o i18next em pt-BR e aplicar o idioma detectado por `changeLanguageTo` (`i18nReady`).
- [x] 2.6 Desligar a gravação automática do detector (`caches: []`) e gravar o idioma só em `changeLanguageTo`, depois de confirmar que é o último pedido: a inicialização em pt-BR não sobrescreve a escolha salva antes da detecção (5ª refutação).
- [x] 2.7 Código salvo que é nome de propriedade de `Object` (`constructor`, `__proto__`…) vira pt-BR antes da troca: o i18next quebrava o próprio estado de carregamento e a abertura só seguia pelo limite de 3 s (6ª refutação).

## 3. Orçamento

- [x] 3.1 Adicionar as regras dos chunks `en` e `es` em `bundle-budget.json` sem alterar os tetos existentes.

## 4. Testes e verificação

- [x] 4.1 Fluxo: pt-BR disponível na importação; en e es fora do pacote inicial; escolher en baixa só en (com as descrições do dashboard); `en-US` usa en; es traduz.
- [x] 4.2 Falha: import que resolve `undefined` (produção) e import rejeitado terminam a troca e mostram pt-BR; chave ausente no idioma cai no pt-BR.
- [x] 4.3 Corrida: ES lento e depois PT termina em PT; EN lento e depois ES termina em ES.
- [x] 4.4 Sessão restaurada com idioma da conta não baixado segue carregando e abre já no idioma, sem quadro em pt-BR.
- [x] 4.4.1 Idioma detectado ainda baixando: a tela aparece em pt-BR (sem suspender) e troca quando ele chega.
- [x] 4.4.3 Idioma detectado (localStorage es) que chega depois da preferência pt-BR não passa por cima dela; dispositivo en lento, conta es lenta e clique em PT terminam em PT.
- [x] 4.4.2 Login conclui sem esperar o idioma da conta, que é aplicado quando chega.
- [x] 4.4.4 Abertura: com es salvo abre em es e o valor salvo continua es; sem nada salvo abre no idioma do navegador (en-US) e ele fica salvo; o es detectado que chega atrasado não fica salvo por cima do pt-BR.
- [x] 4.5 Prova de mutação: en embutido, backend ausente, módulo `undefined` sem tratamento, troca sem "último vence", sessão liberada antes do idioma, Suspense ligado, login esperando o idioma, inicialização trocando o idioma por fora do caminho único, gravação automática do detector ligada, idioma aplicado sem gravar gravação antes de conferir o último pedido e código salvo `constructor` sem proteção reprovam os testes.
- [x] 4.6 `bun run build:web`, `bun run check:bundle`, `bun run check`, `bun run test:web`, `bun run check:i18n`, `bun run openspec:validate`.
