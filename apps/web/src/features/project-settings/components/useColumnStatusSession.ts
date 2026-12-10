import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { columnStatuses, orderMappableColumns } from '@azy-board/domain'
import type { Column } from '../model/types'
import { draftFrom, draftSignature, reconcileDraft, sameDraft, type MappingDraft } from '../model/statusMappingDraft'

export interface ColumnEditing { id: string; name: string }

/** Mapeamento do servidor, na ordem do board. */
export function serverDraft(columns: Column[]): MappingDraft {
  return draftFrom(orderMappableColumns(columns).map(column => ({ id: column.id, statuses: columnStatuses(column) })))
}

/**
 * Estado do editor "Colunas e status" que tem de sobreviver ao editor sair da tela
 * (troca de grupo nas Configurações, P9): o mapeamento na tela, a base do servidor, a
 * fila de gravações, os avisos (salvo, desfazer, erro) e os rascunhos de coluna. Quem
 * fica montado cria a sessão e a passa ao editor; sem ela, o editor usa uma local.
 *
 * A sessão acompanha o servidor mesmo com o editor fora da tela: sem gravação pendente
 * a tela adota o servidor; com gravação pendente, concilia (coluna excluída libera os
 * status, coluna nova entra).
 *
 * `reset` abandona a sessão (o projeto saiu do modo mapeado): a tela volta ao servidor,
 * os avisos e rascunhos são limpos e os resultados de gravações antigas que ainda
 * chegarem são ignorados.
 */
export function useColumnStatusSession(columns: Column[]) {
  const server = useMemo(() => serverDraft(columns), [columns])
  const serverKey = draftSignature(server)
  const serverRef = useRef(server)
  serverRef.current = server
  const [draft, setDraft] = useState<MappingDraft>(server)
  const draftRef = useRef(draft)
  const baseRef = useRef(server)
  const queueRef = useRef<Promise<void>>(Promise.resolve())
  const pendingRef = useRef(0)
  const epochRef = useRef(0)
  const [saving, setSaving] = useState(false)
  const [undo, setUndo] = useState<MappingDraft | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [editing, setEditing] = useState<ColumnEditing | null>(null)
  const [newName, setNewName] = useState('')

  useEffect(() => {
    const base = baseRef.current
    baseRef.current = server
    setDraft(current => {
      const next = sameDraft(current, base) ? server : reconcileDraft(current, server)
      draftRef.current = next
      return next
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverKey])

  const reset = useCallback(() => {
    epochRef.current += 1
    queueRef.current = Promise.resolve()
    pendingRef.current = 0
    // A base já é o servidor: o efeito acima roda antes de quem chama reset num efeito.
    draftRef.current = serverRef.current
    setDraft(serverRef.current); setSaving(false); setUndo(null); setError(''); setNotice(''); setEditing(null); setNewName('')
  }, [])

  return {
    server, draft, setDraft, draftRef, baseRef, queueRef, pendingRef, epochRef,
    saving, setSaving, undo, setUndo, error, setError, notice, setNotice,
    editing, setEditing, newName, setNewName, reset,
  }
}

export type ColumnStatusSession = ReturnType<typeof useColumnStatusSession>
