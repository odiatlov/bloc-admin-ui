import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../../../tests/render'
import { superAdminApi } from '../../../../services/superAdminApi'
import ManageAdmins from './ManageAdmins'

describe('administrator list startup', () => {
  it('creates an administrator with a separately selected invitation language', async () => {
    const user = userEvent.setup()
    vi.spyOn(superAdminApi, 'getAdminAccounts').mockResolvedValue([])
    vi.spyOn(superAdminApi, 'getAdminInvitations').mockResolvedValue([])
    vi.spyOn(superAdminApi, 'getBlocks').mockResolvedValue([])
    const create = vi.spyOn(superAdminApi, 'createAdminAccount').mockResolvedValue({
      adminAccountId: 'admin', ownerUserId: 'user', ownerName: 'Ana', ownerEmail: 'ana@example.test',
      status: 'Active', subscriptionStatus: 'Active', assignedBlocks: [], createdAt: '2026-12-01',
    })
    renderWithProviders(<MemoryRouter><ManageAdmins /></MemoryRouter>)
    await screen.findByText('No admin accounts or invitations yet')
    await user.click(screen.getAllByRole('button', { name: 'Add Admin' })[0])
    const dialog = within(await screen.findByRole('dialog'))
    await user.type(dialog.getByRole('textbox', { name: /^Name/ }), 'Ana')
    await user.type(dialog.getByRole('textbox', { name: /^Email/ }), 'ana@example.test')
    await user.click(dialog.getByRole('combobox', { name: 'Invitation language' }))
    await user.click(screen.getByRole('option', { name: 'Română' }))
    await user.click(dialog.getByRole('button', { name: 'Create admin' }))
    expect(create).toHaveBeenCalledWith({ ownerName: 'Ana', ownerEmail: 'ana@example.test', locale: 'ro', blockId: null })
  })
  it('loads one set of lists when Development replays the mount effect', async () => {
    const accounts = vi.spyOn(superAdminApi, 'getAdminAccounts').mockResolvedValue([])
    const invitations = vi.spyOn(superAdminApi, 'getAdminInvitations').mockResolvedValue([])
    const blocks = vi.spyOn(superAdminApi, 'getBlocks').mockResolvedValue([])
    renderWithProviders(<MemoryRouter initialEntries={['/superadmin/manage-admins']}>
      <ManageAdmins />
    </MemoryRouter>, { reactStrictMode: true })
    expect(await screen.findByText('No admin accounts or invitations yet')).toBeVisible()
    expect(accounts).toHaveBeenCalledOnce()
    expect(invitations).toHaveBeenCalledOnce()
    expect(blocks).toHaveBeenCalledOnce()
  })
})
