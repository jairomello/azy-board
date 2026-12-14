import { describe, expect, test } from 'bun:test'
import {
  COMMENT_BODY_MAX_LENGTH,
  commentExcerpt,
  commentVisibleLength,
  extractCommentMentionIds,
  formatCommentMentionToken,
  hasInvalidCommentMentionToken,
  parseCommentBody,
  serializeCommentBody,
  serializeCommentTextWithMentions,
} from './comments'

describe('menções em comentários', () => {
  test('texto puro vira um segmento de texto e preserva HTML literal', () => {
    const body = 'Olá <script>alert(1)</script>\nsegunda linha'
    const parsed = parseCommentBody(body)
    expect(parsed.segments).toEqual([{ type: 'text', text: body }])
    expect(parsed.mentions).toEqual([])
    expect(parsed.visibleText).toBe(body)
    expect(parsed.invalidTokens).toEqual([])
  })

  test('extrai múltiplas menções válidas e deduplica ids', () => {
    const body = `Oi ${formatCommentMentionToken('Ana', 'user-1')} e ${formatCommentMentionToken('Bruno', 'user-2')}; ${formatCommentMentionToken('Ana', 'user-1')} de novo`
    const parsed = parseCommentBody(body)
    expect(parsed.mentions).toEqual([
      { userId: 'user-1', name: 'Ana' },
      { userId: 'user-2', name: 'Bruno' },
    ])
    expect(parsed.mentionIds).toEqual(['user-1', 'user-2'])
    expect(extractCommentMentionIds(body)).toEqual(['user-1', 'user-2'])
    expect(parsed.visibleText).toBe('Oi @Ana e @Bruno; @Ana de novo')
  })

  test('nome repetido com ids diferentes mantém ambos', () => {
    const body = `${formatCommentMentionToken('Ana', 'user-1')} ${formatCommentMentionToken('Ana', 'user-2')}`
    expect(extractCommentMentionIds(body)).toEqual(['user-1', 'user-2'])
  })

  test('conta texto visível sem a sintaxe do token e respeita o limite', () => {
    const body = formatCommentMentionToken('Ana', 'user-1')
    expect(commentVisibleLength(body)).toBe(4)
    expect(COMMENT_BODY_MAX_LENGTH).toBe(2000)
  })

  test('token com userId vazio ou inválido é sinalizado', () => {
    for (const body of ['@[Ana](mention:)', '@[Ana](mention:user id)', '@[](mention:user-1)']) {
      const parsed = parseCommentBody(body)
      expect(parsed.mentions).toEqual([])
      expect(parsed.invalidTokens).toEqual([body])
      expect(hasInvalidCommentMentionToken(body)).toBe(true)
    }
  })

  test('round-trip de segmentos preserva texto, quebras de linha e menções', () => {
    const segments = [
      { type: 'text' as const, text: 'Linha 1\nOi ' },
      { type: 'mention' as const, userId: 'user-1', name: 'Ana' },
      { type: 'text' as const, text: ' e ' },
      { type: 'mention' as const, userId: 'user-2', name: 'Bruno' },
      { type: 'text' as const, text: '\nfim' },
    ]
    const body = serializeCommentBody(segments)
    expect(parseCommentBody(body).segments).toEqual(segments)
  })

  test('serializa texto simples com @Nome e menções em tokens canônicos', () => {
    const body = serializeCommentTextWithMentions('Oi @Ana e @Bruno, tudo bem?', [
      { userId: 'u1', name: 'Ana' },
      { userId: 'u2', name: 'Bruno' },
    ])
    expect(body).toBe('Oi @[Ana](mention:u1) e @[Bruno](mention:u2), tudo bem?')
    expect(parseCommentBody(body).mentionIds).toEqual(['u1', 'u2'])
  })

  test('serialização com menções preserva texto sem menção selecionada e múltiplas ocorrências', () => {
    expect(serializeCommentTextWithMentions('Falar com @Ana depois', [])).toBe('Falar com @Ana depois')
    expect(serializeCommentTextWithMentions('@Ana chamou @Ana', [{ userId: 'u1', name: 'Ana' }]))
      .toBe('@[Ana](mention:u1) chamou @[Ana](mention:u1)')
  })

  test('resumo de notificação remove tokens e corta com reticências', () => {
    const body = `${formatCommentMentionToken('Ana', 'user-1')} ${'x'.repeat(200)}`
    const excerpt = commentExcerpt(body, 20)
    expect(excerpt.startsWith('@Ana ')).toBe(true)
    expect(excerpt.endsWith('…')).toBe(true)
    expect(excerpt.length).toBeLessThanOrEqual(20)
    expect(excerpt).not.toContain('mention:')
  })
})
