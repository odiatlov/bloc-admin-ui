import React from 'react'
import { useLocation } from 'react-router-dom'
import type { InvitationSecret } from '../services/accountInvitationsApi'
import type { AccountLanguage } from '../i18n/accountLanguage'

const empty: InvitationSecret = { invitationId: '', code: '' }
const publicLinkPaths = new Set(['/create-account', '/activate-account', '/confirm-email', '/review-invitation', '/reset-password', '/confirm-email-change'])
type PublicAccountLink = {
  scope: number; secret: InvitationSecret; completed: boolean; complete: () => void
  language?: AccountLanguage; selectLanguage: (language: AccountLanguage) => void
}

// eslint-disable-next-line react-refresh/only-export-components
export const PublicAccountLinkContext = React.createContext<PublicAccountLink>({
  scope: 0, secret: empty, completed: false, complete: () => {}, selectLanguage: () => {},
})

export default function PublicAccountLinkProvider({ children }: React.PropsWithChildren) {
  const location = useLocation()
  const incoming = React.useMemo(() => {
    if (!publicLinkPaths.has(location.pathname)) return empty
    const values = new URLSearchParams(location.hash.slice(1))
    return { invitationId: values.get('invitationId') ?? '', code: values.get('code') ?? '' }
  }, [location.pathname, location.hash])
  const [retained, setRetained] = React.useState(() => ({
    location, scope: 0, secret: incoming, completed: false, language: undefined as AccountLanguage | undefined,
  }))
  // replaceState removes the fragment without opening a different history entry.
  const cleanedEntry = !location.hash && retained.location.key === location.key
    && retained.location.pathname === location.pathname && retained.location.search === location.search
  const current = retained.location === location ? retained
    : cleanedEntry ? { ...retained, location } : { location, scope: retained.scope + 1, secret: incoming, completed: false, language: undefined }
  if (retained !== current) setRetained(current)
  const complete = React.useCallback(() => setRetained(value => value.scope === current.scope
    ? { ...value, secret: empty, completed: true } : value), [current.scope])
  const selectLanguage = React.useCallback((language: AccountLanguage) => setRetained(value =>
    value.scope === current.scope ? { ...value, language } : value), [current.scope])
  const value = React.useMemo(() => ({ scope: current.scope, secret: current.secret, completed: current.completed,
    language: current.language, selectLanguage, complete }),
    [current.scope, current.secret, current.completed, current.language, selectLanguage, complete])
  // The link and language survive session remounts. Private forms stay inside RoleProvider's reset boundary.
  return <PublicAccountLinkContext.Provider value={value}>{children}</PublicAccountLinkContext.Provider>
}
