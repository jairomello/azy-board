import { describe, expect, test } from 'bun:test'
import { Hono } from 'hono'
import type { HonoEnv } from '../types/hono'
import { requireNotificationsEnabled } from './notificationsGate'

function buildApp(enabled: boolean, onHandler: () => void) {
  const app = new Hono<HonoEnv>()
  app.use('*', async (c, next) => {
    c.set('notificationsEnabled', enabled)
    await next()
  })
  app.use('/notifications/*', requireNotificationsEnabled)
  app.get('/notifications/list', (c) => {
    onHandler()
    return c.json({ ok: true })
  })
  return app
}

describe('gate de notificações', () => {
  test('módulo desabilitado responde 404 sem executar handler', async () => {
    let called = false
    const app = buildApp(false, () => { called = true })
    const response = await app.request('/notifications/list')
    expect(response.status).toBe(404)
    expect(called).toBe(false)
    expect(await response.json()).toMatchObject({ code: 'NOT_FOUND' })
  })

  test('módulo habilitado executa handler', async () => {
    let called = false
    const app = buildApp(true, () => { called = true })
    const response = await app.request('/notifications/list')
    expect(response.status).toBe(200)
    expect(called).toBe(true)
  })

  test('flag ausente é tratado como desabilitado', async () => {
    let called = false
    const app = new Hono<HonoEnv>()
    app.use('/notifications/*', requireNotificationsEnabled)
    app.get('/notifications/list', (c) => {
      called = true
      return c.json({ ok: true })
    })
    const response = await app.request('/notifications/list')
    expect(response.status).toBe(404)
    expect(called).toBe(false)
  })
})
