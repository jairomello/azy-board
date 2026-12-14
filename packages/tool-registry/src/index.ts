// @azy-board/tool-registry — definições, schemas, policies e validation de ferramentas.
// Sem dependência de transporte HTTP; executeSharedTool fica em apps/mcp.

export * from './fields.js'
export * from './registry.js'
export * from './policies.js'
export * from './validation.js'
export * from './coercion.js'
export * from './duration.js'
export * from './limits.js'

// Helper compartilhado para tools de comentários (mesma regra da web).
export { serializeCommentTextWithMentions } from '@azy-board/domain'
export type { CommentMention } from '@azy-board/domain'
