import React from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import Apartments from '../../areas/blockAdmin/pages/Apartments/Apartments'
import Blocks from '../../areas/blockAdmin/pages/Blocks/Blocks'
import BlockContext from '../../areas/blockAdmin/pages/Blocks/BlockContext'
import Consumption from '../../areas/blockAdmin/pages/Consumption/Consumption'
import ResidentMeters from '../../areas/blockAdmin/pages/Consumption/ResidentMeters'
import Dashboard from '../../areas/blockAdmin/pages/Dashboard/Dashboard'
import Finance from '../../areas/blockAdmin/pages/Finance/Finance'
import AdminBills from '../../areas/blockAdmin/pages/Finance/components/AdminBills'
import ApiCensorReviews from '../../areas/blockAdmin/pages/Finance/components/ApiCensorReviews'
import Reports from '../../areas/blockAdmin/pages/Reports/Reports'
import MaintenanceReportViewer from '../../areas/blockAdmin/pages/Reports/components/MaintenanceReportViewer'
import Persons from '../../areas/blockAdmin/pages/Persons/Persons'
import Settings from '../../areas/blockAdmin/pages/Settings/Settings'
import Staircases from '../../areas/blockAdmin/pages/Staircases/Staircases'
import ExportData from '../../areas/supportPlatform/pages/ExportData/ExportData'
import ManageAdmins from '../../areas/supportPlatform/pages/ManageAdmins/ManageAdmins'
import SuperAdminBlocks from '../../areas/supportPlatform/pages/SuperAdminBlocks/SuperAdminBlocks'
import SuperAdminBlockApartments from '../../areas/supportPlatform/pages/SuperAdminBlocks/SuperAdminBlockApartments'
import SuperAdminDashboard from '../../areas/supportPlatform/pages/SuperAdminDashboard/SuperAdminDashboard'
import SuperAdminUsers from '../../areas/supportPlatform/pages/SuperAdminUsers/SuperAdminUsers'
import SuperAdminPersons from '../../areas/supportPlatform/pages/SuperAdminPersons/SuperAdminPersons'
import SuperAdminConsumption from '../../areas/supportPlatform/pages/SuperAdminConsumption/SuperAdminConsumption'
import { RoleContext } from '../../contexts/RoleContext'
import AppLayout from '../../layouts/AppLayout'
import Login from '../../pages/Login/Login'
import AccountCreation from '../../pages/AccountCreation/AccountCreation'
import InvitationReview from '../../pages/InvitationReview/InvitationReview'
import AccountSecurity from '../../pages/AccountSecurity/AccountSecurity'
import ProtectedRoute from './ProtectedRoute'

type AppRoutesProps = {
  themeMode: 'light' | 'dark'
  toggleTheme: () => void
}

const DashboardRoute: React.FC = () => {
  const { role } = React.useContext(RoleContext)

  if (role === 'SuperAdmin') return <Navigate to="/superadmin/dashboard" replace />

  return <Dashboard />
}

const LegacyBillsRoute = () => {
  const { search } = useLocation()
  return <Navigate to={{ pathname: '/admin/bills', search }} replace />
}

const AppRoutes: React.FC<AppRoutesProps> = ({ themeMode, toggleTheme }) => (
  <Routes>
    <Route path="/" element={<Navigate to="/admin/dashboard" replace />} />
    <Route path="/login" element={<Login />} />
    <Route path="/create-account" element={<AccountCreation />} />
    <Route path="/activate-account" element={<AccountCreation />} />
    <Route path="/confirm-email" element={<AccountCreation />} />
    <Route path="/review-invitation" element={<InvitationReview />} />
    <Route path="/account/security" element={<AccountSecurity mode="manage" />} />
    <Route path="/forgot-password" element={<AccountSecurity mode="recovery" />} />
    <Route path="/reset-password" element={<AccountSecurity mode="confirm" />} />
    <Route path="/confirm-email-change" element={<AccountSecurity mode="confirm" />} />
    <Route path="/admin" element={<AppLayout toggleTheme={toggleTheme} themeMode={themeMode} />}>
        <Route index element={<ProtectedRoute permission="dashboard"><DashboardRoute /></ProtectedRoute>} />
        <Route path="dashboard" element={<ProtectedRoute permission="dashboard"><DashboardRoute /></ProtectedRoute>} />
        <Route path="blocks" element={<ProtectedRoute permission="blocks"><Blocks /></ProtectedRoute>} />
        <Route path="staircases" element={<ProtectedRoute permission="blocks"><Staircases /></ProtectedRoute>} />
        <Route path="apartments" element={<ProtectedRoute permission="blocks"><Apartments /></ProtectedRoute>} />
        <Route
          path="persons"
          element={<ProtectedRoute permission="persons"><Persons /></ProtectedRoute>}
        />
        <Route path="residents" element={<Navigate to="/admin/persons" replace />} />
        <Route path="finance" element={<ProtectedRoute permission="finance"><Finance /></ProtectedRoute>} />
        <Route path="bills" element={<ProtectedRoute permission="finance"><AdminBills /></ProtectedRoute>} />
        <Route path="finance/bills" element={<LegacyBillsRoute />} />
        <Route path="reviews" element={<ProtectedRoute permission="finance"><ApiCensorReviews /></ProtectedRoute>} />
        <Route path="reviews/:submissionId" element={<ProtectedRoute permission="finance"><ApiCensorReviews /></ProtectedRoute>} />
        <Route path="consumption" element={<ProtectedRoute permission="consumption"><Consumption /></ProtectedRoute>} />
        <Route path="meters" element={<ProtectedRoute permission="residentMeters"><ResidentMeters /></ProtectedRoute>} />
        <Route path="reports" element={<ProtectedRoute permission="reports"><Reports /></ProtectedRoute>} />
        <Route path="reports/maintenance/:runId" element={<ProtectedRoute permission="reports"><MaintenanceReportViewer /></ProtectedRoute>} />
        <Route path="settings" element={<ProtectedRoute permission="settings"><Settings /></ProtectedRoute>} />
        <Route path="blocks/:blockId/:section" element={<ProtectedRoute permission="blocks"><BlockContext /></ProtectedRoute>} />
        <Route path="super/*" element={<Navigate to="/superadmin/dashboard" replace />} />
    </Route>

    <Route path="/superadmin" element={<AppLayout toggleTheme={toggleTheme} themeMode={themeMode} />}>
      <Route index element={<Navigate to="/superadmin/dashboard" replace />} />
      <Route path="dashboard" element={<ProtectedRoute permission="superAdmin"><SuperAdminDashboard /></ProtectedRoute>} />
      <Route path="manage-admins" element={<ProtectedRoute permission="superAdmin"><ManageAdmins /></ProtectedRoute>} />
      <Route path="users" element={<ProtectedRoute permission="superAdmin"><SuperAdminUsers /></ProtectedRoute>} />
      <Route path="blocks" element={<ProtectedRoute permission="superAdmin"><SuperAdminBlocks /></ProtectedRoute>} />
      <Route path="blocks/:blockId/apartments" element={<ProtectedRoute permission="superAdmin"><SuperAdminBlockApartments /></ProtectedRoute>} />
      <Route
        path="persons"
        element={<ProtectedRoute permission="superAdmin"><SuperAdminPersons /></ProtectedRoute>}
      />
      <Route path="residents" element={<Navigate to="/superadmin/persons" replace />} />
      <Route path="consumption" element={<ProtectedRoute permission="superAdmin"><SuperAdminConsumption /></ProtectedRoute>} />
      <Route path="export" element={<ProtectedRoute permission="superAdmin"><ExportData /></ProtectedRoute>} />
    </Route>
  </Routes>
)

export default AppRoutes
