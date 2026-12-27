import { MenuItem, TextField } from '@mui/material'
import { useTranslation } from 'react-i18next'
import { accountLanguage, type AccountLanguage } from '../../i18n/accountLanguage'

type Props = {
  value: AccountLanguage
  onChange: (language: AccountLanguage) => void
  disabled?: boolean
  setup?: boolean
}

export default function AccountLanguageSelect({ value, onChange, disabled, setup = false }: Props) {
  const { t } = useTranslation()
  return <TextField select size="small" fullWidth={!setup} disabled={disabled}
    label={setup ? t('layout.topbar.language', { lng: value }) : t('onboarding.invitationLanguage')}
    value={value} onChange={event => onChange(accountLanguage(event.target.value))}
    sx={setup ? { minWidth: 134 } : { gridColumn: '1 / -1' }}>
    <MenuItem value="ro" lang="ro">{t('onboarding.romanian')}</MenuItem>
    <MenuItem value="en" lang="en">{t('onboarding.english')}</MenuItem>
  </TextField>
}
