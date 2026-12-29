import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../tests/render'
import { RoleContext } from '../../contexts/RoleContext'
import Login from './Login'
import type { ContextType } from 'react'
function setup() {
  const account: ContextType<typeof RoleContext>['account'] = { id: '', name: '', email: '', roles: [], blockRoles: [], systemRole: 'None', defaultRole: 'None', token: '' }
  const login = vi.fn().mockRejectedValue(new Error('failed'))
  renderWithProviders(<RoleContext.Provider value={{ account, accounts: [], role: 'None', token: '', isAuthenticated: false,
    accountsLoading: false, accountsError: null, refreshAccounts: vi.fn(), login, logout: vi.fn(), setRole: vi.fn() }}>
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><Login /></MemoryRouter>
  </RoleContext.Provider>)
  return login
}
describe('Login', () => {
  const initialDocumentLanguage = document.documentElement.lang
  afterEach(() => {
    vi.restoreAllMocks()
    localStorage.removeItem('appLanguage')
    document.documentElement.lang = initialDocumentLanguage
  })

  it('ignores a language left in browser storage by a previous user', async () => {
    localStorage.setItem('appLanguage', 'ro')
    setup()
    expect(await screen.findByRole('combobox', { name: 'Language' })).toHaveTextContent(/^EN$/)
    expect(screen.getByRole('button', { name: 'Login' })).toBeVisible()
  })

  it('switches only the login form language and preserves the saved default and credentials', async () => {
    localStorage.setItem('appLanguage', 'en')
    const login = setup()
    const user = userEvent.setup()
    const email = screen.getByRole('textbox', { name: 'Email' })
    await user.type(email, 'pilot@example.test')
    await user.type(screen.getByLabelText(/^Password/), 'sample password')
    const language = screen.getByRole('combobox', { name: 'Language' })
    expect(language).toHaveTextContent(/^EN$/)
    await user.click(language)
    expect(screen.getAllByRole('option').map(option => option.textContent)).toEqual(['EN', 'RO'])
    await user.click(screen.getByRole('option', { name: 'RO' }))
    expect(await screen.findByRole('combobox', { name: 'Limba' })).toHaveTextContent(/^RO$/)
    expect(screen.getByRole('heading', { name: 'BlocAdmin' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Autentificare' })).toBeVisible()
    expect(email).toHaveValue('pilot@example.test')
    expect(screen.getByLabelText(/^Parolă/)).toHaveValue('sample password')
    expect(localStorage.getItem('appLanguage')).toBe('en')
    expect(screen.getByRole('button', { name: 'Autentificare' }).closest('form')).toHaveAttribute('lang', 'ro')
    await user.click(screen.getByRole('combobox', { name: 'Limba' }))
    await user.click(screen.getByRole('option', { name: 'EN' }))
    expect(await screen.findByRole('heading', { name: 'BlockAdmin' })).toBeVisible()
    expect(login).not.toHaveBeenCalled()

    // Load the same initialization module that runs on a new visit.
    const { default: startup } = await import('../../i18n')
    expect(startup.language).toBe('ro')
    expect(startup.t('settings.fields.language')).toBe('Limba prestabilită')
    expect(document.documentElement.lang).toBe('ro')
  })

  it('allows language changes when storage is blocked', async () => {
    const blocked = () => { throw new DOMException('Storage blocked', 'SecurityError') }
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked)
    setup()
    const user = userEvent.setup()
    await user.click(screen.getByRole('combobox', { name: 'Language' }))
    await user.click(screen.getByRole('option', { name: 'RO' }))
    expect(await screen.findByRole('button', { name: 'Autentificare' })).toBeVisible()
  })

  it('preserves password whitespace and case and clears the password after failure', async () => {
    const login = setup()
    const user = userEvent.setup()
    await user.type(screen.getByRole('textbox', { name: 'Email' }), 'pilot@example.test')
    const password = screen.getByLabelText(/^Password/)
    await user.type(password, '  A unique passphrase  ')
    expect(password).toHaveAttribute('autocomplete', 'current-password')
    await user.click(screen.getByRole('button', { name: 'Login' }))
    expect(login).toHaveBeenCalledWith('pilot@example.test', '  A unique passphrase  ')
    expect(await screen.findByRole('alert')).toHaveTextContent('Sign-in failed')
    expect(password).toHaveValue('')
  })
})
