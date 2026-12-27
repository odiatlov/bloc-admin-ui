import { act, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { renderWithProviders } from '../../../tests/render'
import PublicAccountLinkProvider from '../../contexts/PublicAccountLinkContext'
import { RoleProvider } from '../../contexts/RoleContext'
import { resetSessionRequests } from '../../services/apiClient'
import AccountSecurity from '../AccountSecurity/AccountSecurity'
import AccountCreation from './AccountCreation'

const invitationId = 'c4092e88-4fc7-45bc-9d79-6487a75c31fe'
const code = 'synthetic.test+/=='
const fragment = '#invitationId=' + invitationId + '&code=' + encodeURIComponent(code)
const email = 'invited@example.test'
const respond = (data: unknown, status = 200) =>
  Response.json({ success: status === 200, data }, { status })

// Keep the real router, session, CSRF and invitation clients. Only the network is simulated.
const transport = vi.fn(async (path: string, init: RequestInit) => {
  await Promise.resolve()
  init.signal?.throwIfAborted()
  if (path === '/api/auth/me') return respond(null, 401)
  if (path === '/api/auth/csrf') return respond({ requestToken: 'test-csrf' })
  if (path === '/api/auth/invitations/start') return respond(true)
  if (path === '/api/auth/invitations/inspect' || path === '/api/auth/security/inspect') {
    return respond({ purpose: path.includes('/security/') ? 'Recovery' : 'ActivateAccount', email,
      expiresAt: '2027-01-01T12:00:00Z', requiresRelationshipAcceptance: false, apartments: [],
      firstName: 'Ion', lastName: 'Popescu' })
  }
  throw new Error('Unexpected request')
})
const openPage = (url: string) => {
  window.history.replaceState(null, '', url)
  return renderWithProviders(<BrowserRouter><PublicAccountLinkProvider><RoleProvider>
    <Routes>
      <Route path="/create-account" element={<AccountCreation />} />
      <Route path="/reset-password" element={<AccountSecurity mode="confirm" />} />
    </Routes>
  </RoleProvider></PublicAccountLinkProvider></BrowserRouter>, { reactStrictMode: true })
}
beforeEach(() => {
  resetSessionRequests()
  vi.stubGlobal('fetch', transport.mockClear())
})
afterEach(() => {
  vi.unstubAllGlobals()
  resetSessionRequests()
  window.history.replaceState(null, '', '/')
})

describe('opening a public email link in Development', () => {
  it.each([['/create-account', 'invitations'], ['/reset-password', 'security']])(
    'inspects %s exactly once after anonymous startup even with StrictMode effect replay', async (route, resource) => {
      openPage(route + fragment)
      const path = '/api/auth/' + resource + '/inspect'
      const action = await screen.findByRole('button', { name: resource === 'security' ? 'Reset password' : 'Continue' })
      expect(action).toBeVisible()
      expect(transport.mock.calls.map(([url]) => url)).toEqual(['/api/auth/me', '/api/auth/csrf', path])
      const request = transport.mock.calls[2][1]
      expect(new Headers(request.headers).get('X-CSRF-TOKEN')).toBe('test-csrf')
      expect(JSON.parse(String(request.body))).toEqual({ invitationId, code })
      expect(window.location.hash).toBe('')
    })
  it('starts setup only on Continue and reaches the password form without accepting the invitation', async () => {
    const user = userEvent.setup()
    openPage('/create-account' + fragment)
    await user.click(await screen.findByRole('button', { name: 'Continue' }))
    expect(await screen.findByRole('button', { name: 'Create account' })).toBeDisabled()
    expect(screen.getByDisplayValue(email)).toHaveAttribute('readonly')
    expect(screen.getByLabelText(/^Confirm password/)).toBeVisible()
    expect(transport.mock.calls.map(([url]) => url)).toEqual([
      '/api/auth/me', '/api/auth/csrf', '/api/auth/invitations/inspect', '/api/auth/invitations/start',
    ])
    expect(JSON.parse(String(transport.mock.calls[3][1].body))).toEqual({ invitationId, code })
  })
  it('offers retry for an interrupted check on a still-mounted page and reuses the original link', async () => {
    transport.mockResolvedValueOnce(respond(null, 401))
      .mockResolvedValueOnce(respond({ requestToken: 'test-csrf' }))
      .mockRejectedValueOnce(new DOMException('Transport interrupted', 'AbortError'))
    const user = userEvent.setup()
    openPage('/create-account' + fragment)
    await user.click(await screen.findByRole('button', { name: 'Retry' }))
    expect(await screen.findByDisplayValue(email)).toBeVisible()
    const checks = transport.mock.calls.filter(([url]) => url.endsWith('/inspect'))
    expect(checks).toHaveLength(2)
    expect(checks[1][1].body).toBe(checks[0][1].body)
  })
  it('keeps the active flow if the router reads the same history entry after fragment cleanup', async () => {
    openPage('/create-account' + fragment)
    await act(async () => { window.dispatchEvent(new PopStateEvent('popstate', { state: window.history.state })) })
    expect(await screen.findByDisplayValue(email)).toBeVisible()
  })
})
