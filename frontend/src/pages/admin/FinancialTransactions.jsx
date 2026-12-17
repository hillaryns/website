import { useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import api from '../../services/api'
import { Card, EmptyState, ErrorState, LoadingState, PageHeader, Pagination, StatusBadge } from '../../components/admin/AdminUI'

export default function FinancialTransactions() {
  const [filters, setFilters] = useState({ memberId: '', type: '', status: '', from: '', to: '', page: 1 })
  const [result, setResult] = useState({ data: [], pagination: null })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = async () => {
    setLoading(true)
    try {
      const { data } = await api.get('/admin/transactions', { params: filters })
      setResult(data)
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load transactions.')
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => { load() }, [filters.page, filters.type, filters.status, filters.from, filters.to])

  const exportCsv = async () => {
    try {
      const response = await api.get('/admin/transactions/export', {
        params: { type: filters.type, from: filters.from, to: filters.to },
        responseType: 'blob'
      })
      const url = URL.createObjectURL(response.data)
      const link = document.createElement('a')
      link.href = url
      link.download = 'transactions.csv'
      link.click()
      URL.revokeObjectURL(url)
    } catch {
      setError('Unable to export transactions.')
    }
  }

  return (
    <>
      <PageHeader title="Financial Transactions" description="Auditable transaction history for commissions, payments and withdrawals."
        action={<button onClick={exportCsv} className="flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm text-white"><Download size={17} />Export CSV</button>} />
      <Card>
        <div className="grid gap-3 border-b border-gray-100 p-5 md:grid-cols-5">
          <input value={filters.memberId} onChange={(e) => setFilters({ ...filters, memberId: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && load()} placeholder="Member ID" className="rounded-lg border border-gray-200 px-3 py-2 text-sm" />
          <select value={filters.type} onChange={(e) => setFilters({ ...filters, type: e.target.value, page: 1 })} className="rounded-lg border border-gray-200 px-3 py-2 text-sm">
            <option value="">All types</option><option>DIRECT_REFERRAL</option><option>BINARY_PAIR</option><option>LEVEL_BONUS</option><option>PAYMENT</option><option>WITHDRAWAL</option>
          </select>
          <select value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value, page: 1 })} className="rounded-lg border border-gray-200 px-3 py-2 text-sm">
            <option value="">All statuses</option><option>PENDING</option><option>COMPLETED</option><option>FAILED</option><option>REJECTED</option>
          </select>
          <input type="date" value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value, page: 1 })} className="rounded-lg border border-gray-200 px-3 py-2 text-sm" />
          <input type="date" value={filters.to} onChange={(e) => setFilters({ ...filters, to: e.target.value, page: 1 })} className="rounded-lg border border-gray-200 px-3 py-2 text-sm" />
        </div>
        {error && <div className="p-5"><ErrorState message={error} /></div>}
        {loading ? <LoadingState /> : result.data.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50 text-gray-500"><tr><th className="px-5 py-3">Transaction</th><th>Member</th><th>Amount</th><th>Direction</th><th>Status</th><th>Date</th></tr></thead>
              <tbody>{result.data.map((item) => (
                <tr key={item._id} className="border-t border-gray-100">
                  <td className="px-5 py-4"><p className="font-medium">{item.category}</p><p className="text-xs text-gray-500">{item.transactionId}</p></td>
                  <td>{item.member?.memberId || '-'}</td><td className="font-semibold">₹{Number(item.amount).toLocaleString('en-IN')}</td>
                  <td>{item.direction}</td><td><StatusBadge value={item.status} /></td>
                  <td>{new Date(item.createdAt).toLocaleDateString('en-IN')}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : <EmptyState message="No transactions match these filters." />}
        <Pagination pagination={result.pagination} onPage={(page) => setFilters({ ...filters, page })} />
      </Card>
    </>
  )
}
