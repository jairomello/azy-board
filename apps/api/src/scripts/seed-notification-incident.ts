/**
 * [TEST-ONLY] Abre um incidente determinístico de entrega no tenant do smoke.
 * Uso: SMOKE_ADMIN_EMAIL=... bun run --cwd apps/api src/scripts/seed-notification-incident.ts
 * Não roda em produção.
 */
import { bootstrapRuntime, closeRuntime, persistence } from '../persistence/runtime'
import { evaluateDispatchOutcome } from '../services/notifications/incidents'

if (process.env.NODE_ENV === 'production') throw new Error('Seed de incidente não pode rodar em produção.')
const adminEmail = process.env.SMOKE_ADMIN_EMAIL?.trim().toLowerCase()
if (!adminEmail) throw new Error('SMOKE_ADMIN_EMAIL é obrigatório para abrir o incidente de smoke.')

await bootstrapRuntime()
try {
  const user = await persistence.identity.findUserByCanonicalEmail(adminEmail)
  if (!user) throw new Error('Usuário administrador do smoke não encontrado.')

  for (let round = 0; round < 3; round += 1) {
    await evaluateDispatchOutcome({
      tenantId: user.tenantId,
      sent: 0,
      failed: 1,
      paused: 0,
      causeCode: 'SMOKE_FORCED_FAILURE',
    })
  }
  console.log('Incidente determinístico aberto para o tenant do smoke.')
} finally {
  await closeRuntime()
}
