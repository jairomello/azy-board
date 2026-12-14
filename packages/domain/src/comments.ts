// Comentários de card — formato canônico de menções e limites compartilhados
// entre API, web e validação. O corpo é texto simples com tokens
// `@[Nome](mention:<userId>)`; nada é interpretado como HTML.

export const COMMENT_BODY_MAX_LENGTH = 2_000

const MENTION_TOKEN_CANDIDATE_RE = /@\[([^\]]*)\]\(mention:([^)]*)\)/g
const MENTION_USER_ID_RE = /^[A-Za-z0-9_-]{1,128}$/

export interface CommentMention {
  userId: string
  name: string
}

export type CommentSegment =
  | { type: 'text'; text: string }
  | { type: 'mention'; userId: string; name: string }

export interface ParsedCommentBody {
  segments: CommentSegment[]
  mentions: CommentMention[]
  mentionIds: string[]
  /** Texto como o usuário lê (menções viram `@Nome`). */
  visibleText: string
  visibleLength: number
  /** Sequências com sintaxe de menção porém inválidas (ex.: userId vazio). */
  invalidTokens: string[]
}

function isValidMentionUserId(userId: string): boolean {
  return MENTION_USER_ID_RE.test(userId)
}

export function formatCommentMentionToken(name: string, userId: string): string {
  return `@[${name.trim()}](mention:${userId})`
}

export function parseCommentBody(body: string | null | undefined): ParsedCommentBody {
  const source = body ?? ''
  const segments: CommentSegment[] = []
  const mentions: CommentMention[] = []
  const seenMentions = new Set<string>()
  const invalidTokens: string[] = []
  let cursor = 0

  for (const match of source.matchAll(MENTION_TOKEN_CANDIDATE_RE)) {
    const index = match.index ?? 0
    const raw = match[0]
    const name = (match[1] ?? '').trim()
    const userId = (match[2] ?? '').trim()
    if (index > cursor) segments.push({ type: 'text', text: source.slice(cursor, index) })
    if (!name || !isValidMentionUserId(userId)) {
      segments.push({ type: 'text', text: raw })
      invalidTokens.push(raw)
    } else {
      segments.push({ type: 'mention', userId, name })
      if (!seenMentions.has(userId)) {
        seenMentions.add(userId)
        mentions.push({ userId, name })
      }
    }
    cursor = index + raw.length
  }

  if (cursor < source.length) segments.push({ type: 'text', text: source.slice(cursor) })

  const visibleText = segments
    .map(segment => (segment.type === 'mention' ? `@${segment.name}` : segment.text))
    .join('')

  return {
    segments,
    mentions,
    mentionIds: mentions.map(mention => mention.userId),
    visibleText,
    visibleLength: Array.from(visibleText).length,
    invalidTokens,
  }
}

export function serializeCommentBody(segments: readonly CommentSegment[]): string {
  return segments
    .map(segment => (segment.type === 'mention' ? formatCommentMentionToken(segment.name, segment.userId) : segment.text))
    .join('')
}

/**
 * Serializa texto simples contendo `@Nome` + menções selecionadas para o
 * formato canônico com tokens estáveis. Usado pela web e pelas tools de agente
 * para manter uma única regra de conversão.
 */
export function serializeCommentTextWithMentions(text: string, mentions: readonly CommentMention[]): string {
  const candidates = [...mentions]
    .filter((mention, index, all) => mention.userId && mention.name.trim() && all.findIndex(item => item.userId === mention.userId) === index)
    .sort((a, b) => b.name.length - a.name.length)
  const segments: CommentSegment[] = []
  let buffer = ''
  let index = 0
  while (index < text.length) {
    if (text[index] === '@') {
      const match = candidates.find(mention => text.startsWith(`@${mention.name}`, index))
      if (match) {
        if (buffer) {
          segments.push({ type: 'text', text: buffer })
          buffer = ''
        }
        segments.push({ type: 'mention', userId: match.userId, name: match.name })
        index += 1 + match.name.length
        continue
      }
    }
    buffer += text[index]
    index += 1
  }
  if (buffer) segments.push({ type: 'text', text: buffer })
  return serializeCommentBody(segments)
}

export function extractCommentMentionIds(body: string | null | undefined): string[] {
  return parseCommentBody(body).mentionIds
}

export function commentVisibleLength(body: string | null | undefined): number {
  return parseCommentBody(body).visibleLength
}

export function hasInvalidCommentMentionToken(body: string | null | undefined): boolean {
  return parseCommentBody(body).invalidTokens.length > 0
}

/** Resumo textual para notificações; nunca inclui sintaxe de token. */
export function commentExcerpt(body: string | null | undefined, maxLength = 140): string {
  const text = parseCommentBody(body).visibleText.replace(/\s+/g, ' ').trim()
  if (text.length <= maxLength) return text
  return `${text.slice(0, Math.max(0, maxLength - 1)).trimEnd()}…`
}
