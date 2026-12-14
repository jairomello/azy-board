import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { parseCommentBody } from '@azy-board/domain'
import type { CommentMemberOption } from '../../lib/commentDraft'

interface Props {
  body: string
  members?: readonly CommentMemberOption[]
  className?: string
}

const FALLBACK_VISIBLE_LIMIT = 240
const FALLBACK_LINE_LIMIT = 4

export function CommentBody({ body, members = [], className = '' }: Props) {
  const { t } = useTranslation('board')
  const parsed = useMemo(() => parseCommentBody(body), [body])
  const contentRef = useRef<HTMLDivElement>(null)
  const [expanded, setExpanded] = useState(false)
  const [overflowing, setOverflowing] = useState(false)

  const fallbackOverflow = parsed.visibleLength > FALLBACK_VISIBLE_LIMIT || parsed.visibleText.split('\n').length > FALLBACK_LINE_LIMIT

  useEffect(() => {
    setExpanded(false)
  }, [body])

  useEffect(() => {
    if (expanded) return
    const element = contentRef.current
    if (!element) return
    const measure = () => {
      if (element.clientHeight > 0 || element.scrollHeight > 0) {
        setOverflowing(element.scrollHeight > element.clientHeight + 1)
      } else {
        setOverflowing(fallbackOverflow)
      }
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [body, expanded, fallbackOverflow])

  const membersById = useMemo(() => new Map(members.map(member => [member.userId, member])), [members])

  return (
    <div className={className}>
      <div
        ref={contentRef}
        data-testid="comment-body"
        className={`whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground ${expanded ? '' : 'line-clamp-4 overflow-hidden'}`}
      >
        {parsed.segments.map((segment, index) => {
          if (segment.type === 'text') return <span key={`text-${index}`}>{segment.text}</span>
          const displayName = membersById.get(segment.userId)?.name ?? segment.name
          return (
            <span
              key={`mention-${segment.userId}-${index}`}
              data-mention-user={segment.userId}
              title={displayName}
              className="rounded bg-primary/10 px-1 font-medium text-primary"
            >
              @{displayName}
            </span>
          )
        })}
      </div>
      {overflowing && (
        <button
          type="button"
          onClick={() => setExpanded(previous => !previous)}
          aria-label={expanded ? t('comments.collapseComment') : t('comments.expandComment')}
          className="mt-1 text-xs font-medium text-primary hover:underline focus-visible:ring-2 focus-visible:ring-primary"
        >
          {expanded ? t('comments.showLess') : t('comments.showMore')}
        </button>
      )}
    </div>
  )
}
