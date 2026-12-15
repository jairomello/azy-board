/**
 * Harness da bateria E2E de navegador (Playwright).
 *
 * Sobe um stack descartável (SQLite temporário + API + web), semeia um membro e
 * o Azy Agent determinístico, executa jornadas e derruba tudo ao final. Não
 * depende do banco de dev.
 */
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium, type Browser, type Page } from 'playwright'

export const root = join(import.meta.dir, '..')
const webDir = join(root, 'apps', 'web')
const viteBin = join(webDir, 'node_modules', '.bin', 'vite')
export const apiPort = Number(process.env.E2E_API_PORT ?? 3001)
export const webPort = Number(process.env.E2E_WEB_PORT ?? 5173)
export const apiUrl = `http://localhost:${apiPort}`
export const webUrl = `http://localhost:${webPort}`
const dbPath = `/tmp/azy-e2e-${process.pid}.db`
const instanceDir = `${dbPath}.state`

// Chave de 32 bytes para cifrar a credencial fictícia do assistente no seed.
const encryptionKey = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'

export const admin = {
  tenant: 'E2E Workspace',
  slug: `e2e-${process.pid}`,
  email: 'e2e@example.com',
  password: 'E2ePass123!',
  name: 'E2E Admin',
}

// Idioma fixo do navegador de teste: no runner da CI o Chromium headless nasce com
// navigator.language = en-US e o i18next daria a UI em inglês, quebrando todos os
// seletores das jornadas. Fixar o locale do contexto garante igualdade local/CI.
export const E2E_CONTEXT_OPTIONS = { locale: 'pt-BR' } as const

export const member = {
  email: 'member@example.com',
  password: 'MemberPass123!',
}

export interface Journey {
  name: string
  run: (page: Page) => Promise<void>
}

export interface JourneyResult {
  name: string
  ok: boolean
  error?: string
}

const children: ReturnType<typeof Bun.spawn>[] = []

export function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

async function runCommand(cmd: string[], env: Record<string, string | undefined>) {
  const proc = Bun.spawn({ cmd, cwd: root, env: { ...process.env, ...env }, stdout: 'pipe', stderr: 'pipe' })
  const [exitCode, stderr] = await Promise.all([proc.exited, new Response(proc.stderr).text()])
  if (exitCode !== 0) throw new Error(`Comando falhou (${exitCode}): ${cmd.join(' ')}\n${stderr}`)
}

export async function waitFor(check: () => Promise<boolean>, label: string, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await check().catch(() => false)) return
    await Bun.sleep(500)
  }
  throw new Error(`Timeout aguardando ${label}`)
}

async function prepareDatabase() {
  for (const suffix of ['', '-wal', '-shm']) rmSync(`${dbPath}${suffix}`, { force: true })
  rmSync(instanceDir, { recursive: true, force: true })
  const env = { DATABASE_URL: dbPath, AZYBOARD_INSTALL_PROFILE: 'SIMPLE', AZYBOARD_INSTANCE_DIR: instanceDir, ASSISTANT_ENCRYPTION_KEY: encryptionKey, E2E_TENANT_SLUG: admin.slug, E2E_MEMBER_EMAIL: member.email, E2E_MEMBER_PASSWORD: member.password }
  await runCommand(['bun', 'run', '--cwd', 'apps/api', 'db:migrate'], env)
  await runCommand([
    'bun', 'run', '--cwd', 'apps/api', 'setup',
    admin.tenant, admin.slug, admin.email, admin.password, admin.name,
  ], { ...env, ADMIN_PASSWORD: admin.password })
  await runCommand(['bun', 'apps/api/src/scripts/seed-e2e.ts'], env)
}

function startApi() {
  const logDir = join(root, 'tmp', 'e2e-logs')
  mkdirSync(logDir, { recursive: true })
  const proc = Bun.spawn({
    cmd: ['bun', 'apps/api/src/index.ts'],
    cwd: root,
    env: {
      ...process.env,
      DATABASE_URL: dbPath,
      AZYBOARD_INSTALL_PROFILE: 'SIMPLE',
      AZYBOARD_INSTANCE_DIR: instanceDir,
      PORT: String(apiPort),
      NODE_ENV: 'test',
      ASSISTANT_ENCRYPTION_KEY: encryptionKey,
      AZY_AGENT_PROVIDER: 'stub',
      JWT_SECRET: 'e2e-jwt-secret-not-for-production',
      FRONTEND_URL: webUrl,
    },
    stdout: Bun.file(join(logDir, 'api.log')),
    stderr: Bun.file(join(logDir, 'api-error.log')),
  })
  children.push(proc)
}

function startWeb() {
  const command = existsSync(viteBin) ? [viteBin] : ['bun', 'x', 'vite']
  const logDir = join(root, 'tmp', 'e2e-logs')
  mkdirSync(logDir, { recursive: true })
  const proc = Bun.spawn({
    cmd: [...command, '--port', String(webPort), '--strictPort'],
    cwd: webDir,
    env: { ...process.env, AZYBOARD_API_TARGET: apiUrl },
    stdout: Bun.file(join(logDir, 'web.log')),
    stderr: Bun.file(join(logDir, 'web-error.log')),
  })
  children.push(proc)
}

export async function bootStack() {
  await prepareDatabase()
  startApi()
  startWeb()
  await waitFor(async () => (await fetch(`${apiUrl}/api/auth/me`)).status === 401, 'API responder 401')
  await waitFor(async () => (await fetch(`${webUrl}/`)).status === 200, 'web responder 200')
  await waitFor(async () => (await fetch(`${webUrl}/api/auth/me`)).status === 401, 'proxy web -> API')
}

export async function launchBrowser(): Promise<Browser> {
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? '/usr/bin/chromium'
  return chromium.launch({
    headless: true,
    ...(existsSync(executablePath) ? { executablePath } : {}),
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  })
}

export async function login(page: Page, credentials: { email: string; password: string } = admin) {
  await page.goto(`${webUrl}/login`)
  await page.locator('#email').fill(credentials.email)
  await page.locator('#password').fill(credentials.password)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await page.waitForURL('**/projects', { timeout: 15_000 })
}

export async function logout(page: Page) {
  await page.context().clearCookies()
  // Limpar cookies com a tela ainda aberta zera a sessão no meio de chamadas em
  // voo: a 401 dispara o redirectToLogin() do app, que navega para
  // /login?redirect=<rota atual> e aborta um goto explícito (corrida que
  // derrubava a jornada do Azy Agent na CI). Tanto a navegação do app quanto a
  // nossa terminam em /login, então o erro do goto é esperado e a garantia é a
  // URL final; a segunda tentativa cobre o caso de a página não ter saído da
  // rota protegida.
  for (let attempt = 0; attempt < 2 && !new URL(page.url()).pathname.endsWith('/login'); attempt++) {
    await page.goto(`${webUrl}/login`).catch(() => undefined)
  }
  await page.waitForURL(url => url.pathname.endsWith('/login'), { timeout: 15_000 })
}

export async function createProject(page: Page, name: string, boardMode?: 'HIERARCHICAL' | 'SIMPLE') {
  // Idempotente: em retry da jornada, o projeto já pode existir.
  if ((await page.getByRole('heading', { name, level: 3 }).count()) > 0) return
  await page.getByRole('button', { name: 'Criar projeto' }).click()
  await page.getByRole('textbox', { name: 'Nome do projeto' }).fill(name)
  if (boardMode) await page.locator('#new-project-board-mode').selectOption(boardMode)
  await page.getByRole('button', { name: 'Criar', exact: true }).click()
  await page.getByRole('heading', { name, level: 3 }).waitFor({ timeout: 15_000 })
  // Garante que o modal de criação fechou antes de interagir com a listagem.
  await page.getByRole('heading', { name: 'Novo projeto' }).waitFor({ state: 'detached', timeout: 10_000 }).catch(async () => {
    await page.keyboard.press('Escape')
    await page.getByRole('heading', { name: 'Novo projeto' }).waitFor({ state: 'detached', timeout: 5_000 }).catch(() => undefined)
  })
}

export async function openBoard(page: Page) {
  await page.getByRole('button', { name: /Abrir board/ }).first().click()
  await page.waitForURL('**/board', { timeout: 15_000 })
}

export async function openBoardOf(page: Page, projectName: string) {
  // O card do projeto é `role="button"`; o "Abrir board" é um texto dentro dele.
  const card = page.getByRole('button').filter({ hasText: projectName }).filter({ hasText: 'Abrir board' }).first()
  await card.click()
  await page.waitForURL('**/board', { timeout: 15_000 })
}

export async function createModule(page: Page, moduleName: string) {
  await page.getByRole('button', { name: 'Criar', exact: true }).first().click()
  await page.getByRole('button', { name: 'Módulo' }).click()
  await page.getByRole('heading', { name: 'Novo módulo' }).waitFor({ timeout: 15_000 })
  await page.getByRole('textbox', { name: 'Módulo' }).fill(moduleName)
  await page.getByRole('button', { name: 'Criar', exact: true }).last().click()
  await page.getByRole('heading', { name: 'Novo módulo' }).waitFor({ state: 'detached', timeout: 15_000 })
}

// P9: Configurações navegam por grupos no submenu da sidebar (Geral, Pessoas,
// Fluxo de trabalho, Planejamento e entrega, Integrações), com as seções abertas
// no grupo escolhido e sem menu interno na página.
export async function openSettingsGroup(page: Page, groupName: string) {
  const submenu = () => page.getByRole('group', { name: 'Grupos de configuração' })
  // Ao entrar nas Configurações o submenu abre sozinho; espera o commit da rota
  // antes de decidir se é preciso abrir manualmente (ele pode ter sido recolhido).
  const alreadyOpen = await submenu().first().waitFor({ state: 'visible', timeout: 2_000 }).then(() => true).catch(() => false)
  if (!alreadyOpen) {
    await page.locator('button[aria-controls="nav-children-settings"]').first().click()
    await submenu().first().waitFor({ state: 'visible', timeout: 15_000 })
  }
  await submenu().getByRole('link', { name: groupName, exact: true }).click()
  await page.getByRole('main').getByRole('heading', { level: 2, name: groupName, exact: true }).waitFor({ timeout: 15_000 })
}

export async function deleteColumn(page: Page, columnName: string) {
  await page.getByRole('link', { name: 'Configurações' }).click()
  await page.waitForURL('**/settings', { timeout: 15_000 })
  await openSettingsGroup(page, 'Fluxo de trabalho')
  // Modo clássico: seção "Colunas"; modo mapeado: editor "Colunas e status".
  const mappedDelete = page.getByRole('button', { name: `Excluir a coluna ${columnName}`, exact: true })
  if (await mappedDelete.count()) {
    await mappedDelete.click()
  } else {
    const row = page.getByText(columnName, { exact: true }).locator('..')
    await row.getByRole('button').nth(1).click()
  }
  await page.getByRole('heading', { name: `Excluir coluna "${columnName}"` }).waitFor({ timeout: 15_000 })
  await page.getByRole('button', { name: 'Confirmar' }).click()
  await page.getByRole('heading', { name: `Excluir coluna "${columnName}"` }).waitFor({ state: 'detached', timeout: 15_000 })
  await waitFor(async () => (await page.getByText(columnName, { exact: true }).count()) === 0, `coluna ${columnName} removida`)
}

export async function cleanup() {
  for (const proc of children) proc.kill()
  for (const suffix of ['', '-wal', '-shm']) rmSync(`${dbPath}${suffix}`, { force: true })
  rmSync(instanceDir, { recursive: true, force: true })
}

export async function runJourneys(page: Page, journeys: Journey[], retries = 1): Promise<JourneyResult[]> {
  const results: JourneyResult[] = []
  for (const journey of journeys) {
    // Trace por jornada: só é persistido quando a jornada falha após as tentativas.
    const tracing = page.context().tracing
    let tracingChunk = false
    try {
      await tracing.startChunk({ title: journey.name })
      tracingChunk = true
    } catch {
      // Sem tracing habilitado no contexto; diagnóstico segue por screenshot/HTML.
    }

    let lastError: unknown
    let ok = false
    for (let attempt = 0; attempt <= retries && !ok; attempt++) {
      try {
        await journey.run(page)
        ok = true
      } catch (error) {
        lastError = error
        if (attempt < retries) console.error(`    ↻ tentativa ${attempt + 1} de "${journey.name}" falhou: ${error instanceof Error ? error.message : error}`)
      }
    }
    if (!ok) {
      await captureFailure(page, journey.name)
      if (tracingChunk) await tracing.stopChunk({ path: tracePath(journey.name) }).catch(() => {})
    } else if (tracingChunk) {
      await tracing.stopChunk().catch(() => {})
    }
    results.push({ name: journey.name, ok, ...(ok ? {} : { error: lastError instanceof Error ? lastError.message : String(lastError) }) })
    if (ok) console.log(`  ✓ ${journey.name}`)
    else console.error(`  ✗ ${journey.name}: ${lastError instanceof Error ? lastError.message : lastError}`)
  }
  return results
}

function failureDir() {
  return join(root, 'tmp', 'e2e-failures')
}

function failureSlug(journeyName: string) {
  return journeyName.replace(/[^a-z0-9]+/gi, '-').slice(0, 60)
}

function tracePath(journeyName: string) {
  return join(failureDir(), `${failureSlug(journeyName)}.zip`)
}

async function captureFailure(page: Page, journeyName: string) {
  try {
    const dir = failureDir()
    mkdirSync(dir, { recursive: true })
    const slug = failureSlug(journeyName)
    await page.screenshot({ path: join(dir, `${slug}.png`), fullPage: true })
    // Dump do DOM final ajuda a reproduzir seletores sem depender do trace.
    writeFileSync(join(dir, `${slug}.html`), await page.content())
  } catch {
    // Diagnóstico é melhor-esforço; nunca deve mascarar a falha original.
  }
}
