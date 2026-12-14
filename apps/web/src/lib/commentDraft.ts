import { parseCommentBody, serializeCommentTextWithMentions } from '@azy-board/domain'

export interface DraftMention {
  userId: string
  name: string
}

export interface CommentMemberOption {
  userId: string
  name: string
  email: string
  role: string
}

interface DraftState {
  text: string
  mentions: DraftMention[]
}

/** Converte o corpo canônico (com tokens) no estado editável do compositor. */
export function draftFromCommentBody(body: string | null | undefined): DraftState {
  const parsed = parseCommentBody(body)
  const text = parsed.segments
    .map(segment => (segment.type === 'mention' ? `@${segment.name}` : segment.text))
    .join('')
  return { text, mentions: parsed.mentions.map(mention => ({ userId: mention.userId, name: mention.name })) }
}

/** Serializa texto visível + menções selecionadas para o formato canônico. */
export function serializeCommentDraft(text: string, mentions: readonly DraftMention[]): string {
  return serializeCommentTextWithMentions(text, mentions)
}

export function normalizeForMentionSearch(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
}

export function filterMentionMembers(
  members: readonly CommentMemberOption[],
  query: string,
  currentUserId: string | null | undefined,
): CommentMemberOption[] {
  const needle = normalizeForMentionSearch(query)
  return members
    .filter(member => member.userId !== currentUserId)
    .filter(member => !needle || normalizeForMentionSearch(member.name).includes(needle) || normalizeForMentionSearch(member.email).includes(needle))
    .sort((a, b) => a.name.localeCompare(b.name))
}
