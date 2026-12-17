import { useEffect, useState } from 'react'
import {
  Users, UserCheck, Wallet, Network, Gift, CreditCard,
  ArrowDownToLine, TrendingUp
} from 'lucide-react'
import api from '../../services/api'
import { Card, ErrorState, LoadingState, PageHeader, StatusBadge } from '../../components/admin/AdminUI'

const money = (value) => `₹${Number(value || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
const date = (value) => value ? new Date(value).toLocaleDateString('en-IN') : '-'

export default function DashboardOverview({ adminName }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api.get('/admin/dashboard').then(({ data: response }) => {
      setData(response.data)
    }).catch((err) => {
      setError(err.response?.data?.message || 'Unable to load dashboard.')
    }).finally(() => setLoading(false))
  }, [])

  if (loading) return <LoadingState label="Loading dashboard..." />
  if (error) return <ErrorState message={error} />

  const stats = [
    ['Total Members', data.stats.totalMembers, Users, 'blue'],
    ['Active Members', data.stats.activeMembers, UserCheck, 'green'],
    ['Direct Commissions', data.stats.directCommissions, Network, 'blue'],
    ['Binary Commissions', data.stats.binaryCommissions, TrendingUp, 'green'],
    ['Level Bonuses', data.stats.levelBonuses, Gift, 'purple'],
    ['Commission Paid', data.stats.commissionPaid, Wallet, 'green'],
    ['Pending Payments', data.stats.pendingPayments, CreditCard, 'orange'],
    ['Pending Withdrawals', data.stats.pendingWithdrawals, ArrowDownToLine, 'red']
  ]
  const colors = {
    blue: 'bg-blue-50 text-blue-600',
    green: 'bg-green-50 text-green-600',
    purple: 'bg-purple-50 text-purple-600',
    orange: 'bg-orange-50 text-orange-600',
    red: 'bg-red-50 text-red-600'
  }

  return (
    <>
      <PageHeader title="Dashboard" description={`Welcome back, ${adminName}. Here is your platform overview.`} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4 mb-6">
        {stats.map(([title, value, Icon, color]) => (
          <div key={title} className="rounded-xl border border-gray-200 bg-white p-5">
            <div className={`inline-flex rounded-lg p-3 ${colors[color]}`}><Icon size={20} /></div>
            <p className="mt-4 text-sm text-gray-500">{title}</p>
            <p className="mt-1 text-2xl font-bold text-slate-800">
              {title.includes('Commission') || title.includes('Bonus') || title.includes('Paid') ? money(value) : value}
            </p>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2 mb-6">
        <Card title="Payment Overview" description="Payment request summary">
          <div className="p-5 space-y-4">
            {['pending', 'approved', 'rejected', 'paid'].map((state) => (
              <div key={state} className="flex items-center justify-between text-sm">
                <span className="capitalize text-gray-600">{state}</span>
                <div className="text-right">
                  <strong className="text-slate-800">{money(data.paymentOverview[state]?.total)}</strong>
                  <span className="ml-2 text-xs text-gray-400">{data.paymentOverview[state]?.count || 0} requests</span>
                </div>

                <Card title="Member Level Distribution" description="Completed placement pairs in each member's subtree" className="mb-6">
                  <div className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-4">
                    {Object.entries(data.memberLevels || {}).sort(([a], [b]) => Number(a) - Number(b)).map(([level, count]) => (
                      <div key={level} className="rounded-lg bg-gray-50 p-4">
                        <p className="text-sm text-gray-500">Level {level}</p>
                        <p className="mt-1 text-xl font-bold text-slate-800">{count} member(s)</p>
                      </div>
                    ))}
                  </div>
                </Card>
              </div>
            ))}
          </div>
        </Card>
        <Card title="Commission Breakdown" description="Completed commission records">
          <div className="p-5 space-y-5">
            {[
              ['Direct referral', data.commissionBreakdown.direct],
              ['Binary pair', data.commissionBreakdown.binary],
              ['Level bonus', data.commissionBreakdown.level]
            ].map(([label, value]) => (
              <div key={label}>
                <div className="flex justify-between text-sm mb-2"><span className="text-gray-600">{label}</span><strong>{money(value)}</strong></div>
                <div className="h-2 rounded-full bg-gray-100">
                  <div className="h-2 rounded-full bg-blue-600" style={{ width: `${Math.min(100, value ? 100 : 0)}%` }} />
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Recent Transactions" description="Latest financial activity">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50 text-gray-500"><tr><th className="px-5 py-3">Type</th><th>Member</th><th>Amount</th><th>Status</th></tr></thead>
              <tbody>
                {data.recentTransactions.length ? data.recentTransactions.map((item) => (
                  <tr key={item._id} className="border-t border-gray-100">
                    <td className="px-5 py-3">{item.category}</td><td>{item.member?.memberId || '-'}</td>
                    <td>{money(item.amount)}</td><td><StatusBadge value={item.status} /></td>
                  </tr>
                )) : <tr><td colSpan="4"><div className="py-10 text-center text-gray-400">No transactions available.</div></td></tr>}
              </tbody>
            </table>
          </div>
        </Card>
        <Card title="Recent Registrations" description="Latest member accounts">
          <div className="divide-y divide-gray-100">
            {data.recentRegistrations.length ? data.recentRegistrations.map((item) => (
              <div key={item._id} className="flex items-center justify-between px-5 py-4">
                <div><p className="font-medium text-slate-800">{item.name}</p><p className="text-xs text-gray-500">{item.memberId || item.email}</p></div>
                <div className="text-right"><StatusBadge value={item.status} /><p className="mt-1 text-xs text-gray-400">{date(item.createdAt)}</p></div>
              </div>
            )) : <div className="py-10 text-center text-gray-400">No registrations available.</div>}
          </div>
        </Card>
      </div>
    </>
  )
}
