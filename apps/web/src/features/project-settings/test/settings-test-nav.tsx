import { Link, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { SETTINGS_GROUPS, settingsGroupFromHash } from '../../../lib/settingsGroups'

/**
 * Navegação de teste que representa o submenu de Configurações da sidebar.
 * Os testes de conteúdo das Configurações usam um AppShell mínimo; esta peça
 * mantém a troca de hash e o foco no link sem reintroduzir o menu interno que a
 * tela deixou de ter.
 */
export function SettingsTestNav() {
  const { t } = useTranslation('settings')
  const location = useLocation()
  const projectId = /\/projects\/([^/]+)\/settings/.exec(location.pathname)?.[1]
  if (!projectId) return null
  const activeGroup = settingsGroupFromHash(location.hash)
  const labels = [
    t('settingsGroupGeneral'),
    t('settingsGroupPeople'),
    t('settingsGroupWorkflow'),
    t('settingsGroupDelivery'),
    t('integrations'),
  ]
  return <nav aria-label={t('settingsNavLabel')}>
    {SETTINGS_GROUPS.map((group, index) => <Link
      key={group.id}
      to={`/projects/${projectId}/settings#${group.id}`}
      aria-current={activeGroup === group.id ? 'page' : undefined}
    >
      {labels[index]}
    </Link>)}
  </nav>
}
