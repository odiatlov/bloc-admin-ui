import { apiGet, apiPost } from '../../../services/apiClient'
import type { AccountInvitation } from '../../../services/accountInvitationsApi'
import type { InvitationOperations } from '../../../components/auth/AccountInvitationsPanel'

export const userActivationOperations = (userId: string): InvitationOperations => {
  const path = `/super-admin/users/${userId}/activation-invitations`
  return {
    list: signal => apiGet<AccountInvitation[]>(path, signal),
    send: request => apiPost(path, { email: request.email, locale: request.locale === 'ro' ? 'ro' : 'en', confirmEmailChange: request.confirmEmailChange === true }),
    resend: (id, locale) => apiPost(`${path}/${id}/resend`, { locale }),
    revoke: id => apiPost(`${path}/${id}/revoke`, {}),
  }
}
