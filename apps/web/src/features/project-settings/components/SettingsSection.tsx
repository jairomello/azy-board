import { createContext, useContext, type ReactNode } from 'react'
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
