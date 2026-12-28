import { apiPost } from './apiClient'
import type { InvitationSecret } from './accountInvitationsApi'

export type AccountSecurityInspection = { purpose: 'ChangeEmail' | 'Recovery'; email: string; expiresAt: string }
export const accountSecurityApi = {
  requestEmailChange: (email: string, currentPassword: string, locale: string) => apiPost('/auth/email-change/request', { email, currentPassword, locale }),
  requestRecovery: (email: string, locale: string) => apiPost('/auth/recovery/request', { email, locale }),
  inspect: (secret: InvitationSecret, signal?: AbortSignal) => apiPost<InvitationSecret, AccountSecurityInspection>('/auth/security/inspect', secret, { signal }),
  accept: (secret: InvitationSecret, password?: string) => apiPost('/auth/security/accept', { ...secret, password }),
  changePassword: (currentPassword: string, password: string) => apiPost('/auth/password/change', { currentPassword, password }),
}
