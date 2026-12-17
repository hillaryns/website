import { useEffect, useState } from 'react'
import api from '../../services/api'
import { Card, EmptyState, ErrorState, LoadingState, PageHeader, Pagination, StatusBadge } from '../../components/admin/AdminUI'

export default function ManagePins() {
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const [count, setCount] = useState(10)
  const [memberId, setMemberId] = useState('')
  const [result, setResult] = useState({ data: [], pagination: null })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState(null)

  const load = async () => {
    setLoading(true)
    try {
      const { data } = await api.get('/admin/pins', { params: { status, page } })
      setResult(data)
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load PIN inventory.')
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => { load() }, [status, page])

  const generate = async () => {
    try {
      await api.post('/admin/pins/generate', { count: Number(count) })
      await load()
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to generate PINs.')
    }
  }
  const assign = async () => {
    try {
      await api.patch(`/admin/pins/${selected._id}/assign`, { memberId })
      setSelected(null); setMemberId('')
      await load()
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to assign PIN.')
    }
  }

  return (
    <>
      <PageHeader title="Manage Pins" description="Generate and assign PIN inventory without changing business rules." />
      <div className="mb-6 flex flex-wrap gap-3">
        <input type="number" min="1" max="100" value={count} onChange={(e) => setCount(e.target.value)} className="w-28 rounded-lg border border-gray-200 px-3 py-2 text-sm" />
        <button onClick={generate} className="rounded-lg bg-blue-600 px-4 py-2 text-sm text-white">Generate PINs</button>
      </div>
      <Card>
        <div className="border-b border-gray-100 p-5"><select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1) }} className="rounded-lg border border-gray-200 px-3 py-2 text-sm">
          <option value="">All statuses</option><option>unused</option><option>assigned</option><option>used</option>
        </select></div>
        {error && <div className="p-5"><ErrorState message={error} /></div>}
        {loading ? <LoadingState /> : result.data.length ? (
          <div className="overflow-x-auto"><table className="w-full text-left text-sm">
            <thead className="bg-gray-50 text-gray-500"><tr><th className="px-5 py-3">PIN</th><th>Status</th><th>Assigned Member</th><th>Generated</th><th /></tr></thead>
            <tbody>{result.data.map((item) => (
              <tr key={item._id} className="border-t border-gray-100">
                <td className="px-5 py-4 font-mono font-semibold">{item.pinCode}</td><td><StatusBadge value={item.status} /></td>
                <td>{item.assignedMember?.name || '-'}</td><td>{new Date(item.createdAt).toLocaleDateString('en-IN')}</td>
                <td>{item.status === 'unused' && <button onClick={() => setSelected(item)} className="text-blue-600">Assign</button>}</td>
              </tr>
            ))}</tbody>
          </table></div>
        ) : <EmptyState message="No PINs found." />}
        <Pagination pagination={result.pagination} onPage={setPage} />
      </Card>
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-sm rounded-xl bg-white p-6">
            <h2 className="text-xl font-bold">Assign PIN</h2><p className="mt-2 text-sm text-gray-500">{selected.pinCode}</p>
            <input value={memberId} onChange={(e) => setMemberId(e.target.value)} placeholder="Member ID" className="mt-5 w-full rounded-lg border border-gray-200 p-3 text-sm" />
            <button onClick={assign} className="mt-3 w-full rounded-lg bg-blue-600 py-2.5 text-white">Assign</button>
            <button onClick={() => setSelected(null)} className="mt-3 w-full rounded-lg border border-gray-200 py-2.5 text-sm">Cancel</button>
          </div>
        </div>
      )}
    </>
  )
}
