import { useCallback, useRef, useState } from 'react'
import type { MappingDraft } from '../model/statusMappingDraft'

export interface ColumnEditing { id: string; name: string }

/**
 * Estado do editor "Colunas e status" que tem de sobreviver ao editor sair da tela
 * (troca de grupo nas Configurações, P9): o mapeamento na tela, a fila de gravações,
 * os avisos (salvo, desfazer, erro) e os rascunhos de coluna. Quem fica montado cria a
 * sessão e a passa ao editor; sem ela, o editor usa uma local.
 *
 * `reset` abandona a sessão (o projeto saiu do modo mapeado): tudo volta ao início e
 * os resultados de gravações antigas que ainda chegarem são ignorados.
 */
export function useColumnStatusSession() {
  const [draft, setDraft] = useState<MappingDraft | null>(null)
  const draftRef = useRef<MappingDraft | null>(null)
  const baseRef = useRef<MappingDraft | null>(null)
  const queueRef = useRef<Promise<void>>(Promise.resolve())
  const pendingRef = useRef(0)
  const epochRef = useRef(0)
  const [saving, setSaving] = useState(false)
  const [undo, setUndo] = useState<MappingDraft | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [editing, setEditing] = useState<ColumnEditing | null>(null)
  const [newName, setNewName] = useState('')
  const reset = useCallback(() => {
    epochRef.current += 1
    queueRef.current = Promise.resolve()
    pendingRef.current = 0
    draftRef.current = null
    baseRef.current = null
    setDraft(null); setSaving(false); setUndo(null); setError(''); setNotice(''); setEditing(null); setNewName('')
  }, [])
  return {
    draft, setDraft, draftRef, baseRef, queueRef, pendingRef, epochRef,
    saving, setSaving, undo, setUndo, error, setError, notice, setNotice,
    editing, setEditing, newName, setNewName, reset,
  }
}

export type ColumnStatusSession = ReturnType<typeof useColumnStatusSession>
