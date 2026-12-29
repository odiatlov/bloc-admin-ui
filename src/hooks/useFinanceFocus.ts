import { useEffect } from 'react'

export const FINANCE_FRESH_MS = 30_000

// Only a settled read in the current scope can schedule a background refresh.
// Explicit retries and updates after an action bypass this interval.
export function useFinanceFocus(settledAt: number | undefined, refresh: () => void) {
  useEffect(() => {
    if (settledAt === undefined) return
    let requested = false
    const onFocus = () => {
      if (requested || document.hidden || Date.now() - settledAt < FINANCE_FRESH_MS) return
      requested = true
      refresh()
    }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onFocus)
    return () => {
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onFocus)
    }
  }, [settledAt, refresh])
}
