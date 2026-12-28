import { apiGet, apiPost } from './apiClient'
import type { AccountLanguage } from '../i18n/accountLanguage'

export type InvitationStatus = 'Queued' | 'Sent' | 'Failed' | 'SettingUp' | 'Accepted' | 'Expired' | 'Revoked' | 'Replaced'
export type AccountInvitation = {
  locale?: AccountLanguage
  id: string; status: InvitationStatus; createdAt: string; expiresAt: string; setupStartedAt: string | null
  sentAt: string | null; nextRetryAt: string | null; resendAvailableAt: string; canResend: boolean
}
export type InvitationSecret = { invitationId: string; code: string }
export type InvitationInspection = {
  locale?: AccountLanguage
  purpose: 'ActivateAccount' | 'AcceptRelationship' | 'ConfirmEmail'; email: string; administrator: string
  building: string | null; expiresAt: string; requiresSignIn: boolean; isTargetSession: boolean
  firstName: string; lastName: string; phone: string | null; apartments: string[]
  requiresRelationshipAcceptance: boolean
}
export type AcceptInvitation = InvitationSecret & {
  password?: string; firstName?: string; lastName?: string; phone?: string; acceptRelationship: boolean
}
export const accountInvitationsApi = {
  list: (personId: string, signal?: AbortSignal) => apiGet<AccountInvitation[]>(`/persons/${personId}/account-invitations`, signal),
  send: (personId: string, request: { email: string; locale: AccountLanguage; blockId?: string }) =>
    apiPost<typeof request, AccountInvitation>(`/persons/${personId}/account-invitations`, request),
  resend: (personId: string, id: string, locale?: AccountLanguage) => apiPost<object, AccountInvitation>(`/persons/${personId}/account-invitations/${id}/resend`, { locale }),
  revoke: (personId: string, id: string) => apiPost<object, boolean>(`/persons/${personId}/account-invitations/${id}/revoke`, {}),
  inspect: (secret: InvitationSecret, signal?: AbortSignal) => apiPost<InvitationSecret, InvitationInspection>('/auth/invitations/inspect', secret, { signal }),
  start: (secret: InvitationSecret) => apiPost<InvitationSecret, boolean>('/auth/invitations/start', secret),
  accept: (request: AcceptInvitation, relationship: boolean) => apiPost<AcceptInvitation, boolean>(relationship
    ? `/auth/relationship-invitations/${request.invitationId}/accept` : '/auth/activation/accept', request),
}

export const invitationDate = (value: string, language: string) => new Intl.DateTimeFormat(language, {
  year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZoneName: 'short',
}).format(new Date(value.endsWith('Z') || /[+-]\d\d:\d\d$/.test(value) ? value : value + 'Z'))
