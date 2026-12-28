import React from 'react'
import { usePageFilter } from '../../../../hooks/usePageFilter'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import FormControl from '@mui/material/FormControl'
import InputLabel from '@mui/material/InputLabel'
import MenuItem from '@mui/material/MenuItem'
import Paper from '@mui/material/Paper'
import Select, { type SelectChangeEvent } from '@mui/material/Select'
import Snackbar from '@mui/material/Snackbar'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import AddIcon from '@mui/icons-material/Add'
import AccountInvitationIcon from '../../../../components/auth/AccountInvitationIcon'
import AccountLanguageSelect from '../../../../components/auth/AccountLanguageSelect'
import { accountLanguage, type AccountLanguage } from '../../../../i18n/accountLanguage'
import EmailConfirmationChip from '../../../../components/auth/EmailConfirmationChip'
import UserActivationInvitations from '../../components/UserActivationInvitations'
import { useTranslation } from 'react-i18next'
import AppDialog from '../../../../components/shared/AppDialog'
import EmptyState from '../../../../components/shared/EmptyState'
import LoadErrorState from '../../../../components/shared/LoadErrorState'
import PageHeader from '../../../../components/shared/PageHeader'
import SearchField from '../../../../components/shared/SearchField'
import { type DataColumn } from '../../../../components/shared/ResponsiveDataView'
import PagedResponsiveDataView from '../../../../components/shared/PagedResponsiveDataView'
import StatusChip from '../../../../components/shared/StatusChip'
import {
  superAdminApi,
  type SuperAdminAdminAccountResponse,
  type SuperAdminBlockResponse,
  type SuperAdminInvitationResponse,
} from '../../../../services/superAdminApi'
import type { AdminInviteStatus, PlatformAdminRow } from '../../types'

const tableEmptyValue = '-'
const toDate = (value?: string) => value?.slice(0, 10)
const statusKey = (status: AdminInviteStatus) => status === 'no_block' ? 'noBlock' : status

const normalizeStatus = (status: string): AdminInviteStatus => {
  const normalized = status.trim().toLowerCase()
  if (normalized === 'pastdue') return 'past_due'
  if (normalized === 'active' || normalized === 'invited' || normalized === 'suspended' || normalized === 'cancelled' || normalized === 'expired') {
    return normalized
  }
  return 'no_block'
}

const mapAdminAccount = (adminAccount: SuperAdminAdminAccountResponse): PlatformAdminRow => ({
  id: adminAccount.adminAccountId,
  ownerUserId: adminAccount.ownerUserId,
  emailConfirmed: adminAccount.ownerEmailConfirmed === true,
  name: adminAccount.ownerName,
  email: adminAccount.ownerEmail,
  assignedBlockName: adminAccount.assignedBlocks.length > 0 ? adminAccount.assignedBlocks.join(', ') : undefined,
  status: normalizeStatus(adminAccount.status),
  createdAt: toDate(adminAccount.createdAt) ?? tableEmptyValue,
  isActive: adminAccount.status === 'Active',
})

const mapInvitation = (invitation: SuperAdminInvitationResponse): PlatformAdminRow => ({
  id: invitation.invitationId,
  name: invitation.inviteeName,
  email: invitation.email,
  assignedBlockName: invitation.blockName,
  status: normalizeStatus(invitation.status),
  createdAt: toDate(invitation.createdAt) ?? tableEmptyValue,
  lastInviteSentAt: toDate(invitation.lastSentAt),
  isActive: invitation.status !== 'Cancelled' && invitation.status !== 'Expired',
})

const ManageAdmins: React.FC = () => {
  const { t, i18n } = useTranslation()
  const [activationTarget, setActivationTarget] = React.useState<PlatformAdminRow | null>(null)
  const [admins, setAdmins] = React.useState<PlatformAdminRow[]>([])
  const [blocks, setBlocks] = React.useState<SuperAdminBlockResponse[]>([])
  const [error, setError] = React.useState<string | null>(null)
  const [isLoading, setIsLoading] = React.useState(true)
  const [isDialogOpen, setIsDialogOpen] = React.useState(false)
  const [isCreatingAdmin, setIsCreatingAdmin] = React.useState(false)
  const [invitationLanguage, setInvitationLanguage] = React.useState<AccountLanguage>()
  const [snackbar, setSnackbar] = React.useState('')
  const [form, setForm] = React.useState({ name: '', email: '', blockId: '' })
  const [adminNameFilter, setAdminNameFilter] = usePageFilter('admins.name', '')
  const [blockFilter, setBlockFilter] = usePageFilter('admins.block', '')

  const loadAdmins = React.useCallback(async () => {
    setIsLoading(true)
    setError(null)

    try {
      const [adminAccounts, invitations, platformBlocks] = await Promise.all([
        superAdminApi.getAdminAccounts(),
        superAdminApi.getAdminInvitations(),
        superAdminApi.getBlocks(),
      ])
      setAdmins([...adminAccounts.map(mapAdminAccount), ...invitations.map(mapInvitation)])
      setBlocks(platformBlocks)
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : 'Unable to load platform administrators')
    } finally {
      setIsLoading(false)
    }
  }, [])

  React.useEffect(() => {
    let active = true
    queueMicrotask(() => { if (active) void loadAdmins() })
    return () => { active = false }
  }, [loadAdmins])

  const handleAddAdmin = async () => {
    if (!form.name.trim() || !form.email.trim() || isCreatingAdmin) return

    setIsCreatingAdmin(true)
    setError(null)

    try {
      await superAdminApi.createAdminAccount({
        ownerName: form.name.trim(),
        ownerEmail: form.email.trim(),
        locale: invitationLanguage ?? accountLanguage(i18n.language),
        blockId: form.blockId || null,
      })
      setForm({ name: '', email: '', blockId: '' })
      setInvitationLanguage(undefined)
      setIsDialogOpen(false)
      setSnackbar(t('superAdmin.manageAdmins.snackbar.created'))
      await loadAdmins()
    } catch (nextError) {
      setSnackbar(nextError instanceof Error ? nextError.message : t('superAdmin.manageAdmins.errors.createFailed'))
    } finally {
      setIsCreatingAdmin(false)
    }
  }

  const filteredAdmins = React.useMemo(() => {
    const normalizedName = adminNameFilter.trim().toLowerCase()
    const normalizedBlock = blockFilter.trim().toLowerCase()

    return admins.filter((admin) => {
      const matchesName = !normalizedName || admin.name.toLowerCase().includes(normalizedName)
      const matchesBlock = !normalizedBlock || (admin.assignedBlockName ?? '').toLowerCase().includes(normalizedBlock)

      return matchesName && matchesBlock
    })
  }, [adminNameFilter, admins, blockFilter])

  const clearFilters = () => {
    setAdminNameFilter('')
    setBlockFilter('')
  }

  const availableBlocks = React.useMemo(
    () => blocks.filter((block) => !block.adminAccountId),
    [blocks],
  )

  const columns: DataColumn<PlatformAdminRow>[] = [
    { key: 'name', label: t('superAdmin.manageAdmins.columns.name'), cardRole: 'primary', render: (admin) => admin.name },
    { key: 'email', label: t('superAdmin.manageAdmins.columns.email'), render: (admin) => admin.email },
    { key: 'emailConfirmation', label: t('onboarding.emailConfirmation'), render: (admin) => <EmailConfirmationChip confirmed={admin.emailConfirmed === true} /> },
    { key: 'assignedBlock', label: t('superAdmin.manageAdmins.columns.assignedBlock'), render: (admin) => admin.assignedBlockName ?? tableEmptyValue },
    {
      key: 'status',
      label: t('superAdmin.manageAdmins.columns.status'),
      cardRole: 'status',
      render: (admin) => <StatusChip status={admin.status} label={t(`superAdmin.manageAdmins.status.${statusKey(admin.status)}`)} />,
    },
    { key: 'createdAt', label: t('superAdmin.manageAdmins.columns.createdAt'), render: (admin) => admin.createdAt },
    { key: 'lastInviteSentAt', label: t('superAdmin.manageAdmins.columns.lastInviteSentAt'), render: (admin) => admin.lastInviteSentAt ?? tableEmptyValue },
    { key: 'actions', label: t('common.actions'), cardRole: 'actions', actions: admin => [
      { id: 'activation', label: t('onboarding.invitations'), icon: <AccountInvitationIcon />, visible: Boolean(admin.ownerUserId), onClick: () => setActivationTarget(admin) },
    ] },
  ]

  return (
    <Box>
      <AppDialog open={Boolean(activationTarget)} title={t('onboarding.invitations')} cancelLabel={t('common.close')} confirmLabel={t('common.close')}
        hideCancelButton maxWidth="md" onCancel={() => setActivationTarget(null)} onConfirm={() => setActivationTarget(null)}>
        {activationTarget?.ownerUserId && <UserActivationInvitations key={activationTarget.ownerUserId} userId={activationTarget.ownerUserId}
          email={activationTarget.email} emailConfirmed={activationTarget.emailConfirmed}
          onSent={(email) => { setActivationTarget(current => current ? { ...current, email } : current); void loadAdmins() }} />}
      </AppDialog>
      <PageHeader
        title={t('superAdmin.manageAdmins.title')}
        description={t('superAdmin.manageAdmins.description')}
      />

      <Paper
        sx={{
          alignItems: { xs: 'stretch', md: 'center' },
          display: 'flex',
          flexDirection: { xs: 'column', md: 'row' },
          gap: 1.5,
          justifyContent: 'space-between',
          mb: 2,
          p: 2,
        }}
      >
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, width: { xs: '100%', md: 'auto' } }}>
          <SearchField
            disabled={Boolean(error)}
            label={t('superAdmin.manageAdmins.filters.searchAdmin')}
            size="small"
            value={adminNameFilter}
            onClear={() => setAdminNameFilter('')}
            onChange={(event) => setAdminNameFilter(event.target.value)}
            sx={{ width: { xs: '100%', sm: 240 } }}
          />
          <SearchField
            disabled={Boolean(error)}
            label={t('superAdmin.manageAdmins.filters.searchBlock')}
            size="small"
            value={blockFilter}
            onClear={() => setBlockFilter('')}
            onChange={(event) => setBlockFilter(event.target.value)}
            sx={{ width: { xs: '100%', sm: 220 } }}
          />
        </Box>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, justifyContent: 'flex-end', width: { xs: '100%', md: 'auto' } }}>
          <Button startIcon={<AddIcon />} variant="contained" onClick={() => setIsDialogOpen(true)}>
            {t('superAdmin.manageAdmins.actions.addAdmin')}
          </Button>
        </Box>
      </Paper>

      {isLoading ? (
        <Paper sx={{ alignItems: 'center', display: 'grid', gap: 1.5, justifyItems: 'center', p: 4 }}>
          <CircularProgress size={32} />
          <Typography color="text.secondary">{t('superAdmin.manageAdmins.loading')}</Typography>
        </Paper>
      ) : error ? (
        <LoadErrorState helperText={t('superAdmin.manageAdmins.errors.loadFailed')} onRetry={loadAdmins} />
      ) : admins.length === 0 ? (
        <EmptyState
          actionLabel={t('superAdmin.manageAdmins.actions.addAdmin')}
          headline={t('superAdmin.manageAdmins.empty.headline')}
          helperText={t('superAdmin.manageAdmins.empty.helperText')}
          onAction={() => setIsDialogOpen(true)}
        />
      ) : filteredAdmins.length === 0 ? (
        <EmptyState
          actionLabel={t('common.clearFilters')}
          headline={t('superAdmin.manageAdmins.filters.emptyHeadline')}
          helperText={t('superAdmin.manageAdmins.filters.emptyHelper')}
          onAction={clearFilters}
        />
      ) : (
        <PagedResponsiveDataView
          endpoint="/super-admin/admin-accounts/page"
          query={{ search: adminNameFilter, blockSearch: blockFilter }}
          mapRow={(row: { account?: SuperAdminAdminAccountResponse; invitation?: SuperAdminInvitationResponse }) => row.account ? mapAdminAccount(row.account) : mapInvitation(row.invitation!)}
          paginationId="ManageAdmins-1"
          paginationResetKey={JSON.stringify([adminNameFilter, blockFilter])}
          ariaLabel={t('superAdmin.manageAdmins.title')}
          columns={columns}
          desktopTableMinWidth={1200}
          getRowId={(admin) => admin.id}
          rows={filteredAdmins}
        />
      )}

      <AppDialog
        cancelLabel={t('common.cancel')}
        confirmDisabled={!form.name.trim() || !form.email.trim() || isCreatingAdmin}
        confirmLabel={isCreatingAdmin ? t('superAdmin.manageAdmins.actions.creatingAdmin') : t('superAdmin.manageAdmins.actions.createAdmin')}
        contentSx={{ display: 'grid', gap: 2 }}
        onCancel={() => { setIsDialogOpen(false); setInvitationLanguage(undefined) }}
        onConfirm={() => { void handleAddAdmin() }}
        open={isDialogOpen}
        title={t('superAdmin.manageAdmins.dialog.title')}
      >
        <TextField autoFocus required label={t('superAdmin.manageAdmins.columns.name')} value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} />
        <TextField required type="email" label={t('superAdmin.manageAdmins.columns.email')} value={form.email} onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))} />
        <AccountLanguageSelect value={invitationLanguage ?? accountLanguage(i18n.language)} onChange={setInvitationLanguage} disabled={isCreatingAdmin} />
        <FormControl>
          <InputLabel>{t('superAdmin.manageAdmins.dialog.blockAssignment')}</InputLabel>
          <Select label={t('superAdmin.manageAdmins.dialog.blockAssignment')} value={form.blockId} onChange={(event: SelectChangeEvent) => setForm((current) => ({ ...current, blockId: event.target.value }))}>
            <MenuItem value="">{t('superAdmin.manageAdmins.dialog.noBlock')}</MenuItem>
            {availableBlocks.map((block) => (
              <MenuItem key={block.blockId} value={block.blockId}>
                {t('common.blockValue', { block: block.blockName })}
              </MenuItem>
            ))}
            {availableBlocks.length === 0 && (
              <MenuItem disabled value="__no_unassigned_blocks__">
                {t('superAdmin.manageAdmins.dialog.noUnassignedBlocks')}
              </MenuItem>
            )}
          </Select>
        </FormControl>
      </AppDialog>
      <Snackbar
        anchorOrigin={{ horizontal: 'right', vertical: 'bottom' }}
        open={Boolean(snackbar)}
        autoHideDuration={3000}
        message={snackbar}
        onClose={() => setSnackbar('')}
      />
    </Box>
  )
}

export default ManageAdmins
