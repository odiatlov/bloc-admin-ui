import React from 'react'
import AccountInvitationsPanel from '../../../components/auth/AccountInvitationsPanel'
import { userActivationOperations } from '../services/accountActivationApi'

export default function UserActivationInvitations({ userId, email, emailConfirmed = false, onSent }:
  { userId: string; email: string; emailConfirmed?: boolean; onSent?: (email: string) => void }) {
  const onSentRef = React.useRef(onSent)
  React.useEffect(() => { onSentRef.current = onSent }, [onSent])
  const operations = React.useMemo(() => {
    const api = userActivationOperations(userId)
    return { ...api, send: async (request: Parameters<typeof api.send>[0]) => {
      const result = await api.send(request); onSentRef.current?.(request.email); return result
    } }
  }, [userId])
  return <AccountInvitationsPanel personId={userId} email={email} emailReadOnly={emailConfirmed} confirmChangedEmail operations={operations} />
}
