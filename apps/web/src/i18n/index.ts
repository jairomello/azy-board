import i18n, { type BackendModule, type ReadCallback } from 'i18next'
import { initReactI18next } from 'react-i18next'
import LanguageDetector from 'i18next-browser-languagedetector'

import ptBR from './resources/pt-BR'

/**
 * PB2 (card T88) — só o idioma em uso é baixado.
 *
 * O pt-BR fica no chunk inicial: é o idioma padrão e o de reserva
 * (`fallbackLng`), então qualquer chave ausente cai nele sem rede. en e es
 * viram chunks próprios, importados quando o idioma é detectado na abertura
 * ou escolhido pelo usuário.
 *
 * Se o chunk não chegar, a troca termina e a tela segue em pt-BR em vez de
 * quebrar. Não há nova tentativa: o navegador guarda a falha do import do
 * módulo, e a recuperação de build obsoleto (`lib/staleBuild`) já recarrega a
 * página uma vez. Em produção essa recuperação faz o import resolver como
 * `undefined` em vez de rejeitar, e o backend trata os dois casos.
 */
type LanguageResources = typeof ptBR

export const LAZY_LANGUAGES: Record<string, () => Promise<{ default: LanguageResources } | undefined>> = {
  en: () => import('./resources/en'),
  es: () => import('./resources/es'),
}

export const NAMESPACES = Object.keys(ptBR) as Array<keyof LanguageResources>

/** Tempo máximo que a tela espera pelo idioma antes de seguir em pt-BR. */
export const LANGUAGE_WAIT_MS = 3000

async function readLanguage(language: string): Promise<Record<string, object> | null> {
  const load = LAZY_LANGUAGES[language]
  if (!load) return {}
  try {
    const module = await load()
    return (module?.default as Record<string, object> | undefined) ?? null
  } catch {
    return null
  }
}

const lazyLanguageBackend: BackendModule = {
  type: 'backend',
  init() {},
  read(language: string, namespace: string, callback: ReadCallback) {
    // Variantes regionais ('en-US', 'pt') não têm arquivo próprio: respondem
    // vazio e a resolução do i18next cai para o idioma base e depois no pt-BR.
    if (!LAZY_LANGUAGES[language]) {
      callback(null, {})
      return
    }
    // O callback é chamado exatamente uma vez, em qualquer desfecho: sem ele o
    // i18next nunca conclui a troca e a tela, que espera o idioma, fica em branco.
    void readLanguage(language).then(resources => {
      if (resources) callback(null, resources[namespace] ?? {})
      else callback(new Error(`traduções de "${language}" indisponíveis`), false)
    })
  },
}

/** Espera a promessa, mas não mais que `LANGUAGE_WAIT_MS`. */
export function withLanguageWait<T>(promise: Promise<T>): Promise<T | void> {
  return Promise.race([promise, new Promise<void>(resolve => setTimeout(resolve, LANGUAGE_WAIT_MS))])
}

let latestRequest = 0

/**
 * Código que o i18next consegue carregar. Nomes herdados de `Object`
 * ('constructor', '__proto__', 'toString'…) vindos de um valor salvo adulterado
 * quebram o estado interno de carregamento do i18next quando há backend, e a
 * abertura só seguiria pelo limite de 3 s (6ª refutação do PB2).
 */
function isLoadableLanguage(language: string): boolean {
  return language.split('-').every(part => !(part in Object.prototype))
}

/**
 * Único caminho de troca de idioma (detecção na abertura, preferência da
 * conta e seletor), e nele vale o último pedido. O chunk é baixado antes da
 * troca; se outro pedido chegou nesse meio tempo, este é descartado. Sem isto,
 * escolher ES e logo depois PT com o ES ainda baixando deixaria a tela em ES e
 * a preferência salva em PT.
 */
export async function changeLanguageTo(language: string): Promise<void> {
  if (!isLoadableLanguage(language)) language = 'pt-BR'
  const request = ++latestRequest
  // Não usa `i18n.loadLanguages`: ele inclui o idioma na pré-carga, e toda
  // troca seguinte passaria a esperar por ele.
  await readLanguage(language.split('-')[0]!)
  if (request !== latestRequest) return
  await i18n.changeLanguage(language)
  // Guarda a escolha só aqui (detecção, conta e seletor), nunca na inicialização.
  i18n.services.languageDetector?.cacheUserLanguage?.(language, ['localStorage'])
}

i18n
  .use(lazyLanguageBackend)
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    // A inicialização é sempre em pt-BR (embutido, sem rede). O idioma
    // detectado no dispositivo entra logo abaixo, pelo mesmo caminho dos demais
    // pedidos: assim nenhuma troca corre por fora do "último pedido vale".
    lng: 'pt-BR',
    fallbackLng: 'pt-BR',
    defaultNS: 'common',
    ns: NAMESPACES,
    // Chaves de um namespace específico (ex.: board) caem para 'common'
    // quando ausentes, permitindo que modais usem um único hook.
    fallbackNS: 'common',
    returnNull: false,
    missingKeyHandler: (_lngs, namespace, key) => {
      console.warn(`[i18n] Missing translation: ${namespace}:${key}`)
    },
    interpolation: { escapeValue: false },
    detection: {
      order: ['localStorage', 'navigator'],
      lookupLocalStorage: 'language',
      // Sem gravação automática: a inicialização em pt-BR gravaria 'pt-BR' por
      // cima da escolha salva antes de a detecção lê-la, e o app abriria sempre em
      // português (5ª refutação do PB2). `changeLanguageTo` grava o idioma aplicado.
      caches: [],
    },
    // pt-BR vem embutido; os demais idiomas vêm do backend sob demanda.
    partialBundledLanguages: true,
    // Sem Suspense: enquanto en/es baixam, os textos caem no pt-BR (reserva) e
    // trocam quando o idioma chega. Com Suspense o app inteiro ficaria em
    // branco, sem limite, porque não há fronteira acima dele (refutação do PB2).
    react: { useSuspense: false },
    resources: { 'pt-BR': ptBR },
  })

function detectedLanguage(): string {
  const detected = i18n.services.languageDetector?.detect()
  const codes = (Array.isArray(detected) ? detected : [detected]).filter((code): code is string => Boolean(code))
  return codes.length ? i18n.services.languageUtils.getBestMatchFromCodes(codes) ?? 'pt-BR' : 'pt-BR'
}

/** Idioma do dispositivo aplicado (ou desistido, se o chunk falhar). */
export const i18nReady: Promise<void> = changeLanguageTo(detectedLanguage())

export default i18n
