import { useEffect, useState } from 'react'
import api from '../../services/api'
import { Card, EmptyState, ErrorState, LoadingState, Pagination, StatusBadge } from '../../components/admin/AdminUI'

const money = (value) => `₹${Number(value || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
const date = (value) => value ? new Date(value).toLocaleDateString('en-IN') : '-'

export default function MemberRewards() {
  const [filters, setFilters] = useState({
    type: '',
    status: '',
    from: '',
    to: '',
    page: 1
  })
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      const response = await api.get('/member/rewards', { params: filters })
      setData(response.data.data)
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load rewards.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [filters.type, filters.status, filters.from, filters.to, filters.page])

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-800">My Rewards</h1>
        <p className="mt-1 text-sm text-gray-500">Actual commission records from your member account.</p>
      </div>

      {error && <div className="mb-5"><ErrorState message={error} /></div>}
      {loading && !data ? <LoadingState label="Loading rewards..." /> : data && (
        <>
          <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <Metric label="Total Earned" value={money(data.summary.totalEarned)} />
            <Metric label="Pending" value={money(data.summary.pending)} />
            <Metric label="Paid" value={money(data.summary.paid)} />
            <Metric label="Direct Referral" value={money(data.summary.directReferral)} />
            <Metric label="Binary / Level" value={`${money(data.summary.binaryPair)} / ${money(data.summary.levelBonus)}`} />
          </div>

          <Card title="Reward History" description="Filtered from recorded member transactions">
            <div className="grid gap-3 border-b border-gray-100 p-5 md:grid-cols-4">
              <select value={filters.type} onChange={(e) => setFilters({ ...filters, type: e.target.value, page: 1 })} className="admin-control">
                <option value="">All reward types</option>
                <option value="DIRECT_REFERRAL">Direct referral</option>
                <option value="BINARY_PAIR">Binary pair</option>
                <option value="LEVEL_BONUS">Level bonus</option>
              </select>
              <select value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value, page: 1 })} className="admin-control">
                <option value="">All statuses</option>
                <option value="PENDING">Pending</option>
                <option value="COMPLETED">Paid</option>
                <option value="FAILED">Failed</option>
                <option value="REJECTED">Rejected</option>
              </select>
              <input type="date" value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value, page: 1 })} className="admin-control" />
              <input type="date" value={filters.to} onChange={(e) => setFilters({ ...filters, to: e.target.value, page: 1 })} className="admin-control" />
            </div>

            {loading ? <LoadingState /> : data.history.length ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-gray-50 text-gray-500">
                    <tr><th className="px-5 py-3">Reward</th><th>Description</th><th>Amount</th><th>Status</th><th>Date</th></tr>
                  </thead>
                  <tbody>
                    {data.history.map((reward) => (
                      <tr key={reward._id} className="border-t border-gray-100">
                        <td className="px-5 py-4">
                          <p className="font-medium text-slate-800">{rewardLabel(reward.category)}</p>
                          <p className="text-xs text-gray-500">{reward.transactionId}</p>
                        </td>
                        <td>{reward.description || '-'}</td>
                        <td className="font-semibold">{money(reward.amount)}</td>
                        <td><StatusBadge value={reward.status} /></td>
                        <td>{date(reward.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <EmptyState message="No reward transactions found." />}
            <Pagination
              pagination={data.pagination}
              onPage={(page) => setFilters({ ...filters, page })}
            />
          </Card>
        </>
      )}
    </div>
  )
}

function rewardLabel(category) {
  if (category === 'DIRECT_REFERRAL') return 'Direct Referral'
  if (category === 'BINARY_PAIR') return 'Binary Pair'
  if (category === 'LEVEL_BONUS') return 'Level Bonus'
  return category
}

function Metric({ label, value }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-5">
      <p className="text-sm text-gray-500">{label}</p>
      <p className="mt-2 text-xl font-bold text-slate-800">{value}</p>
    </div>
  )
}
