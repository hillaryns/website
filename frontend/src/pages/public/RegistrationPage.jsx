import { useMemo, useState } from 'react'
import { ArrowLeft, Eye, EyeOff, LockKeyhole, Network, UserPlus } from 'lucide-react'
import api from '../../services/api'
import { storeAuth } from '../../services/authStorage'

export default function RegistrationPage() {
  const initialReferralCode = useMemo(
    () => new URLSearchParams(window.location.search).get('ref') || '',
    []
  )
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    username: '',
    password: '',
    confirmPassword: '',
    referralCode: initialReferralCode
  })
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const update = (field) => (event) => {
    setForm({ ...form, [field]: event.target.value })
  }

  const submit = async (event) => {
    event.preventDefault()
    setError('')
    setLoading(true)
    try {
      const { data } = await api.post('/auth/register', form)
      storeAuth({ token: data.token, user: data.user })
      window.location.assign('/')
    } catch (err) {
      const response = err.response?.data
      setError(
        response?.message ||
        (err.code === 'ERR_NETWORK'
          ? 'Unable to reach the registration service. Please try again.'
          : 'Unable to create member account.')
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#F4F6F9] px-4 py-10 text-slate-800">
      <div className="mx-auto max-w-2xl">
        <a href="/" className="mb-6 inline-flex items-center gap-2 text-sm text-gray-500 hover:text-slate-800">
          <ArrowLeft size={16} /> Back to login
        </a>
        <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="mb-8 flex items-center gap-4">
            <span className="rounded-xl bg-[#1E3A5F] p-3 text-white"><Network size={28} /></span>
            <div>
              <h1 className="text-2xl font-bold">YaiLifestyle Member Registration</h1>
              <p className="mt-1 text-sm text-gray-500">Register with an existing member's referral code.</p>
            </div>
          </div>

          {error && <div className="mb-5 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}

          <form onSubmit={submit} className="grid gap-5 sm:grid-cols-2">
            <Field label="Full name" required>
              <input value={form.name} onChange={update('name')} required className="field" />
            </Field>
            <Field label="Email address" required>
              <input type="email" value={form.email} onChange={update('email')} required className="field" />
            </Field>
            <Field label="Phone number" required>
              <input value={form.phone} onChange={update('phone')} required className="field" />
            </Field>
            <Field label="Username" required>
              <input value={form.username} onChange={update('username')} required minLength="3" className="field" />
            </Field>
            <Field label="Password" required>
              <div className="relative">
                <input type={showPassword ? 'text' : 'password'} value={form.password} onChange={update('password')}
                  required minLength="8" className="field pr-12" />
                <button type="button" onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-2.5 text-gray-400">
                  {showPassword ? <EyeOff size={19} /> : <Eye size={19} />}
                </button>
              </div>
            </Field>
            <Field label="Confirm password" required>
              <input type={showPassword ? 'text' : 'password'} value={form.confirmPassword}
                onChange={update('confirmPassword')} required minLength="8" className="field" />
            </Field>
            <div className="sm:col-span-2">
              <Field label="Referral code" required>
                <input value={form.referralCode} onChange={update('referralCode')} required
                  placeholder="Enter the sponsoring member's referral code" className="field uppercase" />
              </Field>
            </div>
            <div className="sm:col-span-2">
              <button disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#1E3A5F] py-3 font-semibold text-white disabled:opacity-50">
                <UserPlus size={19} /> {loading ? 'Creating account...' : 'Create Member Account'}
              </button>
            </div>
          </form>

          <div className="mt-6 flex items-center justify-center gap-2 text-xs text-gray-400">
            <LockKeyhole size={15} /> Secure account creation
          </div>
        </div>
      </div>
    </div>
  )
}

function Field({ label, required, children }) {
  return (
    <label className="block text-sm text-gray-600">
      <span className="mb-2 block">{label}{required && <span className="text-red-500"> *</span>}</span>
      {children}
    </label>
  )
}
