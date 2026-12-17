import { useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import api from '../../services/api'
import { Card, ErrorState, LoadingState, PageHeader } from '../../components/admin/AdminUI'

const money = (value) => `₹${Number(value || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`

export default function Reports() {
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = async () => {
    setLoading(true)
    try {
      const response = await api.get('/admin/reports', { params: { from, to } })
      setData(response.data.data)
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load reports.')
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => { load() }, [from, to])

  const exportCsv = async () => {
    try {
      const response = await api.get('/admin/reports/export', { params: { from, to }, responseType: 'blob' })
      const url = URL.createObjectURL(response.data)
      const link = document.createElement('a')
      link.href = url; link.download = 'report.csv'; link.click()
      URL.revokeObjectURL(url)
    } catch {
      setError('Unable to export report.')
    }
  }

  return (
    <>
      <PageHeader title="Reports" description="Database-calculated member and financial summaries."
        action={<button onClick={exportCsv} className="flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm text-white"><Download size={17} />Export CSV</button>} />
      <div className="mb-6 flex gap-3"><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="rounded-lg border border-gray-200 px-3 py-2 text-sm" /><input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="rounded-lg border border-gray-200 px-3 py-2 text-sm" /></div>
      {error && <ErrorState message={error} />}
      {loading ? <LoadingState /> : data && (
        <>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            ['Total members', data.totalMembers], ['New registrations', data.newRegistrations],
            ['Active members', data.activeMembers], ['Suspended members', data.suspendedMembers],
            ['Direct referral commissions', money(data.directReferralCommissions.total)],
            ['Binary commissions', money(data.binaryCommissions.total)],
            ['Level bonuses', money(data.levelBonuses.total)],
            ['Payments', money(data.payments.total)],
            ['Withdrawals', money(data.withdrawals.total)],
            ['Pending payment liabilities', money(data.pendingLiabilities.payments.total)],
            ['Pending withdrawal liabilities', money(data.pendingLiabilities.withdrawals.total)]
          ].map(([label, value]) => (
            <Card key={label} className="p-5"><p className="text-sm text-gray-500">{label}</p><p className="mt-2 text-xl font-bold text-slate-800">{value}</p></Card>
          ))}
        </div>
        {data.memberLevels && (
          <Card title="Member Level Distribution" description="Completed placement pairs" className="mt-6">
            <div className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-4">
              {Object.entries(data.memberLevels).sort(([a], [b]) => Number(a) - Number(b)).map(([level, count]) => (
                <div key={level} className="rounded-lg bg-gray-50 p-4">
                  <p className="text-sm text-gray-500">Level {level}</p>
                  <p className="mt-1 text-xl font-bold text-slate-800">{count} member(s)</p>
                </div>
              ))}
            </div>
          </Card>
        )}
        </>
      )}
    </>
  )
}
