import React from 'react'
import { usePageFilter } from './usePageFilter'
import { RoleContext } from '../contexts/RoleContext'
import { waterReadingsApi } from '../services/waterReadingsApi'
import type { WaterConsumptionReportResponse } from '../types/waterReadings'
import { getConsumptionStart, getCurrentReadingPeriod, getReadingBaselinePeriod, getReadingPeriods } from '../utils/readingPeriods'

// The administrator can enter the initial baseline month accepted by the backend,
// including when no reading has yet been recorded for that month.
const withBaselinePeriods = (blocks: WaterConsumptionReportResponse['blocks']) => blocks.map(block => {
  const baseline = getReadingBaselinePeriod(block.firstSubmissionPeriod)
  return baseline ? { ...block, firstReadingPeriod: null, firstSubmissionPeriod: Number(baseline.replace('-', '')) } : block
})

export const useWaterConsumptions = ({ registeredPeriodsOnly = false, submissionPeriodsOnly = false, includeBaselinePeriod = false } = {}) => {
  const { account, role, accountsLoading, accountsError, refreshAccounts } = React.useContext(RoleContext)
  const [selection, setSelection] = usePageFilter('water.block', { scope: `${account.id}:${role}`, blockId: 'all' })
  const [selectedPeriod, setPeriod] = usePageFilter('water.period', getCurrentReadingPeriod)
  const maximumPeriod = getCurrentReadingPeriod()
  // Previously saved future filters must not request or display a future month.
  const period = selectedPeriod !== 'all' && selectedPeriod > maximumPeriod ? maximumPeriod : selectedPeriod
  const [revision, setRevision] = React.useState(0)
  const [result, setResult] = React.useState<{ key: string, report: WaterConsumptionReportResponse, error: string | null }>({
    key: '', report: { blocks: [], rows: [] }, error: null,
  })
  const scope = `${account.id}:${role}`
  const key = `${scope}:${period}:${revision}`
  const ready = result.key === key && !accountsLoading && !accountsError
  const blocks = result.key.startsWith(`${scope}:`) && !accountsLoading && !accountsError ? result.report.blocks : []
  const blockFilter = selection.scope === scope && (selection.blockId === 'all' || blocks.some((block) => block.id === selection.blockId))
    ? selection.blockId : 'all'
  const availablePeriods = getReadingPeriods(blocks, blockFilter)
  const minimumPeriod = submissionPeriodsOnly ? getConsumptionStart(includeBaselinePeriod ? withBaselinePeriods(blocks) : blocks, blockFilter) : null
  const invalidPeriod = ready && !result.error && period !== 'all' && (
    (registeredPeriodsOnly && !availablePeriods.includes(period)) || (minimumPeriod !== null && minimumPeriod <= maximumPeriod && period < minimumPeriod))

  React.useEffect(() => {
    const controller = new AbortController()
    const load = async () => {
      try {
        const [year, month] = period === 'all' ? [null, null] : period.split('-').map(Number)
        const report = role === 'Admin' || role === 'Censor'
          ? await waterReadingsApi.getConsumptions(year, month, role, controller.signal) : { blocks: [], rows: [] }
        if (!controller.signal.aborted) {
          const selectedBlock = selection.scope === scope ? selection.blockId : 'all'
          const minimum = submissionPeriodsOnly ? getConsumptionStart(includeBaselinePeriod ? withBaselinePeriods(report.blocks) : report.blocks, selectedBlock) : null
          if (minimum && minimum <= maximumPeriod && period < minimum) setPeriod(minimum)
          if (registeredPeriodsOnly && period !== 'all'
            && !getReadingPeriods(report.blocks, selectedBlock).includes(period)) setPeriod('all')
          setResult({ key, report, error: null })
        }
      } catch (error) {
        if (!controller.signal.aborted) setResult({ key, report: { blocks: [], rows: [] }, error: error instanceof Error ? error.message : 'Unable to load consumption.' })
      }
    }
    if (!accountsLoading && !accountsError) void load()
    return () => controller.abort()
  }, [accountsError, accountsLoading, key, period, maximumPeriod, role, registeredPeriodsOnly, submissionPeriodsOnly, includeBaselinePeriod, scope, selection.scope, selection.blockId, setPeriod])

  return {
    blocks, availablePeriods, minimumPeriod, maximumPeriod, blockFilter, setBlockFilter: (blockId: string) => {
      setSelection({ scope, blockId })
      const minimum = submissionPeriodsOnly ? getConsumptionStart(includeBaselinePeriod ? withBaselinePeriods(blocks) : blocks, blockId) : null
      if (minimum && minimum <= maximumPeriod && period < minimum) setPeriod(minimum)
      if (registeredPeriodsOnly && period !== 'all') {
        if (!getReadingPeriods(blocks, blockId).includes(period)) setPeriod('all')
      }
    }, period, setPeriod,
    rows: ready && !invalidPeriod ? result.report.rows.filter((row) => {
      const start = submissionPeriodsOnly ? getConsumptionStart(includeBaselinePeriod ? withBaselinePeriods(blocks) : blocks, row.apartment.blockId) : null
      return (blockFilter === 'all' || row.apartment.blockId === blockFilter) && (!start || period >= start)
    }) : [],
    loading: accountsLoading || invalidPeriod || (!accountsError && result.key !== key),
    error: accountsError || (result.key === key ? result.error : null),
    refresh: () => {
      if (accountsError) void refreshAccounts()
      setRevision((value) => value + 1)
    },
  }
}
