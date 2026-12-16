export const PRESENCE_HEARTBEAT_INTERVAL_MS = 15_000
export const PRESENCE_TTL_MS = 60_000
export const PRESENCE_MAX_VISIBLE_AVATARS = 5

export interface PresenceUser {
  id: string
  name: string
  avatarUrl: string | null
}

export interface PresenceSummary {
  visible: PresenceUser[]
  overflowCount: number
  names: string[]
}

/** Limita os avatares exibidos e preserva a relação acessível de todos os nomes. */
export function summarizePresence(users: PresenceUser[], limit = PRESENCE_MAX_VISIBLE_AVATARS): PresenceSummary {
  const visible = users.slice(0, Math.max(0, limit))
  return {
    visible,
    overflowCount: Math.max(0, users.length - visible.length),
    names: users.map(user => user.name),
  }
}
