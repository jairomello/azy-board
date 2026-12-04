# Proposal

Board ref: T88

## Why

O chunk inicial `index` carregava as traduções dos três idiomas (pt-BR, en e
es, sete namespaces cada), embora cada pessoa use um só. Por isso cada mensagem
nova de produto pesava três vezes no entry, e o teto do `index` já tinha subido
seis vezes pelo mesmo motivo (histórico em `apps/web/bundle-budget.json`). O
conserto estrutural estava registrado no card T88.

O redesenho do board soma cerca de +4,8 KB de mensagens no `index`, acima do
teto atual. A decisão foi aplicar o T88 em vez de subir o orçamento outra vez.

## What Changes

- As traduções de cada idioma passam a ficar num módulo único
  (`apps/web/src/i18n/resources/<idioma>.ts`).
- O pt-BR continua embutido no `index`: é o idioma padrão e o de reserva
  (`fallbackLng`), então qualquer chave ausente cai nele sem depender de rede.
- en e es viram chunks próprios, baixados por um backend do i18next quando o
  idioma é detectado na abertura (localStorage ou navegador) ou escolhido pelo
  usuário. Variantes regionais (`en-US`) usam o idioma base.
- O primeiro render espera o idioma inicial (`i18nReady`), para a tela de quem
  usa en ou es não abrir em português e trocar logo depois. Em pt-BR a espera é
  imediata. A espera tem limite de 3 s (`LANGUAGE_WAIT_MS`); depois disso a tela
  abre em pt-BR e troca quando o idioma chegar.
- A sessão restaurada pelo `/auth/me` espera, com o mesmo limite, o idioma
  salvo na conta, que pode não ser o detectado no dispositivo. O login não
  espera: se o chunk do idioma for de um deploy anterior, a recuperação de build
  obsoleto recarrega a página, e isso precisa acontecer fora de `/login`.
- O react-i18next roda sem Suspense: enquanto o idioma baixa depois do primeiro
  render, os textos caem no pt-BR e trocam quando ele chega, em vez de deixar o
  app em branco (não há fronteira de Suspense acima dele).
- Um caminho só para trocar de idioma (`changeLanguageTo`), usado pela
  detecção na abertura, pela preferência da conta e pelo seletor: o chunk é
  baixado antes da troca e vale o último pedido. A inicialização do i18next é
  sempre em pt-BR (embutido, sem rede) e o idioma detectado no dispositivo
  entra por esse caminho; assim nenhuma troca corre por fora e um idioma lento
  não passa por cima de uma escolha mais nova.
- Se o chunk do idioma não chegar (import rejeitado, ou resolvido como
  `undefined` pela recuperação de build obsoleto em produção), o backend
  responde erro ao i18next, a troca termina e a tela segue em pt-BR.
- O orçamento ganha regras para os chunks `en` e `es`. Os tetos existentes não
  mudam.

Medido no build de produção sobre a main e47b4aa: `index` 109,86 → 61,37 KB gzip;
`en` 24,03 KB (teto 27500) e `es` 25,67 KB (teto 29000).

## Capabilities

### New Capabilities

Nenhuma.

### Modified Capabilities

- `i18n`: novo requisito de carregamento das traduções só do idioma em uso.

## Impact

- `apps/web/src/i18n/index.ts` (backend sob demanda, `i18nReady`,
  `partialBundledLanguages`).
- `apps/web/src/i18n/resources/{pt-BR,en,es}.ts` (traduções por idioma).
- `apps/web/src/main.tsx` (primeiro render depois do idioma inicial).
- `apps/web/bundle-budget.json` (regras dos chunks `en` e `es`).
- Os arquivos JSON de tradução, o check de paridade (`check:i18n`) e o
  namespace `export` (já sob demanda no diálogo de exportação) não mudam.
- Sem mudança de contrato REST, MCP, banco ou migration. A preferência de
  idioma continua salva no usuário e no localStorage como antes.
