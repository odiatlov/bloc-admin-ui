import Tooltip from '@mui/material/Tooltip'
import { useTranslation } from 'react-i18next'
import StatusChip from '../shared/StatusChip'
import type { AccountInvitation } from '../../services/accountInvitationsApi'
import { invitationDate } from '../../services/accountInvitationsApi'

export default function InvitationStatusChip({ invitation }: { invitation: AccountInvitation }) {
  const { t, i18n } = useTranslation()
  const details = [t(`onboarding.statusHelp.${invitation.status}`),
    `${t('onboarding.expires')}: ${invitationDate(invitation.expiresAt, i18n.language)}`,
    invitation.nextRetryAt ? `${t('onboarding.nextRetry')}: ${invitationDate(invitation.nextRetryAt, i18n.language)}` : ''].filter(Boolean).join(' ')
  const colorStatus = invitation.status === 'Accepted' ? 'completed' : invitation.status === 'Failed' ? 'failed'
    : ['Expired', 'Revoked', 'Replaced'].includes(invitation.status) ? 'ended' : 'pending'
  return <Tooltip title={details} followCursor>
    <span tabIndex={0} aria-label={`${t(`onboarding.status.${invitation.status}`)}. ${details}`}>
      <StatusChip label={t(`onboarding.status.${invitation.status}`)} status={colorStatus} />
    </span>
  </Tooltip>
}
