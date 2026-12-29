import { act, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../../../../tests/render'
import { residentContext } from '../../../../../../tests/financeFixtures'
import { RoleContext } from '../../../../../contexts/RoleContext'
import { useResidentFinanceSummary } from '../../../../../hooks/useResidentFinance'
import { ApiError } from '../../../../../services/apiClient'
import { residentFinanceApi } from '../../../../../services/residentFinanceApi'
import ResidentCurrentDue from './ResidentCurrentDue'

const CurrentDueProbe = () => <ResidentCurrentDue summary={useResidentFinanceSummary()} />
const element = (id = residentContext.account.id) => <MemoryRouter><RoleContext.Provider value={{ ...residentContext, account: { ...residentContext.account, id } }}><CurrentDueProbe /></RoleContext.Provider></MemoryRouter>
const balance = { currentAmountDue: 350.25, currency: 'RON', unpaidBillCount: 12, totalBillCount: 15, recentPublications: [] }
beforeEach(() => vi.restoreAllMocks())
afterEach(() => { vi.useRealTimers() })

describe('resident current amount due', () => {
  it('coalesces focus events, keeps the balance through a refresh and removes it on timeout', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const start = Date.now()
    let resolve!: (value: typeof balance) => void
    let reject!: (error: Error) => void
    const summary = vi.spyOn(residentFinanceApi, 'summary')
      .mockImplementationOnce(() => new Promise(done => { resolve = done }))
      .mockImplementationOnce(() => new Promise((_, fail) => { reject = fail }))
      .mockResolvedValue({ ...balance, currentAmountDue: 222.25 })
    const focus = () => act(() => { window.dispatchEvent(new Event('focus')) })
    renderWithProviders(element(), { language: 'ro' })
    vi.setSystemTime(start + 40_000)
    focus()
    expect(summary).toHaveBeenCalledTimes(1)
    await act(async () => resolve(balance))
    vi.setSystemTime(start + 69_999)
    focus()
    expect(summary).toHaveBeenCalledTimes(1)
    vi.setSystemTime(start + 70_000)
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    focus()
    expect(summary).toHaveBeenCalledTimes(1)
    hidden.mockRestore()
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    focus()
    expect(summary).toHaveBeenCalledTimes(2)
    expect(screen.getByText(/350,25/)).toBeVisible()
    await act(async () => reject(new ApiError('Database timed out', 503, 'DATABASE_TIMEOUT')))
    expect(screen.queryByText(/350,25/)).toBeNull()
    expect(screen.getByText('Solicitarea a durat prea mult. Încearcă din nou.')).toBeVisible()
    await userEvent.setup().click(screen.getByRole('button'))
    expect(await screen.findByText(/222,25/)).toBeVisible()
    expect(summary).toHaveBeenCalledTimes(3)
  })

  it('shows the server total across all bills and the unpaid count', async () => {
    vi.spyOn(residentFinanceApi, 'summary').mockResolvedValue(balance)
    renderWithProviders(element())
    expect(await screen.findByText(/350.25/)).toBeVisible()
    expect(screen.getByText('12 unpaid bills across your linked apartments')).toBeVisible()
  })

  it('keeps failures separate from zero and retries successfully', async () => {
    vi.spyOn(residentFinanceApi, 'summary').mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue({ ...balance, currentAmountDue: 0, unpaidBillCount: 0, totalBillCount: 0 })
    renderWithProviders(element())
    expect(screen.getByRole('progressbar')).toBeInTheDocument()
    expect(await screen.findByText('Your amount due could not be loaded. Please retry.')).toBeVisible()
    expect(screen.queryByText(/0.00/)).not.toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: /retry/i }))
    expect(await screen.findByText(/0.00/)).toBeVisible()
    expect(screen.getByText('No published bills yet')).toBeVisible()
  })

  it('never shows the previous account’s balance while loading another account', async () => {
    vi.spyOn(residentFinanceApi, 'summary').mockResolvedValueOnce(balance)
      .mockImplementation(() => new Promise(() => undefined))
    const view = renderWithProviders(element())
    await screen.findByText(/350.25/)
    view.rerender(element('different-account'))
    expect(screen.queryByText(/350.25/)).not.toBeInTheDocument()
    expect(screen.getByRole('progressbar')).toBeVisible()
  })
})
