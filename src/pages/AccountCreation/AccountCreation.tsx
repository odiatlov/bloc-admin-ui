import React from 'react'
import { Alert, Box, Button, Checkbox, FormControlLabel, Paper, TextField, Typography } from '@mui/material'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { RoleContext } from '../../contexts/RoleContext'
import { PublicAccountLinkContext } from '../../contexts/PublicAccountLinkContext'
import { ApiError } from '../../services/apiClient'
import { accountInvitationsApi, invitationDate, type InvitationInspection } from '../../services/accountInvitationsApi'
import AccountLanguageSelect from '../../components/auth/AccountLanguageSelect'
import { accountLanguage } from '../../i18n/accountLanguage'
import LoadingState from '../../components/shared/LoadingState'
import LoadErrorState from '../../components/shared/LoadErrorState'

export default function AccountCreation() {
  const link = React.useContext(PublicAccountLinkContext)
  return <AccountCreationFlow key={link.scope} link={link} />
}

// Both public routes use the same validated, purpose-driven flow. Session authority remains in RoleContext.
function AccountCreationFlow({ link }: { link: React.ContextType<typeof PublicAccountLinkContext> }) {
  const { i18n } = useTranslation()
  const session = React.useContext(RoleContext)
  const secret = link.secret
  const [info, setInfo] = React.useState<InvitationInspection | null>(null)
  const language = link.language ?? info?.locale ?? accountLanguage(i18n.language)
  const t = i18n.getFixedT(language)
  const [step, setStep] = React.useState<'review' | 'setup' | 'success'>(link.completed ? 'success' : 'review')
  const [inspectedKey, setInspectedKey] = React.useState('')
  const [pending, setPending] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [invalid, setInvalid] = React.useState(false)
  const [retry, setRetry] = React.useState(0)
  const [form, setForm] = React.useState({ firstName: '', lastName: '', phone: '', password: '', confirm: '', accepted: false })
  const [loginEmail, setLoginEmail] = React.useState('')
  const [loginPassword, setLoginPassword] = React.useState('')
  const [formIdentity, setFormIdentity] = React.useState(session.account.id)
  if (formIdentity !== session.account.id) {
    setFormIdentity(session.account.id)
    setLoginPassword('')
    setForm(previous => ({ ...previous, password: '', confirm: '' }))
  }
  const requestKey = `${secret.invitationId}:${session.account.id}:${retry}`
  const missingSecret = !secret.invitationId || !secret.code
  const loading = !missingSecret && inspectedKey !== requestKey
  const finished = step === 'success'

  React.useEffect(() => {
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)
    const meta = document.createElement('meta')
    meta.name = 'referrer'; meta.content = 'no-referrer'; document.head.appendChild(meta)
    return () => { meta.remove() }
  }, [])
  React.useEffect(() => {
    if (finished || session.accountsLoading || missingSecret) return
    const controller = new AbortController()
    void accountInvitationsApi.inspect(secret, controller.signal).then(result => {
      if (controller.signal.aborted) return
      setInfo(result)
      setLoginEmail(result.email)
      setForm(previous => ({ ...previous, firstName: result.firstName, lastName: result.lastName, phone: result.phone ?? '' }))
      setInvalid(false)
      setError(null); setInspectedKey(requestKey)
    }).catch((failure: unknown) => {
      if (controller.signal.aborted) return
      if (failure instanceof ApiError && failure.code === 'INVITATION_INVALID_OR_EXPIRED') setInvalid(true)
      else setError('onboarding.unavailable')
      setInspectedKey(requestKey)
    })
    return () => controller.abort()
  }, [secret, session.accountsLoading, requestKey, missingSecret, finished])

  const execute = async (action: () => Promise<void>) => {
    if (pending) return
    setPending(true); setError(null)
    try { await action() }
    catch (failure) {
      if (failure instanceof ApiError && failure.code === 'INVITATION_INVALID_OR_EXPIRED') setInvalid(true)
      else setError(failure instanceof ApiError && failure.code === 'LOGIN_FAILED' ? 'auth.login.failed'
        : failure instanceof ApiError && failure.status === 429 ? 'onboarding.throttled'
        : failure instanceof ApiError && failure.code === 'SIGN_OUT_REQUIRED' ? 'onboarding.signOutFirst'
          : failure instanceof ApiError && failure.code === 'VALIDATION_ERROR' ? 'onboarding.validationFailed' : 'onboarding.unavailable')
    } finally { setPending(false); setLoginPassword(''); setForm(previous => ({ ...previous, password: '', confirm: '' })) }
  }
  const relationship = info?.purpose === 'AcceptRelationship'
  const requiresConsent = info?.requiresRelationshipAcceptance ?? true
  const passwordRequired = info?.purpose === 'ActivateAccount'
  const passwordInvalid = passwordRequired && (form.password.length < 15 || form.password.length > 128)
  const mismatch = passwordRequired && form.password !== form.confirm
  const canSubmit = Boolean((!requiresConsent || form.accepted) && !pending && !passwordInvalid && !mismatch
    && (!passwordRequired || form.firstName.trim() && form.lastName.trim()))

  let content: React.ReactNode
  if (step === 'success') content = <>
    <Alert severity="success">{t(relationship ? 'onboarding.linked' : 'onboarding.created')}</Alert>
    <Button component={Link} to={relationship ? '/admin/dashboard' : '/login'} variant="contained">{t(relationship ? 'onboarding.continueApp' : 'onboarding.signIn')}</Button>
  </>
  else if (session.accountsLoading || loading) content = <LoadingState label={t('auth.login.checking')} />
  else if (missingSecret) content = <Alert severity="warning">{t('onboarding.missingLink')}</Alert>
  else if (invalid) content = <Alert severity="warning">{t('onboarding.invalid')}</Alert>
  else if (!info || session.accountsError) content = <LoadErrorState language={language} helperText={t('onboarding.unavailable')}
    onRetry={() => { void session.refreshAccounts(); setRetry(value => value + 1) }} />
  else if (!relationship && session.isAuthenticated) content = <>
    <Alert severity="info">{t('onboarding.signOutFirst')}</Alert>
    <Button disabled={pending} onClick={() => { void execute(async () => { await session.logout(); setRetry(value => value + 1) }) }}>{t('onboarding.signOut')}</Button>
  </>
  else content = <>
    <Typography variant="body1">{requiresConsent ? t('onboarding.invitedBy', { administrator: info.administrator, building: info.building ?? t('onboarding.directory') }) : t('onboarding.accountActivation')}</Typography>
    <Typography variant="body2">{t(relationship ? 'onboarding.linkingExplanation' : passwordRequired ? 'onboarding.setupExplanation' : 'onboarding.confirmationExplanation')}</Typography>
    <Alert severity="info">{t(requiresConsent ? 'onboarding.accessExplanation' : 'onboarding.accountActivationHelp')}</Alert>
    <TextField label={t('onboarding.email')} value={info.email} slotProps={{ input: { readOnly: true } }} fullWidth />
    <Typography variant="body2">{t('onboarding.expires')}: {invitationDate(info.expiresAt, language)}</Typography>
    {info.apartments.length > 0 && <Box><Typography variant="subtitle2">{t('onboarding.apartments')}</Typography>
      {info.apartments.map(item => <Typography key={item} variant="body2">{item}</Typography>)}</Box>}
    {relationship && !info.isTargetSession ? session.isAuthenticated ? <>
      <Alert severity="warning">{t('onboarding.wrongAccount')}</Alert>
      <Button disabled={pending} onClick={() => { void execute(async () => { await session.logout() }) }}>{t('onboarding.signOut')}</Button>
    </> : <Box component="form" sx={{ display: 'grid', gap: 2 }} onSubmit={event => {
      event.preventDefault(); void execute(async () => { await session.login(loginEmail, loginPassword); setRetry(value => value + 1) })
    }}>
      <Typography>{t('onboarding.signInToReview')}</Typography>
      <TextField label={t('onboarding.email')} type="email" autoComplete="username" value={loginEmail} required onChange={event => setLoginEmail(event.target.value)} />
      <TextField label={t('onboarding.password')} type="password" autoComplete="current-password" required value={loginPassword} onChange={event => setLoginPassword(event.target.value)} />
      <Button type="submit" variant="contained" disabled={pending}>{t('onboarding.signIn')}</Button>
    </Box> : step === 'review' ? <Button variant="contained" disabled={pending} onClick={() => {
      void execute(async () => { await accountInvitationsApi.start(secret); setStep('setup') })
    }}>{t('onboarding.continue')}</Button> : <Box component="form" sx={{ display: 'grid', gap: 2 }} onSubmit={event => {
      event.preventDefault()
      if (!canSubmit) return
      void execute(async () => {
        await accountInvitationsApi.accept({ ...secret, acceptRelationship: requiresConsent && form.accepted,
          ...(passwordRequired ? { password: form.password, firstName: form.firstName, lastName: form.lastName, phone: form.phone } : {}) }, Boolean(relationship))
        setStep('success'); link.complete()
        if (relationship) await session.refreshAccounts()
      })
    }}>
      {passwordRequired && <>
        <TextField label={t('onboarding.firstName')} value={form.firstName} autoComplete="given-name" required onChange={event => setForm(previous => ({ ...previous, firstName: event.target.value }))} />
        <TextField label={t('onboarding.lastName')} value={form.lastName} autoComplete="family-name" required onChange={event => setForm(previous => ({ ...previous, lastName: event.target.value }))} />
        <TextField label={t('onboarding.phone')} value={form.phone} type="tel" autoComplete="tel" onChange={event => setForm(previous => ({ ...previous, phone: event.target.value }))} />
        <TextField label={t('onboarding.password')} type="password" autoComplete="new-password" required value={form.password}
          error={Boolean(form.password) && Boolean(passwordInvalid)} helperText={t('onboarding.passwordHelp')}
          slotProps={{ htmlInput: { minLength: 15, maxLength: 128 } }} onChange={event => setForm(previous => ({ ...previous, password: event.target.value }))} />
        <TextField label={t('onboarding.confirmPassword')} type="password" autoComplete="new-password" required value={form.confirm}
          error={Boolean(form.confirm) && Boolean(mismatch)} helperText={form.confirm && mismatch ? t('onboarding.passwordMismatch') : undefined}
          onChange={event => setForm(previous => ({ ...previous, confirm: event.target.value }))} />
      </>}
      {requiresConsent && <FormControlLabel control={<Checkbox checked={form.accepted} onChange={event => setForm(previous => ({ ...previous, accepted: event.target.checked }))} />}
        label={t('onboarding.acceptConsent', { administrator: info.administrator, building: info.building ?? t('onboarding.directory') })} />}
      <Button type="submit" variant="contained" disabled={!canSubmit} aria-busy={pending}>{t(!requiresConsent ? passwordRequired ? 'onboarding.createAccount' : 'onboarding.confirmEmail' : relationship ? 'onboarding.acceptAndLink' : passwordRequired ? 'onboarding.createAndAccept' : 'onboarding.confirmAndAccept')}</Button>
    </Box>}
  </>

  return <Box sx={{ minHeight: '100vh', display: 'grid', placeItems: 'center', p: 2 }}>
    <Paper lang={language} sx={{ width: 'min(100%, 520px)', p: { xs: 2, sm: 3 }, display: 'grid', gap: 2 }}>
      {(info || finished || !loading && !session.accountsLoading) && <>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 2 }}>
          <Typography variant="h4" sx={{ fontWeight: 800 }}>{t('app.title')}</Typography>
          <AccountLanguageSelect setup value={language} onChange={link.selectLanguage} />
        </Box>
        <Typography variant="h6">{t(relationship ? 'onboarding.reviewTitle' : 'onboarding.createTitle')}</Typography>
      </>}
      {error && <Alert severity="error" role="alert">{t(error)}</Alert>}
      {content}
    </Paper>
  </Box>
}
