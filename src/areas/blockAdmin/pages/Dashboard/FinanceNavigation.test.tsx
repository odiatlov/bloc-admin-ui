import { useContext } from 'react'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../../../tests/render'
import { residentContext } from '../../../../../tests/financeFixtures'
import { RoleContext, RoleProvider } from '../../../../contexts/RoleContext'
import { useFinanceRequest } from '../../../../hooks/useFinanceWorkspace'
import { useResidentFinanceSummary } from '../../../../hooks/useResidentFinance'
import AccountSecurity from '../../../../pages/AccountSecurity/AccountSecurity'
import { resetSessionRequests } from '../../../../services/apiClient'
import { financeApi } from '../../../../services/financeApi'
import GeneratedReportsList from '../Reports/components/GeneratedReportsList'
import ResidentCurrentDue from './components/ResidentCurrentDue'

function Dashboard() {
  const { role, setRole } = useContext(RoleContext)
  const admin = useFinanceRequest('admin-dashboard', financeApi.dashboard, role === 'Admin')
  const resident = useResidentFinanceSummary()
  const next = role === 'Resident' ? 'Admin' : 'Resident'
  return <>
    <button onClick={() => setRole(next)}>{next}</button>
    <Link to="/admin/reports">Reports</Link>
    {role === 'Resident' ? <ResidentCurrentDue summary={resident} /> : admin.data?.administrationReceipts}
  </>
}

function start() {
  const reads: { path: string; signal: AbortSignal; deliver: (data: unknown) => void }[] = []
  const success = (data: unknown) => Response.json({ success: true, data })
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    const path = url.split('?')[0]
    if (path === '/api/auth/me') return success({ ...residentContext.account, roles: ['Admin', 'Resident'], defaultRole: 'Admin' })
    if (path === '/api/finance/blocks') return success([])
    // Simulate a slow server that completes even after the browser has left.
    return new Promise<Response>(resolve => {
      reads.push({ path, signal: init.signal!, deliver: data => resolve(success(data)) })
    })
  }))
  renderWithProviders(<MemoryRouter initialEntries={['/admin/dashboard']}>
    <RoleProvider>
      <Routes>
        <Route path="/admin/dashboard" element={<Dashboard />} />
        <Route path="/admin/reports" element={<><Link to="/account/security">Security</Link><GeneratedReportsList /></>} />
        <Route path="/account/security" element={<AccountSecurity mode="manage" />} />
      </Routes>
    </RoleProvider>
  </MemoryRouter>, { reactStrictMode: true })
  return reads
}

afterEach(() => {
  resetSessionRequests()
  vi.unstubAllGlobals()
})

describe('finance navigation with an active session', () => {
  it('keeps only the active dashboard request through rapid role changes in StrictMode', async () => {
    const reads = start()
    await waitFor(() => expect(reads).toHaveLength(1))
    for (let i = 0; i < 21; i++) {
      const next = i % 2 === 0 ? 'Resident' : 'Admin'
      await act(async () => { fireEvent.click(screen.getByText(next)) })
      expect(reads[i].signal.aborted).toBe(true)
      expect(reads).toHaveLength(i + 2)
      expect(reads[i + 1].path).toBe(next === 'Resident' ? '/api/resident-finance/summary' : '/api/finance/dashboard')
    }
    const balance = { currency: 'RON', currentAmountDue: 222.25, unpaidBillCount: 1, totalBillCount: 1 }
    await act(async () => reads[21].deliver(balance))
    await act(async () => reads[1].deliver({ ...balance, currentAmountDue: 999.25 }))
    expect(screen.getByText(/222.25/)).toBeVisible()
    expect(screen.queryByText(/999.25/)).toBeNull()
    expect(screen.queryByRole('progressbar')).toBeNull()
  })

  it('leaves slow dashboard and reports reads behind on the way to Account Security and back', async () => {
    const reads = start()
    await waitFor(() => expect(reads).toHaveLength(1))
    fireEvent.click(screen.getByText('Reports'))
    await waitFor(() => expect(reads[1]?.path).toBe('/api/finance/reports'))
    expect(reads[0].signal.aborted).toBe(true)
    fireEvent.click(screen.getByText('Security'))
    const back = await screen.findByRole('link', { name: 'Back' })
    expect(reads[1].signal.aborted).toBe(true)
    fireEvent.click(back)
    await waitFor(() => expect(reads[2]?.path).toBe('/api/finance/dashboard'))
    await act(async () => reads[2].deliver({ administrationReceipts: 425 }))
    expect(screen.getByText('425')).toBeVisible()
    expect(reads).toHaveLength(3)
  })
})
