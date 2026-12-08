import React from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { renderWithProviders } from '../../../tests/render'
import { RoleContext } from '../../contexts/RoleContext'
import { ApiError } from '../../services/apiClient'
import { accountInvitationsApi, type InvitationInspection } from '../../services/accountInvitationsApi'
import AccountCreation from './AccountCreation'

vi.mock('../../services/accountInvitationsApi', async original => ({
  ...await original<typeof import('../../services/accountInvitationsApi')>(),
  accountInvitationsApi: { inspect: vi.fn(), start: vi.fn(), accept: vi.fn() },
}))
const inspection: InvitationInspection = {
  purpose: 'ActivateAccount', email: 'invited@example.test', administrator: 'Building Admin', building: 'Building One',
  expiresAt: '2026-12-10T12:00:00Z', requiresSignIn: false, isTargetSession: false,
  firstName: 'Ion', lastName: 'Popescu', phone: null, apartments: ['Building One / — / 12'],
  requiresRelationshipAcceptance: true,
}
const guest: React.ContextType<typeof RoleContext> = {
  role: 'None', account: { id: '', name: '', email: '', systemRole: 'None', blockRoles: [], roles: [], defaultRole: 'None', token: '' },
  accounts: [], accountsError: null, accountsLoading: false, token: '', isAuthenticated: false,
  refreshAccounts: vi.fn().mockResolvedValue(undefined), login: vi.fn(), logout: vi.fn(), setRole: vi.fn(),
}
const renderPage = (session = guest, language: 'en' | 'ro' = 'en') => renderWithProviders(
  <MemoryRouter><RoleContext.Provider value={session}><AccountCreation /></RoleContext.Provider></MemoryRouter>, { language },
)
describe('AccountCreation', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.history.replaceState(null, '', '/create-account#invitationId=123&code=secret-email-token')
    vi.mocked(accountInvitationsApi.inspect).mockResolvedValue(inspection)
    vi.mocked(accountInvitationsApi.start).mockResolvedValue(true)
    vi.mocked(accountInvitationsApi.accept).mockResolvedValue(true)
  })
  it('inspects without consuming the invitation and removes its secret from the URL', async () => {
    renderPage()
    expect(await screen.findByDisplayValue('invited@example.test')).toHaveAttribute('readonly')
    expect(window.location.hash).toBe('')
    expect(accountInvitationsApi.start).not.toHaveBeenCalled()
    expect(accountInvitationsApi.accept).not.toHaveBeenCalled()
  })
  it('requires password validation and explicit consent before account creation', async () => {
    const user = userEvent.setup(); renderPage()
    await user.click(await screen.findByRole('button', { name: 'Continue' }))
    const submit = await screen.findByRole('button', { name: 'Create account and accept invitation' })
    expect(submit).toBeDisabled()
    await user.type(screen.getByLabelText(/^Password/, { selector: 'input[autocomplete="new-password"]' }), 'a private resident passphrase')
    await user.type(screen.getByLabelText('Confirm password', { exact: false }), 'different')
    await user.click(screen.getByRole('checkbox'))
    expect(submit).toBeDisabled()
    await user.clear(screen.getByLabelText('Confirm password', { exact: false }))
    await user.type(screen.getByLabelText('Confirm password', { exact: false }), 'a private resident passphrase')
    await user.click(submit)
    await waitFor(() => expect(accountInvitationsApi.accept).toHaveBeenCalledWith(expect.objectContaining({
      invitationId: '123', code: 'secret-email-token', password: 'a private resident passphrase', acceptRelationship: true,
    }), false))
    expect(await screen.findByText(/account setup is complete/)).toBeInTheDocument()
    expect(guest.login).not.toHaveBeenCalled()
  })
  it('explains existing-profile linking without offering password creation', async () => {
    vi.mocked(accountInvitationsApi.inspect).mockResolvedValue({ ...inspection, purpose: 'AcceptRelationship', requiresSignIn: true, isTargetSession: true })
    renderPage({ ...guest, isAuthenticated: true, account: { ...guest.account, id: 'target-user' } })
    expect(await screen.findByText(/keep your current account and password/)).toBeInTheDocument()
    const user = userEvent.setup(); await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(await screen.findByRole('button', { name: 'Accept and link profile' })).toBeDisabled()
    expect(screen.queryByLabelText('Confirm password')).not.toBeInTheDocument()
    await user.click(screen.getByRole('checkbox'))
    await user.click(screen.getByRole('button', { name: 'Accept and link profile' }))
    await waitFor(() => expect(accountInvitationsApi.accept).toHaveBeenCalledWith(expect.not.objectContaining({ password: expect.anything() }), true))
  })
  it('shows a Romanian invalid-link state without treating it as account creation', async () => {
    vi.mocked(accountInvitationsApi.inspect).mockRejectedValue(new ApiError('invalid', 400, 'INVITATION_INVALID_OR_EXPIRED'))
    renderPage(guest, 'ro')
    expect(await screen.findByText(/Solicită administratorului o invitație nouă/)).toBeInTheDocument()
    expect(accountInvitationsApi.accept).not.toHaveBeenCalled()
  })
})
