import { createReadPool } from './pagedListRequests'
import { diagnosticRoute, traceRequest } from './requestDiagnostics'

export type ApiResponse<T> = { success: boolean; message: string; code?: string; data?: T }
type ProblemDetails = { title?: string; errors?: Record<string, string[]> }
export class ApiError extends Error {
  status: number
  code?: string
  constructor(message: string, status: number, code?: string) { super(message); this.status = status; this.code = code }
}
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '/api'
// Browser sessions deliberately require the same-origin reverse proxy.
if (!API_BASE_URL.startsWith('/') || API_BASE_URL.startsWith('//')) throw new Error('Use a same-origin API URL')
type ApiRequestOptions = RequestInit & { trustedSession?: boolean }
let epoch = 0
let readGeneration = 0
const acquireRead = createReadPool()
export const READ_TIMEOUT_MS = 45_000
export const isRequestTimeout = (error: unknown) => error instanceof ApiError
  && (error.code === 'REQUEST_TIMEOUT' || error.code === 'DATABASE_TIMEOUT')
let csrf: { epoch: number; promise: Promise<string>; controller: AbortController; waiters: number } | undefined
const pending = new Set<AbortController>()
export const resetSessionRequests = (reason: 'session' | 'role' = 'session') => {
  epoch++
  csrf = undefined
  pending.forEach(controller => controller.abort(new DOMException(reason, 'AbortError')))
  pending.clear()
}
const assertEpoch = (value: number) => {
  if (value !== epoch) throw new DOMException('Session changed', 'AbortError')
}
// A caller can stop waiting without interrupting other subscribers to the same GET.
function untilAborted<T>(task: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const cancel = () => reject(signal.reason)
    if (signal.aborted) cancel()
    else signal.addEventListener('abort', cancel, { once: true })
    task.then(resolve, reject).finally(() => signal.removeEventListener('abort', cancel))
  })
}

async function transport<T>(path: string, options: RequestInit, version: number, read: (response: Response) => Promise<T>,
  timeoutMs = READ_TIMEOUT_MS) {
  assertEpoch(version)
  options.signal?.throwIfAborted()
  const controller = new AbortController()
  const abort = () => controller.abort()
  const method = options.method ?? 'GET'
  const trace = traceRequest(path, method)
  const headers = new Headers(options.headers)
  if (trace?.id) headers.set('X-Request-Id', trace.id)
  const timeout = method === 'GET' && timeoutMs > 0 ? setTimeout(() => {
    controller.abort(new ApiError('Request timed out', 408, 'REQUEST_TIMEOUT'))
  }, timeoutMs) : undefined
  options.signal?.addEventListener('abort', abort, { once: true })
  pending.add(controller)
  try {
    // Keep cancellation active until the response body has been consumed.
    const result = await untilAborted((async () => {
      const response = await fetch(API_BASE_URL + path, { ...options, headers, credentials: 'same-origin', cache: 'no-store', signal: controller.signal })
      controller.signal.throwIfAborted()
      assertEpoch(version)
      return { response, body: await read(response) }
    })(), controller.signal)
    controller.signal.throwIfAborted()
    assertEpoch(version)
    trace?.log(result.response.ok ? 'completed' : 'failed', result.response.status)
    return result
  } catch (error) {
    const reason = controller.signal.reason
    trace?.log(reason instanceof ApiError ? 'timeout' : !controller.signal.aborted ? 'failed'
      : reason?.message === 'role' ? 'role changed' : reason?.message === 'session' ? 'session changed' : 'caller left')
    throw reason ?? error
  } finally {
    clearTimeout(timeout)
    pending.delete(controller)
    options.signal?.removeEventListener('abort', abort)
  }
}

const readJson = (response: Response) => response.json().catch(() => null)

const csrfToken = async (signal?: AbortSignal | null): Promise<string> => {
  signal?.throwIfAborted()
  if (!csrf || csrf.epoch !== epoch) {
    const version = epoch
    const controller = new AbortController()
    const promise = transport('/auth/csrf', { signal: controller.signal }, version, readJson).then(({ response, body }) => {
      const payload = body as ApiResponse<{ requestToken: string }> | null
      assertEpoch(version)
      if (!response.ok || !payload?.success || !payload.data?.requestToken) throw new ApiError('Unable to verify session', response.status)
      return payload.data.requestToken
    })
    csrf = { epoch: version, promise, controller, waiters: 0 }
    void promise.catch(() => { if (csrf?.promise === promise) csrf = undefined })
  }
  // The token request belongs to the session. A cancelled caller must not abort another caller's check.
  const request = csrf
  request.waiters++
  const cancel = () => {
    request.waiters--
    // StrictMode can replace a cancelled effect with a new subscriber in this same turn.
    queueMicrotask(() => {
      if (request.waiters !== 0 || csrf !== request) return
      csrf = undefined
      request.controller.abort()
    })
  }
  signal?.addEventListener('abort', cancel, { once: true })
  try {
    const token = await (signal ? untilAborted(request.promise, signal) : request.promise)
    signal?.throwIfAborted()
    return token
  } finally {
    signal?.removeEventListener('abort', cancel)
    if (!signal?.aborted) request.waiters--
  }
}
export const renewCsrf = async (signal?: AbortSignal) => { csrf = undefined; await csrfToken(signal) }
const checkUnauthorized = (response: Response, path: string) => {
  if (response.status === 401 && (!path.startsWith('/auth/') || path.startsWith('/auth/me/')))
    window.dispatchEvent(new Event('blocadmin:session-expired'))
}
const apiRequest = async <T>(path: string, options: ApiRequestOptions = {}): Promise<T> => {
  const version = epoch
  const { trustedSession: _trustedSession, ...init } = options
  void _trustedSession
  const headers = new Headers(init.headers)
  headers.set('Content-Type', 'application/json')
  if (!['GET', 'HEAD', 'OPTIONS'].includes((init.method ?? 'GET').toUpperCase())) headers.set('X-CSRF-TOKEN', await csrfToken(init.signal))
  assertEpoch(version)
  if (init.signal?.aborted) throw new DOMException('Request cancelled', 'AbortError')
  const { response, body } = await transport(path, { ...init, headers }, version, readJson)
  const payload = body as (ApiResponse<T> & ProblemDetails) | null
  assertEpoch(version)
  init.signal?.throwIfAborted()
  checkUnauthorized(response, path)
  if (!response.ok || !payload?.success || payload.data === undefined) {
    if (payload?.code === 'CSRF_INVALID') csrf = undefined
    throw new ApiError(payload?.message || (payload?.errors ? Object.values(payload.errors).flat()[0] : undefined) || payload?.title || 'Request failed', response.status, payload?.code)
  }
  // A read started before a completed write cannot satisfy the subsequent refresh.
  if (init.method && init.method !== 'GET') readGeneration++
  return payload.data
}
export async function apiGet<T>(path: string, signal?: AbortSignal, options?: ApiRequestOptions): Promise<T> {
  signal?.throwIfAborted()
  // Custom headers and privileged deletion checks have their own request semantics.
  if (options) return apiRequest<T>(path, { ...options, signal: signal ?? options.signal })
  const version = epoch
  const key = JSON.stringify([version, readGeneration, path])
  const request = acquireRead(key, async shared => {
    assertEpoch(version)
    return apiRequest<T>(path, { signal: shared })
  }, !!signal)
  signal?.addEventListener('abort', request.release, { once: true })
  try {
    if (request.reused && import.meta.env.DEV && import.meta.env.MODE !== 'test')
      console.debug('[API] reused GET', diagnosticRoute(path))
    const data = await (signal ? untilAborted(request.promise, signal) : request.promise)
    signal?.throwIfAborted()
    assertEpoch(version)
    return data
  } finally {
    signal?.removeEventListener('abort', request.release)
    request.release()
  }
}

export const apiPost = <TRequest, TResponse>(path: string, body: TRequest, options?: ApiRequestOptions) => apiRequest<TResponse>(path, { ...options, method: 'POST', body: JSON.stringify(body) })
export const apiPut = <TRequest, TResponse>(path: string, body: TRequest) => apiRequest<TResponse>(path, { method: 'PUT', body: JSON.stringify(body) })
export const apiPatch = <TRequest, TResponse>(path: string, body: TRequest) => apiRequest<TResponse>(path, { method: 'PATCH', body: JSON.stringify(body) })
export const apiDelete = <TResponse>(path: string) => apiRequest<TResponse>(path, { method: 'DELETE' })
export const apiDownload = async (path: string) => {
  const version = epoch
  const { response, body } = await transport(path, {}, version, async response => {
    if (response.ok && response.headers.get('Content-Type')?.includes('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'))
      return { blob: await response.blob() }
    const error = await readJson(response)
    return { message: error?.message as string | undefined }
  }, 0) // Export generation can take longer than an interactive JSON read.
  assertEpoch(version)
  checkUnauthorized(response, path)
  if (!body.blob) throw new ApiError(body.message ?? 'Excel export failed', response.status)
  return { blob: body.blob, disposition: response.headers.get('Content-Disposition') ?? '' }
}
