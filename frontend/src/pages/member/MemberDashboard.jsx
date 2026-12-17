import { useLocation, useNavigate, Routes, Route, Navigate } from 'react-router-dom'
import { LogOut, Network, LayoutDashboard, Gift } from 'lucide-react'
import MemberBinaryTree from './MemberBinaryTree'
import MemberOverview from './MemberOverview'
import MemberRewards from './MemberRewards'

export default function MemberDashboard({ adminName = 'Member', onLogout }) {
  const location = useLocation()
  const navigate = useNavigate()
  const activePage = location.pathname === '/member/rewards'
    ? 'Rewards'
    : location.pathname === '/member/tree'
      ? 'Tree'
      : 'Overview'
  return (
    <div className="min-h-screen bg-[#F4F6F9]">
      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto flex h-20 max-w-[1600px] items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="rounded-lg bg-blue-50 p-2 text-blue-600"><Network size={22} /></span>
            <div>
              <p className="font-bold text-slate-800">Binary<span className="text-blue-600">Commission</span></p>
              <p className="text-xs text-gray-500">Member Portal</p>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-semibold text-slate-800">{adminName}</p>
              <p className="text-xs text-gray-500">Member</p>
            </div>
            <button onClick={onLogout} className="flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">
              <LogOut size={17} /><span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-[1600px] p-4 sm:p-6 lg:p-8">
        <div className="mb-6 flex gap-2">
          <button onClick={() => navigate('/member/dashboard')}
            className={`flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm ${activePage === 'Overview' ? 'bg-blue-600 text-white' : 'border border-gray-200 bg-white text-gray-600'}`}>
            <LayoutDashboard size={17} />Overview
          </button>
          <button onClick={() => navigate('/member/tree')}
            className={`flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm ${activePage === 'Tree' ? 'bg-blue-600 text-white' : 'border border-gray-200 bg-white text-gray-600'}`}>
            <Network size={17} />My Binary Tree
          </button>
          <button onClick={() => navigate('/member/rewards')}
            className={`flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm ${activePage === 'Rewards' ? 'bg-blue-600 text-white' : 'border border-gray-200 bg-white text-gray-600'}`}>
            <Gift size={17} />My Rewards
          </button>
        </div>
        <Routes>
          <Route path="/member/dashboard" element={<MemberOverview />} />
          <Route path="/member/tree" element={<MemberBinaryTree />} />
          <Route path="/member/rewards" element={<MemberRewards />} />
          <Route path="/member" element={<Navigate to="/member/dashboard" replace />} />
          <Route path="*" element={<Navigate to="/member/dashboard" replace />} />
        </Routes>
      </main>
    </div>
  )
}
