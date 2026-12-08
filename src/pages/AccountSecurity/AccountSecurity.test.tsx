import React from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { renderWithProviders } from '../../../tests/render'
import { RoleContext } from '../../contexts/RoleContext'
import { accountSecurityApi } from '../../services/accountSecurityApi'
import AccountSecurity from './AccountSecurity'

vi.mock('../../services/accountSecurityApi', () => ({ accountSecurityApi: { requestRecovery: vi.fn(), inspect: vi.fn(), accept: vi.fn() } }))
vi.mock('../../services/apiClient', async original => ({ ...await original<typeof import('../../services/apiClient')>(), renewCsrf: vi.fn().mockResolvedValue(undefined) }))
const guest: React.ContextType<typeof RoleContext> = {
  role: 'None', account: { id: '', name: '', email: '', systemRole: 'None', blockRoles: [], roles: [], defaultRole: 'None', token: '' },
  accounts: [], accountsLoading: false, accountsError: null, token: '', isAuthenticated: false,
  logout: vi.fn().mockResolvedValue(undefined), refreshAccounts: vi.fn().mockResolvedValue(undefined), login: vi.fn(), setRole: vi.fn(),
}
const renderPage = (mode: 'recovery' | 'confirm', language: 'en' | 'ro' = 'en') => renderWithProviders(
  <MemoryRouter><RoleContext.Provider value={guest}><AccountSecurity mode={mode} /></RoleContext.Provider></MemoryRouter>, { language },
)
describe('AccountSecurity', () => {
  beforeEach(() => {
    vi.clearAllMocks(); window.history.replaceState(null, '', '/reset-password#invitationId=request&code=test-security-secret')
    vi.mocked(accountSecurityApi.requestRecovery).mockResolvedValue(true)
    vi.mocked(accountSecurityApi.accept).mockResolvedValue(true)
  })
  it('uses a generic recovery response and does not change credentials on request', async () => {
    const user = userEvent.setup(); renderPage('recovery')
    await user.type(screen.getByLabelText(/Email address/), 'unknown@example.test')
    await user.click(screen.getByRole('button', { name: 'Send recovery email' }))
    expect(await screen.findByText(/If the address belongs to an eligible account/)).toBeInTheDocument()
    expect(accountSecurityApi.accept).not.toHaveBeenCalled()
    expect(guest.logout).not.toHaveBeenCalled()
  })
  it('requires matching valid passwords and an explicit submit to consume a recovery link', async () => {
    vi.mocked(accountSecurityApi.inspect).mockResolvedValue({ purpose: 'Recovery', email: 'recipient@example.test', expiresAt: '2026-12-09T12:00:00Z' })
    const user = userEvent.setup(); renderPage('confirm')
    const submit = await screen.findByRole('button', { name: 'Reset password' }); expect(submit).toBeDisabled()
    expect(window.location.hash).toBe('')
    expect(accountSecurityApi.accept).not.toHaveBeenCalled()
    await user.type(screen.getByLabelText(/^New password/), 'a private replacement passphrase')
    await user.type(screen.getByLabelText(/^Confirm password/), 'a private replacement passphrase')
    await user.click(submit)
    await waitFor(() => expect(accountSecurityApi.accept).toHaveBeenCalledWith({ invitationId: 'request', code: 'test-security-secret' }, 'a private replacement passphrase'))
    expect(await screen.findByText(/All previous sessions have been revoked/)).toBeInTheDocument()
  })
  it('explains email-change revocation in Romanian and never requests a replacement password', async () => {
    vi.mocked(accountSecurityApi.inspect).mockResolvedValue({ purpose: 'ChangeEmail', email: 'new@example.test', expiresAt: '2026-12-09T12:00:00Z' })
    renderPage('confirm', 'ro')
    expect(await screen.findByRole('button', { name: 'Confirmă noul email' })).toBeEnabled()
    expect(screen.getByText(/deconectează toate sesiunile existente/)).toBeInTheDocument()
    expect(screen.queryByLabelText('Parola nouă')).not.toBeInTheDocument()
    expect(accountSecurityApi.accept).not.toHaveBeenCalled()
  })
})
