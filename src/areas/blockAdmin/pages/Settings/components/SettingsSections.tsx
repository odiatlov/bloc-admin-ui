import React from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Checkbox from '@mui/material/Checkbox'
import CircularProgress from '@mui/material/CircularProgress'
import FormControlLabel from '@mui/material/FormControlLabel'
import Paper from '@mui/material/Paper'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import Button from '@mui/material/Button'
import { Link } from 'react-router-dom'
import AccountLanguageSelect from '../../../../../components/auth/AccountLanguageSelect'
import { useTranslation } from 'react-i18next'
import LoadErrorState from '../../../../../components/shared/LoadErrorState'
import { RoleContext } from '../../../../../contexts/RoleContext'
import { personsApi } from '../../../../../services/personsApi'
import type { PersonResponse } from '../../../../../types/management'
import BlockFinanceSettings from './BlockFinanceSettings'

type SettingsSectionsProps = {
  mode: 'admin' | 'resident'
  residentSaveSignal?: number
  onResidentSaveStateChange?: (state: { canSave: boolean; isSaving: boolean }) => void
}

function DefaultLanguageField({ disabled }: { disabled?: boolean }) {
  const { t } = useTranslation()
  const { languagePreference } = React.useContext(RoleContext)
  if (!languagePreference) return null
  const { value, save, pending, failed } = languagePreference
  return <Box sx={{ display: 'grid', gap: 1 }}>
    <AccountLanguageSelect label={t('settings.fields.language')} value={value}
      disabled={disabled || pending} onChange={next => { void save(next) }} />
    {failed && <Alert severity="error">{t('settings.fields.languageSaveFailed')}</Alert>}
  </Box>
}

const ResidentSettings: React.FC<Omit<SettingsSectionsProps, 'mode'>> = ({ residentSaveSignal = 0, onResidentSaveStateChange }) => {
  const { t } = useTranslation()
  const { account, refreshAccounts, languagePreference } = React.useContext(RoleContext)
  const [residentProfile, setResidentProfile] = React.useState<PersonResponse | null>(null)
  const [residentProfileForm, setResidentProfileForm] = React.useState({ firstName: '', lastName: '', email: '', phone: '' })
  const [isResidentProfileLoading, setIsResidentProfileLoading] = React.useState(Boolean(account.personId))
  const [profileLoadFailed, setProfileLoadFailed] = React.useState(false)
  const [residentProfileError, setResidentProfileError] = React.useState<string | null>(null)
  const [isResidentProfileSaving, setIsResidentProfileSaving] = React.useState(false)
  const [retry, setRetry] = React.useState(0)
  React.useEffect(() => {
    if (!account.personId) return
    const request = new AbortController()
    personsApi.getById(account.personId, request.signal).then((resident) => {
      if (request.signal.aborted) return
      setProfileLoadFailed(false)
      setResidentProfile(resident)
      setResidentProfileForm({ firstName: resident.firstName, lastName: resident.lastName, email: resident.email ?? account.email, phone: resident.phone ?? '' })
      setResidentProfileError(null)
    }).catch(() => { if (!request.signal.aborted) setProfileLoadFailed(true) })
      .finally(() => { if (!request.signal.aborted) setIsResidentProfileLoading(false) })
    return () => request.abort()
  }, [account.email, account.personId, retry])
  const hasValidResidentProfileEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(residentProfileForm.email.trim())
  const canSaveResidentProfile = Boolean(residentProfile && !profileLoadFailed && !isResidentProfileLoading && !languagePreference?.pending
    && residentProfileForm.firstName.trim() && residentProfileForm.lastName.trim() && hasValidResidentProfileEmail && !isResidentProfileSaving)
  React.useEffect(() => { onResidentSaveStateChange?.({ canSave: canSaveResidentProfile, isSaving: isResidentProfileSaving }) }, [canSaveResidentProfile, isResidentProfileSaving, onResidentSaveStateChange])
  const saveResidentProfile = React.useCallback(async () => {
    if (!residentProfile || !canSaveResidentProfile) return
    setIsResidentProfileSaving(true); setResidentProfileError(null)
    try {
      const nextProfile = await personsApi.updateProfile(residentProfile.id, { firstName: residentProfileForm.firstName.trim(), lastName: residentProfileForm.lastName.trim(), email: residentProfileForm.email.trim(), phone: residentProfileForm.phone })
      setResidentProfile(nextProfile)
      setResidentProfileForm({ firstName: nextProfile.firstName, lastName: nextProfile.lastName, email: nextProfile.email ?? residentProfileForm.email.trim(), phone: nextProfile.phone ?? '' })
      await refreshAccounts()
    } catch (error) { setResidentProfileError(error instanceof Error ? error.message : t('settings.resident.profileSaveFailed')) }
    finally { setIsResidentProfileSaving(false) }
  }, [canSaveResidentProfile, refreshAccounts, residentProfile, residentProfileForm, t])
  const lastResidentSaveSignal = React.useRef(residentSaveSignal)
  React.useEffect(() => {
    if (residentSaveSignal === lastResidentSaveSignal.current) return
    lastResidentSaveSignal.current = residentSaveSignal
    void saveResidentProfile()
  }, [residentSaveSignal, saveResidentProfile])
  return <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 2fr) minmax(280px, 1fr)' }, gap: 2, alignItems: 'stretch' }}>
    <Paper sx={{ p: 2, display: 'grid', gap: 2 }}>
      <Typography variant="h6">{t('settings.resident.profile')}</Typography>
      {isResidentProfileLoading ? <Box sx={{ display: 'grid', gap: 1.5, justifyItems: 'center', py: 2 }}><CircularProgress size={28} /><Typography color="text.secondary">{t('settings.resident.profileLoading')}</Typography></Box>
        : profileLoadFailed ? <LoadErrorState helperText={t('settings.resident.profileLoadFailed')} onRetry={() => { setIsResidentProfileLoading(true); setRetry((value) => value + 1) }} /> : <>
          {residentProfileError && <Alert severity="error">{residentProfileError}</Alert>}
          <TextField label={t('persons.fields.firstName')} value={residentProfileForm.firstName} onChange={(event) => setResidentProfileForm((value) => ({ ...value, firstName: event.target.value }))} />
          <TextField label={t('persons.fields.lastName')} value={residentProfileForm.lastName} onChange={(event) => setResidentProfileForm((value) => ({ ...value, lastName: event.target.value }))} />
          <TextField label={t('onboarding.phone')} type="tel" value={residentProfileForm.phone} slotProps={{ htmlInput: { maxLength: 50 } }} onChange={event => setResidentProfileForm(value => ({ ...value, phone: event.target.value }))} />
          <TextField label={t('settings.fields.email')} type="email" value={residentProfileForm.email} slotProps={{ input: { readOnly: true } }} helperText={t('accountSecurity.emailHelp')} />
        </>}
      <DefaultLanguageField disabled={isResidentProfileSaving} />
      {!isResidentProfileLoading && !profileLoadFailed && (
        <Button component={Link} to="/account/security">{t('accountSecurity.changeEmail')}</Button>
      )}
    </Paper>
    <Paper sx={{ p: 2 }}><Typography variant="h6">{t('settings.sections.notifications')}</Typography><FormControlLabel control={<Checkbox defaultChecked />} label={t('settings.fields.emailNotifications')} /><FormControlLabel control={<Checkbox defaultChecked />} label={t('settings.fields.paymentReminders')} /><FormControlLabel control={<Checkbox defaultChecked />} label={t('settings.fields.maintenanceNotifications')} /></Paper>
  </Box>
}

const SettingsSections: React.FC<SettingsSectionsProps> = ({ mode, ...props }) => {
  const { account } = React.useContext(RoleContext)
  return mode === 'admin' ? <>
    <Paper sx={{ p: 2 }}><Box sx={{ maxWidth: 360 }}><DefaultLanguageField /></Box></Paper>
    <BlockFinanceSettings />
  </> : <ResidentSettings key={account.personId ?? account.id} {...props} />
}
export default SettingsSections
