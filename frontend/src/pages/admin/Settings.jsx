import { useEffect, useState } from 'react'
import api from '../../services/api'
import { Card, ErrorState, LoadingState, PageHeader } from '../../components/admin/AdminUI'

export default function Settings({ onLogout }) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '' })
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api.get('/admin/settings/profile').then(({ data }) => {
      setName(data.data.name); setEmail(data.data.email)
    }).catch((err) => setError(err.response?.data?.message || 'Unable to load settings.'))
      .finally(() => setLoading(false))
  }, [])

  const saveProfile = async (e) => {
    e.preventDefault(); setError(''); setMessage('')
    try {
      const { data } = await api.put('/admin/settings/profile', { name, email })
      setMessage(data.message)
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to update profile.')
    }
  }
  const changePassword = async (e) => {
    e.preventDefault(); setError(''); setMessage('')
    try {
      const { data } = await api.put('/admin/settings/password', passwords)
      setPasswords({ currentPassword: '', newPassword: '' }); setMessage(data.message)
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to change password.')
    }
  }

  if (loading) return <LoadingState label="Loading settings..." />
  return (
    <>
      <PageHeader title="Settings" description="Manage your administrator profile and session." />
      {error && <div className="mb-5"><ErrorState message={error} /></div>}
      {message && <div className="mb-5 rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-700">{message}</div>}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Admin Profile" description="Basic administrator account information">
          <form onSubmit={saveProfile} className="space-y-4 p-5">
            <div><label className="mb-1 block text-sm text-gray-600">Name</label><input value={name} onChange={(e) => setName(e.target.value)} required className="w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm" /></div>
            <div><label className="mb-1 block text-sm text-gray-600">Email</label><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required className="w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm" /></div>
            <button className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm text-white">Save Profile</button>
          </form>
        </Card>
        <Card title="Change Password" description="Use a new password of at least 12 characters">
          <form onSubmit={changePassword} className="space-y-4 p-5">
            <div><label className="mb-1 block text-sm text-gray-600">Current password</label><input type="password" value={passwords.currentPassword} onChange={(e) => setPasswords({ ...passwords, currentPassword: e.target.value })} required className="w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm" /></div>
            <div><label className="mb-1 block text-sm text-gray-600">New password</label><input type="password" minLength="12" value={passwords.newPassword} onChange={(e) => setPasswords({ ...passwords, newPassword: e.target.value })} required className="w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm" /></div>
            <button className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm text-white">Change Password</button>
          </form>
        </Card>
      </div>
      <Card title="Session" description="Sign out of this administrator session" className="mt-6">
        <div className="p-5"><button onClick={onLogout} className="rounded-lg bg-red-50 px-4 py-2.5 text-sm text-red-600">Logout</button></div>
      </Card>
    </>
  )
}
