import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { renderWithProviders } from '../../../../tests/render'
import { apiGet, apiPost } from '../../../services/apiClient'
import UserActivationInvitations from './UserActivationInvitations'

vi.mock('../../../services/apiClient', async importOriginal => ({
  ...(await importOriginal<typeof import('../../../services/apiClient')>()), apiGet: vi.fn(), apiPost: vi.fn(),
}))
beforeEach(() => { vi.clearAllMocks(); vi.mocked(apiGet).mockResolvedValue([]); vi.mocked(apiPost).mockResolvedValue({}) })

describe('Administrator invitation email', () => {
  it('does not abort the current list request when the parent replaces its onSent callback', async () => {
    let resolveList!: (value: unknown) => void
    vi.mocked(apiGet).mockReturnValue(new Promise(resolve => { resolveList = resolve }))
    const view = renderWithProviders(<UserActivationInvitations userId="admin-user" email="old@example.test" onSent={() => {}} />)
    const signal = vi.mocked(apiGet).mock.calls[0][1]!
    view.rerender(<UserActivationInvitations userId="admin-user" email="old@example.test" onSent={() => {}} />)
    expect(signal.aborted).toBe(false)
    expect(apiGet).toHaveBeenCalledTimes(1)
    await act(async () => { resolveList([]) })
  })

  it('waits for the current read to settle before starting its polling interval', async () => {
    vi.useFakeTimers()
    let resolveList!: (value: unknown) => void
    vi.mocked(apiGet).mockReturnValueOnce(new Promise(resolve => { resolveList = resolve })).mockResolvedValue([])
    const view = renderWithProviders(<UserActivationInvitations userId="admin-user" email="old@example.test" />)
    const signal = vi.mocked(apiGet).mock.calls[0][1]!
    try {
      await act(async () => { await vi.advanceTimersByTimeAsync(31000) })
      expect(signal.aborted).toBe(false)
      expect(apiGet).toHaveBeenCalledTimes(1)
      await act(async () => { resolveList([]) })
      await act(async () => { await vi.advanceTimersByTimeAsync(29999) })
      expect(apiGet).toHaveBeenCalledTimes(1)
      await act(async () => { await vi.advanceTimersByTimeAsync(1) })
      expect(apiGet).toHaveBeenCalledTimes(2)
    } finally { view.unmount(); vi.useRealTimers() }
  })

  it('lets the operator edit the actual email box, cancel, then confirm sending the new address in the API body', async () => {
    const user = userEvent.setup(); const onSent = vi.fn()
    renderWithProviders(<UserActivationInvitations userId="admin-user" email="old@example.test" emailConfirmed={false} onSent={onSent} />)
    const input = screen.getByRole('textbox', { name: 'Email address' })
    expect(input).not.toHaveAttribute('readonly')
    await user.clear(input); await user.type(input, 'new@example.test')
    await user.click(screen.getByRole('combobox', { name: 'Invitation language' }))
    await user.click(screen.getByRole('option', { name: 'Română' }))
    await user.click(screen.getByRole('button', { name: 'Send invitation' }))
    let dialog = within(await screen.findByRole('dialog', { name: 'Send to the new email address?' }))
    expect(dialog.getByText(/old@example.test/)).toHaveTextContent('new@example.test')
    expect(apiPost).not.toHaveBeenCalled()
    await user.click(dialog.getByRole('button', { name: 'Cancel' }))
    expect(apiPost).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Send invitation' }))
    dialog = within(await screen.findByRole('dialog', { name: 'Send to the new email address?' }))
    await user.click(dialog.getByRole('button', { name: 'Confirm and send' }))
    await waitFor(() => expect(apiPost).toHaveBeenCalledWith('/super-admin/users/admin-user/activation-invitations',
      { email: 'new@example.test', locale: 'ro', confirmEmailChange: true }))
    expect(onSent).toHaveBeenCalledWith('new@example.test')
  })

  it('sends an unchanged address without the address-change dialog', async () => {
    renderWithProviders(<UserActivationInvitations userId="admin-user" email="old@example.test" emailConfirmed={false} />)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Send invitation' }))
    await waitFor(() => expect(apiPost).toHaveBeenCalledWith('/super-admin/users/admin-user/activation-invitations',
      { email: 'old@example.test', locale: 'en', confirmEmailChange: false }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
  it('uses the chosen language for sending and resending without switching the operator interface', async () => {
    vi.mocked(apiGet).mockResolvedValue([{ id: 'existing', status: 'Sent', locale: 'en', createdAt: '2026-12-13T10:00:00Z',
      expiresAt: '2026-12-15T10:00:00Z', sentAt: '2026-12-13T10:01:00Z', canResend: true }])
    const user = userEvent.setup()
    renderWithProviders(<MemoryRouter><UserActivationInvitations userId="admin-user" email="old@example.test" /></MemoryRouter>)
    await user.click(await screen.findByRole('combobox', { name: 'Invitation language' }))
    await user.click(screen.getByRole('option', { name: 'Română' }))
    await user.click(screen.getByRole('button', { name: 'Send invitation' }))
    const path = '/super-admin/users/admin-user/activation-invitations'
    expect(apiPost).toHaveBeenCalledWith(path, { email: 'old@example.test', locale: 'ro', confirmEmailChange: false })
    await user.click(await screen.findByRole('button', { name: 'Resend invitation' }))
    expect(apiPost).toHaveBeenCalledWith(path + '/existing/resend', { locale: 'ro' })
  })

  it('keeps a confirmed administrator email read-only', () => {
    renderWithProviders(<UserActivationInvitations userId="admin-user" email="confirmed@example.test" emailConfirmed />)
    expect(screen.getByRole('textbox', { name: 'Email address' })).toHaveAttribute('readonly')
  })

  it('locks the email when refreshed invitation history reports acceptance', async () => {
    vi.mocked(apiGet).mockResolvedValue([{ id: 'accepted', status: 'Accepted', createdAt: '2026-12-13T10:00:00Z',
      expiresAt: '2026-12-15T10:00:00Z', setupStartedAt: null, sentAt: '2026-12-13T10:01:00Z', nextRetryAt: null,
      resendAvailableAt: '2026-12-13T10:01:00Z', canResend: false }])
    renderWithProviders(<MemoryRouter><UserActivationInvitations userId="admin-user" email="confirmed@example.test" emailConfirmed={false} /></MemoryRouter>)
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Email address' })).toHaveAttribute('readonly'))
  })
})
