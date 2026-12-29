import React from 'react'
import { usePageFilter } from './usePageFilter'
import { RoleContext } from '../contexts/RoleContext'
import { personsApi } from '../services/personsApi'
import { waterReadingsApi } from '../services/waterReadingsApi'
import type { PersonApartmentSummary, PersonResponse } from '../types/management'
import type { ApartmentWaterMeterResponse, BlockWaterReadingSettingsResponse, ResidentWaterMeterRow, WaterReadingSetupIssue } from '../types/waterReadings'

const getCurrentPeriod = () => {
  const now = new Date()
  return { year: now.getFullYear(), month: now.getMonth() + 1 }
}

const toPeriodKey = (year: number, month: number) => `${year}-${String(month).padStart(2, '0')}`

const buildConfiguredPeriods = (settings: BlockWaterReadingSettingsResponse[]) => {
  const current = getCurrentPeriod()
  const currentDate = new Date(current.year, current.month - 1, 1)
  const periods: Array<{ blockId: string, year: number, month: number }> = []

  settings
    .filter((item) => item.isEnabled && item.firstSubmissionDate)
    .forEach((item) => {
      const firstSubmissionDate = new Date(item.firstSubmissionDate as string)
      const periodDate = new Date(firstSubmissionDate.getFullYear(), firstSubmissionDate.getMonth() - 1, 1)

      while (periodDate <= currentDate) {
        periods.push({
          blockId: item.blockId,
          year: periodDate.getFullYear(),
          month: periodDate.getMonth() + 1,
        })
        periodDate.setMonth(periodDate.getMonth() + 1)
      }
    })

  return periods
}

export const formatResidentApartmentLabel = (apartment: PersonApartmentSummary) => [
  apartment.blockName ? `Block ${apartment.blockName}` : null,
  apartment.staircaseName ? `Staircase ${apartment.staircaseName}` : null,
  `Apartment ${apartment.apartmentNumber}`,
].filter(Boolean).join(', ')

export const useResidentWaterIndex = () => {
  const { account } = React.useContext(RoleContext)
  const [{ year, month }, setPeriod] = usePageFilter('residentWater.period', getCurrentPeriod)
  const [resident, setResident] = React.useState<PersonResponse | null>(null)
  const [meters, setMeters] = React.useState<ApartmentWaterMeterResponse[]>([])
  const [rows, setRows] = React.useState<ResidentWaterMeterRow[]>([])
  const [hasConfiguredSubmissionDate, setHasConfiguredSubmissionDate] = React.useState(false)
  const [readingEligibility, setReadingEligibility] = React.useState<Record<string, { canSubmitReadings: boolean, readingSetupIssue: WaterReadingSetupIssue | null }>>({})
  const [loading, setLoading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  const pending = React.useRef<AbortController | null>(null)
  const load = React.useCallback(async () => {
    pending.current?.abort()
    if (!account.personId) {
      setLoading(false)
      setResident(null)
      setMeters([])
      setRows([])
      setHasConfiguredSubmissionDate(false)
      setReadingEligibility({})
      setError(null)
      return
    }

    const request = new AbortController()
    pending.current = request
    const { signal } = request
    setLoading(true)
    setError(null)

    try {
      const nextResident = await personsApi.getById(account.personId, signal)
      signal.throwIfAborted()
      const apartmentIds = new Set(nextResident.apartments.map((apartment) => apartment.apartmentId))
      const blockIds = Array.from(new Set(nextResident.apartments.map((apartment) => apartment.blockId)))
      const settings = await Promise.all(blockIds.map((blockId) => waterReadingsApi.getBlockSettings(blockId, signal)))
      signal.throwIfAborted()
      const configuredPeriods = buildConfiguredPeriods(settings)
      const configuredBlockIds = new Set(configuredPeriods.map((period) => period.blockId))
      const configurations = await Promise.all(
        nextResident.apartments.map((apartment) => waterReadingsApi.getApartmentConfiguration(apartment.apartmentId, signal)),
      )
      signal.throwIfAborted()
      const nextMeters = configurations.flatMap(configuration => configuration.meters).filter((meter) => meter.isActive)
      // Bound the concurrent monthly reads so navigation can stop a long history early.
      const readings = []
      const batchSize = 4
      for (let offset = 0; offset < configuredPeriods.length; offset += batchSize) {
        const batch = await Promise.all(configuredPeriods.slice(offset, offset + batchSize)
          .map(period => waterReadingsApi.getReadingsByBlock(period.blockId, period.year, period.month, signal)))
        signal.throwIfAborted()
        for (const month of batch) {
          for (const reading of month) if (apartmentIds.has(reading.apartmentId)) readings.push(reading)
        }
      }
      const readingsByMeterPeriod = new Map(readings.map((reading) => [
        `${reading.apartmentWaterMeterId}-${toPeriodKey(reading.year, reading.month)}`,
        reading,
      ]))

      setResident(nextResident)
      setReadingEligibility(Object.fromEntries(configurations.map(configuration => {
        const apartment = nextResident.apartments.find(item => item.apartmentId === configuration.apartmentId)
        const hasSubmissionSettings = !!apartment && configuredBlockIds.has(apartment.blockId)
        return [configuration.apartmentId, {
          canSubmitReadings: configuration.canSubmitReadings && hasSubmissionSettings,
          readingSetupIssue: configuration.readingSetupIssue ?? (hasSubmissionSettings ? null : 'submissionNotConfigured'),
        }]
      })))
      setHasConfiguredSubmissionDate(configuredPeriods.length > 0)
      setMeters(nextMeters.filter((meter) => {
        const apartment = nextResident.apartments.find((item) => item.apartmentId === meter.apartmentId)
        return apartment ? configuredBlockIds.has(apartment.blockId) : false
      }))
      setRows(configuredPeriods.flatMap((period) => nextMeters
        .filter((meter) => {
          const apartment = nextResident.apartments.find((item) => item.apartmentId === meter.apartmentId)
          return apartment?.blockId === period.blockId
        })
        .map((meter) => {
          const apartment = nextResident.apartments.find((item) => item.apartmentId === meter.apartmentId)
          const reading = readingsByMeterPeriod.get(`${meter.id}-${toPeriodKey(period.year, period.month)}`)

          return {
            id: `${meter.id}-${period.year}-${period.month}`,
            meterId: meter.id,
            apartmentId: meter.apartmentId,
            apartmentNumber: apartment?.apartmentNumber ?? '',
            blockId: apartment?.blockId ?? '',
            blockName: apartment?.blockName ?? '',
            staircaseName: apartment?.staircaseName ?? null,
            utilityType: meter.utilityType,
            locationType: meter.locationType,
            meterName: meter.name,
            year: period.year,
            month: period.month,
            value: reading?.value ?? null,
            householdCount: reading?.householdCount ?? null,
            submittedAt: reading?.submittedAt ?? null,
          }
        })))
    } catch (nextError) {
      if (signal.aborted) return
      request.abort()
      setResident(null)
      setMeters([])
      setRows([])
      setHasConfiguredSubmissionDate(false)
      setReadingEligibility({})
      setError(nextError instanceof Error ? nextError.message : 'Water index data could not be loaded.')
    } finally {
      if (pending.current === request) setLoading(false)
    }
  }, [account.personId])

  React.useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void load()
    }, 0)

    return () => {
      window.clearTimeout(timeoutId)
      pending.current?.abort()
      pending.current = null
    }
  }, [load])

  return {
    apartments: resident?.apartments ?? [],
    error,
    hasConfiguredSubmissionDate,
    readingEligibility,
    loading,
    meters,
    month,
    refresh: load,
    resident,
    rows,
    setPeriod,
    year,
  }
}
