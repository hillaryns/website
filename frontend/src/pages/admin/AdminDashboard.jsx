import { useState } from 'react'
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import AdminSidebar from '../../components/admin/AdminSidebar'
import AdminNavbar from '../../components/admin/AdminNavbar'
import DashboardOverview from './DashboardOverview'
import ManageMembers from './ManageMembers'
import MemberKYC from './MemberKYC'
import FinancialTransactions from './FinancialTransactions'
import PaymentRequests from './PaymentRequests'
import WithdrawalRequests from './WithdrawalRequests'
import ManagePins from './ManagePins'
import Reports from './Reports'
import Settings from './Settings'
import AdminBinaryTree from './AdminBinaryTree'

const routeForPage = {
  Dashboard: '/admin/dashboard',
  'Binary Tree': '/admin/binary-tree',
  'Manage Members': '/admin/manage-members',
  'Member KYC': '/admin/member-kyc',
  'Financial Transactions': '/admin/financial-transactions',
  'Payment Requests': '/admin/payment-requests',
  'Withdrawal Requests': '/admin/withdrawal-requests',
  'Manage Pins': '/admin/manage-pins',
  Reports: '/admin/reports',
  Settings: '/admin/settings'
}

const pageForRoute = Object.fromEntries(
  Object.entries(routeForPage).map(([label, route]) => [route, label])
)

export default function AdminDashboard({ adminName = 'Administrator', onLogout }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const location = useLocation()
  const navigate = useNavigate()
  const activePage = pageForRoute[location.pathname] || 'Dashboard'

  const setActivePage = (page) => {
    navigate(routeForPage[page])
    setMenuOpen(false)
  }

  return (
    <div className="admin-shell min-h-screen bg-[#F4F6F9] flex">
      <AdminSidebar activePage={activePage} setActivePage={setActivePage} onLogout={onLogout} mobileOpen={menuOpen} />
      {menuOpen && <button aria-label="Close navigation" onClick={() => setMenuOpen(false)} className="fixed inset-0 z-40 bg-slate-900/30 md:hidden" />}
      <div className="flex-1 min-w-0">
        <AdminNavbar adminName={adminName} onMenu={() => setMenuOpen(true)} />
        <main className="p-4 sm:p-6 lg:p-8">
          <Routes>
            <Route path="/admin/dashboard" element={<DashboardOverview adminName={adminName} />} />
            <Route path="/admin/binary-tree" element={<AdminBinaryTree />} />
            <Route path="/admin/manage-members" element={<ManageMembers />} />
            <Route path="/admin/member-kyc" element={<MemberKYC />} />
            <Route path="/admin/financial-transactions" element={<FinancialTransactions />} />
            <Route path="/admin/payment-requests" element={<PaymentRequests />} />
            <Route path="/admin/withdrawal-requests" element={<WithdrawalRequests />} />
            <Route path="/admin/manage-pins" element={<ManagePins />} />
            <Route path="/admin/reports" element={<Reports />} />
            <Route path="/admin/settings" element={<Settings onLogout={onLogout} />} />
            <Route path="/admin" element={<Navigate to="/admin/dashboard" replace />} />
            <Route path="*" element={<Navigate to="/admin/dashboard" replace />} />
          </Routes>
        </main>
      </div>
    </div>
  )
}
