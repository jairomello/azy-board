import { useEffect, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { AlertCircle, CheckCircle2, Loader2, LockKeyhole } from 'lucide-react'
import { api, ApiError } from '../lib/api'
import { BrandLogo, BrandMark } from '../components/BrandLogo'

const BASE_PATH = ((window as Window & { __BASE_PATH__?: string }).__BASE_PATH__ ?? '').replace(/\/+$/, '')

interface InvitationView {
  name: string
  email: string
  expiresAt: string
  provider: 'LOCAL' | 'MICROSOFT' | 'GOOGLE'
}

type PageState =
  | { kind: 'loading' }
  | { kind: 'invalid' }
  | { kind: 'ready'; invitation: InvitationView }

function formatExpiry(value: string, language: string): string {
  const locale = language === 'en' ? 'en-US' : language === 'es' ? 'es-ES' : 'pt-BR'
  try {
    return new Date(value).toLocaleDateString(locale, { day: '2-digit', month: 'long', year: 'numeric' })
  } catch {
    return value
  }
}

export default function AcceptInvitePage() {
  const { t, i18n } = useTranslation()
  const [params] = useSearchParams()
  const token = params.get('token') ?? ''
  const [state, setState] = useState<PageState>({ kind: 'loading' })
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [issues, setIssues] = useState<string[]>([])
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [done, setDone] = useState(false)

  useEffect(() => {
    let active = true
    if (!token) {
      setState({ kind: 'invalid' })
      return
    }
    api.get<InvitationView>(`/invitations/${encodeURIComponent(token)}`)
      .then(invitation => { if (active) setState({ kind: 'ready', invitation }) })
      .catch(() => { if (active) setState({ kind: 'invalid' }) })
    return () => { active = false }
  }, [token])

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError('')
    setIssues([])
    setSubmitting(true)
    try {
      await api.post(`/invitations/${encodeURIComponent(token)}/accept`, { password, confirmPassword })
      setDone(true)
      // Recarrega a aplicação para o AuthProvider restaurar a sessão recém-criada.
      window.setTimeout(() => window.location.assign(`${BASE_PATH}/projects`), 800)
    } catch (caught) {
      if (caught instanceof ApiError && caught.code === 'INVITATION_PASSWORD_INVALID') {
        const details = caught.details as { issues?: unknown } | null
        setIssues(Array.isArray(details?.issues) ? details.issues.filter((item): item is string => typeof item === 'string') : [])
        setError(t('acceptInvite.passwordInvalid'))
      } else if (caught instanceof ApiError && caught.code === 'RATE_LIMITED') {
        setError(t('acceptInvite.rateLimited'))
      } else {
        setError(t('acceptInvite.acceptFailed'))
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen bg-canvas p-4 flex items-center justify-center">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 sm:p-8 shadow-lg space-y-6">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-white border border-border p-1.5 shadow-sm flex items-center justify-center">
            <BrandMark className="w-full h-full" />
          </div>
          <BrandLogo wordmarkClassName="text-lg" />
        </div>

        {state.kind === 'loading' && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
            <Loader2 className="w-4 h-4 animate-spin" /> {t('acceptInvite.loading')}
          </div>
        )}

        {state.kind === 'invalid' && (
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-destructive">
              <AlertCircle className="w-5 h-5" />
              <h1 className="text-lg font-bold">{t('acceptInvite.invalidTitle')}</h1>
            </div>
            <p className="text-sm text-muted-foreground">{t('acceptInvite.invalidBody')}</p>
            <a href={`${BASE_PATH}/login`} className="inline-flex h-10 items-center rounded-lg border border-input px-4 text-sm font-semibold hover:bg-accent">
              {t('acceptInvite.goToLogin')}
            </a>
          </div>
        )}

        {state.kind === 'ready' && done && (
          <div className="space-y-3" role="status">
            <div className="flex items-center gap-2 text-emerald-700">
              <CheckCircle2 className="w-5 h-5" />
              <h1 className="text-lg font-bold">{t('acceptInvite.successTitle')}</h1>
            </div>
            <p className="text-sm text-muted-foreground">{t('acceptInvite.successBody')}</p>
          </div>
        )}

        {state.kind === 'ready' && !done && (
          <>
            <div className="space-y-1">
              <h1 className="text-xl font-bold text-foreground">{t('acceptInvite.title', { name: state.invitation.name })}</h1>
              <p className="text-sm text-muted-foreground">
                {t('acceptInvite.subtitle', { email: state.invitation.email, date: formatExpiry(state.invitation.expiresAt, i18n.language) })}
              </p>
            </div>

            {state.invitation.provider !== 'LOCAL' ? (
              <div className="space-y-4">
                <p className="text-sm text-muted-foreground">{t('acceptInvite.oauthBody', { provider: state.invitation.provider === 'MICROSOFT' ? 'Microsoft' : 'Google' })}</p>
                <a href={`${BASE_PATH}/login`} className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90">
                  <LockKeyhole className="w-4 h-4" /> {t('acceptInvite.oauthAction')}
                </a>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                {error && (
                  <div role="alert" className="rounded-lg border border-destructive/20 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                    <p>{error}</p>
                    {issues.length > 0 && <ul className="mt-2 list-disc pl-5 space-y-0.5">{issues.map(issue => <li key={issue}>{issue}</li>)}</ul>}
                  </div>
                )}
                <div className="space-y-2">
                  <label htmlFor="invite-password" className="text-sm font-medium text-foreground">{t('acceptInvite.password')}</label>
                  <input
                    id="invite-password" type="password" required autoComplete="new-password" value={password}
                    onChange={event => setPassword(event.target.value)}
                    className="h-11 w-full rounded-lg border border-input bg-background px-4 text-sm focus:border-primary"
                  />
                </div>
                <div className="space-y-2">
                  <label htmlFor="invite-confirm" className="text-sm font-medium text-foreground">{t('acceptInvite.confirmPassword')}</label>
                  <input
                    id="invite-confirm" type="password" required autoComplete="new-password" value={confirmPassword}
                    onChange={event => setConfirmPassword(event.target.value)}
                    className="h-11 w-full rounded-lg border border-input bg-background px-4 text-sm focus:border-primary"
                  />
                </div>
                <p className="text-xs text-muted-foreground">{t('acceptInvite.passwordHint')}</p>
                <button type="submit" disabled={submitting} className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60">
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  {t('acceptInvite.submit')}
                </button>
              </form>
            )}
          </>
        )}
      </div>
    </div>
  )
}
