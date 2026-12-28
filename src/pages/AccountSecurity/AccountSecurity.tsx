import React from 'react'
import { Alert, Box, Button, Paper, TextField, Typography } from '@mui/material'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { RoleContext } from '../../contexts/RoleContext'
import { PublicAccountLinkContext } from '../../contexts/PublicAccountLinkContext'
import type { InvitationSecret } from '../../services/accountInvitationsApi'
import { ApiError, renewCsrf, resetSessionRequests } from '../../services/apiClient'
import { accountSecurityApi, type AccountSecurityInspection } from '../../services/accountSecurityApi'
import { invitationDate } from '../../services/accountInvitationsApi'
import LoadingState from '../../components/shared/LoadingState'
import LoadErrorState from '../../components/shared/LoadErrorState'

type Props = { mode: 'manage' | 'recovery' | 'confirm' }
export default function AccountSecurity({ mode }: Props) {
  const link = React.useContext(PublicAccountLinkContext)
  return <AccountSecurityFlow key={`${mode}:${link.scope}`} mode={mode} initialSecret={link.secret} initiallyComplete={link.completed} completeLink={link.complete} />
}
function AccountSecurityFlow({ mode, initialSecret, initiallyComplete, completeLink }: Props & { initialSecret: InvitationSecret; initiallyComplete: boolean; completeLink: () => void }) {
  const { t, i18n } = useTranslation()
  const session = React.useContext(RoleContext)
  const [secret, setSecret] = React.useState(initialSecret)
  const [info, setInfo] = React.useState<AccountSecurityInspection | null>(null)
  const [inspectedKey, setInspectedKey] = React.useState('')
  const [invalid, setInvalid] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [pending, setPending] = React.useState(false)
  const [notice, setNotice] = React.useState(false)
  const [done, setDone] = React.useState(initiallyComplete)
  const [retry, setRetry] = React.useState(0)
  const [email, setEmail] = React.useState('')
  const [currentPassword, setCurrentPassword] = React.useState('')
  const [password, setPassword] = React.useState('')
  const [confirm, setConfirm] = React.useState('')
  const language = i18n.language.startsWith('ro') ? 'ro' : 'en'
  const [formIdentity, setFormIdentity] = React.useState(session.account.id)
  if (formIdentity !== session.account.id) {
    setFormIdentity(session.account.id); setCurrentPassword(''); setPassword(''); setConfirm('')
  }
  const requestKey = `${secret.invitationId}:${retry}`
  const missingSecret = !secret.invitationId || !secret.code
  const loading = mode === 'confirm' && !missingSecret && inspectedKey !== requestKey
  React.useEffect(() => {
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)
    const meta = document.createElement('meta'); meta.name = 'referrer'; meta.content = 'no-referrer'; document.head.appendChild(meta)
    return () => { meta.remove() }
  }, [])
  React.useEffect(() => {
    if (mode !== 'confirm' || done || missingSecret || session.accountsLoading) return
    const controller = new AbortController()
    void accountSecurityApi.inspect(secret, controller.signal).then(result => {
      if (!controller.signal.aborted) { setInfo(result); setError(null); setInspectedKey(requestKey) }
    }).catch((failure: unknown) => {
      if (controller.signal.aborted) return
      if (failure instanceof ApiError && failure.code === 'INVITATION_INVALID_OR_EXPIRED') setInvalid(true)
      else setError('onboarding.unavailable')
      setInspectedKey(requestKey)
    })
    return () => controller.abort()
  }, [secret, mode, done, requestKey, missingSecret, session.accountsLoading])
  const endSessions = async () => {
    // The mutation already revoked every ticket. Obtain anonymous CSRF before clearing the local session.
    resetSessionRequests()
    try { await renewCsrf(); await session.logout() } catch { await session.refreshAccounts() }
  }
  const execute = async (action: () => Promise<void>) => {
    if (pending) return
    setPending(true); setError(null); setNotice(false)
    try { await action() }
    catch (failure) {
      if (failure instanceof ApiError && failure.code === 'INVITATION_INVALID_OR_EXPIRED') setInvalid(true)
      else setError(failure instanceof ApiError && failure.status === 429 ? 'onboarding.throttled'
        : failure instanceof ApiError && failure.code === 'EMAIL_UNAVAILABLE' ? 'accountSecurity.emailUnavailable'
          : failure instanceof ApiError && failure.status === 400 ? 'onboarding.validationFailed' : 'onboarding.unavailable')
    } finally { setPending(false); setPassword(''); setConfirm(''); setCurrentPassword('') }
  }
  const validPassword = password.length >= 15 && password.length <= 128 && password === confirm
  const passwordFields = <>
    <TextField label={t('accountSecurity.newPassword')} type="password" autoComplete="new-password" required value={password}
      disabled={pending} helperText={t('onboarding.passwordHelp')} slotProps={{ htmlInput: { minLength: 15, maxLength: 128 } }} onChange={event => setPassword(event.target.value)} />
    <TextField label={t('onboarding.confirmPassword')} type="password" autoComplete="new-password" required value={confirm} disabled={pending}
      error={Boolean(confirm) && password !== confirm} helperText={confirm && password !== confirm ? t('onboarding.passwordMismatch') : undefined} onChange={event => setConfirm(event.target.value)} />
  </>
  let content: React.ReactNode
  if (done) content = <><Alert severity="success">{t('accountSecurity.complete')}</Alert><Button component={Link} to="/login" variant="contained">{t('onboarding.signIn')}</Button></>
  else if (loading || session.accountsLoading) content = <LoadingState label={t('auth.login.checking')} />
  else if (mode === 'confirm' && missingSecret) content = <Alert severity="warning">{t('onboarding.missingLink')}</Alert>
  else if (invalid) content = <Alert severity="warning">{t('onboarding.invalid')}</Alert>
  else if (mode === 'confirm') content = !info ? <LoadErrorState onRetry={() => setRetry(value => value + 1)} /> : <>
    <Typography>{info.email}</Typography>
    <Typography variant="body2">{t('onboarding.expires')}: {invitationDate(info.expiresAt, i18n.language)}</Typography>
    <Alert severity="info">{t('accountSecurity.revocation')}</Alert>
    <Box component="form" sx={{ display: 'grid', gap: 2 }} onSubmit={event => {
      event.preventDefault(); void execute(async () => {
        await accountSecurityApi.accept(secret, info.purpose === 'Recovery' ? password : undefined)
        setDone(true); setSecret({ invitationId: '', code: '' }); completeLink(); await endSessions()
      })
    }}>
      {info.purpose === 'Recovery' && passwordFields}
      <Button type="submit" variant="contained" disabled={pending || info.purpose === 'Recovery' && !validPassword}>
        {t(info.purpose === 'Recovery' ? 'accountSecurity.resetPassword' : 'accountSecurity.confirmEmail')}
      </Button>
    </Box>
    {session.isAuthenticated && <Button disabled={pending} onClick={() => { void execute(async () => { await session.logout() }) }}>{t('onboarding.signOut')}</Button>}
  </>
  else if (mode === 'recovery') content = <Box component="form" sx={{ display: 'grid', gap: 2 }} onSubmit={event => {
    event.preventDefault(); void execute(async () => { await accountSecurityApi.requestRecovery(email.trim(), language); setNotice(true) })
  }}>
    <Typography>{t('accountSecurity.recoveryHelp')}</Typography>
    <TextField type="email" label={t('onboarding.email')} autoComplete="username" required value={email} onChange={event => setEmail(event.target.value)} disabled={pending} />
    <Button type="submit" variant="contained" disabled={pending || !email.trim()}>{t('accountSecurity.sendRecovery')}</Button>
  </Box>
  else if (session.accountsError) content = <LoadErrorState onRetry={session.refreshAccounts} />
  else if (!session.isAuthenticated || session.role === 'SuperAdmin') content = <Button component={Link} to="/login">{t('onboarding.signIn')}</Button>
  else content = <>
    <Typography>{session.account.email}</Typography>
    <Alert severity="info">{t('accountSecurity.revocation')}</Alert>
    <Box component="form" sx={{ display: 'grid', gap: 2 }} onSubmit={event => {
      event.preventDefault(); void execute(async () => { await accountSecurityApi.requestEmailChange(email.trim(), currentPassword, language); setNotice(true) })
    }}>
      <Typography variant="h6">{t('accountSecurity.changeEmail')}</Typography>
      <TextField type="email" label={t('accountSecurity.newEmail')} required value={email} disabled={pending} onChange={event => setEmail(event.target.value)} />
      <TextField type="password" autoComplete="current-password" label={t('accountSecurity.currentPassword')} required value={currentPassword} disabled={pending} onChange={event => setCurrentPassword(event.target.value)} />
      <Button type="submit" variant="contained" disabled={pending || !email.trim() || !currentPassword}>{t('accountSecurity.requestEmail')}</Button>
    </Box>
    <Box component="form" sx={{ display: 'grid', gap: 2 }} onSubmit={event => {
      event.preventDefault(); if (!validPassword) return
      void execute(async () => { await accountSecurityApi.changePassword(currentPassword, password); setDone(true); await endSessions() })
    }}>
      <Typography variant="h6">{t('accountSecurity.changePassword')}</Typography>
      <TextField type="password" autoComplete="current-password" label={t('accountSecurity.currentPassword')} required value={currentPassword} disabled={pending} onChange={event => setCurrentPassword(event.target.value)} />
      {passwordFields}
      <Button type="submit" variant="contained" disabled={pending || !currentPassword || !validPassword}>{t('accountSecurity.changePassword')}</Button>
    </Box>
  </>
  return <Box sx={{ minHeight: '100vh', display: 'grid', placeItems: 'center', p: 2 }}>
    <Paper sx={{ width: 'min(100%, 520px)', p: { xs: 2, sm: 3 }, display: 'grid', gap: 2 }}>
      <Typography variant="h4" sx={{ fontWeight: 800 }}>{t('app.title')}</Typography>
      <Typography variant="h6">{t(mode === 'recovery' ? 'accountSecurity.forgotPassword' : 'accountSecurity.title')}</Typography>
      {error && <Alert severity="error">{t(error)}</Alert>}
      {notice && <Alert severity="success">{t(mode === 'recovery' ? 'accountSecurity.genericRecovery' : 'accountSecurity.checkEmail')}</Alert>}
      {content}
      <Button component={Link} to={session.isAuthenticated ? '/admin/dashboard' : '/login'}>{t('common.back')}</Button>
    </Paper>
  </Box>
}
