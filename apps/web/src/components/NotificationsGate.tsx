import { Navigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'

/**
 * Guarda de rotas do módulo de notificações. Com o flag desligado a rota não
 * existe: o usuário volta aos projetos em vez de ver uma tela vazia ou erro.
 */
export function NotificationsGate({ children }: { children: React.ReactNode }) {
  const { features } = useAuth()
  if (features?.notifications !== true) return <Navigate to="/projects" replace />
  return <>{children}</>
}
