import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AccordionSection } from '../../../components/AccordionSection'

export interface SettingsSectionProps {
  id: string
  title: string
  isOpen: boolean
  onToggle: (id: string) => void
  children: ReactNode
}

/**
 * P9 — onde cada seção é desenhada na navegação por grupos: o corpo do card aberto
 * da seção, indexado pelo id. `null` (sem provedor) mantém o acordeão de antes, usado
 * quando um bloco de seções é renderizado isolado (testes de componente).
 */
export const SettingsSectionSlotsContext = createContext<Readonly<Record<string, HTMLElement>> | null>(null)

/** Inscreve um ouvinte chamado quando as seções na tela saem (troca de grupo) e devolve o cancelamento. */
export type SettingsViewLeaveSubscribe = (listener: () => void) => () => void

/** P9 — aviso de saída das seções na tela; `null` fora da navegação por grupos. */
export const SettingsViewLeaveContext = createContext<SettingsViewLeaveSubscribe | null>(null)

/**
 * Chama `onLeave` quando o grupo na tela é trocado por qualquer caminho (link de
 * grupo, hash, voltar/avançar, busca), antes de as seções saírem. Os blocos de seções
 * usam para fechar como cancelados os diálogos abertos a partir delas: os diálogos
 * ficam fora do card e, sem isso, continuariam abertos sobre outro grupo.
 *
 * Devolve `markView`: chamado ao iniciar uma ação assíncrona, dá uma checagem que fica
 * falsa quando o grupo é trocado. Um diálogo que só abre depois da resposta da API usa
 * para não abrir sobre outro grupo.
 */
export function useSettingsViewLeave(onLeave: () => void) {
  const subscribe = useContext(SettingsViewLeaveContext)
  const latest = useRef(onLeave)
  const visit = useRef(0)
  useLayoutEffect(() => { latest.current = onLeave })
  useEffect(() => subscribe?.(() => { visit.current += 1; latest.current() }), [subscribe])
  return useCallback(() => {
    const started = visit.current
    return () => visit.current === started
  }, [])
}

/**
 * Fronteira única de apresentação das seções. Na tela de configurações o conteúdo é
 * levado por portal para o card da seção (aberto, sem sanfona) quando a seção está
 * visível no grupo ou na busca; fora dela, nada é desenhado. O conteúdo e o estado
 * continuam no componente dono da seção, então trocar de grupo não perde rascunhos.
 */
export function SettingsSection(props: SettingsSectionProps) {
  const slots = useContext(SettingsSectionSlotsContext)
  if (!slots) return <AccordionSection {...props} />
  const target = slots[props.id]
  return target ? createPortal(props.children, target) : null
}

/**
 * Monta `children` a partir da primeira vez que a seção `id` aparece (no grupo ou na
 * busca) e mantém montado depois, para o estado não se perder ao trocar de grupo. Serve
 * para carregar sob demanda um bloco de seções que só uma seção usa (código e consultas).
 * Sem a navegação por grupos (bloco isolado), monta direto.
 */
export function WhenSettingsSectionShown({ id, children }: { id: string; children: ReactNode }) {
  const slots = useContext(SettingsSectionSlotsContext)
  const shownNow = !slots || Boolean(slots[id])
  const [shownBefore, setShownBefore] = useState(shownNow)
  useEffect(() => { if (shownNow) setShownBefore(true) }, [shownNow])
  return shownNow || shownBefore ? children : null
}
