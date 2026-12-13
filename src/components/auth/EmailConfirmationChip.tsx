import Tooltip from '@mui/material/Tooltip'
import { useTranslation } from 'react-i18next'
import StatusChip from '../shared/StatusChip'

export default function EmailConfirmationChip({ confirmed }: { confirmed: boolean }) {
  const { t } = useTranslation()
  return <Tooltip title={t(confirmed ? 'onboarding.emailConfirmedHelp' : 'onboarding.emailUnconfirmedHelp')}>
    <span tabIndex={0}>
      <StatusChip status={confirmed ? 'active' : 'inactive'}
        label={t(confirmed ? 'onboarding.emailConfirmed' : 'onboarding.emailUnconfirmed')} />
    </span>
  </Tooltip>
}
