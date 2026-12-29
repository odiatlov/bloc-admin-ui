import { useContext, useState } from 'react'
import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useTranslation } from 'react-i18next'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { residentContext } from '../../../../../../tests/financeFixtures'
import { renderWithProviders } from '../../../../../../tests/render'
import Topbar from '../../../../../components/layout/topbar/Topbar'
import ProtectedRoute from '../../../../../app/routes/ProtectedRoute'
import LogoutConfirmButton from '../../../../../components/shared/LogoutConfirmButton'
import { RoleContext, RoleProvider } from '../../../../../contexts/RoleContext'
import Login from '../../../../../pages/Login/Login'
import { authApi } from '../../../../../services/authApi'
import { financeApi } from '../../../../../services/financeApi'
import { personsApi } from '../../../../../services/personsApi'
import type { PersonResponse } from '../../../../../types/management'
import Settings from '../Settings'
import SettingsSections from './SettingsSections'

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.removeItem('appLanguage')
  localStorage.removeItem('blocadmin:session-change')
})

const profile: PersonResponse = {
  id: residentContext.account.personId!, userId: residentContext.account.id,
  firstName: 'Ana', lastName: 'Pop', fullName: 'Ana Pop', phone: null, email: residentContext.account.email,
  hasRegisteredAccount: true, canDeleteUnlinkedProfile: false, roles: ['Resident'], status: 'active',
  apartmentCount: 0, apartments: [], blocks: [], adminAccounts: [], wasExistingIdentity: true,
  createdAt: '2026-01-01', updatedAt: '2026-01-01',
}

it('keeps the saved default and unsaved edits when the top bar changes the display language', async () => {
  vi.spyOn(authApi, 'me').mockResolvedValue({ ...residentContext.account, preferredLanguage: 'ro' })
  const languageSave = vi.spyOn(authApi, 'setPreferredLanguage').mockImplementation(async next => next)
  const load = vi.spyOn(personsApi, 'getById').mockResolvedValue(profile)
  const save = vi.spyOn(personsApi, 'updateProfile')
  const user = userEvent.setup()
  renderWithProviders(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
    <RoleProvider><ProtectedRoute permission="dashboard"><>
      <Topbar />
      <SettingsSections mode="resident" />
    </></ProtectedRoute></RoleProvider>
  </MemoryRouter>, { language: 'ro', mode: 'dark' })

  await user.type(await screen.findByRole('textbox', { name: 'Prenume' }), ' Maria')
  const select = screen.getByRole('combobox', { name: 'Limba prestabilită' })
  expect(select).toHaveTextContent(/^RO$/)
  await user.click(select)
  await user.click(screen.getByRole('option', { name: 'EN' }))
  const preference = await screen.findByRole('combobox', { name: 'Default language' })
  expect(preference).toHaveTextContent(/^EN$/)
  const topbar = screen.getByRole('combobox', { name: 'language-select' })
  expect(topbar).toHaveTextContent(/^EN$/)
  expect(screen.getByRole('textbox', { name: 'First name' })).toHaveValue('Ana Maria')
  const changeEmail = screen.getByRole('link', { name: 'Change login email' })
  expect(changeEmail).toHaveAttribute('href', '/account/security')
  expect(preference.compareDocumentPosition(changeEmail) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(languageSave).toHaveBeenLastCalledWith('en')

  await user.click(topbar)
  await user.click(screen.getByRole('option', { name: 'RO' }))
  const savedLanguage = await screen.findByRole('combobox', { name: 'Limba prestabilită' })
  expect(savedLanguage).toHaveTextContent(/^EN$/)
  expect(topbar).toHaveTextContent(/^RO$/)
  expect(screen.getByRole('textbox', { name: 'Prenume' })).toHaveValue('Ana Maria')
  expect(languageSave).toHaveBeenCalledOnce()

  // Explicitly saving the language currently displayed must still update the preference.
  await user.click(savedLanguage)
  await user.click(screen.getByRole('option', { name: 'RO' }))
  expect(savedLanguage).toHaveTextContent(/^RO$/)
  expect(languageSave).toHaveBeenLastCalledWith('ro')
  expect(localStorage.getItem('appLanguage')).toBeNull()
  expect(load).toHaveBeenCalledOnce()
  expect(save).not.toHaveBeenCalled()
})

function DashboardEntry() {
  const { role } = useContext(RoleContext)
  const { i18n, t } = useTranslation()
  const [firstLanguage] = useState(i18n.language)
  return <><Topbar /><h1>{role} {firstLanguage} {t('app.title')}</h1></>
}

it.each(['Admin', 'Resident'] as const)('opens the %s dashboard in saved English after logout and Romanian sign-in', async role => {
  let preferredLanguage: 'ro' | 'en' = 'ro'
  vi.spyOn(authApi, 'me').mockImplementation(async () => ({ ...residentContext.account, preferredLanguage }))
  const languageSave = vi.spyOn(authApi, 'setPreferredLanguage').mockImplementation(async next => {
    preferredLanguage = next
    return next
  })
  vi.spyOn(authApi, 'logout').mockResolvedValue()
  vi.spyOn(authApi, 'login').mockImplementation(async () => ({
    ...residentContext.account, roles: ['Resident', 'Admin'], defaultRole: role, preferredLanguage,
  }))
  vi.spyOn(personsApi, 'getById').mockResolvedValue(profile)
  const save = vi.spyOn(personsApi, 'updateProfile').mockResolvedValue(profile)
  const user = userEvent.setup()
  renderWithProviders(<MemoryRouter initialEntries={['/admin/settings']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
    <RoleProvider><Routes>
      <Route path="/admin/settings" element={<ProtectedRoute permission="dashboard">
        <><Topbar /><Settings /><LogoutConfirmButton /></>
      </ProtectedRoute>} />
      <Route path="/login" element={<Login />} />
      <Route path="/admin/dashboard" element={<ProtectedRoute permission="dashboard"><DashboardEntry /></ProtectedRoute>} />
    </Routes></RoleProvider>
  </MemoryRouter>, { language: 'ro' })

  await user.click(await screen.findByRole('combobox', { name: 'Limba prestabilită' }))
  await user.click(screen.getByRole('option', { name: 'EN' }))
  await user.click(await screen.findByRole('button', { name: 'Save' }))
  await waitFor(() => expect(save).toHaveBeenCalledOnce())
  await user.click(await screen.findByRole('combobox', { name: 'language-select' }))
  await user.click(screen.getByRole('option', { name: 'RO' }))
  await user.click(await screen.findByRole('button', { name: 'Deconectare' }))
  await user.click(screen.getByRole('button', { name: 'Da, deconectează-mă' }))

  await user.click(await screen.findByRole('combobox', { name: 'Language' }))
  await user.click(screen.getByRole('option', { name: 'RO' }))
  await user.type(screen.getByRole('textbox', { name: 'Email' }), residentContext.account.email)
  await user.type(screen.getByLabelText(/^Parolă/), 'sample password')
  await user.click(screen.getByRole('button', { name: 'Autentificare' }))

  expect(await screen.findByRole('heading', { name: `${role} en BlockAdmin` })).toBeVisible()
  expect(screen.getByRole('combobox', { name: 'language-select' })).toHaveTextContent(/^EN$/)
  expect(languageSave).toHaveBeenCalledOnce()
  expect(languageSave).toHaveBeenCalledWith('en')
  expect(localStorage.getItem('appLanguage')).toBeNull()
})

it('restores each account language from the server before rendering the dashboard', async () => {
  localStorage.setItem('appLanguage', 'ro')
  vi.spyOn(authApi, 'me')
    .mockResolvedValueOnce({ ...residentContext.account, preferredLanguage: 'en' })
    .mockResolvedValueOnce({ ...residentContext.account, id: 'another-account', preferredLanguage: 'ro' })
  renderWithProviders(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
    <RoleProvider><ProtectedRoute permission="dashboard"><DashboardEntry /></ProtectedRoute></RoleProvider>
  </MemoryRouter>, { language: 'ro' })
  expect(await screen.findByRole('heading', { name: 'Resident en BlockAdmin' })).toBeVisible()
  await act(async () => {
    window.dispatchEvent(new StorageEvent('storage', { key: 'blocadmin:session-change', newValue: 'next-user' }))
  })
  expect(await screen.findByRole('heading', { name: 'Resident ro BlocAdmin' })).toBeVisible()
})

it('keeps temporary changes on refresh until the server returns a new default', async () => {
  const initial = { ...residentContext.account, preferredLanguage: 'en' as const }
  vi.spyOn(authApi, 'me').mockResolvedValueOnce(initial).mockResolvedValueOnce(initial)
    .mockResolvedValueOnce({ ...initial, preferredLanguage: 'ro' })
  function Session() {
    const { refreshAccounts } = useContext(RoleContext)
    return <><Topbar /><button onClick={refreshAccounts}>Refresh</button></>
  }
  renderWithProviders(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
    <RoleProvider><ProtectedRoute permission="dashboard"><Session /></ProtectedRoute></RoleProvider>
  </MemoryRouter>, { language: 'ro' })
  const user = userEvent.setup()
  const selector = () => screen.findByRole('combobox', { name: 'language-select' })
  await user.click(await selector())
  await user.click(screen.getByRole('option', { name: 'RO' }))
  await user.click(screen.getByRole('button', { name: 'Refresh' }))
  expect(await selector()).toHaveTextContent(/^RO$/)
  await user.click(await selector())
  await user.click(screen.getByRole('option', { name: 'EN' }))
  await user.click(screen.getByRole('button', { name: 'Refresh' }))
  expect(await selector()).toHaveTextContent(/^RO$/)
})

it('restores the default after a failed Admin save and allows a retry', async () => {
  vi.spyOn(authApi, 'me').mockResolvedValue({
    ...residentContext.account, roles: ['Admin'], defaultRole: 'Admin', preferredLanguage: 'en',
  })
  vi.spyOn(financeApi, 'blocks').mockResolvedValue([])
  const save = vi.spyOn(authApi, 'setPreferredLanguage').mockRejectedValueOnce(new Error('offline')).mockResolvedValue('ro')
  const user = userEvent.setup()
  renderWithProviders(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
    <RoleProvider><ProtectedRoute permission="dashboard"><Settings /></ProtectedRoute></RoleProvider>
  </MemoryRouter>, { language: 'ro' })
  const select = await screen.findByRole('combobox', { name: 'Default language' })
  await user.click(select)
  await user.click(screen.getByRole('option', { name: 'RO' }))
  expect(await screen.findByText(/Could not save your default language/)).toBeVisible()
  expect(select).toHaveTextContent(/^EN$/)
  await user.click(select)
  await user.click(screen.getByRole('option', { name: 'RO' }))
  expect(await screen.findByRole('combobox', { name: 'Limba prestabilită' })).toHaveTextContent(/^RO$/)
  expect(save).toHaveBeenCalledTimes(2)
  expect(save).toHaveBeenLastCalledWith('ro')
})
