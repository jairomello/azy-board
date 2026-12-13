import { fileURLToPath } from 'node:url'
import { beforeAll, beforeEach, describe, expect, test } from 'bun:test'
import { migrate } from 'drizzle-orm/bun-sqlite/migrator'

process.env.DATABASE_URL = ':memory:'
process.env.LOGIN_PROGRESSIVE_DELAY_MS = '0'

const { app } = await import('./index')
const { db } = await import('./db/index')
const schema = await import('./db/schema')
const { hashPassword } = await import('./services/auth')
const { generateId } = await import('./utils/id')
const { persistence } = await import('./persistence/runtime')
const { clearNotificationsFlagCache } = await import('./services/notificationFlag')

await migrate(db, { migrationsFolder: fileURLToPath(new URL('./db/migrations', import.meta.url)) })

const tenantId = generateId()
const userId = generateId()
const password = 'SenhaForte!123'
const context = { tenantId, actorUserId: null, actorKind: 'SYSTEM' as const }
let session = ''

beforeAll(async () => {
  const now = new Date().toISOString()
  await db.insert(schema.tenants).values({ id: tenantId, name: 'Ajuda', slug: `help-${tenantId}`, createdAt: now })
  await db.insert(schema.users).values({
    id: userId, tenantId, email: `help-${userId}@test.local`, passwordHash: await hashPassword(password), name: 'Ajuda',
    globalGroup: 'TEAM_MEMBER', theme: 'light', lightShellTheme: 'petroleum', language: 'pt-BR', createdAt: now,
  })
  const response = await app.fetch(new Request('http://test.local/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `help-${userId}@test.local`, password }),
  }))
  session = (response.headers.get('set-cookie') ?? '').match(/session=([^;]+)/)?.[1] ?? ''
})

beforeEach(() => { clearNotificationsFlagCache() })

function help(path: string) {
  return app.fetch(new Request(`http://test.local/api/help${path}`, { headers: { cookie: `session=${session}` } }))
}

describe('ajuda de notificações', () => {
  test('módulo aparece e a página é servida com o flag ativo', async () => {
    await persistence.notifications.saveTenantSettings(context, { enabled: true })
    const index = await (await help('/index')).json() as { modules: Array<{ id: string; pages: Array<{ slug: string }> }> }
    const module = index.modules.find(item => item.id === '11')
    expect(module).toBeTruthy()
    const slug = module!.pages[0]!.slug
    const page = await help(`/pages/${slug}`)
    expect(page.status).toBe(200)
    expect((await page.json() as { moduleId: string }).moduleId).toBe('11')
  })

  test('flag desligado remove o módulo e nega acesso direto', async () => {
    await persistence.notifications.saveTenantSettings(context, { enabled: true })
    const enabledIndex = await (await help('/index')).json() as { modules: Array<{ id: string; pages: Array<{ slug: string }> }> }
    const slug = enabledIndex.modules.find(item => item.id === '11')!.pages[0]!.slug

    await persistence.notifications.saveTenantSettings(context, { enabled: false })
    clearNotificationsFlagCache()
    const index = await (await help('/index')).json() as { modules: Array<{ id: string }> }
    expect(index.modules.some(item => item.id === '11')).toBe(false)
    expect((await help(`/pages/${slug}`)).status).toBe(404)
  })

  test('sessão não autenticada é negada', async () => {
    const response = await app.fetch(new Request('http://test.local/api/help/index'))
    expect(response.status).toBe(401)
  })
})
