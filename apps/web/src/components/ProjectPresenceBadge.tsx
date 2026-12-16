import { useTranslation } from 'react-i18next'
import { UserAvatar } from './UserAvatar'
import { summarizePresence, type PresenceUser } from '../features/presence/model/presence'

interface Props {
  users: PresenceUser[]
}

export function ProjectPresenceBadge({ users }: Props) {
  const { t } = useTranslation('board')
  if (users.length === 0) return null
  const { visible, overflowCount, names } = summarizePresence(users)
  const namesLabel = t('presence.onlineNames', { names: names.join(', ') })

  return (
    <div
      role="group"
      aria-label={t('presence.onlineCount', { count: users.length })}
      title={namesLabel}
      className="inline-flex flex-shrink-0 items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-1.5 py-1 text-[11px] text-shell-muted"
    >
      <div className="flex items-center -space-x-2">
        {visible.map(user => (
          <span key={user.id} role="img" aria-label={user.name} title={user.name} className="inline-flex rounded-full ring-2 ring-shell-header">
            <UserAvatar user={user} size="xs" />
          </span>
        ))}
        {overflowCount > 0 && (
          <span aria-hidden="true" className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-white/15 px-1 text-[10px] font-semibold text-shell-foreground ring-2 ring-shell-header">
            +{overflowCount}
          </span>
        )}
      </div>
      <span className="sr-only">{namesLabel}</span>
      {overflowCount > 0 && <span className="sr-only">{t('presence.moreUsers', { count: overflowCount })}</span>}
    </div>
  )
}
