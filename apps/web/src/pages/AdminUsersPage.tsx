import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Camera, Loader2, Trash2, X } from 'lucide-react'
import { AppShell } from '../components/AppShell'
import { AvatarCropDialog } from '../components/AvatarCropDialog'
import { UserAvatar } from '../components/UserAvatar'
import { api, isAbortError } from '../lib/api'
import { formatDateTime } from '../lib/formatters'
import { isAcceptedAvatarFile, readFileAsDataUrl } from '../lib/avatarImage'
import { queryKeys } from '../lib/queryKeys'
import { useAuth } from '../contexts/AuthContext'
import type { GlobalGroup } from '@azy-board/domain'

interface ManagedInvitation { status: string; expiresAt: string; createdAt: string }
interface ManagedUser { id: string; name: string; email: string; globalGroup: GlobalGroup; avatarUrl: string | null; isActive: boolean; lastLoginAt: string | null; invitation?: ManagedInvitation | null }
interface ManagedUsersPage { data: ManagedUser[]; page: number; limit: number; total: number; hasMore: boolean }
const groups: GlobalGroup[] = ['TEAM_MEMBER', 'MANAGER', 'ADMIN', 'ROOT']
const PAGE_SIZES = [25, 50, 100]
const SEARCH_DEBOUNCE_MS = 250
// Mesmos formatos aceitos pelo editor de foto do próprio perfil.
const ACCEPTED_TYPES = 'image/png,image/jpeg,image/webp,image/gif,image/avif,image/bmp'

export default function AdminUsersPage() {
  const { t } = useTranslation()
  const { user, updateAvatar, removeAvatar, features } = useAuth()
  const queryClient = useQueryClient()
  const key = queryKeys.adminUsers(user?.id)
  // Filtros e paginação no servidor: a lista pode crescer muito e não deve vir inteira.
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [groupFilter, setGroupFilter] = useState<'' | GlobalGroup>('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(PAGE_SIZES[0]!)
  const params = new URLSearchParams({ page: String(page), limit: String(pageSize) })
  if (debouncedSearch) params.set('q', debouncedSearch)
  if (groupFilter) params.set('globalGroup', groupFilter)
  // Consulta de usuários via camada de cache única (chave por identidade + filtros, com AbortSignal).
  const usersQuery = useQuery({
    queryKey: [...key, debouncedSearch, groupFilter, page, pageSize],
    queryFn: ({ signal }) => api.get<ManagedUsersPage>(`/users?${params.toString()}`, { signal }),
  })
  const users = usersQuery.data?.data ?? []
  const total = usersQuery.data?.total ?? 0
  const hasMore = usersQuery.data?.hasMore ?? false
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1
  const to = total === 0 ? 0 : from + users.length - 1
  const [form, setForm] = useState({ name: '', email: '', password: '', sendInvite: false, globalGroup: 'TEAM_MEMBER' as GlobalGroup })
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  // Reset de senha (somente ROOT): confirmação → senha temporária exibida uma vez.
  const [resetTarget, setResetTarget] = useState<ManagedUser | null>(null)
  const [resetResult, setResetResult] = useState<{ user: ManagedUser; password: string } | null>(null)
  const [resetBusy, setResetBusy] = useState(false)
  const [statusSavingId, setStatusSavingId] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  // Gestão da foto: diálogo aberto pela miniatura, recorte reutilizado e confirmação de remoção.
  const [photoTarget, setPhotoTarget] = useState<ManagedUser | null>(null)
  const [photoSrc, setPhotoSrc] = useState<string | null>(null)
  const [photoSaving, setPhotoSaving] = useState(false)
  const [photoRemoving, setPhotoRemoving] = useState(false)
  const [confirmingRemove, setConfirmingRemove] = useState(false)
  const [photoError, setPhotoError] = useState('')
  const photoInputRef = useRef<HTMLInputElement>(null)
  const photoTriggerRef = useRef<HTMLButtonElement | null>(null)
  const canUseRoot = user?.globalGroup === 'ROOT'
  const invitesEnabled = features?.notifications === true
  const canResetPassword = user?.globalGroup === 'ROOT'
  // Mutações no padrão reconciliado: o cache só muda após o sucesso (invalidação + refetch).
  async function invalidate() { await queryClient.invalidateQueries({ queryKey: key }) }
  // Só um termo novo volta para a primeira página. Sem essa guarda, o debounce rodava
  // também na montagem e desfazia um "Próximo" clicado antes de ele vencer.
  useEffect(() => {
    const term = search.trim()
    if (term === debouncedSearch) return
    const timer = setTimeout(() => {
      setDebouncedSearch(term)
      setPage(1)
    }, SEARCH_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [search, debouncedSearch])
  async function create(e: React.FormEvent) {
    e.preventDefault(); setError(''); setMessage('')
    const invite = form.sendInvite && invitesEnabled
    const email = form.email
     try {
      await api.post('/users', invite
        ? { name: form.name, email: form.email, globalGroup: form.globalGroup, sendInvite: true }
        : { name: form.name, email: form.email, password: form.password, globalGroup: form.globalGroup })
      setForm({ name: '', email: '', password: '', sendInvite: false, globalGroup: 'TEAM_MEMBER' })
      await invalidate()
      setMessage(invite ? t('adminUsers.inviteCreated', { email }) : t('adminUsers.userCreated'))
     }
     catch (e) { if (!isAbortError(e)) setError(e instanceof Error ? e.message : t('adminUsers.createFailed')) }
  }
  async function resendInvite(item: ManagedUser) {
    setError(''); setMessage('')
    try { await api.post(`/users/${item.id}/invitation/resend`, {}); await invalidate(); setMessage(t('adminUsers.inviteResent', { name: item.name })) }
    catch (e) { if (!isAbortError(e)) setError(e instanceof Error ? e.message : t('adminUsers.inviteActionFailed')) }
  }
  async function revokeInvite(item: ManagedUser) {
    setError(''); setMessage('')
    try { await api.delete(`/users/${item.id}/invitation`); await invalidate(); setMessage(t('adminUsers.inviteRevoked', { name: item.name })) }
    catch (e) { if (!isAbortError(e)) setError(e instanceof Error ? e.message : t('adminUsers.inviteActionFailed')) }
  }
  async function changeGroup(id: string, globalGroup: GlobalGroup) {
    setError(''); setMessage('')
     try { await api.patch(`/users/${id}/group`, { globalGroup }); await invalidate(); setMessage(t('adminUsers.groupUpdated')) }
     catch (e) { if (!isAbortError(e)) setError(e instanceof Error ? e.message : t('adminUsers.groupUpdateFailed')) }
  }
  async function changeStatus(item: ManagedUser, active: boolean) {
    setError(''); setMessage(''); setStatusSavingId(item.id)
    try {
      await api.patch(`/users/${item.id}/status`, { active })
      await invalidate()
      setMessage(active ? t('adminUsers.userActivated', { name: item.name }) : t('adminUsers.userDeactivated', { name: item.name }))
    } catch (e) {
      if (!isAbortError(e)) setError(e instanceof Error ? e.message : t('adminUsers.statusUpdateFailed'))
    } finally {
      setStatusSavingId(null)
    }
  }
  async function confirmReset() {
    if (!resetTarget) return
    const target = resetTarget
    setError(''); setMessage(''); setResetBusy(true)
    try {
      const result = await api.post<{ temporaryPassword: string }>(`/users/${target.id}/reset-password`, {})
      setResetResult({ user: target, password: result.temporaryPassword })
      setResetTarget(null)
      setCopied(false)
      setMessage(t('adminUsers.passwordReset'))
    } catch (e) {
      if (!isAbortError(e)) setError(e instanceof Error ? e.message : t('adminUsers.passwordResetFailed'))
      setResetTarget(null)
    } finally {
      setResetBusy(false)
    }
  }
  async function copyPassword() {
    if (!resetResult) return
    try {
      await navigator.clipboard.writeText(resetResult.password)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }
  // Foto de perfil: o Administrador pode incluir, substituir e remover a foto de qualquer
  // usuário do tenant; na própria linha, delega ao fluxo de autoatendimento do AuthContext.
  function openPhotoDialog(item: ManagedUser, trigger: HTMLButtonElement) {
    photoTriggerRef.current = trigger
    setPhotoTarget(item)
    setPhotoError('')
    setConfirmingRemove(false)
  }
  function closePhotoDialog() {
    setPhotoTarget(null)
    setPhotoSrc(null)
    setConfirmingRemove(false)
    setPhotoError('')
    // Devolve o foco ao botão da miniatura que abriu o diálogo.
    photoTriggerRef.current?.focus()
  }
  async function handlePhotoFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    // Permite escolher o mesmo arquivo novamente depois.
    event.target.value = ''
    if (!file) return
    if (!isAcceptedAvatarFile(file)) {
      setPhotoError(t('adminUsers.photoInvalidType'))
      return
    }
    try {
      setPhotoError('')
      setPhotoSrc(await readFileAsDataUrl(file))
    } catch {
      setPhotoError(t('adminUsers.photoUpdateFailed'))
    }
  }
  async function savePhoto(blob: Blob) {
    if (!photoTarget) return
    const target = photoTarget
    setPhotoSaving(true)
    setPhotoError('')
    try {
      if (target.id === user?.id) {
        await updateAvatar(blob)
      } else {
        const form = new FormData()
        form.append('file', blob, 'avatar.webp')
        await api.upload(`/users/${target.id}/avatar`, form)
      }
      setPhotoSrc(null)
      await invalidate()
      setMessage(t('adminUsers.photoUpdated', { name: target.name }))
      closePhotoDialog()
    } catch (e) {
      if (!isAbortError(e)) setPhotoError(e instanceof Error ? e.message : t('adminUsers.photoUpdateFailed'))
    } finally {
      setPhotoSaving(false)
    }
  }
  async function removePhoto() {
    if (!photoTarget) return
    const target = photoTarget
    setPhotoRemoving(true)
    setPhotoError('')
    try {
      if (target.id === user?.id) {
        await removeAvatar()
      } else {
        await api.delete(`/users/${target.id}/avatar`)
      }
      await invalidate()
      setMessage(t('adminUsers.photoRemoved', { name: target.name }))
      closePhotoDialog()
    } catch (e) {
      if (!isAbortError(e)) setPhotoError(e instanceof Error ? e.message : t('adminUsers.photoRemoveFailed'))
    } finally {
      setPhotoRemoving(false)
    }
  }
  useEffect(() => {
    if (!photoTarget) return
    function handleKey(event: KeyboardEvent) {
      // Com o recorte aberto, o Escape pertence ao editor de foto.
      if (event.key === 'Escape' && !photoSrc) closePhotoDialog()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [photoTarget, photoSrc])
  const loadError = usersQuery.error && !isAbortError(usersQuery.error) ? (usersQuery.error instanceof Error ? usersQuery.error.message : t('adminUsers.accessDenied')) : ''
  const groupLabels: Record<GlobalGroup, string> = { TEAM_MEMBER: t('adminUsers.groups.teamMember'), MANAGER: t('adminUsers.groups.manager'), ADMIN: t('adminUsers.groups.admin'), ROOT: t('adminUsers.groups.root') }
  return <AppShell sectionLabel={t('admin')} contextLabel={t('adminUsers.context')} contentClassName="overflow-y-auto"><div className="mx-auto w-full max-w-7xl space-y-4 py-6 sm:py-7">
     <div><p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">{t('adminUsers.heading')}</p><h2 className="text-2xl font-bold text-foreground mt-1">{t('users')}</h2><p className="text-sm text-muted-foreground mt-1">{t('adminUsers.description')}</p></div>
     {message && <p role="status" className="rounded-lg bg-emerald-50 text-emerald-700 p-3 text-sm">{message}</p>}{(error || loadError) && <p role="alert" className="rounded-lg bg-red-50 text-red-700 p-3 text-sm">{error || loadError}</p>}
     <form onSubmit={create} autoComplete="off" className="grid grid-cols-1 gap-2.5 rounded-xl border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)_minmax(0,1fr)_minmax(0,1.35fr)]"><input required name="new-user-name" autoComplete="off" aria-label={t('adminUsers.name')} placeholder={t('adminUsers.name')} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} className="min-w-0 rounded-lg border border-input bg-background px-3 py-2 text-sm" /><input required type="email" name="new-user-email" autoComplete="off" aria-label={t('adminUsers.email')} placeholder={t('adminUsers.email')} value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} className="min-w-0 rounded-lg border border-input bg-background px-3 py-2 text-sm" />{!form.sendInvite && <input required type="password" name="new-user-password" autoComplete="new-password" aria-label={t('adminUsers.password')} placeholder={t('adminUsers.password')} value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} className="min-w-0 rounded-lg border border-input bg-background px-3 py-2 text-sm" />}<div className="flex min-w-0 gap-2"><select aria-label={t('adminUsers.group')} value={form.globalGroup} onChange={e => setForm({ ...form, globalGroup: e.target.value as GlobalGroup })} className="min-w-0 flex-1 rounded-lg border border-input bg-background px-2 py-2 text-sm">{groups.filter(g => canUseRoot || g !== 'ROOT').map(g => <option key={g} value={g}>{groupLabels[g]}</option>)}</select><button className="whitespace-nowrap rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground">{t('adminUsers.register')}</button></div>{invitesEnabled && <label className="flex items-start gap-2 text-sm text-muted-foreground sm:col-span-2 lg:col-span-4"><input type="checkbox" checked={form.sendInvite} onChange={e => setForm({ ...form, sendInvite: e.target.checked, password: e.target.checked ? '' : form.password })} className="mt-0.5 h-4 w-4 rounded border-input accent-primary" /><span><span className="font-medium text-foreground">{t('adminUsers.inviteToggle')}</span><span className="block text-xs">{t('adminUsers.inviteHint')}</span></span></label>}</form>
     <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-border bg-card p-3.5 sm:grid-cols-[minmax(0,1fr)_13rem_11rem]">
       <input type="search" aria-label={t('adminUsers.searchUsers')} placeholder={t('adminUsers.searchUsers')} value={search} onChange={e => setSearch(e.target.value)} className="rounded-lg border border-input bg-background px-3 py-2 text-sm" />
       <select aria-label={t('adminUsers.filterGroup')} value={groupFilter} onChange={e => { setGroupFilter(e.target.value as '' | GlobalGroup); setPage(1) }} className="rounded-lg border border-input bg-background px-3 py-2 text-sm">
         <option value="">{t('adminUsers.allGroups')}</option>
         {groups.map(g => <option key={g} value={g}>{groupLabels[g]}</option>)}
       </select>
       <select aria-label={t('adminUsers.pageSize')} value={pageSize} onChange={e => { setPageSize(Number(e.target.value)); setPage(1) }} className="rounded-lg border border-input bg-background px-3 py-2 text-sm">
         {PAGE_SIZES.map(size => <option key={size} value={size}>{t('adminUsers.pageSizeOption', { count: size })}</option>)}
       </select>
     </div>
     <div className="overflow-x-auto rounded-xl border border-border bg-card"><table className="w-full min-w-[860px] text-sm"><thead><tr className="border-b border-border text-left text-xs font-semibold text-muted-foreground"><th className="w-10 px-3 py-2.5"><span className="sr-only">{t('adminUsers.photo')}</span></th><th className="px-3 py-2.5">{t('users')}</th><th className="px-3 py-2.5">{t('adminUsers.group')}</th><th className="px-3 py-2.5">{t('adminUsers.statusColumn')}</th><th className="px-3 py-2.5">{t('adminUsers.lastLoginColumn')}</th>{invitesEnabled && <th className="px-3 py-2.5">{t('adminUsers.invitationColumn')}</th>}{canResetPassword && <th className="px-3 py-2.5">{t('adminUsers.actions')}</th>}</tr></thead><tbody>
       {usersQuery.isLoading && <tr><td colSpan={5 + (invitesEnabled ? 1 : 0) + (canResetPassword ? 1 : 0)} className="px-3 py-4 text-muted-foreground">{t('loading')}</td></tr>}
       {!usersQuery.isLoading && users.length === 0 && <tr><td colSpan={5 + (invitesEnabled ? 1 : 0) + (canResetPassword ? 1 : 0)} className="px-3 py-4 text-muted-foreground">{t('adminUsers.usersEmpty')}</td></tr>}
       {users.map(item => {
         const statusLocked = item.id === user?.id || (item.globalGroup === 'ROOT' && !canUseRoot)
         const statusDisabled = statusLocked || statusSavingId === item.id
         const statusLabel = item.isActive ? t('adminUsers.deactivateUser', { name: item.name }) : t('adminUsers.activateUser', { name: item.name })
         return <tr key={item.id} className="border-b border-border last:border-0"><td className="w-10 px-3 py-2.5 pr-0 align-middle"><button type="button" onClick={event => openPhotoDialog(item, event.currentTarget)} aria-label={t('adminUsers.photoOf', { name: item.name })} className="inline-flex rounded-full transition hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"><UserAvatar user={item} size="sm" /></button></td><td className="min-w-[200px] max-w-[280px] px-3 py-2.5"><div className="min-w-0"><p className="truncate font-medium leading-tight text-foreground" title={item.name}>{item.name}</p><p className="truncate text-xs text-muted-foreground" title={item.email}>{item.email}</p></div></td><td className="px-3 py-2.5"><select aria-label={t('adminUsers.userGroup', { name: item.name })} disabled={item.id === user?.id} value={item.globalGroup} onChange={e => void changeGroup(item.id, e.target.value as GlobalGroup)} className="w-full max-w-[9.5rem] rounded-lg border border-input bg-background px-2 py-1 text-xs">{groups.filter(g => canUseRoot || g !== 'ROOT').map(g => <option key={g} value={g}>{groupLabels[g]}</option>)}</select></td><td className="whitespace-nowrap px-3 py-2.5"><div className="flex items-center gap-1.5"><span className={`inline-block rounded-full border px-1.5 py-0.5 text-[11px] font-semibold ${item.isActive ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-border bg-muted text-muted-foreground'}`}>{item.isActive ? t('adminUsers.statusActive') : t('adminUsers.statusInactive')}</span><button type="button" role="switch" aria-checked={item.isActive} aria-label={statusLabel} title={statusLabel} disabled={statusDisabled} onClick={() => void changeStatus(item, !item.isActive)} className={`relative inline-flex h-4 w-7 items-center rounded-full transition disabled:cursor-not-allowed disabled:opacity-50 ${item.isActive ? 'bg-primary' : 'bg-muted-foreground/40'}`}><span aria-hidden="true" className={`inline-block h-3 w-3 transform rounded-full bg-white shadow transition ${item.isActive ? 'translate-x-3.5' : 'translate-x-0.5'}`} /></button></div></td><td className="whitespace-nowrap px-3 py-2.5 text-xs tabular-nums text-muted-foreground">{item.lastLoginAt ? <time dateTime={item.lastLoginAt}>{formatDateTime(item.lastLoginAt)}</time> : t('adminUsers.neverLoggedIn')}</td>{invitesEnabled && <td className="px-3 py-2.5 align-top">{item.invitation ? <div className="space-y-1"><span className="inline-block rounded-full border border-border bg-muted px-1.5 py-0.5 text-[11px] font-semibold">{t(`adminUsers.invitationStatus.${item.invitation.status}`, { defaultValue: item.invitation.status })}</span>{(item.invitation.status === 'PENDING' || item.invitation.status === 'SENT' || item.invitation.status === 'FAILED') && <div className="flex flex-wrap gap-1"><button type="button" onClick={() => void resendInvite(item)} className="rounded-md border border-input px-1.5 py-0.5 text-[11px] font-semibold hover:bg-accent">{t('adminUsers.resendInvite')}</button><button type="button" onClick={() => void revokeInvite(item)} className="rounded-md border border-input px-1.5 py-0.5 text-[11px] font-semibold text-muted-foreground hover:bg-accent">{t('adminUsers.revokeInvite')}</button></div>}</div> : <span className="text-muted-foreground">—</span>}</td>}{canResetPassword && <td className="whitespace-nowrap px-3 py-2.5"><button type="button" onClick={() => { setCopied(false); setResetTarget(item) }} className="whitespace-nowrap rounded-lg border border-input px-2 py-1 text-xs font-semibold hover:bg-accent">{t('adminUsers.resetPassword')}</button></td>}</tr>
       })}
     </tbody></table></div>
     <div className="flex flex-wrap items-center justify-between gap-3">
       <p className="text-sm text-muted-foreground">{t('adminUsers.showing', { from, to, total })}</p>
       <div className="flex items-center gap-2">
         <button type="button" disabled={page <= 1 || usersQuery.isFetching} onClick={() => setPage(previous => Math.max(1, previous - 1))} className="rounded-lg border border-input px-3 py-1.5 text-sm font-semibold disabled:opacity-50">{t('adminUsers.previous')}</button>
         <span className="text-sm text-muted-foreground">{t('adminUsers.pageOf', { page, totalPages })}</span>
         <button type="button" disabled={!hasMore || usersQuery.isFetching} onClick={() => setPage(previous => previous + 1)} className="rounded-lg border border-input px-3 py-1.5 text-sm font-semibold disabled:opacity-50">{t('next')}</button>
       </div>
     </div>
     {resetTarget && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="presentation">
       <div role="dialog" aria-modal="true" aria-labelledby="reset-password-title" className="w-full max-w-md rounded-xl border border-border bg-card p-5 space-y-4">
         <h3 id="reset-password-title" className="text-lg font-bold text-foreground">{t('adminUsers.resetPasswordTitle', { name: resetTarget.name })}</h3>
         <p className="text-sm text-muted-foreground">{t('adminUsers.resetPasswordConfirm')}</p>
         <div className="flex justify-end gap-2">
           <button type="button" disabled={resetBusy} onClick={() => setResetTarget(null)} className="rounded-lg border border-input px-3 py-2 text-sm font-semibold">{t('adminUsers.cancel')}</button>
           <button type="button" disabled={resetBusy} onClick={() => void confirmReset()} className="rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-60">{t('adminUsers.resetPasswordConfirmAction')}</button>
         </div>
       </div>
     </div>}
     {resetResult && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="presentation">
       <div role="dialog" aria-modal="true" aria-labelledby="reset-password-done-title" className="w-full max-w-md rounded-xl border border-border bg-card p-5 space-y-4">
         <h3 id="reset-password-done-title" className="text-lg font-bold text-foreground">{t('adminUsers.resetPasswordDoneTitle')}</h3>
         <p className="text-sm text-muted-foreground">{t('adminUsers.resetPasswordDone', { name: resetResult.user.name })}</p>
         <code className="block select-all rounded-lg border border-border bg-background px-3 py-2 font-mono text-sm">{resetResult.password}</code>
         <p className="text-xs text-muted-foreground">{t('adminUsers.resetPasswordNotice')}</p>
         <div className="flex justify-end gap-2">
           <button type="button" onClick={() => void copyPassword()} className="rounded-lg border border-input px-3 py-2 text-sm font-semibold">{copied ? t('adminUsers.passwordCopied') : t('adminUsers.copyPassword')}</button>
           <button type="button" onClick={() => setResetResult(null)} className="rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground">{t('adminUsers.close')}</button>
         </div>
       </div>
     </div>}
     {photoTarget && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="presentation">
       <div role="dialog" aria-modal="true" aria-labelledby="admin-user-photo-title" className="w-full max-w-md rounded-xl border border-border bg-card p-5 space-y-4">
         <div className="flex items-start justify-between gap-3">
           <h3 id="admin-user-photo-title" className="text-lg font-bold text-foreground">{t('adminUsers.photoDialogTitle', { name: photoTarget.name })}</h3>
           <button type="button" onClick={closePhotoDialog} aria-label={t('adminUsers.close')} className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition"><X className="w-4 h-4" /></button>
         </div>
         <div className="flex items-center gap-4">
           <UserAvatar user={photoTarget} size="lg" />
           <div className="flex flex-col sm:flex-row gap-2">
             <button type="button" onClick={() => photoInputRef.current?.click()} disabled={photoSaving || photoRemoving} className="h-9 inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold border border-border text-foreground hover:bg-muted transition disabled:opacity-50">
               {photoSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
               {photoTarget.avatarUrl ? t('adminUsers.photoChange') : t('adminUsers.photoInclude')}
             </button>
             {photoTarget.avatarUrl && <button type="button" onClick={() => setConfirmingRemove(true)} disabled={photoSaving || photoRemoving} className="h-9 inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold border border-border text-muted-foreground hover:text-foreground hover:bg-muted transition disabled:opacity-50">
               {photoRemoving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
               {t('adminUsers.photoRemove')}
             </button>}
           </div>
         </div>
         {confirmingRemove && <div className="rounded-lg border border-border bg-muted/40 p-3 space-y-3">
           <p className="text-sm text-muted-foreground">{t('adminUsers.photoRemoveConfirm', { name: photoTarget.name })}</p>
           <div className="flex justify-end gap-2">
             <button type="button" onClick={() => setConfirmingRemove(false)} disabled={photoRemoving} className="rounded-lg border border-input px-3 py-2 text-sm font-semibold">{t('adminUsers.cancel')}</button>
             <button type="button" onClick={() => void removePhoto()} disabled={photoRemoving} className="rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-60">{t('adminUsers.photoRemoveConfirmAction')}</button>
           </div>
         </div>}
         {photoError && <p role="alert" className="rounded-lg bg-red-50 text-red-700 p-3 text-sm">{photoError}</p>}
         <p className="text-xs text-muted-foreground">{t('adminUsers.photoHint')}</p>
         <input ref={photoInputRef} type="file" accept={ACCEPTED_TYPES} aria-label={t('adminUsers.photoChooseFile')} className="hidden" onChange={event => void handlePhotoFile(event)} />
         <AvatarCropDialog open={photoSrc !== null} imageSrc={photoSrc} saving={photoSaving} onCancel={() => setPhotoSrc(null)} onConfirm={blob => void savePhoto(blob)} />
       </div>
     </div>}
   </div></AppShell>
}
