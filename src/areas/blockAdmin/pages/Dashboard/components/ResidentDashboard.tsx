import React from 'react'
import Typography from '@mui/material/Typography'
import Box from '@mui/material/Box'
import Chip from '@mui/material/Chip'
import CircularProgress from '@mui/material/CircularProgress'
import Paper from '@mui/material/Paper'
import { useTranslation } from 'react-i18next'
import EmptyState from '../../../../../components/shared/EmptyState'
import LoadErrorState from '../../../../../components/shared/LoadErrorState'
import LoadingState from '../../../../../components/shared/LoadingState'
import { RoleContext } from '../../../../../contexts/RoleContext'
import { blocksApi } from '../../../../../services/blocksApi'
import { personsApi } from '../../../../../services/personsApi'
import { formatCurrency, useResidentPortal } from '../../../../../hooks/useApartmentData'
import { formatCubicMeters } from '../../../../../utils/formatters'
import { useResidentWaterIndex } from '../../../../../hooks/useResidentWaterIndex'
import { useResidentFinanceSummary } from '../../../../../hooks/useResidentFinance'
import type { BlockOverview } from '../../../../../types/block'
import type { PersonApartmentSummary, PersonResponse } from '../../../../../types/management'
import { ContentCard, DashboardActivityList, DashboardHeader, DashboardPage, StatGrid } from './DashboardSystem'
import ResidentCurrentDue from './ResidentCurrentDue'
import ResidentQuickActions from './ResidentQuickActions'

const ResidentDashboard: React.FC = () => {
  const { t, i18n } = useTranslation()
  const { account } = React.useContext(RoleContext)
  const { currentBalance, financeAvailable, resident, residentInvoices } = useResidentPortal()
  const finance = useResidentFinanceSummary(!financeAvailable)
  const { rows: waterIndexRows } = useResidentWaterIndex()
  const [databaseResident, setDatabaseResident] = React.useState<PersonResponse | null>(null)
  const [databaseBlocks, setDatabaseBlocks] = React.useState<BlockOverview[]>([])
  const [isApartmentsLoading, setIsApartmentsLoading] = React.useState(Boolean(account.personId))
  const [apartmentsError, setApartmentsError] = React.useState<string | null>(null)
  const latestSubmittedPeriod = waterIndexRows
    .filter((row) => row.value !== null && row.submittedAt)
    .map((row) => ({ month: row.month, year: row.year }))
    .sort((first, second) => first.year - second.year || first.month - second.month)
    .at(-1)
  const latestIndexRows = latestSubmittedPeriod
    ? waterIndexRows.filter((row) =>
        row.year === latestSubmittedPeriod.year
        && row.month === latestSubmittedPeriod.month
        && row.value !== null,
      )
    : []
  const getWaterTotal = (utility: 'cold' | 'hot', period?: { year: number, month: number }) => {
    if (!period) return null
    const matchingRows = waterIndexRows.filter((row) =>
      row.year === period.year
      && row.month === period.month
      && row.value !== null
      && row.utilityType.toLowerCase().includes(utility),
    )

    return matchingRows.length === 0 ? null : matchingRows.reduce((sum, row) => sum + (row.value ?? 0), 0)
  }
  const previousSubmittedPeriod = latestSubmittedPeriod
    ? {
        month: new Date(latestSubmittedPeriod.year, latestSubmittedPeriod.month - 2, 1).getMonth() + 1,
        year: new Date(latestSubmittedPeriod.year, latestSubmittedPeriod.month - 2, 1).getFullYear(),
      }
    : undefined
  const buildWaterSummary = (utility: 'cold' | 'hot') => {
    const currentTotal = getWaterTotal(utility, latestSubmittedPeriod)
    const previousTotal = getWaterTotal(utility, previousSubmittedPeriod)
    const consumption = currentTotal === null ? null : previousTotal === null ? 0 : currentTotal - previousTotal

    return {
      consumption,
      currentTotal,
      previousTotal,
    }
  }
  const renderIndexMovement = (summary: ReturnType<typeof buildWaterSummary>) => {
    if (summary.currentTotal === null) return t('dashboard.resident.noRegisteredIndexYet')
    if (summary.previousTotal === null) return formatCubicMeters(summary.currentTotal)
    return `${formatCubicMeters(summary.previousTotal)} \u2192 ${formatCubicMeters(summary.currentTotal)}`
  }
  const demoAnnouncements = [
    { id: 'A1', date: '2026-05-01', textKey: 'dashboard.resident.announcements.elevator' },
    { id: 'A2', date: '2026-04-20', textKey: 'dashboard.resident.announcements.water' },
  ]
  const month = new Intl.DateTimeFormat(i18n.language, { month: 'long', year: 'numeric' })
  const announcements = financeAvailable ? demoAnnouncements.map(item => ({
    id: item.id, title: t(item.textKey), secondary: new Date(item.date).toLocaleDateString(),
  })) : (finance.data?.recentPublications ?? []).map(item => ({
    id: item.id,
    title: t(item.type === 'correctionPublished' ? 'financeCorrections.dashboardEvent' : 'financePublication.dashboardEvent', {
      block: item.blockName, period: month.format(new Date(item.year, item.month - 1, 1)),
    }),
    occurredAt: item.occurredAt,
  }))

  const pending = React.useRef<AbortController | null>(null)
  const loadResidentApartments = React.useCallback(async () => {
    pending.current?.abort()
    if (!account.personId) {
      setDatabaseResident(null)
      setDatabaseBlocks([])
      setApartmentsError(null)
      setIsApartmentsLoading(false)
      return
    }

    const request = new AbortController()
    pending.current = request
    const { signal } = request
    setIsApartmentsLoading(true)
    setApartmentsError(null)

    try {
      const [nextResident, nextBlocks] = await Promise.all([
        personsApi.getById(account.personId, signal),
        blocksApi.getOverview(undefined, signal),
      ])
      signal.throwIfAborted()
      setDatabaseResident(nextResident)
      setDatabaseBlocks(nextBlocks)
    } catch (nextError) {
      if (signal.aborted) return
      request.abort()
      setApartmentsError(nextError instanceof Error ? nextError.message : 'Unable to load apartments')
    } finally {
      if (pending.current === request) setIsApartmentsLoading(false)
    }
  }, [account.personId])

  React.useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void loadResidentApartments()
    }, 0)

    return () => {
      window.clearTimeout(timeoutId)
      pending.current?.abort()
      pending.current = null
    }
  }, [loadResidentApartments])

  const blocksById = React.useMemo(
    () => new Map(databaseBlocks.map((block) => [block.id, block])),
    [databaseBlocks],
  )

  const apartmentsByBlock = React.useMemo(
    () =>
      (databaseResident?.apartments ?? []).reduce<Record<string, PersonApartmentSummary[]>>((acc, apartment) => {
        acc[apartment.blockId] = [...(acc[apartment.blockId] ?? []), apartment]
        return acc
      }, {}),
    [databaseResident],
  )

  const renderApartmentsPanel = () => {
    if (isApartmentsLoading) {
      return (
        <Paper sx={{ alignItems: 'center', display: 'grid', gap: 1.5, justifyItems: 'center', mt: 1.5, p: 4 }}>
          <CircularProgress size={32} />
          <Typography color="text.secondary">{t('dashboard.resident.apartmentsLoading')}</Typography>
        </Paper>
      )
    }

    if (apartmentsError) {
      return (
        <Box sx={{ mt: 1.5 }}>
          <LoadErrorState helperText={t('dashboard.resident.apartmentsLoadFailed')} onRetry={() => { void loadResidentApartments() }} />
        </Box>
      )
    }

    if (!databaseResident || databaseResident.apartments.length === 0) {
      return (
        <Box sx={{ mt: 1.5 }}>
          <EmptyState
            actionLabel={t('loadErrorState.retry')}
            headline={t('dashboard.resident.noApartmentsHeadline')}
            helperText={t('dashboard.resident.noApartmentsHelper')}
            onAction={() => { void loadResidentApartments() }}
          />
        </Box>
      )
    }

    return (
      <Box sx={{ display: 'grid', gap: 1.25, mt: 1.5 }}>
        {Object.entries(apartmentsByBlock).map(([blockId, apartments]) => {
          const block = blocksById.get(blockId)
          const administratorName = block?.administratorName?.trim()
          const rawBlockLabel = block?.displayName ?? apartments[0]?.blockName ?? blockId
          const blockLabel = /^block\b/i.test(rawBlockLabel)
            ? rawBlockLabel
            : t('common.blockValue', { block: rawBlockLabel })
          return (
            <Box key={blockId} sx={{ display: 'grid', gap: 1 }}>
              <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
                <Typography>{blockLabel}</Typography>
                {administratorName && (
                  <Chip
                    size="small"
                    label={administratorName}
                    sx={{
                      maxWidth: '100%',
                      bgcolor: (theme) => theme.palette.mode === 'dark' ? 'rgba(129, 140, 248, 0.18)' : 'rgba(79, 70, 229, 0.08)',
                      border: '1px solid',
                      borderColor: (theme) => theme.palette.mode === 'dark' ? 'rgba(129, 140, 248, 0.32)' : 'rgba(79, 70, 229, 0.18)',
                      color: 'text.primary',
                      '& .MuiChip-label': {
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      },
                    }}
                  />
                )}
              </Box>
              <Box sx={{ display: 'grid', gap: 1 }}>
                {apartments.map((apartment) => (
                  <Box key={apartment.linkId} sx={{ p: 1.25, border: '1px solid', borderColor: 'divider', borderRadius: 1 }}>
                    <Typography sx={{ fontWeight: 500 }}>
                      {t('dashboard.resident.apartmentTitle', { number: apartment.apartmentNumber, resident: databaseResident.fullName })}
                    </Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
                      {[
                        apartment.staircaseName ? t('dashboard.resident.staircaseValue', { staircase: apartment.staircaseName }) : null,
                        t('persons.ownership.owner'),
                      ].filter(Boolean).join(' | ')}
                    </Typography>
                  </Box>
                ))}
              </Box>
            </Box>
          )
        })}
      </Box>
    )
  }

  return (
    <DashboardPage>
      <DashboardHeader title={t('dashboard.resident.title')} context={databaseResident?.fullName ?? account.name ?? resident?.name ?? ''} />

      <ResidentQuickActions showPay={!financeAvailable || residentInvoices.length > 0} />

      <StatGrid columns={{ xs: 'repeat(2, minmax(0, 1fr))' }}>
        {financeAvailable ? <ContentCard title={t('dashboard.resident.currentDue')}>
          <Typography variant="h5">{formatCurrency(currentBalance)}</Typography>
          <Typography variant="body2" color="text.secondary">{t('dashboard.resident.currentDueSubtitle')}</Typography>
        </ContentCard> : <ResidentCurrentDue summary={finance} />}

        <ContentCard title={t('dashboard.resident.lastMonthWaterConsumption')}>
          {latestIndexRows.length > 0 ? (
            <Box
              sx={{
                display: 'grid',
                gap: { xs: 1.5, sm: 2 },
                gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' },
              }}
            >
              <Box sx={{ display: 'grid', gap: 1 }}>
                {([
                  { label: t('dashboard.resident.coldWaterIndex'), summary: buildWaterSummary('cold') },
                  { label: t('dashboard.resident.hotWaterIndex'), summary: buildWaterSummary('hot') },
                ]).map((item) => (
                  <Box key={item.label}>
                    <Typography variant="body2" color="text.secondary">{item.label}</Typography>
                    <Typography sx={{ fontWeight: 700 }}>{renderIndexMovement(item.summary)}</Typography>
                  </Box>
                ))}
              </Box>
              <Box
                sx={{
                  borderLeft: { sm: '1px solid' },
                  borderTop: { xs: '1px solid', sm: 'none' },
                  borderColor: 'divider',
                  display: 'grid',
                  gap: 1,
                  pl: { sm: 2 },
                  pt: { xs: 1.5, sm: 0 },
                }}
              >
                {([
                  { label: t('dashboard.resident.coldWaterConsumption'), summary: buildWaterSummary('cold') },
                  { label: t('dashboard.resident.hotWaterConsumption'), summary: buildWaterSummary('hot') },
                ]).map((item) => (
                  <Box key={item.label}>
                    <Typography variant="body2" color="text.secondary">{item.label}</Typography>
                    <Typography sx={{ fontWeight: 700 }}>
                      {item.summary.consumption === null ? t('dashboard.resident.noRegisteredIndexYet') : formatCubicMeters(item.summary.consumption)}
                    </Typography>
                  </Box>
                ))}
              </Box>
            </Box>
          ) : (
            <Typography color="text.secondary">{t('dashboard.resident.noIndex')}</Typography>
          )}
        </ContentCard>
      </StatGrid>

      <Box
        sx={{
          display: 'grid',
          gap: 2,
          gridTemplateColumns: { xs: '1fr', lg: 'repeat(2, minmax(0, 1fr))' },
          alignItems: 'stretch',
        }}
      >
        <ContentCard title={t('dashboard.resident.myApartments')}>
          {renderApartmentsPanel()}
        </ContentCard>

        <ContentCard title={t('dashboard.resident.recentAnnouncements')}>
          {finance.loading ? <LoadingState variant="compact" label={t('finance.billing.loading')} />
            : finance.error ? <Typography color="text.secondary">{t('dashboard.resident.announcementsLoadError')}</Typography>
              : <DashboardActivityList emptyText={t('dashboard.resident.noAnnouncements')} items={announcements} />}
        </ContentCard>
      </Box>
    </DashboardPage>
  )
}

export default ResidentDashboard
