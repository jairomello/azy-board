/**
 * Script de setup inicial do Azy Board.
 * Uso: bun run setup
 *
 * [TENANT] Cria o primeiro tenant e usuário administrador.
 * Não existe endpoint de API para esta operação — é exclusivamente via CLI.
 * Para novos tenants adicionais (clientes futuros), rodar este script novamente.
 *
 * Notificações: `--notifications` habilita e `--no-notifications` desabilita no
 * tenant criado. Sem a flag, vale AZYBOARD_NOTIFICATIONS_ENABLED (default: false).
 */

import { ensureInstallationMarkers } from '../db/installationMarkers'
import { hashPassword } from '../services/auth'
import { normalizeEmail } from '../utils/email'
import { assertPasswordPolicy } from '../services/passwordPolicy'
import { closeRuntime, createMarkerStore, installProfile, persistence } from '../persistence/runtime'
import { parseSetupOptions } from './setupOptions'

const { args, notificationsEnabled } = parseSetupOptions(Bun.argv.slice(2))

// [DB-SWAP] Setup usa o store do dialect selecionado e só provisiona dados
// depois que o perfil foi validado e o banco/volume foram vinculados por
// marcadores persistentes. Sem endpoint de tenant: operação exclusiva de CLI.
await ensureInstallationMarkers(installProfile, createMarkerStore())

const tenantName = args[0] ?? 'Minha Empresa'
const tenantSlug = args[1] ?? 'minha-empresa'
const adminEmail = normalizeEmail(args[2] ?? 'admin@example.com')
const adminPassword = args[3] ?? process.env.ADMIN_PASSWORD
const adminName = args[4] ?? process.env.ADMIN_NAME ?? 'Administrador'

if (!adminPassword) {
  throw new Error('Informe a senha do administrador como quarto argumento ou em ADMIN_PASSWORD.')
}

// Política mínima de senha (mesma validação da API de cadastro).
assertPasswordPolicy(adminPassword, adminEmail)

// Identidade global: o e-mail do administrador não pode reutilizar uma conta existente.
const existingAdmin = await persistence.identity.findUserByCanonicalEmail(adminEmail)
if (existingAdmin) {
  throw new Error(`E-mail ${adminEmail} já cadastrado. A identidade é global; use outro e-mail ou faça login na conta existente.`)
}

console.log('\n🚀 Azy Board — Setup Inicial\n')
console.log(`Tenant: ${tenantName} (${tenantSlug})`)
console.log(`Admin:  ${adminEmail}\n`)

// [TENANT] Criar tenant — raiz de todo o isolamento de dados
const tenant = await persistence.tenants.createTenant({ name: tenantName, slug: tenantSlug })

// [TENANT] Configuração inicial do módulo opcional de notificações.
// O default é desabilitado para manter a instalação SIMPLE sem serviços externos.
const tenantContext = { tenantId: tenant.id, actorUserId: null, actorKind: 'SYSTEM' as const }
await persistence.notifications.saveTenantSettings(tenantContext, { enabled: notificationsEnabled })

// [TENANT] Criar usuário admin vinculado ao tenant
const passwordHash = await hashPassword(adminPassword)
await persistence.identity.createUser({ tenantId: tenant.id, actorUserId: null, actorKind: 'SYSTEM' }, {
  email: adminEmail,
  passwordHash,
  name: adminName,
  globalGroup: adminEmail === 'jairo.silva@ntconsult.com.br' ? 'ROOT' : 'ADMIN',
})

console.log('✅ Tenant criado com sucesso!')
console.log(`   ID do tenant: ${tenant.id}`)
console.log(`\n✅ Usuário administrador criado!`)
console.log(`   E-mail:  ${adminEmail}`)
console.log('   Senha:   definida (não exibida por segurança)')
console.log(`\n🔔 Notificações: ${notificationsEnabled ? 'habilitadas' : 'desabilitadas'} (pode mudar em Admin > Recursos).`)
console.log('\n⚠️  Guarde essas credenciais com segurança.')
console.log('   A senha não é gravada nos logs do setup.\n')

// Libera pool/conexões do processo de setup (não mantém a CLI aberta).
await closeRuntime()
