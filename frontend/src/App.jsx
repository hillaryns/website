import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { ArrowLeft, Eye, EyeOff, LockKeyhole, Network, ShieldCheck, Users } from 'lucide-react'
import api from './services/api'
import AdminDashboard from './pages/admin/AdminDashboard'
import MemberDashboard from './pages/member/MemberDashboard'
import RegistrationPage from './pages/public/RegistrationPage'
import {
  AUTH_EXPIRED_EVENT,
  clearStoredAuth,
  getStoredToken,
  getStoredUser,
  storeAuth
} from './services/authStorage'

export default function App() {
  const navigate = useNavigate()
  const location = useLocation()
  const [portal, setPortal] = useState(null)
  const [showPassword, setShowPassword] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [loggedInUser, setLoggedInUser] = useState(null)

  useEffect(() => {
    const token = getStoredToken()
    const storedUser = getStoredUser()
    if (token && storedUser) {
      setLoggedInUser(storedUser)
    }

    const handleAuthExpired = () => {
      setLoggedInUser(null)
      setPortal(null)
      setError('')
    }
    window.addEventListener(AUTH_EXPIRED_EVENT, handleAuthExpired)
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, handleAuthExpired)
  }, [])

  if (location.pathname === '/register') {
    return <RegistrationPage />
  }

  const handleLogin = async (event) => {
    event.preventDefault()
    setError('')
    setLoading(true)
    try {
      const response = await api.post('/auth/login', {
        email,
        password,
        portal: portal.toLowerCase()
      })
      const { token, user } = response.data
      if (user.role?.toLowerCase() !== portal.toLowerCase()) {
        setError('You are not authorized to access this portal.')
        return
      }
      storeAuth({ token, user })
      setLoggedInUser(user)
      setPassword('')
      navigate(user.role?.toLowerCase() === 'admin' ? '/admin/dashboard' : '/member/dashboard')
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to connect to the server. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  const handleLogout = () => {
    clearStoredAuth()
    setLoggedInUser(null)
    setPortal(null)
    setEmail('')
    setPassword('')
    setError('')
    navigate('/')
  }

  if (loggedInUser?.role?.toLowerCase() === 'admin') {
    return <AdminDashboard adminName={loggedInUser.name} onLogout={handleLogout} />
  }

  if (loggedInUser?.role?.toLowerCase() === 'member') {
    return <MemberDashboard adminName={loggedInUser.name} onLogout={handleLogout} />
  }

  return (
    <div className="min-h-screen bg-[#F4F6F9] flex items-center justify-center p-6 text-slate-800">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 inline-flex rounded-xl bg-[#1E3A5F] p-4 text-white"><Network size={34} /></div>
          <h1 className="text-3xl font-bold">Binary<span className="text-blue-600">Commission</span></h1>
          <p className="mt-2 text-sm text-gray-500">Secure financial network administration</p>
        </div>
        {portal === 'Member' && (
          <button
            type="button"
            onClick={() => window.location.assign('/register')}
            className="mt-4 w-full rounded-lg border border-blue-200 py-3 text-sm font-semibold text-blue-600 hover:bg-blue-50"
          >
            Create a Member Account
          </button>
        )}

        {!portal ? (
          <div className="rounded-xl border border-gray-200 bg-white p-7 shadow-sm">
            <h2 className="text-xl font-semibold text-center">Choose a portal</h2>
            <p className="mt-2 mb-6 text-center text-sm text-gray-500">Select the account type you want to access.</p>
            <div className="space-y-3">
              {[
                ['Admin', ShieldCheck, 'Manage members, commissions and financial operations'],
                ['Member', Users, 'View account, network and earnings']
              ].map(([label, Icon, description]) => (
                <button key={label} onClick={() => setPortal(label)} className="flex w-full items-center gap-4 rounded-lg border border-gray-200 p-4 text-left hover:border-blue-400 hover:bg-blue-50">
                  <span className="rounded-lg bg-blue-50 p-3 text-blue-600"><Icon size={24} /></span>
                  <span className="flex-1"><strong className="block">{label} Portal</strong><small className="text-gray-500">{description}</small></span>
                  <span className="text-gray-400">→</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-gray-200 bg-white p-7 shadow-sm">
            <button onClick={() => { setPortal(null); setEmail(''); setPassword(''); setError('') }} className="mb-6 flex items-center gap-2 text-sm text-gray-500 hover:text-slate-800">
              <ArrowLeft size={16} /> Back to portals
            </button>
            <h2 className="text-xl font-semibold">{portal} Login</h2>
            <p className="mt-1 mb-6 text-sm text-gray-500">Sign in to your {portal.toLowerCase()} account.</p>
            <form onSubmit={handleLogin} className="space-y-4">
              <div><label className="mb-2 block text-sm text-gray-600">Email address</label><input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="w-full rounded-lg border border-gray-200 px-4 py-3 text-sm outline-none focus:border-blue-500" /></div>
              <div><label className="mb-2 block text-sm text-gray-600">Password</label>
                <div className="relative"><input type={showPassword ? 'text' : 'password'} required value={password} onChange={(e) => setPassword(e.target.value)} className="w-full rounded-lg border border-gray-200 px-4 py-3 pr-12 text-sm outline-none focus:border-blue-500" />
                  <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-4 top-3.5 text-gray-400">{showPassword ? <EyeOff size={19} /> : <Eye size={19} />}</button>
                </div>
              </div>
              {error && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
              <button disabled={loading} className="w-full rounded-lg bg-[#1E3A5F] py-3 font-semibold text-white disabled:opacity-50">{loading ? 'Signing in...' : 'Sign In'}</button>
            </form>
            <div className="mt-6 flex items-center justify-center gap-2 text-xs text-gray-400"><LockKeyhole size={15} /> Protected {portal} Portal</div>
          </div>
        )}
        <p className="mt-8 text-center text-xs text-gray-400">© 2026 BinaryCommission. All rights reserved.</p>
      </div>
    </div>
  )
}
