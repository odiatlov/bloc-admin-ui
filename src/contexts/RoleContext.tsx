import React from 'react'
import { authApi } from '../services/authApi'
import { useAppLanguage, type LanguagePreference } from '../i18n/appLanguage'
import { ApiError, resetSessionRequests } from '../services/apiClient'
import { setDiagnosticRole } from '../services/requestDiagnostics'
import type { AuthRole, MockAccount } from '../types/apartment'
export type Role = AuthRole
const guest: MockAccount = { id: '', name: '', email: '', systemRole: 'None', blockRoles: [], roles: [], defaultRole: 'None', token: '' }
type RoleContextType = {
  role: Role; account: MockAccount; accounts: MockAccount[]; accountsError: string | null; accountsLoading: boolean
  token: string; isAuthenticated: boolean
  logoutRequested?: boolean
  languagePreference?: LanguagePreference
  refreshAccounts: () => Promise<void>; login: (email: string, password: string) => Promise<MockAccount>
  logout: () => Promise<void>; setRole: (role: Role) => void
}
// eslint-disable-next-line react-refresh/only-export-components
export const RoleContext = React.createContext<RoleContextType>({
  role: 'None', account: guest, accounts: [], accountsError: null, accountsLoading: true, token: '', isAuthenticated: false, logoutRequested: false,
  refreshAccounts: async () => {}, login: async () => { throw new Error('Session provider unavailable') }, logout: async () => {}, setRole: () => {},
})
export const RoleProvider: React.FC<React.PropsWithChildren> = ({ children }) => {
  const [account, setAccount] = React.useState(guest)
  const { applySessionLanguage, preference } = useAppLanguage(account, setAccount)
  const [role, setActiveRole] = React.useState<Role>('None')
  const [accountsError, setError] = React.useState<string | null>(null)
  const [accountsLoading, setLoading] = React.useState(true)
  const [logoutRequested, setLogoutRequested] = React.useState(false)
  const [revision, setRevision] = React.useState(0)
  const serial = React.useRef(0)
  const refreshing = React.useRef<number | null>(null)
  const scope = React.useRef({ id: guest.id, role: guest.defaultRole })
  const channel = React.useRef<BroadcastChannel | null>(null)
  React.useLayoutEffect(() => { setDiagnosticRole(role) }, [role])
  const clear = React.useCallback(() => {
    serial.current++
    applySessionLanguage()
    scope.current = { id: guest.id, role: guest.defaultRole }
    resetSessionRequests()
    try {
      for (const key of Object.keys(sessionStorage)) if (key.startsWith('["page-filters-v1",')) sessionStorage.removeItem(key)
    } catch { /* Private filters also work without storage. */ }
    setAccount(guest)
    setActiveRole('None')
    setError(null)
    setLoading(false)
    setRevision(value => value + 1)
  }, [applySessionLanguage])
  const accept = React.useCallback((next: MockAccount) => {
    const previous = scope.current
    const sameAccount = previous.id === next.id
    const nextRole = sameAccount && next.roles.includes(previous.role) ? previous.role : next.defaultRole
    // A session refresh can also discover another account or a revoked role.
    if (previous.id && !sameAccount) clear()
    else if (previous.id && previous.role !== nextRole) {
      resetSessionRequests('role')
      setRevision(value => value + 1)
    }
    applySessionLanguage(next, sameAccount)
    scope.current = { id: next.id, role: nextRole }
    setLogoutRequested(false)
    setAccount(next)
    setActiveRole(nextRole)
    setError(null)
    setLoading(false)
  }, [applySessionLanguage, clear])
  const refreshAccounts = React.useCallback(async () => {
    const request = ++serial.current
    refreshing.current = request
    setLoading(true)
    setError(null)
    try {
      const next = await authApi.me()
      if (request === serial.current) accept(next)
    } catch (error) {
      if (request !== serial.current) return
      clear()
      if (!(error instanceof ApiError && error.status === 401)) setError('SESSION_UNAVAILABLE')
    } finally {
      if (refreshing.current === request) refreshing.current = null
    }
  }, [accept, clear])
  React.useEffect(() => {
    // Historical mock selections can never establish a session.
    try { for (const key of ['mockJwt', 'mockAccountId', 'mockActiveRole', 'mockSessionActive']) localStorage.removeItem(key) } catch { /* storage may be disabled */ }
    let active = true
    const requestSerial = serial
    queueMicrotask(() => { if (active) void refreshAccounts() })
    const expired = () => clear()
    // Both transports carry the same non-secret event ID. Distinct changes must still
    // invalidate an older /auth/me immediately, even when events arrive out of order.
    const seen = new Set<string>()
    const changed = (eventId: unknown) => {
      if (typeof eventId !== 'string' || !eventId) return
      if (eventId !== 'changed') {
        if (seen.has(eventId)) return
        seen.add(eventId)
        if (seen.size > 64) seen.delete(seen.values().next().value!)
      }
      clear()
      void refreshAccounts()
    }
    window.addEventListener('blocadmin:session-expired', expired)
    const onStorage = (event: StorageEvent) => { if (event.key === 'blocadmin:session-change') changed(event.newValue) }
    window.addEventListener('storage', onStorage)
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        channel.current = new BroadcastChannel('blocadmin:session')
        channel.current.onmessage = event => changed(event.data)
      }
    } catch { /* Storage events remain available if the channel is blocked. */ }
    return () => {
      active = false
      requestSerial.current++
      window.removeEventListener('blocadmin:session-expired', expired)
      window.removeEventListener('storage', onStorage)
      channel.current?.close()
      channel.current = null
    }
  }, [refreshAccounts, clear])
  const broadcast = () => {
    const eventId = globalThis.crypto?.randomUUID?.() ?? String(Date.now()) + Math.random()
    try { channel.current?.postMessage(eventId) } catch { /* Fall back to the storage event. */ }
    try { localStorage.setItem('blocadmin:session-change', eventId) } catch { /* BroadcastChannel still works */ }
  }
  const login = async (email: string, password: string) => {
    const request = ++serial.current
    const next = await authApi.login(email, password)
    if (request !== serial.current) throw new DOMException('Session changed', 'AbortError')
    accept(next)
    setRevision(value => value + 1)
    broadcast()
    return next
  }
  const logout = async () => {
    setLogoutRequested(true)
    clear()
    const request = serial.current
    setLoading(true)
    try {
      await authApi.logout()
      if (request !== serial.current) throw new DOMException('Session changed', 'AbortError')
      setLoading(false)
      broadcast()
    } catch (error) {
      if (request === serial.current) { setError('SESSION_UNAVAILABLE'); setLoading(false) }
      throw error
    }
  }
  const setRole = (next: Role) => {
    if (next === scope.current.role || !account.roles.includes(next)) return
    scope.current.role = next
    resetSessionRequests('role')
    setActiveRole(next)
    setRevision(value => value + 1)
    // Replace an interrupted session check so its AbortError cannot clear a valid account.
    if (refreshing.current === serial.current) void refreshAccounts()
  }
  return <RoleContext.Provider value={{ account, accounts: account.id ? [account] : [], role, token: String(revision),
    accountsError, accountsLoading, logoutRequested, isAuthenticated: !!account.id, refreshAccounts, login, logout, setRole,
    languagePreference: preference }}>
    <React.Fragment key={revision}>{children}</React.Fragment>
  </RoleContext.Provider>
}
export default RoleProvider
