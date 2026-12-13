// Traduções de um idioma, reunidas num módulo só. O pt-BR entra no chunk
// inicial (é o idioma padrão e o de reserva); en e es são importados sob demanda
// pelo backend em ../index.ts, cada um no seu próprio chunk.
import common from '../locales/pt-BR/common.json'
import auth from '../locales/pt-BR/auth.json'
import board from '../locales/pt-BR/board.json'
import settings from '../locales/pt-BR/settings.json'
import dashboard from '../locales/pt-BR/dashboard.json'
import dashboardDescriptions from '../locales/pt-BR/dashboardDescriptions.json'
import assistant from '../locales/pt-BR/assistant.json'
import notifications from '../locales/pt-BR/notifications.json'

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
