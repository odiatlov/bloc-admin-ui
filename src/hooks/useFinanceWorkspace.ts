import React from 'react'
import { useTranslation } from 'react-i18next'
import { RoleContext } from '../contexts/RoleContext'
import { useFinanceFocus } from './useFinanceFocus'
import { isRequestTimeout } from '../services/apiClient'
import { financeApi } from '../services/financeApi'
import { waterReadingsApi } from '../services/waterReadingsApi'
import type { FinanceBlock, FinanceWorkspace } from '../types/finance'
import { getCurrentReadingPeriod, getReadingBaselinePeriod } from '../utils/readingPeriods'

export const useFinanceIdentity = () => {
  const { account, role, token } = React.useContext(RoleContext)
  return `${account.id}:${role}:${token}`
}

export function useFinanceRequest<T>(scope: string, load: (signal: AbortSignal) => Promise<T>, active: boolean) {
  const identity = useFinanceIdentity()
  const [revision, setRevision] = React.useState(0)
  const [background, setBackground] = React.useState(0)
  const [state, setState] = React.useState<{
    key: string; background: number; settledAt: number; data?: T; error?: string; timedOut?: boolean
  }>()
  const key = `${identity}:${scope}:${revision}`
  const current = active && state?.key === key ? state : undefined
  const refresh = React.useCallback(() => setRevision(value => value + 1), [])
  const revalidate = React.useCallback(() => setBackground(value => value + 1), [])
  useFinanceFocus(current?.background === background ? current.settledAt : undefined, revalidate)
  React.useEffect(() => {
    if (!active) return
    const abort = new AbortController()
    load(abort.signal).then(data => {
      if (!abort.signal.aborted) setState({ key, background, settledAt: Date.now(), data })
    }).catch((error: unknown) => {
      if (!abort.signal.aborted) setState({
        key, background, settledAt: Date.now(), timedOut: isRequestTimeout(error),
        error: error instanceof Error && error.message || 'Request failed',
      })
    })
    return () => abort.abort()
  }, [active, key, load, background])
  return { data: current?.data, error: current?.error, timedOut: current?.timedOut, loading: active && !current, refresh }
}

export const useFinanceActionScope = () => {
  const active = React.useRef(false)
  React.useEffect(() => { active.current = true; return () => { active.current = false } }, [])
  return active
}

const asError = (reason: unknown) => reason instanceof Error ? reason : new Error()

function useFinanceReadError(error?: Error | null) {
  const { t } = useTranslation()
  if (!error) return null
  if (isRequestTimeout(error)) return t('loadErrorState.timeout')
  return error.message || t('loadErrorState.helperText')
}

export const useFinanceBlocks = () => {
  const identity = useFinanceIdentity()
  const { role } = React.useContext(RoleContext)
  const [retry, setRetry] = React.useState(0)
  const [state, setState] = React.useState<{ key: string; blocks: FinanceBlock[]; error: Error | null }>()
  const key = `${identity}:${retry}`
  React.useEffect(() => {
    if (role !== 'Admin') return
    const abort = new AbortController()
    financeApi.blocks(abort.signal).then((blocks) => { if (!abort.signal.aborted) setState({ key, blocks, error: null }) }).catch((error) => {
      if (!abort.signal.aborted) setState({ key, blocks: [], error: asError(error) })
    })
    return () => abort.abort()
  }, [key, role])
  return { blocks: state?.key === key ? state.blocks : [], loading: role === 'Admin' && state?.key !== key, error: useFinanceReadError(state?.key === key ? state.error : null), refresh: () => setRetry((value) => value + 1) }
}

export const useFinanceWorkspace = (blockId: string, period: string) => {
  const identity = useFinanceIdentity()
  const [retry, setRetry] = React.useState(0)
  const [state, setState] = React.useState<{ key: string; data: FinanceWorkspace | null; error: Error | null }>()
  const key = `${identity}:${blockId}:${period}:${retry}`
  const [year, month] = period.split('-').map(Number)
  React.useEffect(() => {
    if (!blockId || !year || !month) return
    const abort = new AbortController()
    financeApi.workspace(blockId, year, month, abort.signal).then((data) => {
      if (!abort.signal.aborted) setState({ key, data, error: null })
    }).catch((error) => {
      if (!abort.signal.aborted) setState({ key, data: null, error: asError(error) })
    })
    return () => abort.abort()
  }, [blockId, key, month, year])
  return { data: state?.key === key ? state.data : null, loading: !!blockId && state?.key !== key, error: useFinanceReadError(state?.key === key ? state.error : null), refresh: React.useCallback(() => setRetry((value) => value + 1), []) }
}

export const useFinancePeriodBounds = (blockId: string) => {
  const identity = useFinanceIdentity()
  const maximumPeriod = getCurrentReadingPeriod()
  const [retry, setRetry] = React.useState(0)
  const [state, setState] = React.useState<{ key: string; minimumPeriod: string | null; error: Error | null }>()
  const key = `${identity}:${blockId}:${retry}`
  React.useEffect(() => {
    if (!blockId) return
    const abort = new AbortController()
    waterReadingsApi.getBlockSettings(blockId, abort.signal).then((settings) => {
      const firstSubmission = settings.firstSubmissionDate ? Number(settings.firstSubmissionDate.slice(0, 7).replace('-', '')) : null
      if (!abort.signal.aborted) setState({ key, minimumPeriod: getReadingBaselinePeriod(firstSubmission), error: null })
    }).catch((error) => {
      if (!abort.signal.aborted) setState({ key, minimumPeriod: null, error: asError(error) })
    })
    return () => abort.abort()
  }, [blockId, key])
  const current = state?.key === key ? state : undefined
  return {
    minimumPeriod: current?.minimumPeriod ?? maximumPeriod,
    maximumPeriod,
    loading: !!blockId && !current,
    error: useFinanceReadError(current?.error),
    refresh: React.useCallback(() => setRetry((value) => value + 1), []),
  }
}
