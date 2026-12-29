import { useCallback, useContext, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { getI18n, I18nContext } from 'react-i18next'
import { authApi } from '../services/authApi'
import type { MockAccount } from '../types/apartment'
import { accountLanguage, type AccountLanguage } from './accountLanguage'

export type LanguagePreference = {
  value: AccountLanguage
  pending: boolean
  failed: boolean
  save: (language: AccountLanguage) => Promise<void>
}

export function useAppLanguage(account: MockAccount, setAccount: Dispatch<SetStateAction<MockAccount>>) {
  // Use the stable instance so changing a translation never restarts session restoration.
  const i18n = useContext(I18nContext)?.i18n ?? getI18n()
  const initial = accountLanguage(i18n.options.lng || 'ro')
  const saved = useRef(initial)
  const request = useRef<symbol | null>(null)
  const [pending, setPending] = useState<AccountLanguage>()
  const [failed, setFailed] = useState(false)

  const applySessionLanguage = useCallback((next?: MockAccount, sameAccount = false) => {
    // A routine refresh must preserve a temporary top-bar selection.
    if (sameAccount && (request.current || (next?.preferredLanguage ?? initial) === saved.current)) return
    request.current = null
    setPending(undefined)
    setFailed(false)
    if (next) saved.current = next.preferredLanguage ?? initial
    if (i18n.language !== saved.current) void i18n.changeLanguage(saved.current)
  }, [i18n, initial])

  const save = async (value: AccountLanguage) => {
    if (request.current || !account.id || account.systemRole === 'SuperAdmin') return
    const operation = Symbol()
    request.current = operation
    const previous = i18n.language
    setFailed(false)
    setPending(value)
    void i18n.changeLanguage(value)
    try {
      const confirmed = await authApi.setPreferredLanguage(value)
      if (request.current !== operation) return
      if (confirmed !== value) throw new Error('Language was not confirmed')
      saved.current = confirmed
      setAccount(current => current.id === account.id ? { ...current, preferredLanguage: confirmed } : current)
    } catch {
      if (request.current !== operation) return
      if (i18n.language === value) void i18n.changeLanguage(previous)
      setFailed(true)
    } finally {
      if (request.current === operation) {
        request.current = null
        setPending(undefined)
      }
    }
  }

  const preference: LanguagePreference = {
    value: pending ?? account.preferredLanguage ?? initial, pending: !!pending, failed, save,
  }
  return { applySessionLanguage, preference }
}
