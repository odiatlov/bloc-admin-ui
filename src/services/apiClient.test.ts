import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiDownload, apiGet, apiPost, resetSessionRequests, ApiError, READ_TIMEOUT_MS } from './apiClient'
import { diagnosticRoute } from './requestDiagnostics'
const response = (data: unknown, status = 200) => new Response(JSON.stringify({ success: status === 200, data }), { status, headers: { 'Content-Type': 'application/json' } })
beforeEach(() => resetSessionRequests())
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); resetSessionRequests(); localStorage.removeItem('mockJwt') })
describe('shared reads', () => {
  it('shares an active request and lets one subscriber leave without invalidating the other', async () => {
    let finish!: (value: Response) => void
    const fetch = vi.fn().mockImplementationOnce(() => new Promise<Response>(resolve => { finish = resolve }))
      .mockResolvedValueOnce(response('fresh'))
    vi.stubGlobal('fetch', fetch)
    const owner = new AbortController()
    const first = apiGet('/finance/dashboard', owner.signal)
    const second = apiGet('/finance/dashboard', new AbortController().signal)
    await Promise.resolve()
    owner.abort()
    await expect(first).rejects.toMatchObject({ name: 'AbortError' })
    expect(fetch).toHaveBeenCalledOnce()
    expect(fetch.mock.calls[0][1].signal.aborted).toBe(false)
    finish(response('shared'))
    await expect(second).resolves.toBe('shared')
    await expect(apiGet('/finance/dashboard')).resolves.toBe('fresh')
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('cancels the last reader during body download and drops a late response', async () => {
    let finish!: (data: unknown) => void
    const slow = response('old')
    vi.spyOn(slow, 'json').mockImplementation(() => new Promise(resolve => { finish = resolve }))
    const fetch = vi.fn().mockResolvedValueOnce(slow).mockResolvedValueOnce(response('new'))
    vi.stubGlobal('fetch', fetch)
    const controller = new AbortController()
    const pending = apiGet('/finance/reports', controller.signal)
    await vi.waitFor(() => expect(finish).toBeTypeOf('function'))
    controller.abort()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    expect(fetch.mock.calls[0][1].signal.aborted).toBe(true)
    finish({ success: true, data: 'old' })
    await expect(apiGet('/finance/reports')).resolves.toBe('new')
  })

  it('does not send an abandoned read and isolates query filters and role changes', async () => {
    const fetch = vi.fn().mockImplementation(async (path: string) => response(path))
    vi.stubGlobal('fetch', fetch)
    const controller = new AbortController()
    const abandoned = apiGet('/finance/reports', controller.signal)
    controller.abort()
    await expect(abandoned).rejects.toMatchObject({ name: 'AbortError' })
    expect(fetch).not.toHaveBeenCalled()
    const old = apiGet('/finance/reports?page=1')
    resetSessionRequests('role')
    const next = apiGet('/finance/reports?page=1')
    const other = apiGet('/finance/reports?page=2')
    await expect(old).rejects.toMatchObject({ name: 'AbortError' })
    await expect(Promise.all([next, other])).resolves.toEqual(['/api/finance/reports?page=1', '/api/finance/reports?page=2'])
    expect(fetch).toHaveBeenCalledTimes(3)
  })

  it('never gives a new subscriber a request aborted before it started', async () => {
    const fetch = vi.fn().mockResolvedValue(response('active'))
    vi.stubGlobal('fetch', fetch)
    const owner = new AbortController()
    const first = apiGet('/finance/dashboard', owner.signal)
    const replacement = Promise.resolve().then(() => apiGet('/finance/dashboard', new AbortController().signal))
    owner.abort()
    await expect(first).rejects.toMatchObject({ name: 'AbortError' })
    await expect(replacement).resolves.toBe('active')
    expect(fetch).toHaveBeenCalledOnce()
  })

  it('keeps exports independent of the interactive timeout and cancels them on a role change', async () => {
    vi.useFakeTimers()
    const fetch = vi.fn(() => new Promise<Response>(() => {}))
    vi.stubGlobal('fetch', fetch)
    const result = apiDownload('/finance/reports/example/export').catch(error => error)
    await vi.advanceTimersByTimeAsync(READ_TIMEOUT_MS + 1)
    const signal = vi.mocked(globalThis.fetch).mock.calls[0][1]!.signal!
    expect(signal.aborted).toBe(false)
    resetSessionRequests('role')
    expect(signal.aborted).toBe(true)
    expect(await result).toMatchObject({ name: 'AbortError' })
  })

  it('bounds a stalled read and allows a fresh retry', async () => {
    vi.useFakeTimers()
    const fetch = vi.fn().mockImplementationOnce(() => new Promise(() => {})).mockResolvedValueOnce(response(true))
    vi.stubGlobal('fetch', fetch)
    const result = apiGet('/resident-finance/summary').catch(error => error)
    await vi.advanceTimersByTimeAsync(READ_TIMEOUT_MS)
    expect(await result).toMatchObject({ status: 408, code: 'REQUEST_TIMEOUT' })
    expect(fetch.mock.calls[0][1].signal.aborted).toBe(true)
    await expect(apiGet('/resident-finance/summary')).resolves.toBe(true)
  })

  it('does not replay a failed payment or reuse a pre-save read after a write', async () => {
    let finish!: (value: Response) => void
    const fetch = vi.fn().mockImplementationOnce(() => new Promise<Response>(resolve => { finish = resolve }))
      .mockResolvedValueOnce(response({ requestToken: 'test' })).mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(response(true)).mockResolvedValueOnce(response('updated'))
    vi.stubGlobal('fetch', fetch)
    const old = apiGet('/finance/bills')
    await expect(apiPost('/payment', {})).rejects.toThrow('offline')
    await apiPost('/save', {})
    await expect(apiGet('/finance/bills')).resolves.toBe('updated')
    finish(response('old'))
    await old
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      '/api/finance/bills', '/api/auth/csrf', '/api/payment', '/api/save', '/api/finance/bills',
    ])
  })

  it('removes identifiers, search text and link secrets from diagnostic routes', () => {
    expect(diagnosticRoute('/persons/123/invitations?email=user@example.test#code=secret')).toBe('/persons/{value}/invitations')
  })
})
describe('cookie API transport', () => {
  it('obtains CSRF before a mutation and never sends a stored mock bearer', async () => {
    localStorage.setItem('mockJwt', 'forged')
    const fetch = vi.fn().mockResolvedValueOnce(response({ requestToken: 'request-token' })).mockResolvedValueOnce(response(true))
    vi.stubGlobal('fetch', fetch)
    await apiPost('/test', { value: 1 })
    expect(fetch.mock.calls[0][0]).toBe('/api/auth/csrf')
    const options = fetch.mock.calls[1][1]
    expect(options.credentials).toBe('same-origin')
    expect(options.cache).toBe('no-store')
    expect(options.headers.get('X-CSRF-TOKEN')).toBe('request-token')
    expect(options.headers.has('Authorization')).toBe(false)
  })
  it('discards a late response after the session boundary changes', async () => {
    let resolve!: (value: Response) => void
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(done => { resolve = done })))
    const request = apiGet('/private')
    resetSessionRequests()
    resolve(response({ secret: 'old actor' }))
    await expect(request).rejects.toMatchObject({ name: 'AbortError' })
  })
  it('does not cancel a shared CSRF request or send the cancelled operation when a caller leaves', async () => {
    const first = new AbortController()
    let provideToken!: (response: Response) => void
    const fetch = vi.fn().mockImplementationOnce(() => new Promise<Response>(resolve => { provideToken = resolve }))
      .mockResolvedValueOnce(response(true))
    vi.stubGlobal('fetch', fetch)
    const cancelled = apiPost('/cancelled', {}, { signal: first.signal })
    const remaining = apiPost('/remaining', {})
    first.abort()
    await expect(cancelled).rejects.toMatchObject({ name: 'AbortError' })
    expect(fetch.mock.calls[0][1].signal.aborted).toBe(false)
    provideToken(response({ requestToken: 'shared' }))
    await expect(remaining).resolves.toBe(true)
    expect(fetch.mock.calls.map(([path]) => path)).toEqual(['/api/auth/csrf', '/api/remaining'])
  })
  it('cancels the abandoned token request and gets a new token on a later attempt', async () => {
    const controller = new AbortController()
    const fetch = vi.fn().mockImplementationOnce((_url: string, init: RequestInit) => new Promise<Response>((_, reject) => {
      init.signal!.addEventListener('abort', () => reject(init.signal!.reason))
    })).mockResolvedValueOnce(response({ requestToken: 'fresh' })).mockResolvedValueOnce(response(true))
    vi.stubGlobal('fetch', fetch)
    const cancelled = apiPost('/cancelled', {}, { signal: controller.signal })
    controller.abort()
    await expect(cancelled).rejects.toMatchObject({ name: 'AbortError' })
    await expect(apiPost('/later', {})).resolves.toBe(true)
    expect(fetch.mock.calls.map(([path]) => path)).toEqual(['/api/auth/csrf', '/api/auth/csrf', '/api/later'])
  })
  it('never sends either mutation after the session changes during a shared CSRF check', async () => {
    let provideToken!: (response: Response) => void
    const fetch = vi.fn().mockImplementationOnce(() => new Promise<Response>(resolve => { provideToken = resolve }))
    vi.stubGlobal('fetch', fetch)
    const first = apiPost('/first', {})
    const second = apiPost('/second', {})
    resetSessionRequests()
    expect(fetch.mock.calls[0][1].signal.aborted).toBe(true)
    provideToken(response({ requestToken: 'stale' }))
    await expect(first).rejects.toMatchObject({ name: 'AbortError' })
    await expect(second).rejects.toMatchObject({ name: 'AbortError' })
    expect(fetch).toHaveBeenCalledOnce()
  })
  it('does not sign out a valid session on 403', async () => {
    const listener = vi.fn()
    window.addEventListener('blocadmin:session-expired', listener)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(null, 403)))
    await expect(apiGet('/private')).rejects.toBeInstanceOf(ApiError)
    expect(listener).not.toHaveBeenCalled()
    window.removeEventListener('blocadmin:session-expired', listener)
  })
  it('notifies the provider when a protected request returns 401', async () => {
    const listener = vi.fn()
    window.addEventListener('blocadmin:session-expired', listener)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(null, 401)))
    await expect(apiGet('/private')).rejects.toMatchObject({ status: 401 })
    expect(listener).toHaveBeenCalledOnce()
    window.removeEventListener('blocadmin:session-expired', listener)
  })
})
