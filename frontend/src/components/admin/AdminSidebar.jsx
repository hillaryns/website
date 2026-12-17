
import {
  LayoutDashboard,
  Users,
  ShieldCheck,
  Wallet,
  ArrowLeftRight,
  ArrowDownToLine,
  FileBarChart,
  CreditCard,
  Settings,
  LogOut,
  Network
} from 'lucide-react'

const menuItems = [
  { label: 'Dashboard', icon: LayoutDashboard },
  { label: 'Binary Tree', icon: Network },
  { label: 'Manage Members', icon: Users },
  { label: 'Member KYC', icon: ShieldCheck },
  { label: 'Financial Transactions', icon: ArrowLeftRight },
  { label: 'Payment Requests', icon: Wallet },
  { label: 'Withdrawal Requests', icon: ArrowDownToLine },
  { label: 'Reports', icon: FileBarChart },
  { label: 'Manage Pins', icon: CreditCard },
  { label: 'Settings', icon: Settings }
]

export default function AdminSidebar({ activePage, setActivePage, onLogout, mobileOpen }) {
  return (
    <aside className={`fixed inset-y-0 left-0 z-50 w-64 min-h-screen bg-white border-r border-gray-200 flex flex-col transition-transform md:relative md:translate-x-0 ${mobileOpen ? 'translate-x-0' : '-translate-x-full'}`}>
      <div className="h-20 flex items-center px-6 border-b border-gray-200">
        <h1 className="text-xl font-bold text-slate-800">
          Binary<span className="text-blue-600">Commission</span>
        </h1>
      </div>

      <div className="px-6 py-6 border-b border-gray-100">
        <p className="text-xs text-gray-400 uppercase tracking-wider">
          Administrator
        </p>
        <p className="font-semibold text-slate-800 mt-1">Admin Panel</p>
      </div>

      <nav className="flex-1 px-3 py-5 space-y-1">
        {menuItems.map((item) => {
          const Icon = item.icon
          const active = activePage === item.label

          return (
            <button
              key={item.label}
              onClick={() => setActivePage(item.label)}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm transition-colors ${
                active
                  ? 'bg-blue-50 text-blue-700 font-semibold'
                  : 'text-gray-600 hover:bg-gray-50'
              }`}
            >
              <Icon size={19} />
              {item.label}
            </button>
          )
        })}
      </nav>

      <div className="p-3 border-t border-gray-200">
        <button
          onClick={onLogout}
          className="w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm text-red-600 hover:bg-red-50"
        >
          <LogOut size={19} />
          Logout
        </button>
      </div>
    </aside>
  )
}
