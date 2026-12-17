import { useEffect, useState } from 'react'
import api from '../../services/api'
import { Card, EmptyState, ErrorState, LoadingState, PageHeader, Pagination, StatusBadge } from '../../components/admin/AdminUI'

export default function WithdrawalRequests() {
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const [result, setResult] = useState({ data: [], pagination: null })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState(null)
  const [reason, setReason] = useState('')
  const [reference, setReference] = useState('')

  const load = async () => {
    setLoading(true)
    try {
      const { data } = await api.get('/admin/withdrawal-requests', { params: { status, page } })
      setResult(data)
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load withdrawals.')
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => { load() }, [status, page])

  const review = async (action) => {
    try {
      await api.patch(`/admin/withdrawal-requests/${selected._id}`, { action, reason, paymentReference: reference })
      setSelected(null); setReason(''); setReference('')
      await load()
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to review withdrawal.')
    }
  }

  return (
    <>
      <PageHeader title="Withdrawal Requests" description="Validate balances, approve withdrawals and record payment references." />
      <Card>
        <div className="border-b border-gray-100 p-5"><select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1) }} className="rounded-lg border border-gray-200 px-3 py-2 text-sm">
          <option value="">All states</option><option>pending</option><option>approved</option><option>rejected</option><option>paid</option>
        </select></div>
        {error && <div className="p-5"><ErrorState message={error} /></div>}
        {loading ? <LoadingState /> : result.data.length ? (
          <div className="overflow-x-auto"><table className="w-full text-left text-sm">
            <thead className="bg-gray-50 text-gray-500"><tr><th className="px-5 py-3">Request</th><th>Member</th><th>Amount</th><th>Available at request</th><th>Status</th><th /></tr></thead>
            <tbody>{result.data.map((item) => (
              <tr key={item._id} className="border-t border-gray-100">
                <td className="px-5 py-4 font-medium">{item.requestId}</td><td>{item.member?.name} · {item.member?.memberId || '-'}</td>
                <td className="font-semibold">₹{Number(item.amount).toLocaleString('en-IN')}</td><td>₹{Number(item.availableBalance || 0).toLocaleString('en-IN')}</td>
                <td><StatusBadge value={item.status} /></td><td><button onClick={() => setSelected(item)} className="text-blue-600">Review</button></td>
              </tr>
            ))}</tbody>
          </table></div>
        ) : <EmptyState message="No withdrawal requests found." />}
        <Pagination pagination={result.pagination} onPage={setPage} />
      </Card>
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6">
            <h2 className="text-xl font-bold">Withdrawal Request</h2>
            <p className="mt-2 text-sm text-gray-500">{selected.member?.name} · ₹{selected.amount}</p>
            {selected.status === 'pending' && <div className="mt-5 space-y-3">
              <textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Rejection reason" className="w-full rounded-lg border border-gray-200 p-3 text-sm" />
              <div className="flex gap-3"><button onClick={() => review('approve')} className="flex-1 rounded-lg bg-green-600 py-2.5 text-white">Approve</button><button onClick={() => review('reject')} className="flex-1 rounded-lg bg-red-600 py-2.5 text-white">Reject</button></div>
            </div>}
            {selected.status === 'approved' && <div className="mt-5 space-y-3">
              <input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Payment reference" className="w-full rounded-lg border border-gray-200 p-3 text-sm" />
              <button onClick={() => review('pay')} className="w-full rounded-lg bg-blue-600 py-2.5 text-white">Mark Paid</button>
            </div>}
            {selected.status !== 'pending' && selected.status !== 'approved' && <p className="mt-5 text-sm text-gray-500">This request is already {selected.status}.</p>}
            <button onClick={() => setSelected(null)} className="mt-5 w-full rounded-lg border border-gray-200 py-2.5 text-sm">Close</button>
          </div>
        </div>
      )}
    </>
  )
}
