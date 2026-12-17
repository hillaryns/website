
import {
  Bell,
  Search,
  ChevronDown,
  UserCircle,
  Menu
} from 'lucide-react'

export default function AdminNavbar({ adminName = 'Administrator', onMenu }) {
  return (
    <header className="h-20 bg-white border-b border-gray-200 flex items-center justify-between px-4 sm:px-8">
      <button onClick={onMenu} className="mr-3 rounded-lg p-2 text-gray-600 md:hidden" aria-label="Open navigation"><Menu size={22} /></button>
      <div>
        <h2 className="text-lg font-semibold text-slate-800">
          Administration
        </h2>
        <p className="text-xs text-gray-500">
          Manage your BinaryCommission platform
        </p>
      </div>

      <div className="flex items-center gap-6">
        <div className="relative hidden lg:block">
          <Search
            size={18}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
          />
          <input
            type="text"
            placeholder="Search..."
            className="w-64 pl-10 pr-4 py-2.5 text-sm bg-gray-50 border border-gray-200 rounded-lg outline-none focus:border-blue-500"
          />
        </div>

        <button
          type="button"
          className="relative hidden text-gray-500 hover:text-blue-600 sm:block"
          aria-label="Notifications"
        >
          <Bell size={21} />
          <span className="absolute -top-1 -right-1 w-2 h-2 bg-red-500 rounded-full" />
        </button>

        <div className="flex items-center gap-3 border-l border-gray-200 pl-3 sm:pl-5">
          <UserCircle size={34} className="text-blue-600" />

          <div className="hidden sm:block">
            <p className="text-sm font-semibold text-slate-800">
              {adminName}
            </p>
            <p className="text-xs text-gray-500">
              Administrator
            </p>
          </div>

          <ChevronDown size={16} className="text-gray-400" />
        </div>
      </div>
    </header>
  )
}
