import { describe, expect, test } from 'bun:test'
import { parseCommentBody } from '@azy-board/domain'
import { draftFromCommentBody, filterMentionMembers, serializeCommentDraft } from './commentDraft'

describe('commentDraft', () => {
  test('serializa menções selecionadas no formato canônico e preserva texto', () => {
    const body = serializeCommentDraft('Oi @Ana e @Bruno, tudo bem?', [
      { userId: 'u1', name: 'Ana' },
      { userId: 'u2', name: 'Bruno' },
    ])
    expect(body).toBe('Oi @[Ana](mention:u1) e @[Bruno](mention:u2), tudo bem?')
    expect(parseCommentBody(body).mentionIds).toEqual(['u1', 'u2'])
  })

  test('round-trip de corpo existente mantém texto e múltiplas ocorrências', () => {
    const original = '@[Ana](mention:u1) chamou @[Bruno](mention:u2); @[Ana](mention:u1) respondeu'
    const draft = draftFromCommentBody(original)
    expect(draft.text).toBe('@Ana chamou @Bruno; @Ana respondeu')
    expect(draft.mentions).toEqual([{ userId: 'u1', name: 'Ana' }, { userId: 'u2', name: 'Bruno' }])
    expect(serializeCommentDraft(draft.text, draft.mentions)).toBe(original)
  })

  test('texto sem menção selecionada permanece literal', () => {
    expect(serializeCommentDraft('Falar com @Ana depois', [])).toBe('Falar com @Ana depois')
  })

  test('filtro de membros ignora o autor, busca por nome/e-mail e ignora acentos/caixa', () => {
    const members = [
      { userId: 'u1', name: 'Ana Autora', email: 'ana@test.local', role: 'MEMBER' },
      { userId: 'u2', name: 'Álvaro Lima', email: 'alvaro@test.local', role: 'MEMBER' },
      { userId: 'u3', name: 'Bruno', email: 'bruno@test.local', role: 'MEMBER' },
    ]
    expect(filterMentionMembers(members, 'alvaro', 'u1').map(member => member.userId)).toEqual(['u2'])
    expect(filterMentionMembers(members, 'test.local', 'u1').map(member => member.userId)).toEqual(['u2', 'u3'])
    expect(filterMentionMembers(members, '', 'u1').map(member => member.userId)).toEqual(['u2', 'u3'])
  })
})
