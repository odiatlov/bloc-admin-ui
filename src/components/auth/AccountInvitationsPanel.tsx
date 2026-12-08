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

export type InvitationOperations = {
  list: (signal?: AbortSignal) => Promise<AccountInvitation[]>
  send: (request: { email: string; locale: string; blockId?: string }) => Promise<unknown>
  resend: (id: string) => Promise<unknown>
  revoke: (id: string) => Promise<unknown>
}
type Props = { personId: string; email?: string | null; blocks?: { id: string; displayName: string }[]; operations?: InvitationOperations; emailReadOnly?: boolean }
export default function AccountInvitationsPanel({ personId, email: initialEmail, blocks = [], operations, emailReadOnly = false }: Props) {
  const { t, i18n } = useTranslation()
  const [email, setEmail] = React.useState(initialEmail ?? '')
  const [blockId, setBlockId] = React.useState('')
  const [rows, setRows] = React.useState<AccountInvitation[]>([])
  const { account } = React.useContext(RoleContext)
  const [loadedKey, setLoadedKey] = React.useState('')
  const [loadError, setLoadError] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [notice, setNotice] = React.useState<string | null>(null)
  const [pending, setPending] = React.useState(false)
  const [revision, setRevision] = React.useState(0)
  const [revoke, setRevoke] = React.useState<AccountInvitation | null>(null)
  const api = React.useMemo<InvitationOperations>(() => operations ?? ({
    list: signal => accountInvitationsApi.list(personId, signal), send: request => accountInvitationsApi.send(personId, request),
    resend: id => accountInvitationsApi.resend(personId, id), revoke: id => accountInvitationsApi.revoke(personId, id),
  }), [operations, personId])
  const requestKey = `${account.id}:${personId}:${revision}`
  const loading = loadedKey !== requestKey
  React.useEffect(() => {
    const controller = new AbortController()
    void api.list(controller.signal).then(result => {
      if (!controller.signal.aborted) { setRows(result); setLoadError(false); setLoadedKey(requestKey) }
    }).catch((failure: unknown) => {
      if (!controller.signal.aborted && !(failure instanceof DOMException && failure.name === 'AbortError')) {
        setLoadError(true); setLoadedKey(requestKey)
      }
    })
    const timer = window.setTimeout(() => setRevision(value => value + 1), 30000)
    return () => { controller.abort(); window.clearTimeout(timer) }
  }, [requestKey, api])
  const mutate = async (action: () => Promise<unknown>, success = 'onboarding.sentNotice') => {
    if (pending) return
    setPending(true); setError(null); setNotice(null)
    try { await action(); setRevision(value => value + 1); setRevoke(null); setNotice(success) }
    catch (failure) { setError(failure instanceof ApiError && failure.status === 429 ? 'onboarding.throttled' : 'onboarding.unavailable') }
    finally { setPending(false) }
  }
  const columns: DataColumn<AccountInvitation>[] = [
    { key: 'status', label: t('persons.fields.status'), cardRole: 'status', render: row => <InvitationStatusChip invitation={row} /> },
    { key: 'createdAt', label: t('onboarding.createdAt'), cardRole: 'primary', render: row => invitationDate(row.createdAt, i18n.language) },
    { key: 'expiresAt', label: t('onboarding.expires'), cardRole: 'metadata', render: row => invitationDate(row.expiresAt, i18n.language) },
    { key: 'actions', label: t('common.actions'), cardRole: 'actions', actions: row => [
      { id: 'resend', label: t('onboarding.resend'), icon: <ReplayIcon />, priority: 2,
        visible: ['Queued', 'Sent', 'Failed', 'SettingUp', 'Expired'].includes(row.status), disabled: pending || !row.canResend,
        onClick: () => { void mutate(() => api.resend(row.id)) } },
      { id: 'revoke', label: t('onboarding.revoke'), icon: <BlockIcon />, color: 'error', priority: 1,
        visible: ['Queued', 'Sent', 'Failed', 'SettingUp'].includes(row.status), disabled: pending, onClick: () => setRevoke(row) },
    ] },
  ]
  return <Box sx={{ display: 'grid', gap: 2 }}>
    {error && <Alert severity="error">{t(error)}</Alert>}
    {notice && <Alert severity="success">{t(notice)}</Alert>}
    <Box component="form" sx={{ display: 'grid', gap: 2 }} onSubmit={event => {
      event.preventDefault(); void mutate(() => api.send({ email: email.trim(), locale: i18n.language.startsWith('ro') ? 'ro' : 'en', ...(blockId ? { blockId } : {}) }))
    }}>
      <TextField fullWidth required type="email" label={t('onboarding.email')} value={email} onChange={event => setEmail(event.target.value)} disabled={pending} slotProps={{ input: { readOnly: emailReadOnly } }} />
      {blocks.length > 0 && <TextField fullWidth select label={t('onboarding.building')} value={blockId} onChange={event => setBlockId(event.target.value)} disabled={pending}>
        <MenuItem value="">{t('onboarding.directory')}</MenuItem>
        {blocks.map(block => <MenuItem key={block.id} value={block.id}>{block.displayName}</MenuItem>)}
      </TextField>}
      <Button type="submit" variant="contained" disabled={pending || !email.trim()} aria-busy={pending}>{t('onboarding.send')}</Button>
    </Box>
    <Button onClick={() => setRevision(value => value + 1)} disabled={pending || loading}>{t('onboarding.refresh')}</Button>
    {loading ? <LoadingState label={t('common.pagination.loading')} /> : loadError ? <LoadErrorState onRetry={() => setRevision(value => value + 1)} />
      : rows.length === 0 ? <EmptyState headline={t('onboarding.noInvitations')} helperText={t('onboarding.setupExplanation')} />
        : <ResponsiveDataView columns={columns} rows={rows} getRowId={row => row.id} paginationId={`invitations-${personId}`} ariaLabel={t('onboarding.invitations')} desktopTableMinWidth={750} />}
    <ConfirmationDialog open={Boolean(revoke)} title={t('onboarding.revoke')} cancelLabel={t('common.cancel')}
      confirmLabel={t('onboarding.revoke')} confirmColor="error" pending={pending} onCancel={() => { if (!pending) setRevoke(null) }}
      onConfirm={() => { if (revoke) void mutate(() => api.revoke(revoke.id), 'onboarding.revokedNotice') }}>
      {t('onboarding.revokeConfirm')}
    </ConfirmationDialog>
  </Box>
}
