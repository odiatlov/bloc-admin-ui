import { useState } from 'react'
import { fireEvent, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../tests/render'
import ResidentSetupFields from './ResidentSetupFields'
import { apartmentValidationErrors, conflictingInvitationLanguages, newApartment, newGroup } from './setupDraft'

const inviteEmailError = 'Enter a valid email address for the account invitation.'

it('detects an inconsistent language for a single recipient across staircases', () => {
  const groups = [newGroup('A'), newGroup('B')]
  for (const group of groups) {
    const apartment = newApartment('1')
    apartment.addResident = true
    apartment.resident = { ...apartment.resident, invitePerson: true, email: 'Ana@example.test' }
    group.apartments.push(apartment)
  }
  const other = groups[1].apartments[0].resident
  other.email = ' ana@example.test '
  other.invitationLocale = 'ro'
  expect(conflictingInvitationLanguages(groups, 'en')).toEqual(new Set(['ana@example.test']))
  expect(conflictingInvitationLanguages(groups, 'ro').size).toBe(0)
  other.invitePerson = false
  expect(conflictingInvitationLanguages(groups, 'en').size).toBe(0)
})

function ResidentFieldsHarness() {
  const [value, setValue] = useState(() => newApartment().resident)
  return <ResidentSetupFields value={value} onChange={patch => setValue(current => ({ ...current, ...patch }))}
    persons={[]} loading={false} error={false} disabled={false} onRetry={vi.fn()} />
}

it('shows invalid invite emails after blur and clears the error on correction', async () => {
  const user = userEvent.setup()
  renderWithProviders(<ResidentFieldsHarness />)
  await user.click(screen.getByRole('checkbox', { name: 'Create or link an application account' }))
  const email = screen.getByRole('textbox', { name: /Email/ })
  await user.click(email)
  fireEvent.change(email, { target: { value: 'invalid' } })
  expect(screen.queryByText(inviteEmailError)).not.toBeInTheDocument()
  await user.tab()
  expect(email).toHaveAttribute('aria-invalid', 'true')
  expect(screen.getByText(inviteEmailError)).toBeVisible()

  await user.click(email)
  fireEvent.change(email, { target: { value: 'ana@example.test' } })
  expect(email).not.toHaveAttribute('aria-invalid', 'true')
  expect(screen.queryByText(inviteEmailError)).not.toBeInTheDocument()
})

it('requires a valid email to proceed only when an account invitation is requested', () => {
  const apartment = newApartment('1')
  apartment.addResident = true
  apartment.resident = { ...apartment.resident, firstName: 'Ana', lastName: 'Pop', invitePerson: true }

  expect(apartmentValidationErrors(apartment)).toEqual({ email: 'email' })
  apartment.resident.email = 'invalid'
  expect(apartmentValidationErrors(apartment)).toEqual({ email: 'email' })
  apartment.resident.email = 'ana@example.test'
  expect(apartmentValidationErrors(apartment)).toEqual({})

  apartment.resident.email = ''
  apartment.resident.invitePerson = false
  expect(apartmentValidationErrors(apartment)).toEqual({})
})
