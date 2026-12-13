import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { decryptSecret, encryptSecret, maskSecret, secretHint, SecretBoxError } from './secretBox'
import { AssistantEncryptionError, decryptAssistantSecret, encryptAssistantSecret } from './assistantEncryption'

const KEY_A = 'a'.repeat(64)
const KEY_B = 'b'.repeat(64)
const original = process.env.ASSISTANT_ENCRYPTION_KEY

beforeEach(() => {
  process.env.ASSISTANT_ENCRYPTION_KEY = KEY_A
})

afterEach(() => {
  if (original === undefined) delete process.env.ASSISTANT_ENCRYPTION_KEY
  else process.env.ASSISTANT_ENCRYPTION_KEY = original
})

describe('secretBox', () => {
  test('cifra e decifra um segredo', async () => {
    const encrypted = await encryptSecret('smtp-password')
    expect(encrypted.version).toBe(1)
    expect(encrypted.ciphertext.startsWith('v1:')).toBe(true)
    expect(encrypted.ciphertext).not.toContain('smtp-password')
    await expect(decryptSecret(encrypted.ciphertext, encrypted.version)).resolves.toBe('smtp-password')
  })

  test('rejeita versão desconhecida', async () => {
    const encrypted = await encryptSecret('secret')
    await expect(decryptSecret(encrypted.ciphertext, 99)).rejects.toBeInstanceOf(SecretBoxError)
  })

  test('rejeita ciphertext adulterado', async () => {
    const encrypted = await encryptSecret('secret')
    const [marker, iv, tag, data] = encrypted.ciphertext.split(':')
    const tamperedTag = `${tag.startsWith('A') ? 'B' : 'A'}${tag.slice(1)}`
    await expect(decryptSecret(`${marker}:${iv}:${tamperedTag}:${data}`, encrypted.version)).rejects.toBeInstanceOf(SecretBoxError)
  })

  test('rejeita chave ausente ou inválida', async () => {
    delete process.env.ASSISTANT_ENCRYPTION_KEY
    await expect(encryptSecret('secret')).rejects.toBeInstanceOf(SecretBoxError)
    process.env.ASSISTANT_ENCRYPTION_KEY = 'curta'
    await expect(encryptSecret('secret')).rejects.toBeInstanceOf(SecretBoxError)
  })

  test('não decifra com outra chave', async () => {
    const encrypted = await encryptSecret('secret')
    process.env.ASSISTANT_ENCRYPTION_KEY = KEY_B
    await expect(decryptSecret(encrypted.ciphertext, encrypted.version)).rejects.toBeInstanceOf(SecretBoxError)
  })

  test('máscara e hint não expõem o segredo', () => {
    expect(maskSecret('super-secret')).toBe('••••••')
    expect(maskSecret(null)).toBe('')
    expect(secretHint('sk-test-123456')).toBe('sk-t…')
    expect(secretHint('abc')).toBe('••••')
    expect(secretHint(null)).toBeNull()
  })

  test('wrapper do assistente mantém o contrato e o erro histórico', async () => {
    const encrypted = await encryptAssistantSecret('openai-key')
    await expect(decryptAssistantSecret(encrypted.ciphertext, encrypted.version)).resolves.toBe('openai-key')
    delete process.env.ASSISTANT_ENCRYPTION_KEY
    await expect(encryptAssistantSecret('openai-key')).rejects.toBeInstanceOf(AssistantEncryptionError)
  })
})
