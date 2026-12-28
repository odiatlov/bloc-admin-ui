import React from 'react'
import { act, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Link, MemoryRouter } from 'react-router-dom'
import { renderWithProviders } from '../../tests/render'
import PublicAccountLinkProvider, { PublicAccountLinkContext } from './PublicAccountLinkContext'

type LinkState = React.ContextType<typeof PublicAccountLinkContext>
function Probe({ capture }: { capture: (value: LinkState) => void }) {
  const link = React.useContext(PublicAccountLinkContext)
  React.useEffect(() => capture(link), [capture, link])
  return <>
    <Link to="/login">Leave</Link>
    <Link to="/create-account">Return without a link</Link>
    <Link to="/create-account#invitationId=second&code=second-test-code">Open another link</Link>
    <button onClick={link.complete}>Complete</button>
  </>
}
const renderLink = () => {
  const capture = vi.fn<(value: LinkState) => void>()
  renderWithProviders(<MemoryRouter initialEntries={['/create-account#invitationId=first&code=first-test-code']}>
    <PublicAccountLinkProvider><Probe capture={capture} /></PublicAccountLinkProvider>
  </MemoryRouter>)
  return () => capture.mock.calls.at(-1)![0]
}
describe('public account link lifetime', () => {
  it('forgets the link when leaving its route and does not restore it when returning without the original email', async () => {
    const state = renderLink(); const user = userEvent.setup()
    expect(state().secret.code).toBe('first-test-code')
    await user.click(screen.getByText('Leave'))
    expect(state().secret.code).toBe('')
    await user.click(screen.getByText('Return without a link'))
    expect(state().secret.code).toBe('')
  })
  it('clears the consumed capability and resets completion for a different link', async () => {
    const state = renderLink(); const user = userEvent.setup()
    await user.click(screen.getByText('Complete'))
    expect(state().secret.code).toBe(''); expect(state().completed).toBe(true)
    await user.click(screen.getByText('Open another link'))
    expect(state().secret.code).toBe('second-test-code'); expect(state().completed).toBe(false)
  })
  it('ignores a late completion callback from a previous link', async () => {
    const state = renderLink(); const oldComplete = state().complete
    await userEvent.setup().click(screen.getByText('Open another link'))
    act(() => oldComplete())
    expect(state().secret.code).toBe('second-test-code'); expect(state().completed).toBe(false)
  })
})
