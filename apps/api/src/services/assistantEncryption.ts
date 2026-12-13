import { SecretBoxError, decryptSecret, encryptSecret } from './secretBox'

// Compatibilidade: o assistente mantém o nome histórico do erro, mas usa o
// primitivo neutro de `secretBox` para que notificações e outras features
// compartilhem a mesma chave de instalação e o mesmo versionamento.
export class AssistantEncryptionError extends Error {
  constructor() {
    super('Falha ao proteger a credencial')
    this.name = 'AssistantEncryptionError'
  }
}

export async function encryptAssistantSecret(secret: string): Promise<{ ciphertext: string; version: number }> {
  try {
    return await encryptSecret(secret)
  } catch (error) {
    if (error instanceof SecretBoxError) throw new AssistantEncryptionError()
    throw error
  }
}

export async function decryptAssistantSecret(ciphertext: string, version: number): Promise<string> {
  try {
    return await decryptSecret(ciphertext, version)
  } catch (error) {
    if (error instanceof SecretBoxError) throw new AssistantEncryptionError()
    throw error
  }
}
