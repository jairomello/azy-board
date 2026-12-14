import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDown, ChevronUp, Heart, Loader2, MessageCircle, Pencil, Reply, RotateCcw, Trash2 } from 'lucide-react'
import { api } from '../lib/api'
import { resolveAppUrl } from '../lib/appUrl'
import { formatRelativeTime } from '../lib/formatters'
import type { CommentMemberOption } from '../lib/commentDraft'
import { CommentBody } from './comments/CommentBody'
import { CommentComposer } from './comments/CommentComposer'
import { useToast } from './Toast'

interface CommentAuthor {
  id: string
  name: string
  avatarUrl: string | null
}

interface CommentItem {
  id: string
  parentId: string | null
  authorId: string
  body: string
  createdAt: string
  updatedAt: string
  editedAt: string | null
  author: CommentAuthor | null
  likesCount: number
  likedByMe: boolean
}

interface CommentThread extends CommentItem {
  replyCount: number
}

interface CommentSummary {
  commentsCount: number
  repliesCount: number
  likesCount: number
}

interface CommentPage {
  data: CommentThread[]
  total: number
  page: number
  limit: number
  summary: CommentSummary
}

interface CommentLikeResult {
  commentId: string
  likesCount: number
  likedByMe: boolean
}

interface ReplyState {
  open: boolean
  loading: boolean
  loadingMore: boolean
  error: boolean
  replies: CommentItem[]
  total: number
  page: number
  loaded: boolean
}

interface ReplyingTo {
  rootId: string
  targetId: string
  targetName: string
}

interface Props {
  projectId: string
  itemId: string
  archived?: boolean
  members: readonly CommentMemberOption[]
  currentUserId?: string | null
  currentUserRole: string
}

const THREAD_PAGE_SIZE = 3
const REPLY_PAGE_SIZE = 20
const EMPTY_SUMMARY: CommentSummary = { commentsCount: 0, repliesCount: 0, likesCount: 0 }
const EMPTY_REPLIES: ReplyState = {
  open: false, loading: false, loadingMore: false, error: false, replies: [], total: 0, page: 1, loaded: false,
}

function normalizeSummary(value: Partial<CommentSummary> | null | undefined): CommentSummary {
  return {
    commentsCount: Number(value?.commentsCount) || 0,
    repliesCount: Number(value?.repliesCount) || 0,
    likesCount: Number(value?.likesCount) || 0,
  }
}

function dedupeById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>()
  const result: T[] = []
  for (const item of items) {
    if (seen.has(item.id)) continue
    seen.add(item.id)
    result.push(item)
  }
  return result
}

function CommentAvatar({ author, size = 'sm' }: { author: CommentAuthor | null; size?: 'sm' | 'md' }) {
  const className = size === 'md' ? 'h-8 w-8' : 'h-6 w-6'
  if (author?.avatarUrl) {
    return <img src={resolveAppUrl(author.avatarUrl)} alt={author.name} className={`${className} shrink-0 rounded-full object-cover`} />
  }
  return (
    <span aria-hidden="true" className={`${className} flex shrink-0 items-center justify-center rounded-full bg-primary/15 text-[10px] font-bold text-primary`}>
      {author?.name?.charAt(0).toUpperCase() ?? '?'}
    </span>
  )
}

export function ItemCommentsSection({
  projectId, itemId, archived = false, members, currentUserId, currentUserRole,
}: Props) {
  const { t } = useTranslation('board')
  const { toast } = useToast()
  const baseUrl = `/projects/${projectId}/items/${itemId}/comments`
  const canWrite = currentUserRole !== 'VIEWER' && !archived
  const canAdmin = currentUserRole === 'ADMIN'

  const [threads, setThreads] = useState<CommentThread[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [summary, setSummary] = useState<CommentSummary>(EMPTY_SUMMARY)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [repliesByRoot, setRepliesByRoot] = useState<Record<string, ReplyState>>({})
  const [replyingTo, setReplyingTo] = useState<ReplyingTo | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [submittingRoot, setSubmittingRoot] = useState(false)
  const [submittingReply, setSubmittingReply] = useState(false)
  const [submittingEdit, setSubmittingEdit] = useState(false)
  const [sectionExpanded, setSectionExpanded] = useState(false)
  const [canExpand, setCanExpand] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)

  const loadInitial = useCallback(async (signal?: AbortSignal) => {
    setLoading(true)
    setLoadError(false)
    try {
      const result = await api.get<Partial<CommentPage>>(`${baseUrl}?page=1&limit=${THREAD_PAGE_SIZE}`, { signal })
      setThreads(Array.isArray(result?.data) ? result.data : [])
      setTotal(Number(result?.total) || 0)
      setSummary(normalizeSummary(result?.summary))
      setPage(1)
      setRepliesByRoot({})
      setReplyingTo(null)
      setEditingId(null)
    } catch (error) {
      if ((error as { name?: string }).name === 'AbortError') return
      setLoadError(true)
      setThreads([])
      setTotal(0)
      setSummary(EMPTY_SUMMARY)
    } finally {
      setLoading(false)
    }
  }, [baseUrl])

  useEffect(() => {
    const controller = new AbortController()
    void loadInitial(controller.signal)
    return () => controller.abort()
  }, [loadInitial])

  useEffect(() => {
    if (sectionExpanded) return
    const element = listRef.current
    if (!element) return
    const measure = () => {
      const hasLayoutMetrics = element.clientHeight > 0 || element.scrollHeight > 0
      setCanExpand(hasLayoutMetrics ? element.scrollHeight > element.clientHeight + 1 : threads.length > THREAD_PAGE_SIZE)
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [threads, repliesByRoot, loading, sectionExpanded])

  const loadMoreThreads = useCallback(async () => {
    if (loadingMore || threads.length >= total) return
    setLoadingMore(true)
    try {
      const nextPage = page + 1
      const result = await api.get<Partial<CommentPage>>(`${baseUrl}?page=${nextPage}&limit=${THREAD_PAGE_SIZE}`)
      const incoming = Array.isArray(result?.data) ? result.data : []
      setThreads(previous => dedupeById([...previous, ...incoming]))
      setTotal(Number(result?.total) || total)
      setSummary(normalizeSummary(result?.summary ?? summary))
      setPage(nextPage)
    } catch {
      toast(t('comments.loadError'), 'error')
    } finally {
      setLoadingMore(false)
    }
  }, [baseUrl, loadingMore, page, summary, t, threads.length, toast, total])

  const refreshSummary = useCallback(async () => {
    try {
      const result = await api.get<Partial<CommentPage>>(`${baseUrl}?page=1&limit=1`)
      if (result?.summary) setSummary(normalizeSummary(result.summary))
    } catch {
      // O resumo é reconciliado na próxima carga; não bloqueia a ação principal.
    }
  }, [baseUrl])

  const patchComment = useCallback((commentId: string, patch: Partial<CommentItem>) => {
    setThreads(previous => previous.map(thread => (
      thread.id === commentId ? { ...thread, ...patch, replyCount: thread.replyCount } : thread
    )))
    setRepliesByRoot(previous => {
      let changed = false
      const next: Record<string, ReplyState> = { ...previous }
      for (const rootId of Object.keys(next)) {
        const state = next[rootId]
        if (!state || !state.replies.some(reply => reply.id === commentId)) continue
        next[rootId] = {
          ...state,
          replies: state.replies.map(reply => (reply.id === commentId ? { ...reply, ...patch } : reply)),
        }
        changed = true
      }
      return changed ? next : previous
    })
  }, [])

  const loadReplies = useCallback(async (rootId: string, requestedPage = 1) => {
    const append = requestedPage > 1
    setRepliesByRoot(previous => ({
      ...previous,
      [rootId]: {
        ...(previous[rootId] ?? EMPTY_REPLIES),
        open: true,
        loading: !append,
        loadingMore: append,
        error: false,
      },
    }))
    try {
      const result = await api.get<{ data?: CommentItem[]; total?: number }>(
        `${baseUrl}/${rootId}/replies?page=${requestedPage}&limit=${REPLY_PAGE_SIZE}`,
      )
      const incoming = Array.isArray(result?.data) ? result.data : []
      setRepliesByRoot(previous => {
        const current = previous[rootId] ?? EMPTY_REPLIES
        const replies = append ? dedupeById([...current.replies, ...incoming]) : incoming
        return {
          ...previous,
          [rootId]: {
            ...current,
            open: true,
            loading: false,
            loadingMore: false,
            error: false,
            replies,
            total: Number(result?.total) || replies.length,
            page: requestedPage,
            loaded: true,
          },
        }
      })
    } catch {
      setRepliesByRoot(previous => ({
        ...previous,
        [rootId]: {
          ...(previous[rootId] ?? EMPTY_REPLIES),
          open: true,
          loading: false,
          loadingMore: false,
          error: !append,
        },
      }))
      if (append) toast(t('comments.loadError'), 'error')
    }
  }, [baseUrl, t, toast])

  function toggleReplies(rootId: string) {
    const current = repliesByRoot[rootId]
    if (current?.open) {
      setRepliesByRoot(previous => ({
        ...previous,
        [rootId]: { ...(previous[rootId] ?? EMPTY_REPLIES), open: false },
      }))
      return
    }
    setRepliesByRoot(previous => ({
      ...previous,
      [rootId]: { ...(previous[rootId] ?? EMPTY_REPLIES), open: true },
    }))
    if (!current?.loaded) void loadReplies(rootId, 1)
  }

  async function createRoot(body: string) {
    setSubmittingRoot(true)
    try {
      const created = await api.post<CommentItem>(baseUrl, { body })
      const thread: CommentThread = { ...created, replyCount: 0 }
      setThreads(previous => [thread, ...previous.filter(item => item.id !== created.id)])
      setTotal(previous => previous + 1)
      setSummary(previous => ({ ...previous, commentsCount: previous.commentsCount + 1 }))
    } catch (error) {
      toast(error instanceof Error ? error.message : t('comments.createError'), 'error')
      throw error
    } finally {
      setSubmittingRoot(false)
    }
  }

  async function createReply(rootId: string, parentId: string, body: string) {
    setSubmittingReply(true)
    try {
      const created = await api.post<CommentItem>(baseUrl, { body, parentId })
      setThreads(previous => previous.map(thread => (
        thread.id === rootId ? { ...thread, replyCount: thread.replyCount + 1 } : thread
      )))
      setSummary(previous => ({
        ...previous,
        commentsCount: previous.commentsCount + 1,
        repliesCount: previous.repliesCount + 1,
      }))
      setReplyingTo(null)
      const current = repliesByRoot[rootId]
      if (current?.loaded) {
        setRepliesByRoot(previous => {
          const state = previous[rootId] ?? EMPTY_REPLIES
          const replies = state.replies.some(reply => reply.id === created.id) ? state.replies : [...state.replies, created]
          return {
            ...previous,
            [rootId]: {
              ...state,
              open: true,
              error: false,
              replies,
              total: Math.max(state.total + 1, replies.length),
            },
          }
        })
      } else {
        await loadReplies(rootId, 1)
      }
    } catch (error) {
      toast(error instanceof Error ? error.message : t('comments.createError'), 'error')
      throw error
    } finally {
      setSubmittingReply(false)
    }
  }

  async function toggleLike(comment: CommentItem) {
    const nextLiked = !comment.likedByMe
    const previousCount = comment.likesCount
    const nextCount = Math.max(0, previousCount + (nextLiked ? 1 : -1))
    const delta = nextLiked ? 1 : -1
    patchComment(comment.id, { likesCount: nextCount, likedByMe: nextLiked })
    setSummary(previous => ({ ...previous, likesCount: Math.max(0, previous.likesCount + delta) }))
    try {
      const result = nextLiked
        ? await api.put<CommentLikeResult>(`${baseUrl}/${comment.id}/like`, {})
        : await api.delete<CommentLikeResult>(`${baseUrl}/${comment.id}/like`)
      patchComment(comment.id, { likesCount: result.likesCount, likedByMe: result.likedByMe })
      setSummary(previous => ({
        ...previous,
        likesCount: Math.max(0, previous.likesCount + (result.likesCount - nextCount)),
      }))
    } catch {
      patchComment(comment.id, { likesCount: previousCount, likedByMe: comment.likedByMe })
      setSummary(previous => ({ ...previous, likesCount: Math.max(0, previous.likesCount - delta) }))
      toast(t('comments.likeError'), 'error')
    }
  }

  async function updateCommentBody(commentId: string, body: string) {
    setSubmittingEdit(true)
    try {
      const updated = await api.patch<CommentItem>(`${baseUrl}/${commentId}`, { body })
      patchComment(commentId, { body: updated.body, editedAt: updated.editedAt, updatedAt: updated.updatedAt })
      setEditingId(null)
    } catch (error) {
      toast(error instanceof Error ? error.message : t('comments.editError'), 'error')
      throw error
    } finally {
      setSubmittingEdit(false)
    }
  }

  async function deleteComment(comment: CommentItem) {
    if (!window.confirm(t('comments.deleteConfirm'))) return
    try {
      await api.delete(`${baseUrl}/${comment.id}`)
      const isRoot = threads.some(thread => thread.id === comment.id)
      if (isRoot) {
        setThreads(previous => previous.filter(thread => thread.id !== comment.id))
        setTotal(previous => Math.max(0, previous - 1))
        setRepliesByRoot(previous => {
          const next = { ...previous }
          delete next[comment.id]
          return next
        })
      } else {
        let rootId: string | null = null
        for (const [candidateRootId, state] of Object.entries(repliesByRoot)) {
          if (state.replies.some(reply => reply.id === comment.id)) {
            rootId = candidateRootId
            break
          }
        }
        if (rootId) {
          const targetRootId = rootId
          setRepliesByRoot(previous => {
            const state = previous[targetRootId]
            if (!state) return previous
            return {
              ...previous,
              [targetRootId]: {
                ...state,
                replies: state.replies.filter(reply => reply.id !== comment.id),
                total: Math.max(0, state.total - 1),
              },
            }
          })
          setThreads(previous => previous.map(thread => (
            thread.id === targetRootId ? { ...thread, replyCount: Math.max(0, thread.replyCount - 1) } : thread
          )))
        }
      }
      await refreshSummary()
    } catch {
      toast(t('comments.deleteError'), 'error')
    }
  }

  const membersMemo = useMemo(() => members, [members])

  function commentMeta(comment: CommentItem) {
    const authorName = comment.author?.name ?? t('comments.unknownAuthor')
    return (
      <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs">
        <span className="font-semibold text-foreground">{authorName}</span>
        <span className="text-muted-foreground">·</span>
        <time dateTime={comment.createdAt} className="text-muted-foreground">{formatRelativeTime(comment.createdAt)}</time>
        {comment.editedAt && <span className="text-muted-foreground">· {t('comments.edited')}</span>}
      </div>
    )
  }

  function commentActions(comment: CommentItem, onReply: () => void) {
    const isAuthor = comment.authorId === currentUserId
    const canDelete = canWrite && (isAuthor || canAdmin)
    return (
      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        {canWrite ? (
          <button
            type="button"
            onClick={() => void toggleLike(comment)}
            aria-label={t('comments.likeComment')}
            aria-pressed={comment.likedByMe}
            className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 transition focus-visible:ring-2 focus-visible:ring-primary ${comment.likedByMe ? 'text-primary' : 'text-muted-foreground hover:text-foreground'}`}
          >
            <Heart className={`h-3.5 w-3.5 ${comment.likedByMe ? 'fill-current' : ''}`} aria-hidden="true" />
            <span>{comment.likesCount}</span>
          </button>
        ) : (
          <span
            aria-label={comment.likesCount === 1
              ? t('comments.summaryLikes_one', { value: comment.likesCount })
              : t('comments.summaryLikes_other', { value: comment.likesCount })}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 text-muted-foreground"
          >
            <Heart className={`h-3.5 w-3.5 ${comment.likedByMe ? 'fill-current text-primary' : ''}`} aria-hidden="true" />
            <span>{comment.likesCount}</span>
          </span>
        )}
        {canWrite && (
          <button
            type="button"
            onClick={onReply}
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Reply className="h-3.5 w-3.5" aria-hidden="true" />
            {t('comments.reply')}
          </button>
        )}
        {canWrite && isAuthor && (
          <button
            type="button"
            onClick={() => setEditingId(comment.id)}
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            {t('comments.edit')}
          </button>
        )}
        {canDelete && (
          <button
            type="button"
            onClick={() => void deleteComment(comment)}
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-muted-foreground hover:text-destructive focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            {t('comments.delete')}
          </button>
        )}
      </div>
    )
  }

  function renderComposer(
    onSubmit: (body: string) => Promise<void>,
    options: { initialBody?: string | null; placeholder?: string; submitLabel?: string; submitting: boolean; onCancel?: () => void; autoFocus?: boolean; key?: string } = { submitting: false },
  ) {
    return (
      <CommentComposer
        key={options.key}
        members={membersMemo}
        currentUserId={currentUserId}
        initialBody={options.initialBody}
        placeholder={options.placeholder}
        submitLabel={options.submitLabel}
        submitting={options.submitting}
        autoFocus={options.autoFocus}
        onCancel={options.onCancel}
        onSubmit={onSubmit}
      />
    )
  }

  function renderCommentContent(comment: CommentItem) {
    if (editingId === comment.id) {
      return (
        <div className="mt-2">
          {renderComposer(body => updateCommentBody(comment.id, body), {
            key: `edit-${comment.id}`,
            initialBody: comment.body,
            submitLabel: t('comments.save'),
            submitting: submittingEdit,
            onCancel: () => setEditingId(null),
            autoFocus: true,
          })}
        </div>
      )
    }
    return <CommentBody body={comment.body} members={membersMemo} className="mt-1" />
  }

  function renderReplyComposer(rootId: string, targetId: string, targetName: string) {
    return (
      <div className="mt-2">
        {renderComposer(body => createReply(rootId, targetId, body), {
          key: `reply-${targetId}`,
          placeholder: t('comments.replyPlaceholder', { name: targetName }),
          submitLabel: t('comments.send'),
          submitting: submittingReply,
          onCancel: () => setReplyingTo(null),
          autoFocus: true,
        })}
      </div>
    )
  }

  function renderThread(thread: CommentThread) {
    const rootAuthorName = thread.author?.name ?? t('comments.unknownAuthor')
    const replyState = repliesByRoot[thread.id]
    const rootReplyOpen = replyingTo?.rootId === thread.id && replyingTo.targetId === thread.id
    return (
      <article key={thread.id} data-testid={`comment-${thread.id}`} className="rounded-lg border border-border bg-background p-3">
        <div className="flex items-start gap-2.5">
          <CommentAvatar author={thread.author} size="md" />
          <div className="min-w-0 flex-1">
            {commentMeta(thread)}
            {renderCommentContent(thread)}
            {commentActions(thread, () => setReplyingTo({ rootId: thread.id, targetId: thread.id, targetName: rootAuthorName }))}
            {rootReplyOpen && renderReplyComposer(thread.id, thread.id, rootAuthorName)}
            {(thread.replyCount > 0 || replyState?.loaded) && (
              <div className="mt-2 border-l-2 border-border pl-3">
                {replyState?.open ? (
                  <button
                    type="button"
                    onClick={() => toggleReplies(thread.id)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('comments.hideReplies')}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => toggleReplies(thread.id)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    {thread.replyCount === 1
                      ? t('comments.showReplies_one', { value: thread.replyCount })
                      : t('comments.showReplies_other', { value: thread.replyCount })}
                  </button>
                )}
                {replyState?.open && (
                  <div className="mt-2 space-y-2">
                    {replyState.loading && <p className="text-xs text-muted-foreground">{t('comments.loadingReplies')}</p>}
                    {replyState.error && (
                      <div className="flex items-center gap-2 text-xs text-destructive">
                        <span>{t('comments.repliesLoadError')}</span>
                        <button
                          type="button"
                          onClick={() => void loadReplies(thread.id, 1)}
                          className="inline-flex items-center gap-1 text-primary hover:underline focus-visible:ring-2 focus-visible:ring-primary"
                        >
                          <RotateCcw className="h-3 w-3" aria-hidden="true" />
                          {t('comments.retry')}
                        </button>
                      </div>
                    )}
                    {replyState.replies.map(reply => {
                      const replyAuthorName = reply.author?.name ?? t('comments.unknownAuthor')
                      return (
                        <div key={reply.id} data-testid={`comment-${reply.id}`} className="rounded-md bg-muted/30 p-2.5">
                          <div className="flex items-start gap-2">
                            <CommentAvatar author={reply.author} />
                            <div className="min-w-0 flex-1">
                              {commentMeta(reply)}
                              {renderCommentContent(reply)}
                              {commentActions(reply, () => setReplyingTo({ rootId: thread.id, targetId: reply.id, targetName: replyAuthorName }))}
                              {replyingTo?.rootId === thread.id && replyingTo.targetId === reply.id && renderReplyComposer(thread.id, reply.id, replyAuthorName)}
                            </div>
                          </div>
                        </div>
                      )
                    })}
                    {replyState.replies.length < replyState.total && (
                      <button
                        type="button"
                        disabled={replyState.loadingMore}
                        onClick={() => void loadReplies(thread.id, replyState.page + 1)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50"
                      >
                        {replyState.loadingMore && <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />}
                        {t('comments.loadMoreReplies')}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </article>
    )
  }

  return (
    <section aria-label={t('comments.title')} className="space-y-2">
      {!loading && !loadError && (
        <div data-testid="comments-summary" className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
          <span className="font-medium text-foreground">{t('comments.title')}</span>
          <span aria-hidden="true">·</span>
          <span>{summary.commentsCount === 1
            ? t('comments.summaryComments_one', { value: summary.commentsCount })
            : t('comments.summaryComments_other', { value: summary.commentsCount })}</span>
          {summary.repliesCount > 0 && <><span aria-hidden="true">·</span><span>{summary.repliesCount === 1
            ? t('comments.summaryReplies_one', { value: summary.repliesCount })
            : t('comments.summaryReplies_other', { value: summary.repliesCount })}</span></>}
          <span aria-hidden="true">·</span>
          <span>{summary.likesCount === 1
            ? t('comments.summaryLikes_one', { value: summary.likesCount })
            : t('comments.summaryLikes_other', { value: summary.likesCount })}</span>
        </div>
      )}
      <div className="space-y-3 rounded-lg border border-border bg-card p-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-foreground">{t('comments.title')}</h3>
          {archived && <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">{t('comments.archivedReadOnly')}</span>}
        </div>
        {loading && <p className="text-sm text-muted-foreground">{t('comments.loading')}</p>}
        {!loading && loadError && (
          <div className="flex items-center gap-2 text-sm text-destructive">
            <span>{t('comments.loadError')}</span>
            <button
              type="button"
              onClick={() => void loadInitial()}
              className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline focus-visible:ring-2 focus-visible:ring-primary"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              {t('comments.retry')}
            </button>
          </div>
        )}
        {!loading && !loadError && (
          <>
            {canWrite && renderComposer(createRoot, {
              key: `root-${itemId}`, submitting: submittingRoot, autoFocus: false,
            })}
            {threads.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border p-4 text-center text-sm text-muted-foreground">{t('comments.empty')}</p>
            ) : (
              <>
                <div ref={listRef} data-testid="comments-compact-area" className={`relative space-y-2 ${sectionExpanded ? '' : 'max-h-[320px] overflow-hidden'}`}>
                  {threads.map(renderThread)}
                  {!sectionExpanded && canExpand && (
                    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-card to-transparent" />
                  )}
                </div>
                {canExpand && (
                  <button
                    type="button"
                    onClick={() => setSectionExpanded(previous => !previous)}
                    aria-label={sectionExpanded ? t('comments.collapseSectionAria') : t('comments.expandSectionAria')}
                    className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    {sectionExpanded ? <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" /> : <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />}
                    {sectionExpanded ? t('comments.showLess') : t('comments.showMore')}
                  </button>
                )}
                {threads.length < total && (
                  <button
                    type="button"
                    onClick={() => void loadMoreThreads()}
                    disabled={loadingMore}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50"
                  >
                    {loadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                    {t('comments.loadMoreThreads')}
                  </button>
                )}
              </>
            )}
          </>
        )}
      </div>
    </section>
  )
}
