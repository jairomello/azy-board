// Traduções de um idioma, reunidas num módulo só. O pt-BR entra no chunk
// inicial (é o idioma padrão e o de reserva); en e es são importados sob demanda
// pelo backend em ../index.ts, cada um no seu próprio chunk.
import common from '../locales/es/common.json'
import auth from '../locales/es/auth.json'
import board from '../locales/es/board.json'
import settings from '../locales/es/settings.json'
import dashboard from '../locales/es/dashboard.json'
import dashboardDescriptions from '../locales/es/dashboardDescriptions.json'
import assistant from '../locales/es/assistant.json'
import notifications from '../locales/es/notifications.json'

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
