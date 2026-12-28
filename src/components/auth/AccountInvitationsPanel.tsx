import React from 'react'
import { Alert, Box, Button, MenuItem, TextField } from '@mui/material'
import ReplayIcon from '@mui/icons-material/Replay'
import BlockIcon from '@mui/icons-material/Block'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../../services/apiClient'
import { RoleContext } from '../../contexts/RoleContext'
import { accountInvitationsApi, invitationDate, type AccountInvitation } from '../../services/accountInvitationsApi'
import ResponsiveDataView, { type DataColumn } from '../shared/ResponsiveDataView'
import LoadingState from '../shared/LoadingState'
import LoadErrorState from '../shared/LoadErrorState'
import EmptyState from '../shared/EmptyState'
import ConfirmationDialog from '../shared/ConfirmationDialog'
import InvitationStatusChip from './InvitationStatusChip'
import AccountLanguageSelect from './AccountLanguageSelect'
import { accountLanguage, type AccountLanguage } from '../../i18n/accountLanguage'

export type InvitationOperations = {
  list: (signal?: AbortSignal) => Promise<AccountInvitation[]>
  send: (request: { email: string; locale: AccountLanguage; blockId?: string; confirmEmailChange?: boolean }) => Promise<unknown>
  resend: (id: string, locale?: AccountLanguage) => Promise<unknown>
  revoke: (id: string) => Promise<unknown>
}
type Props = { personId: string; email?: string | null; blocks?: { id: string; displayName: string }[]; operations?: InvitationOperations; emailReadOnly?: boolean; confirmChangedEmail?: boolean }
export default function AccountInvitationsPanel({ personId, email: initialEmail, blocks = [], operations, emailReadOnly = false, confirmChangedEmail = false }: Props) {
  const { t, i18n } = useTranslation()
  const [email, setEmail] = React.useState(initialEmail ?? '')
  const [blockId, setBlockId] = React.useState('')
  const [rows, setRows] = React.useState<AccountInvitation[]>([])
  const [selectedLanguage, setSelectedLanguage] = React.useState<AccountLanguage>()
  const locale = selectedLanguage ?? rows[0]?.locale ?? accountLanguage(i18n.language)
  const { account } = React.useContext(RoleContext)
  const [loadedKey, setLoadedKey] = React.useState('')
  const [loadError, setLoadError] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [notice, setNotice] = React.useState<string | null>(null)
  const [pending, setPending] = React.useState(false)
  const refreshRef = React.useRef<() => void>(() => {})
  const mutationPendingRef = React.useRef(false)
  const [revoke, setRevoke] = React.useState<AccountInvitation | null>(null)
  const [changedEmailRequest, setChangedEmailRequest] = React.useState<Parameters<InvitationOperations['send']>[0] | null>(null)
  const api = React.useMemo<InvitationOperations>(() => operations ?? ({
    list: signal => accountInvitationsApi.list(personId, signal), send: request => accountInvitationsApi.send(personId, request),
    resend: (id, language) => accountInvitationsApi.resend(personId, id, language), revoke: id => accountInvitationsApi.revoke(personId, id),
  }), [operations, personId])
  const requestKey = `${account.id}:${personId}`
  const loading = loadedKey !== requestKey
  const emailLocked = emailReadOnly || confirmChangedEmail && rows.some(row => row.status === 'Accepted')
  React.useEffect(() => {
    const controller = new AbortController()
    let timer: number | undefined
    let inFlight = false
    let refreshQueued = false
    const load = async () => {
      if (controller.signal.aborted) return
      if (inFlight || mutationPendingRef.current) { refreshQueued = true; return }
      inFlight = true; refreshQueued = false
      try {
        const result = await api.list(controller.signal)
        if (!controller.signal.aborted) { setRows(result); setLoadError(false); setLoadedKey(requestKey) }
      } catch (failure) {
        if (!controller.signal.aborted && !(failure instanceof DOMException && failure.name === 'AbortError')) {
          setLoadError(true); setLoadedKey(requestKey)
        }
      } finally {
        inFlight = false
        if (!controller.signal.aborted) {
          if (refreshQueued && !mutationPendingRef.current) void load()
          else timer = window.setTimeout(() => { timer = undefined; void load() }, 30000)
        }
      }
    }
    const refresh = () => { window.clearTimeout(timer); timer = undefined; void load() }
    refreshRef.current = refresh
    void load()
    return () => {
      controller.abort(); window.clearTimeout(timer)
      if (refreshRef.current === refresh) refreshRef.current = () => {}
    }
  }, [requestKey, api])
  const mutate = async (action: () => Promise<unknown>, success = 'onboarding.sentNotice') => {
    if (mutationPendingRef.current) return
    mutationPendingRef.current = true
    setPending(true); setError(null); setNotice(null)
    try { await action(); setRevoke(null); setNotice(success) }
    catch (failure) { setError(failure instanceof ApiError && failure.status === 429 ? 'onboarding.throttled'
      : failure instanceof ApiError && failure.code === 'EMAIL_UNAVAILABLE' ? 'onboarding.emailUnavailable'
        : failure instanceof ApiError && failure.code === 'EMAIL_ALREADY_CONFIRMED' ? 'onboarding.confirmedEmailLocked' : 'onboarding.unavailable') }
    finally { mutationPendingRef.current = false; setPending(false); refreshRef.current() }
  }
  const columns: DataColumn<AccountInvitation>[] = [
    { key: 'status', label: t('persons.fields.status'), cardRole: 'status', render: row => <InvitationStatusChip invitation={row} /> },
    { key: 'createdAt', label: t('onboarding.createdAt'), cardRole: 'primary', render: row => invitationDate(row.createdAt, i18n.language) },
    { key: 'expiresAt', label: t('onboarding.expires'), cardRole: 'metadata', render: row => invitationDate(row.expiresAt, i18n.language) },
    { key: 'actions', label: t('common.actions'), cardRole: 'actions', actions: row => [
      { id: 'resend', label: t('onboarding.resend'), icon: <ReplayIcon />, priority: 2,
        visible: ['Queued', 'Sent', 'Failed', 'SettingUp', 'Expired'].includes(row.status), disabled: pending || !row.canResend,
        onClick: () => { void mutate(() => api.resend(row.id, selectedLanguage ?? row.locale)) } },
      { id: 'revoke', label: t('onboarding.revoke'), icon: <BlockIcon />, color: 'error', priority: 1,
        visible: ['Queued', 'Sent', 'Failed', 'SettingUp'].includes(row.status), disabled: pending, onClick: () => setRevoke(row) },
    ] },
  ]
  return <Box sx={{ display: 'grid', gap: 2 }}>
    {error && <Alert severity="error">{t(error)}</Alert>}
    {notice && <Alert severity="success">{t(notice)}</Alert>}
    <Box component="form" sx={{ display: 'grid', gap: 2 }} onSubmit={event => {
      event.preventDefault()
      const request = { email: email.trim(), locale, ...(blockId ? { blockId } : {}) }
      if (confirmChangedEmail && request.email.toLowerCase() !== (initialEmail ?? '').trim().toLowerCase()) setChangedEmailRequest(request)
      else void mutate(() => api.send(request))
    }}>
      <TextField fullWidth required type="email" label={t('onboarding.email')} value={email} onChange={event => setEmail(event.target.value)} disabled={pending} slotProps={{ input: { readOnly: emailLocked } }} />
      {blocks.length > 0 && <TextField fullWidth select label={t('onboarding.building')} value={blockId} onChange={event => setBlockId(event.target.value)} disabled={pending}>
        <MenuItem value="">{t('onboarding.directory')}</MenuItem>
        {blocks.map(block => <MenuItem key={block.id} value={block.id}>{block.displayName}</MenuItem>)}
      </TextField>}
      <AccountLanguageSelect value={locale} onChange={setSelectedLanguage} disabled={pending} />
      <Button type="submit" variant="contained" disabled={pending || !email.trim()} aria-busy={pending}>{t('onboarding.send')}</Button>
    </Box>
    <Button onClick={() => refreshRef.current()} disabled={pending || loading}>{t('onboarding.refresh')}</Button>
    {loading ? <LoadingState label={t('common.pagination.loading')} /> : loadError ? <LoadErrorState onRetry={() => refreshRef.current()} />
      : rows.length === 0 ? <EmptyState headline={t('onboarding.noInvitations')} helperText={t('onboarding.setupExplanation')} />
        : <ResponsiveDataView columns={columns} rows={rows} getRowId={row => row.id} paginationId={`invitations-${personId}`} ariaLabel={t('onboarding.invitations')} desktopTableMinWidth={750} />}
    <ConfirmationDialog open={Boolean(revoke)} title={t('onboarding.revoke')} cancelLabel={t('common.cancel')}
      confirmLabel={t('onboarding.revoke')} confirmColor="error" pending={pending} onCancel={() => { if (!pending) setRevoke(null) }}
      onConfirm={() => { if (revoke) void mutate(() => api.revoke(revoke.id), 'onboarding.revokedNotice') }}>
      {t('onboarding.revokeConfirm')}
    </ConfirmationDialog>
    <ConfirmationDialog open={Boolean(changedEmailRequest)} title={t('onboarding.confirmNewEmailTitle')}
      cancelLabel={t('common.cancel')} confirmLabel={t('onboarding.confirmAndSend')} pending={pending}
      onCancel={() => { if (!pending) setChangedEmailRequest(null) }}
      onConfirm={() => {
        if (!changedEmailRequest) return
        const request = { ...changedEmailRequest, confirmEmailChange: true }; setChangedEmailRequest(null)
        void mutate(() => api.send(request))
      }}>
      {t('onboarding.confirmNewEmailBody', { oldEmail: initialEmail ?? '', newEmail: changedEmailRequest?.email ?? '' })}
    </ConfirmationDialog>
  </Box>
}
