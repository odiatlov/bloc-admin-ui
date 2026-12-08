import { describe, expect, it } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '../../../tests/render'
import type { AccountInvitation } from '../../services/accountInvitationsApi'
import InvitationStatusChip from './InvitationStatusChip'

const invitation: AccountInvitation = { id: '47224918-c0a3-4adf-9e45-163b2bc91f63', status: 'SettingUp',
  createdAt: '2026-12-08T12:00:00Z', expiresAt: '2026-12-10T12:00:00Z', setupStartedAt: '2026-12-08T12:30:00Z',
  sentAt: '2026-12-08T12:01:00Z', nextRetryAt: null, resendAvailableAt: '2026-12-08T12:01:00Z', canResend: true }
describe('InvitationStatusChip', () => {
  it.each(['light', 'dark'] as const)('uses the agreed short caption and exposes details through its infotip in %s mode', async mode => {
    renderWithProviders(<InvitationStatusChip invitation={invitation} />, { mode })
    expect(screen.getByText('Setting up')).toBeInTheDocument(); expect(screen.queryByText('SettingUp')).not.toBeInTheDocument()
    await userEvent.setup().hover(screen.getByText('Setting up'))
    expect(await screen.findByRole('tooltip')).toHaveTextContent('has not completed it')
  })
  it('localizes the caption and explanation in Romanian', async () => {
    renderWithProviders(<InvitationStatusChip invitation={invitation} />, { language: 'ro' })
    await userEvent.setup().hover(screen.getByText('În configurare'))
    expect(await screen.findByRole('tooltip')).toHaveTextContent('nu a finalizat-o')
  })
})
