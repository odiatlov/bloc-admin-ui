import type { AuthRole } from '../types/apartment'

// Only known route literals are safe to display. Never log query strings, user IDs or error bodies.
const safeSegments = new Set((
  'auth me csrf login logout account security resident-finance summary finance dashboard bills periods reports ' +
  'blocks reviews workspace main-meters persons apartments notifications unread-count account-invitations ' +
  'super-admin admin-accounts users water-readings water-consumptions invitations inspect accept start page overview'
).split(' '))

export const diagnosticRoute = (path: string) => path.split(/[?#]/, 1)[0].split('/')
  .map(part => !part || safeSegments.has(part) ? part : '{value}').join('/')

let role: AuthRole = 'None'
export const setDiagnosticRole = (value: AuthRole) => { role = value }

export function traceRequest(path: string, method: string) {
  if (!import.meta.env.DEV || import.meta.env.MODE === 'test') return
  const id = globalThis.crypto?.randomUUID?.()
  const context = { id, method, route: diagnosticRoute(path), role }
  const start = performance.now()
  const log = (event: string, status?: number) =>
    console.debug('[API]', { ...context, event, status, durationMs: Math.round(performance.now() - start) })
  log('started')
  return { id, log }
}
