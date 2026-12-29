import { MenuItem, TextField } from '@mui/material'
import { useTranslation } from 'react-i18next'
import { accountLanguage, accountLanguages, type AccountLanguage } from '../../i18n/accountLanguage'

type Props = {
  value: AccountLanguage
  onChange: (language: AccountLanguage) => void
  disabled?: boolean
  setup?: boolean
  label?: string
}

export default function AccountLanguageSelect({ value, onChange, disabled, setup = false, label }: Props) {
  const { t } = useTranslation()
  return <TextField select size="small" fullWidth={!setup} disabled={disabled}
    label={label ?? (setup ? t('layout.topbar.language', { lng: value }) : t('onboarding.invitationLanguage'))}
    value={value} onChange={event => onChange(accountLanguage(event.target.value))}
    sx={setup ? { minWidth: 112 } : { gridColumn: '1 / -1' }}>
    {accountLanguages.map(code => (
      <MenuItem key={code} value={code} lang={code}>{code.toUpperCase()}</MenuItem>
    ))}
  </TextField>
}
