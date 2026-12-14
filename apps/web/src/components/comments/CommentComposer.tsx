import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AtSign, Loader2, Send, X } from 'lucide-react'
import { COMMENT_BODY_MAX_LENGTH, formatCommentMentionToken } from '@azy-board/domain'
import {
  draftFromCommentBody,
  filterMentionMembers,
  serializeCommentDraft,
  type CommentMemberOption,
  type DraftMention,
} from '../../lib/commentDraft'

interface Props {
  members: readonly CommentMemberOption[]
  currentUserId?: string | null
  initialBody?: string | null
  placeholder?: string
  submitLabel?: string
  submitting?: boolean
  autoFocus?: boolean
  onSubmit: (body: string) => Promise<void> | void
  onCancel?: () => void
}

interface PickerState {
  open: boolean
  query: string
  start: number
  highlight: number
}

const CLOSED_PICKER: PickerState = { open: false, query: '', start: 0, highlight: 0 }

export function CommentComposer({
  members,
  currentUserId,
  initialBody,
  placeholder,
  submitLabel,
  submitting = false,
  autoFocus = false,
  onSubmit,
  onCancel,
}: Props) {
  const { t } = useTranslation('board')
  const initial = useMemo(() => draftFromCommentBody(initialBody), [initialBody])
  const [text, setText] = useState(initial.text)
  const [mentions, setMentions] = useState<DraftMention[]>(initial.mentions)
  const [picker, setPicker] = useState<PickerState>(CLOSED_PICKER)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const visibleLength = Array.from(text).length
  const canSubmit = text.trim().length > 0 && visibleLength <= COMMENT_BODY_MAX_LENGTH && !submitting
  const options = useMemo(
    () => filterMentionMembers(members, picker.query, currentUserId),
    [members, picker.query, currentUserId],
  )

  useEffect(() => {
    if (!picker.open) return
    setPicker(previous => ({
      ...previous,
      highlight: Math.max(0, Math.min(previous.highlight, Math.max(0, options.length - 1))),
    }))
  }, [options.length, picker.open])

  function handleChange(nextText: string, caret: number) {
    setText(nextText)
    setMentions(previous => previous.filter(mention => nextText.includes(`@${mention.name}`)))
    const before = nextText.slice(0, caret)
    const match = /@([\p{L}\p{N}._-]*)$/u.exec(before)
    if (match) {
      setPicker({
        open: true,
        query: match[1] ?? '',
        start: caret - match[0].length,
        highlight: 0,
      })
    } else {
      setPicker(CLOSED_PICKER)
    }
  }

  function selectMember(member: CommentMemberOption) {
    const textarea = textareaRef.current
    const caret = textarea?.selectionStart ?? text.length
    const start = picker.open ? Math.min(picker.start, caret) : caret
    const nextText = `${text.slice(0, start)}@${member.name} ${text.slice(caret)}`
    setText(nextText)
    setMentions(previous => previous.some(mention => mention.userId === member.userId)
      ? previous
      : [...previous, { userId: member.userId, name: member.name }])
    setPicker(CLOSED_PICKER)
    const nextCaret = start + member.name.length + 2
    setTimeout(() => {
      textarea?.focus()
      textarea?.setSelectionRange(nextCaret, nextCaret)
    }, 0)
  }

  function openMentionPicker() {
    if (submitting) return
    const caret = textareaRef.current?.selectionStart ?? text.length
    setPicker({ open: true, query: '', start: caret, highlight: 0 })
    textareaRef.current?.focus()
  }

  function removeMention(mention: DraftMention) {
    setMentions(previous => previous.filter(item => item.userId !== mention.userId))
    const index = text.indexOf(`@${mention.name}`)
    if (index >= 0) setText(previous => `${previous.slice(0, index)}${previous.slice(index + mention.name.length + 1)}`)
  }

  async function submit() {
    if (!canSubmit) return
    const body = serializeCommentDraft(text, mentions)
    try {
      await onSubmit(body)
      setText('')
      setMentions([])
      setPicker(CLOSED_PICKER)
    } catch {
      // O erro é reportado pelo pai; o texto digitado permanece para nova tentativa.
    }
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (picker.open) {
      if (event.key === 'ArrowDown') {
        event.preventDefault()
        setPicker(previous => ({ ...previous, highlight: Math.min(options.length - 1, previous.highlight + 1) }))
        return
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault()
        setPicker(previous => ({ ...previous, highlight: Math.max(0, previous.highlight - 1) }))
        return
      }
      if (event.key === 'Enter') {
        event.preventDefault()
        const option = options[Math.min(picker.highlight, Math.max(0, options.length - 1))]
        if (option) selectMember(option)
        return
      }
      if (event.key === 'Escape') {
        event.preventDefault()
        setPicker(CLOSED_PICKER)
        return
      }
    }
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault()
      void submit()
    }
  }

  return (
    <div className="space-y-2">
      {mentions.length > 0 && (
        <div className="flex flex-wrap gap-1.5" aria-label={t('comments.selectedMentions')}>
          {mentions.map(mention => (
            <span key={mention.userId} className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
              @{mention.name}
              <button
                type="button"
                onClick={() => removeMention(mention)}
                aria-label={t('comments.removeMention', { name: mention.name })}
                className="rounded-full p-0.5 hover:bg-primary/20 focus-visible:ring-2 focus-visible:ring-primary"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="relative">
        <textarea
          ref={textareaRef}
          value={text}
          autoFocus={autoFocus}
          aria-label={t('comments.composerLabel')}
          placeholder={placeholder ?? t('comments.composerPlaceholder')}
          onChange={event => handleChange(event.target.value, event.target.selectionStart ?? event.target.value.length)}
          onKeyDown={handleKeyDown}
          rows={2}
          disabled={submitting}
          className="w-full resize-y rounded-lg border border-border bg-background px-3 py-2 pr-10 text-sm text-foreground outline-none focus:border-primary focus-visible:ring-2 focus-visible:ring-primary/30"
        />
        <button
          type="button"
          onClick={openMentionPicker}
          disabled={submitting}
          aria-label={t('comments.mentionButton')}
          className="absolute right-2 top-2 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50"
        >
          <AtSign className="h-4 w-4" aria-hidden="true" />
        </button>
        {picker.open && (
          <div className="absolute left-0 right-0 top-full z-20 mt-1 max-h-48 overflow-y-auto rounded-lg border border-border bg-popover p-1 shadow-lg">
            {options.length === 0 ? (
              <p role="status" className="px-2 py-1.5 text-xs text-muted-foreground">{t('comments.noMentionMembers')}</p>
            ) : (
              <ul role="listbox" aria-label={t('comments.mentionPicker')} className="space-y-0.5">
                {options.map((member, index) => (
                  <li key={member.userId}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={index === picker.highlight}
                      onMouseDown={event => event.preventDefault()}
                      onClick={() => selectMember(member)}
                      className={`flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left text-xs ${index === picker.highlight ? 'bg-primary/10 text-primary' : 'text-foreground hover:bg-muted'}`}
                    >
                      <span className="truncate font-medium">{member.name}</span>
                      <span className="truncate text-[10px] text-muted-foreground">{member.email}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className={`text-[10px] ${visibleLength > COMMENT_BODY_MAX_LENGTH ? 'text-destructive' : 'text-muted-foreground'}`}>
          {t('comments.characterCount', { count: visibleLength, max: COMMENT_BODY_MAX_LENGTH })}
        </span>
        <div className="flex items-center gap-2">
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              disabled={submitting}
              className="inline-flex items-center gap-1 rounded-md border border-border px-3 py-1.5 text-xs text-foreground hover:bg-muted focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50"
            >
              {t('comments.cancel')}
            </button>
          )}
          <button
            type="button"
            onClick={() => void submit()}
            disabled={!canSubmit}
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50"
          >
            {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Send className="h-3.5 w-3.5" aria-hidden="true" />}
            {submitLabel ?? t('comments.send')}
          </button>
        </div>
      </div>
    </div>
  )
}

// Reexport para testes de utilidades do compositor que validam o token canônico.
export { formatCommentMentionToken }
