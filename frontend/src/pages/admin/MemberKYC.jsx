import { useEffect, useState } from 'react'
import { ExternalLink, X } from 'lucide-react'
import api from '../../services/api'
import { Card, EmptyState, ErrorState, LoadingState, PageHeader, Pagination, StatusBadge } from '../../components/admin/AdminUI'

export default function MemberKYC() {
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const [result, setResult] = useState({ data: [], pagination: null })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState(null)
  const [reason, setReason] = useState('')

  const load = async () => {
    setLoading(true)
    try {
      const { data } = await api.get('/admin/kyc', { params: { status, page } })
      setResult(data)
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load KYC applications.')
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => { load() }, [status, page])

  const review = async (action) => {
    try {
      await api.patch(`/admin/kyc/${selected._id}/review`, { action, reason })
      setSelected(null)
      setReason('')
      await load()
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to review KYC.')
    }
  }

  return (
    <>
      <PageHeader title="Member KYC" description="Review submitted identity documents and record administrator decisions." />
      <Card>
        <div className="border-b border-gray-100 p-5">
          <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1) }} className="rounded-lg border border-gray-200 px-3 py-2 text-sm">
            <option value="">All applications</option><option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option>
          </select>
        </div>
        {error && <div className="p-5"><ErrorState message={error} /></div>}
        {loading ? <LoadingState /> : result.data.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50 text-gray-500"><tr><th className="px-5 py-3">Member</th><th>KYC ID</th><th>Documents</th><th>Status</th><th>Submitted</th><th /></tr></thead>
              <tbody>{result.data.map((item) => (
                <tr key={item._id} className="border-t border-gray-100">
                  <td className="px-5 py-4"><p className="font-medium">{item.member?.name}</p><p className="text-xs text-gray-500">{item.member?.email}</p></td>
                  <td>{item.kycId}</td><td>{item.documents?.length || 0}</td><td><StatusBadge value={item.status} /></td>
                  <td>{new Date(item.createdAt).toLocaleDateString('en-IN')}</td>
                  <td><button onClick={() => setSelected(item)} className="text-blue-600">Review</button></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : <EmptyState message="No KYC applications found." />}
        <Pagination pagination={result.pagination} onPage={setPage} />
      </Card>

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between"><h2 className="text-xl font-bold">KYC Review</h2><button onClick={() => setSelected(null)}><X /></button></div>
            <div className="mt-5 space-y-4">
              <p className="text-sm"><strong>Member:</strong> {selected.member?.name} ({selected.member?.memberId || '-'})</p>
              <div><p className="text-xs uppercase text-gray-400">Submitted documents</p>
                {selected.documents?.length ? selected.documents.map((doc, index) => (
                  <a key={index} href={doc.url} target="_blank" rel="noreferrer" className="mt-2 flex items-center justify-between rounded-lg border border-gray-200 p-3 text-sm text-blue-600">
                    {doc.type || doc.fileName || `Document ${index + 1}`}<ExternalLink size={16} />
                  </a>
                )) : <p className="mt-2 text-sm text-gray-400">No document URLs are recorded.</p>}
              </div>
              {selected.status === 'pending' && (
                <>
                  <textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Rejection reason (required for rejection)" className="w-full rounded-lg border border-gray-200 p-3 text-sm" rows="3" />
                  <div className="flex gap-3">
                    <button onClick={() => review('approve')} className="flex-1 rounded-lg bg-green-600 py-2.5 text-sm text-white">Approve</button>
                    <button onClick={() => review('reject')} className="flex-1 rounded-lg bg-red-600 py-2.5 text-sm text-white">Reject</button>
                  </div>
                </>
              )}
              {selected.status !== 'pending' && <p className="text-sm text-gray-500">Reviewed by {selected.reviewedBy?.name || 'administrator'} at {selected.reviewedAt ? new Date(selected.reviewedAt).toLocaleString('en-IN') : '-'}</p>}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
