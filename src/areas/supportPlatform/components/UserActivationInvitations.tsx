import React from 'react'
import AccountInvitationsPanel from '../../../components/auth/AccountInvitationsPanel'
import { userActivationOperations } from '../services/accountActivationApi'

export default function UserActivationInvitations({ userId, email }: { userId: string; email: string }) {
  const operations = React.useMemo(() => userActivationOperations(userId), [userId])
  return <AccountInvitationsPanel personId={userId} email={email} emailReadOnly operations={operations} />
}
