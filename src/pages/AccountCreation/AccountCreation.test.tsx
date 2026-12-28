import React from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { BrowserRouter, MemoryRouter } from 'react-router-dom'
import { renderWithProviders } from '../../../tests/render'
import { RoleContext, RoleProvider } from '../../contexts/RoleContext'
import PublicAccountLinkProvider from '../../contexts/PublicAccountLinkContext'
import { authApi } from '../../services/authApi'
import { ApiError } from '../../services/apiClient'
import { accountInvitationsApi, type InvitationInspection } from '../../services/accountInvitationsApi'
import AccountCreation from './AccountCreation'

vi.mock('../../services/authApi', () => ({ authApi: { me: vi.fn(), login: vi.fn(), logout: vi.fn() } }))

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
  <MemoryRouter initialEntries={[window.location.pathname + window.location.hash]}><PublicAccountLinkProvider>
    <RoleContext.Provider value={session}><AccountCreation /></RoleContext.Provider>
  </PublicAccountLinkProvider></MemoryRouter>, { language },
)
describe('AccountCreation', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.history.replaceState(null, '', '/create-account#invitationId=123&code=secret-email-token')
    vi.mocked(accountInvitationsApi.inspect).mockResolvedValue(inspection)
    vi.mocked(accountInvitationsApi.start).mockResolvedValue(true)
    vi.mocked(accountInvitationsApi.accept).mockResolvedValue(true)
    vi.mocked(authApi.me).mockRejectedValue(new ApiError('Not signed in', 401))
    vi.mocked(authApi.logout).mockResolvedValue()
  })
  it('keeps the original link when the real session provider remounts the page after its initial anonymous response', async () => {
    renderWithProviders(<BrowserRouter><PublicAccountLinkProvider><RoleProvider>
      <AccountCreation />
    </RoleProvider></PublicAccountLinkProvider></BrowserRouter>)
    expect(await screen.findByDisplayValue('invited@example.test')).toBeInTheDocument()
    expect(accountInvitationsApi.inspect).toHaveBeenCalledWith({ invitationId: '123', code: 'secret-email-token' }, expect.any(AbortSignal))
    expect(window.location.hash).toBe('')
  })
  it('keeps the link through explicit SuperAdmin sign-out while clearing the authenticated session', async () => {
    vi.mocked(authApi.me).mockResolvedValue({ ...guest.account, id: 'platform-user', name: 'Platform operator',
      systemRole: 'SuperAdmin', roles: ['SuperAdmin'], defaultRole: 'SuperAdmin' })
    renderWithProviders(<BrowserRouter><PublicAccountLinkProvider><RoleProvider>
      <AccountCreation />
    </RoleProvider></PublicAccountLinkProvider></BrowserRouter>)
    expect(await screen.findByText(/You are already signed in/)).toBeInTheDocument()
    const user = userEvent.setup()
    await user.click(screen.getByRole('combobox', { name: 'Language' }))
    await user.click(screen.getByRole('option', { name: 'RO' }))
    await user.click(screen.getByRole('button', { name: 'Deconectare' }))
    expect(await screen.findByDisplayValue('invited@example.test')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Continuă' })).toBeVisible()
    expect(authApi.logout).toHaveBeenCalledOnce()
    expect(accountInvitationsApi.accept).not.toHaveBeenCalled()
  })
  it('inspects without consuming the invitation and removes its secret from the URL', async () => {
    renderPage()
    expect(await screen.findByDisplayValue('invited@example.test')).toHaveAttribute('readonly')
    expect(window.location.hash).toBe('')
    expect(accountInvitationsApi.start).not.toHaveBeenCalled()
    expect(accountInvitationsApi.accept).not.toHaveBeenCalled()
  })
  it('uses the invitation language and switches during setup without losing entered data or repeating requests', async () => {
    const user = userEvent.setup()
    vi.mocked(accountInvitationsApi.inspect).mockResolvedValue({ ...inspection, locale: 'ro' })
    renderPage(guest, 'en')
    await user.click(await screen.findByRole('button', { name: 'Continuă' }))
    expect(screen.getByRole('heading', { name: 'BlocAdmin' })).toBeVisible()
    const name = screen.getByRole('textbox', { name: /Prenume/ })
    await user.clear(name)
    await user.type(name, 'Ana')
    await user.type(screen.getByLabelText(/^Confirmă parola/), 'sample password')
    await user.click(screen.getByRole('checkbox'))
    const language = screen.getByRole('combobox', { name: 'Limba' })
    expect(language).toHaveTextContent(/^RO$/)
    await user.click(language)
    expect(screen.getAllByRole('option').map(option => option.textContent)).toEqual(['EN', 'RO'])
    await user.click(screen.getByRole('option', { name: 'EN' }))
    expect(screen.getByRole('combobox', { name: 'Language' })).toHaveTextContent(/^EN$/)
    expect(screen.getByRole('heading', { name: 'BlockAdmin' })).toBeVisible()
    expect(screen.getByRole('textbox', { name: /First name/ })).toHaveValue('Ana')
    expect(screen.getByLabelText(/^Confirm password/)).toHaveValue('sample password')
    expect(screen.getByRole('checkbox')).toBeChecked()
    expect(screen.getByRole('button', { name: 'Create account and accept invitation' })).toBeDisabled()
    expect(accountInvitationsApi.inspect).toHaveBeenCalledOnce()
    expect(accountInvitationsApi.start).toHaveBeenCalledOnce()
    expect(accountInvitationsApi.accept).not.toHaveBeenCalled()
    expect(localStorage.getItem('appLanguage')).toBeNull()
  })
  it('opens an English relationship invitation in English on a Romanian device and allows Romanian review', async () => {
    vi.mocked(accountInvitationsApi.inspect).mockResolvedValue({ ...inspection, locale: 'en', purpose: 'AcceptRelationship', requiresSignIn: true })
    const user = userEvent.setup()
    renderPage(guest, 'ro')
    expect(await screen.findByText(/keep your current account and password/)).toBeVisible()
    await user.click(screen.getByRole('combobox', { name: 'Language' }))
    await user.click(screen.getByRole('option', { name: 'RO' }))
    expect(screen.getByRole('heading', { name: 'Verifică invitația de asociere' })).toBeVisible()
    expect(accountInvitationsApi.inspect).toHaveBeenCalledOnce()
    expect(accountInvitationsApi.start).not.toHaveBeenCalled()
  })
  it('explains how to reopen the original email after a reload without claiming the invitation is invalid', async () => {
    const firstVisit = renderPage()
    await screen.findByDisplayValue('invited@example.test')
    expect(window.location.hash).toBe('')
    firstVisit.unmount()
    renderPage(guest, 'ro')
    expect(await screen.findByText(/Linkul complet al invitației lipsește/)).toBeInTheDocument()
    expect(screen.queryByText(/Solicită administratorului o invitație nouă/)).not.toBeInTheDocument()
    expect(accountInvitationsApi.inspect).toHaveBeenCalledTimes(1)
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
  it('retains the original encoded link during the Development StrictMode lifecycle', async () => {
    window.history.replaceState(null, '', '/create-account#invitationId=123&code=nonce.token%2B%2F%3D%3D')
    renderWithProviders(<React.StrictMode><MemoryRouter initialEntries={[window.location.pathname + window.location.hash]}><PublicAccountLinkProvider><RoleContext.Provider value={guest}>
      <AccountCreation />
    </RoleContext.Provider></PublicAccountLinkProvider></MemoryRouter></React.StrictMode>)
    expect(await screen.findByDisplayValue('invited@example.test')).toBeInTheDocument()
    expect(accountInvitationsApi.inspect).toHaveBeenCalledWith({ invitationId: '123', code: 'nonce.token+/==' }, expect.any(AbortSignal))
    expect(window.location.hash).toBe('')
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
  it('translates the failed inspection and keeps the selected language after retry', async () => {
    const user = userEvent.setup()
    vi.mocked(accountInvitationsApi.inspect).mockRejectedValueOnce(new ApiError('offline', 503))
      .mockResolvedValueOnce({ ...inspection, locale: 'en' })
    renderPage(guest, 'en')
    await user.click(await screen.findByRole('combobox', { name: 'Language' }))
    await user.click(screen.getByRole('option', { name: 'RO' }))
    expect(screen.getByText('Informațiile nu sunt disponibile')).toBeVisible()
    expect(accountInvitationsApi.inspect).toHaveBeenCalledOnce()
    await user.click(screen.getByRole('button', { name: 'Reîncearcă' }))
    expect(await screen.findByRole('button', { name: 'Continuă' })).toBeVisible()
    expect(accountInvitationsApi.inspect).toHaveBeenCalledTimes(2)
    expect(accountInvitationsApi.accept).not.toHaveBeenCalled()
  })
  it('shows a Romanian invalid-link state without treating it as account creation', async () => {
    vi.mocked(accountInvitationsApi.inspect).mockRejectedValue(new ApiError('invalid', 400, 'INVITATION_INVALID_OR_EXPIRED'))
    renderPage(guest, 'ro')
    expect(await screen.findByText(/Solicită administratorului o invitație nouă/)).toBeInTheDocument()
    expect(accountInvitationsApi.accept).not.toHaveBeenCalled()
  })
})
