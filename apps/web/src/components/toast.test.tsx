import { screen } from '../test/setup'
import { afterEach, describe, expect, test } from 'bun:test'
import { act, cleanup, render, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ToastProvider, useToast } from './Toast'

afterEach(() => cleanup())

function Trigger({ onUndo }: { onUndo: () => void }) {
  const { toast } = useToast()
  return (
    <button
      type="button"
      onClick={() => toast('Item arquivado', 'success', {
        durationMs: 7000,
        action: { label: 'Desfazer', onClick: onUndo },
      })}
    >
      arquivar
    </button>
  )
}

describe('Toast — ação de desfazer', () => {
  test('mostra a ação no toast e executa ao clicar', async () => {
    const user = userEvent.setup()
    let undoCalls = 0
    render(<ToastProvider><Trigger onUndo={() => { undoCalls += 1 }} /></ToastProvider>)

    await user.click(screen.getByRole('button', { name: 'arquivar' }))
    const undo = await screen.findByRole('button', { name: 'Desfazer' })
    await user.click(undo)

    expect(undoCalls).toBe(1)
    expect(screen.queryByRole('button', { name: 'Desfazer' })).not.toBeInTheDocument()
    expect(screen.queryByText('Item arquivado')).not.toBeInTheDocument()
  })

  test('toast sem ação continua sem botão extra', async () => {
    function Simple() {
      const { toast } = useToast()
      return <button type="button" onClick={() => toast('Item restaurado')}>restaurar</button>
    }
    const user = userEvent.setup()
    render(<ToastProvider><Simple /></ToastProvider>)

    await user.click(screen.getByRole('button', { name: 'restaurar' }))
    await screen.findByText('Item restaurado')
    expect(screen.queryByRole('button', { name: 'Desfazer' })).not.toBeInTheDocument()
  })

  test('toast sem ação some sozinho depois da duração configurada', async () => {
    function Short() {
      const { toast } = useToast()
      // Duração folgada de propósito: com 30 ms o toast podia sumir antes de o
      // `findByText` observá-lo em runner de CI sob carga, gerando flake.
      return <button type="button" onClick={() => toast('Some rápido', 'success', { durationMs: 400 })}>curto</button>
    }
    const user = userEvent.setup()
    render(<ToastProvider><Short /></ToastProvider>)

    await user.click(screen.getByRole('button', { name: 'curto' }))
    await screen.findByText('Some rápido')
    await waitFor(() => expect(screen.queryByText('Some rápido')).not.toBeInTheDocument(), { timeout: 4000 })
  })
})

// Refutação do P6 (D2): quem mostra um toast com ação pode descartá-lo quando a
// ação deixa de valer (ex.: o "Desfazer" dos filtros ao trocar de projeto).
describe('Toast — descartar pelo id', () => {
  test('toast devolve o id e dismiss(id) fecha só aquele toast, com a ação junto', async () => {
    let ids: number[] = []
    let descartar: (id: number) => void = () => {}
    function Dois() {
      const { toast, dismiss } = useToast()
      descartar = dismiss
      return (
        <button
          type="button"
          onClick={() => {
            ids = [
              toast('Filtro removido', 'success', { durationMs: 7000, action: { label: 'Desfazer', onClick: () => {} } }),
              toast('Outro aviso', 'success', { durationMs: 7000 }),
            ]
          }}
        >
          mostrar
        </button>
      )
    }
    const user = userEvent.setup()
    render(<ToastProvider><Dois /></ToastProvider>)
    await user.click(screen.getByRole('button', { name: 'mostrar' }))
    await screen.findByText('Filtro removido')
    expect(ids).toHaveLength(2)
    expect(ids[0]).not.toBe(ids[1])

    act(() => descartar(ids[0]!))
    await waitFor(() => expect(screen.queryByText('Filtro removido')).not.toBeInTheDocument())
    expect(screen.queryByRole('button', { name: 'Desfazer' })).not.toBeInTheDocument()
    expect(screen.getByText('Outro aviso')).toBeInTheDocument()
  })
})
