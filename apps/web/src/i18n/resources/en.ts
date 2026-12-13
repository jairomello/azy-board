// Traduções de um idioma, reunidas num módulo só. O pt-BR entra no chunk
// inicial (é o idioma padrão e o de reserva); en e es são importados sob demanda
// pelo backend em ../index.ts, cada um no seu próprio chunk.
import common from '../locales/en/common.json'
import auth from '../locales/en/auth.json'
import board from '../locales/en/board.json'
import settings from '../locales/en/settings.json'
import dashboard from '../locales/en/dashboard.json'
import dashboardDescriptions from '../locales/en/dashboardDescriptions.json'
import assistant from '../locales/en/assistant.json'
import notifications from '../locales/en/notifications.json'

const resources = {
  common,
  auth,
  board,
  settings,
  assistant,
  notifications,
  dashboard: { ...dashboard, ...dashboardDescriptions },
}

export default resources
