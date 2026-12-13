// Cofre de segredos de instalação (AES-GCM).
//
// [DB-SWAP] O primitivo é independente do dialect; o ciphertext é texto
// versionado e pode ser persistido em SQLite ou PostgreSQL sem mudança.
// A chave de instalação continua em ASSISTANT_ENCRYPTION_KEY para não quebrar
// credenciais já existentes. Uma futura change pode renomear a variável com
// migração de ciphertext versionada.

const VERSION = 1
const IV_BYTES = 12

export class SecretBoxError extends Error {
  constructor(message = 'Falha ao proteger o segredo') {
    super(message)
    this.name = 'SecretBoxError'
  }
}

function encryptionKey(): Buffer {
  const raw = process.env.ASSISTANT_ENCRYPTION_KEY
  if (!raw) throw new SecretBoxError('Chave de criptografia não configurada')
  try {
    const bytes = /^[0-9a-f]{64}$/i.test(raw)
      ? Buffer.from(raw, 'hex')
      : Buffer.from(raw, 'base64')
    if (bytes.length !== 32) throw new Error('invalid key length')
    return bytes
  } catch {
    throw new SecretBoxError('Chave de criptografia inválida')
  }
}

export async function encryptSecret(secret: string): Promise<{ ciphertext: string; version: number }> {
  if (!secret) throw new SecretBoxError('Segredo vazio')
  try {
    const iv = Buffer.alloc(IV_BYTES)
    crypto.getRandomValues(iv)
    const key = await crypto.subtle.importKey('raw', encryptionKey() as unknown as BufferSource, 'AES-GCM', false, ['encrypt'])
    const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as unknown as BufferSource }, key, new TextEncoder().encode(secret))
    const bytes = new Uint8Array(encrypted)
    const tag = bytes.slice(-16)
    const data = bytes.slice(0, -16)
    return {
      ciphertext: `v${VERSION}:${Buffer.from(iv).toString('base64')}:${Buffer.from(tag).toString('base64')}:${Buffer.from(data).toString('base64')}`,
      version: VERSION,
    }
  } catch (error) {
    if (error instanceof SecretBoxError) throw error
    throw new SecretBoxError()
  }
}

export async function decryptSecret(ciphertext: string, version: number): Promise<string> {
  if (version !== VERSION) throw new SecretBoxError('Versão de ciphertext não suportada')
  try {
    const [marker, ivEncoded, tagEncoded, dataEncoded] = ciphertext.split(':')
    if (marker !== `v${VERSION}` || !ivEncoded || !tagEncoded || !dataEncoded) throw new Error('invalid ciphertext')
    const iv = Buffer.from(ivEncoded, 'base64')
    const tag = Buffer.from(tagEncoded, 'base64')
    const data = Buffer.from(dataEncoded, 'base64')
    const key = await crypto.subtle.importKey('raw', encryptionKey() as unknown as BufferSource, 'AES-GCM', false, ['decrypt'])
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as unknown as BufferSource },
      key,
      Buffer.concat([data, tag]) as unknown as BufferSource,
    )
    return new TextDecoder().decode(plain)
  } catch (error) {
    if (error instanceof SecretBoxError) throw error
    throw new SecretBoxError('Falha ao abrir o segredo')
  }
}

/** Máscara segura para respostas e logs: nunca devolve o segredo. */
export function maskSecret(secret: string | null | undefined): string {
  return secret ? '••••••' : ''
}

/** Prefixo curto para identificação visual de uma credencial (não é o segredo). */
export function secretHint(secret: string | null | undefined, visible = 4): string | null {
  if (!secret) return null
  if (secret.length <= visible) return '•'.repeat(Math.max(4, secret.length))
  return `${secret.slice(0, visible)}…`
}
