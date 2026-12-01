import { screen } from '../../../test/setup'
import { beforeEach, describe, expect, test } from 'bun:test'
import { render, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18n from '../../../i18n'
import { LegacyConversionDialog } from './LegacyConversionDialog'
import { OrganizationSettingsSections } from './OrganizationSettingsSections'
import type { StatusMappingConversion, StatusMappingEntry } from './statusMappingText'
import type { Column } from '../model/types'

// Change converter-modo-mapeado — conversão do projeto clássico para "Colunas e status".
const legacyColumns = (): Column[] => [
  { id: 'c-backlog', name: 'Backlog', baseStatus: 'NOT_STARTED', position: 0 },
  { id: 'c-fazendo', name: 'Fazendo', baseStatus: 'IN_PROGRESS', position: 1 },
  { id: 'c-testar', name: 'A Testar', baseStatus: 'IN_HOMOLOGATION', position: 2 },
  { id: 'c-testando', name: 'Testando', baseStatus: 'IN_HOMOLOGATION', position: 3 },
  { id: 'c-done', name: 'Concluídas', baseStatus: 'DONE', position: 4 },
]

const conversion = (alertedCount = 2): StatusMappingConversion => ({
  mapping: [
    { columnId: 'c-backlog', statuses: ['NOT_STARTED'] },
    { columnId: 'c-fazendo', statuses: ['IN_PROGRESS'] },
    { columnId: 'c-testar', statuses: ['IN_HOMOLOGATION'] },
    { columnId: 'c-testando', statuses: [] },
    { columnId: 'c-done', statuses: ['DONE'] },
  ],
  duplicates: [{ status: 'IN_HOMOLOGATION', keptColumnId: 'c-testar', emptiedColumnIds: ['c-testando'] }],
  warnings: [{ code: 'EMPTY_COLUMN', columnId: 'c-testando' }],
  alertedCount,
})

const sectionProps = (overrides: Partial<React.ComponentProps<typeof OrganizationSettingsSections>> = {}): React.ComponentProps<typeof OrganizationSettingsSections> => ({
  columns: legacyColumns(), members: [], squads: [], costCenters: [], manager: null, isAdmin: true,
  openSections: new Set(['columns']), onToggleSection: () => {},
  onCreateColumn: async () => {}, onRenameColumn: async () => {}, onDeleteColumn: async () => {},
  onUpdateColumnWeight: async () => {}, onUpdateColumnStatus: async () => {},
  statusMappingMode: 'LEGACY',
  onSaveStatusMapping: async () => ({ relocatedCount: 0 }),
  onLoadStatusMappingConversion: async () => conversion(),
  onConvertStatusMapping: async () => {},
  onRevertStatusMapping: async () => {},
  onCreateSquad: async () => {}, onRenameSquad: async () => {}, onDeleteSquad: async () => {},
  onAddMembers: async () => ({ ok: true, created: [], skipped: [], invalid: [] }), onEditMember: async () => {}, onRemoveMember: async () => {},
  onCreateCostCenter: async () => {}, onEditCostCenter: async () => {}, onDeleteCostCenter: async () => {},
  ...overrides,
})

beforeEach(async () => { await i18n.changeLanguage('pt-BR') })

describe('aviso do modo clássico', () => {
  test('admin vê o botão de conversão; quem não é admin vê só o aviso', () => {
    const { unmount } = render(<OrganizationSettingsSections {...sectionProps()} />)
    expect(screen.getByRole('button', { name: 'Converter para colunas e status' })).toBeTruthy()
    unmount()
    render(<OrganizationSettingsSections {...sectionProps({ isAdmin: false })} />)
    expect(screen.getByRole('note').textContent).toContain('modo clássico')
    expect(screen.queryByRole('button', { name: 'Converter para colunas e status' })).toBeNull()
  })

  test('o botão abre a prévia da conversão', async () => {
    const user = userEvent.setup()
    render(<OrganizationSettingsSections {...sectionProps()} />)
    await user.click(screen.getByRole('button', { name: 'Converter para colunas e status' }))
    expect(await screen.findByRole('dialog', { name: 'Converter para colunas e status' })).toBeTruthy()
    expect(await screen.findByText('2 cards ficarão com alerta de status fora da coluna. Nenhum card muda de lugar.')).toBeTruthy()
  })
})

describe('diálogo de conversão', () => {
  test('mostra o status de cada coluna, a coluna que fica sem status e os cards com alerta', async () => {
    render(<LegacyConversionDialog columns={legacyColumns()} onLoad={async () => conversion()} onConvert={async () => {}} onClose={() => {}} />)
    await screen.findByText('2 cards ficarão com alerta de status fora da coluna. Nenhum card muda de lugar.')
    const testando = document.querySelector('[data-conversion-column="Testando"]')!
    expect(testando.textContent).toContain('sem status')
    expect(document.querySelector('[data-conversion-column="A Testar"]')!.textContent).toContain('Em homologação')
    expect(document.querySelector('[data-conversion-duplicate="IN_HOMOLOGATION"]')!.textContent)
      .toBe('"Em homologação" fica em "A Testar"; a coluna Testando fica sem status e não recebe cards até você arrastar um status para ela.')
    expect(document.querySelector('[data-conversion-realign]')!.textContent)
      .toBe('Na primeira vez que você alterar o mapeamento, os cards com alerta vão para a coluna do seu status, se ele tiver uma.')
  })

  test('converter envia o mapeamento da prévia e fecha', async () => {
    const user = userEvent.setup()
    const sent: StatusMappingEntry[][] = []
    let closed = false
    render(<LegacyConversionDialog columns={legacyColumns()} onLoad={async () => conversion(0)} onConvert={async mapping => { sent.push(mapping) }} onClose={() => { closed = true }} />)
    await screen.findByText('Nenhum card ficará com alerta, e nenhum muda de lugar.')
    expect(document.querySelector('[data-conversion-realign]')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Converter' }))
    await waitFor(() => expect(closed).toBe(true))
    expect(sent).toEqual([conversion(0).mapping])
  })

  test('falha ao converter mostra o erro, recalcula a prévia e não fecha', async () => {
    const user = userEvent.setup()
    let loads = 0
    let closed = false
    render(<LegacyConversionDialog
      columns={legacyColumns()}
      onLoad={async () => { loads += 1; return conversion() }}
      onConvert={async () => { throw new Error('As colunas mudaram desde a prévia. Abra a conversão de novo.') }}
      onClose={() => { closed = true }}
    />)
    await screen.findByText('2 cards ficarão com alerta de status fora da coluna. Nenhum card muda de lugar.')
    await user.click(screen.getByRole('button', { name: 'Converter' }))
    expect((await screen.findByRole('alert')).textContent).toBe('As colunas mudaram desde a prévia. Abra a conversão de novo.')
    await waitFor(() => expect(loads).toBe(2))
    expect(closed).toBe(false)
  })
})

describe('voltar ao modo clássico', () => {
  const mapped = (): Column[] => legacyColumns().map(column => ({ ...column, statuses: column.id === 'c-testando' ? [] : [column.baseStatus] }))

  test('admin confirma e o projeto volta ao clássico', async () => {
    const user = userEvent.setup()
    let reverted = 0
    render(<OrganizationSettingsSections {...sectionProps({ columns: mapped(), statusMappingMode: 'MAPPED', onRevertStatusMapping: async () => { reverted += 1 } })} />)
    await user.click(screen.getByRole('button', { name: 'Voltar ao modo clássico' }))
    expect(screen.getByText('Cada coluna volta a aceitar só o seu status padrão, e o arrasto com zonas por status deixa de existir. Nenhum card muda de lugar.')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Confirmar' }))
    await waitFor(() => expect(reverted).toBe(1))
  })

  test('quem não é admin não vê a opção', () => {
    render(<OrganizationSettingsSections {...sectionProps({ columns: mapped(), statusMappingMode: 'MAPPED', isAdmin: false })} />)
    expect(screen.queryByRole('button', { name: 'Voltar ao modo clássico' })).toBeNull()
  })
})
