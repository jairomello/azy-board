import { useEffect, useState } from 'react'
import { api, isAbortError } from '../lib/api'
import { PRESENCE_HEARTBEAT_INTERVAL_MS, type PresenceUser } from '../features/presence/model/presence'

// Presença leve por projeto: envia batida e consulta a lista a cada 15 s,
// atualiza ao abrir/voltar o foco e não bloqueia o board em falhas de rede.
export function useProjectPresence(projectId: string | null | undefined): PresenceUser[] {
  const [users, setUsers] = useState<PresenceUser[]>([])

  useEffect(() => {
    setUsers(previous => previous.length === 0 ? previous : [])
    if (!projectId) return

    let active = true
    let inFlight = false
    let controller: AbortController | null = null

    async function sync() {
      if (!active || inFlight) return
      inFlight = true
      controller = new AbortController()
      try {
        await api.post(`/projects/${projectId}/presence`, {}, { signal: controller.signal })
        const response = await api.get<{ users: PresenceUser[] }>(`/projects/${projectId}/presence`, { signal: controller.signal })
        if (active) setUsers(response.users ?? [])
      } catch (error) {
        // Falha silenciosa: sessão expirada segue o fluxo normal do cliente HTTP;
        // erro de rede/HTTP é ignorado e o próximo ciclo tenta novamente.
        if (isAbortError(error)) return
      } finally {
        inFlight = false
      }
    }

    void sync()
    const interval = window.setInterval(() => { void sync() }, PRESENCE_HEARTBEAT_INTERVAL_MS)
    const handleFocus = () => { void sync() }
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') void sync()
    }
    window.addEventListener('focus', handleFocus)
    document.addEventListener('visibilitychange', handleVisibility)

    return () => {
      active = false
      window.clearInterval(interval)
      window.removeEventListener('focus', handleFocus)
      document.removeEventListener('visibilitychange', handleVisibility)
      controller?.abort()
    }
  }, [projectId])

  return users
}
