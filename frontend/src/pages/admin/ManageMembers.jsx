
import { useEffect, useState } from 'react'
import { Search, X } from 'lucide-react'
import api from '../../services/api'
import {
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  Pagination,
  StatusBadge
} from '../../components/admin/AdminUI'
import AdminMemberActions from '../../components/admin/AdminMemberActions'

const date = (value) =>
  value ? new Date(value).toLocaleDateString('en-IN') : '-'

export default function ManageMembers() {
  const [filters, setFilters] = useState({
    search: '',
    status: '',
    from: '',
    to: '',
    page: 1
  })

  const [result, setResult] = useState({
    data: [],
    pagination: null
  })

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState(null)
  const [details, setDetails] = useState(null)
  const [showCreate, setShowCreate] = useState(false)

  const [createForm, setCreateForm] = useState({
    name: '',
    email: '',
    phone: '',
    username: '',
    password: '',
    confirmPassword: '',
    sponsorId: '',
    placementParentId: '',
    placementSide: ''
  })

  const [createLoading, setCreateLoading] = useState(false)
  const [createError, setCreateError] = useState('')
  const [createSuccess, setCreateSuccess] = useState('')

  const load = async () => {
    setLoading(true)
    setError('')

    try {
      const { data } = await api.get('/admin/members', {
        params: filters
      })

      setResult(data)
    } catch (err) {
      setError(
        err.response?.data?.message || 'Unable to load members.'
      )
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [filters.page, filters.status, filters.from, filters.to])

  const openMember = async (member) => {
    setSelected(member)
    setDetails(null)

    try {
      const { data } = await api.get(`/admin/members/${member._id}`)
      setDetails(data.data)
    } catch (err) {
      setError(
        err.response?.data?.message || 'Unable to load member details.'
      )
    }
  }

  const updateStatus = async (status) => {
    if (!selected) return

    try {
      await api.patch(`/admin/members/${selected._id}/status`, {
        status
      })

      await openMember(selected)
      await load()
    } catch (err) {
      setError(
        err.response?.data?.message || 'Unable to update member status.'
      )
    }
  }

  const createMember = async (event) => {
    event.preventDefault()

    setCreateError('')
    setCreateSuccess('')

    if (createForm.password !== createForm.confirmPassword) {
      setCreateError('Passwords do not match.')
      return
    }

    if (createForm.placementParentId && !createForm.placementSide) {
      setCreateError(
        'Placement side is required when a placement parent is assigned.'
      )
      return
    }

    if (!createForm.placementParentId && createForm.placementSide) {
      setCreateError(
        'Placement parent is required when a placement side is selected.'
      )
      return
    }

    setCreateLoading(true)

    try {
      await api.post('/admin/members', createForm)

      setCreateSuccess('Member account created successfully.')

      setCreateForm({
        name: '',
        email: '',
        phone: '',
        username: '',
        password: '',
        confirmPassword: '',
        sponsorId: '',
        placementParentId: '',
        placementSide: ''
      })

      await load()

      window.setTimeout(() => {
        setShowCreate(false)
        setCreateSuccess('')
      }, 700)
    } catch (err) {
      setCreateError(
        err.response?.data?.message || 'Unable to create member account.'
      )
    } finally {
      setCreateLoading(false)
    }
  }

  return (
    <>
      <PageHeader
        title="Manage Members"
        description="Search, review and manage registered member accounts."
        action={
          <button
            onClick={() => setShowCreate(true)}
            className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm text-white"
          >
            Create Member
          </button>
        }
      />

      <Card>
        <div className="grid gap-3 border-b border-gray-100 p-5 md:grid-cols-5">
          <div className="relative md:col-span-2">
            <Search
              size={16}
              className="absolute left-3 top-3 text-gray-400"
            />

            <input
              value={filters.search}
              onChange={(e) =>
                setFilters({ ...filters, search: e.target.value })
              }
              onKeyDown={(e) => e.key === 'Enter' && load()}
              placeholder="Name, email, phone, username, member ID or referral code"
              className="w-full rounded-lg border border-gray-200 py-2.5 pl-9 pr-3 text-sm"
            />
          </div>

          <select
            value={filters.status}
            onChange={(e) =>
              setFilters({
                ...filters,
                status: e.target.value,
                page: 1
              })
            }
            className="rounded-lg border border-gray-200 px-3 py-2 text-sm"
          >
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
            <option value="suspended">Suspended</option>
          </select>

          <input
            type="date"
            value={filters.from}
            onChange={(e) =>
              setFilters({ ...filters, from: e.target.value, page: 1 })
            }
            className="rounded-lg border border-gray-200 px-3 py-2 text-sm"
          />

          <input
            type="date"
            value={filters.to}
            onChange={(e) =>
              setFilters({ ...filters, to: e.target.value, page: 1 })
            }
            className="rounded-lg border border-gray-200 px-3 py-2 text-sm"
          />
        </div>

        {error && (
          <div className="p-5">
            <ErrorState message={error} />
          </div>
        )}

        {loading ? (
          <LoadingState />
        ) : result.data.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50 text-gray-500">
                <tr>
                  <th className="px-5 py-3">Member</th>
                  <th>Member ID</th>
                  <th>Sponsor</th>
                  <th>Status</th>
                  <th>Registered</th>
                  <th />
                </tr>
              </thead>

              <tbody>
                {result.data.map((member) => (
                  <tr
                    key={member._id}
                    className="border-t border-gray-100"
                  >
                    <td className="px-5 py-4">
                      <p className="font-medium text-slate-800">
                        {member.name}
                      </p>
                      <p className="text-xs text-gray-500">
                        {member.email}
                      </p>
                    </td>

                    <td>{member.memberId || '-'}</td>
                    <td>{member.sponsor?.memberId || '-'}</td>
                    <td>
                      <StatusBadge value={member.status} />
                    </td>
                    <td>{date(member.createdAt)}</td>

                    <td>
                      <button
                        onClick={() => openMember(member)}
                        className="text-blue-600 hover:text-blue-700"
                      >
                        View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState message="No members match these filters." />
        )}

        <Pagination
          pagination={result.pagination}
          onPage={(page) => setFilters({ ...filters, page })}
        />
      </Card>

      {selected && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/30">
          <div className="h-full w-full max-w-xl overflow-y-auto bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold text-slate-800">
                Member Profile
              </h2>

              <button onClick={() => setSelected(null)}>
                <X />
              </button>
            </div>

            {!details ? (
              <LoadingState />
            ) : (
              <div className="mt-6 space-y-6">
                <div className="rounded-lg bg-gray-50 p-4">
                  <p className="text-lg font-semibold">
                    {details.member.name}
                  </p>

                  <p className="text-sm text-gray-500">
                    {details.member.email} ·{' '}
                    {details.member.memberId || 'No member ID'}
                  </p>

                  <div className="mt-3 flex gap-2">
                    {['active', 'inactive', 'suspended'].map((status) => (
                      <button
                        key={status}
                        onClick={() => updateStatus(status)}
                        className={`rounded-lg px-3 py-2 text-xs ${
                          details.member.status === status
                            ? 'bg-blue-600 text-white'
                            : 'border border-gray-200'
                        }`}
                      >
                        {status}
                      </button>
                    ))}
                  </div>
                </div>

                <DetailSection
                  title="Sponsor"
                  value={
                    details.member.sponsor
                      ? `${details.member.sponsor.name} (${details.member.sponsor.memberId || '-'})`
                      : 'No sponsor'
                  }
                />

                <DetailSection
                  title="Placement"
                  value={
                    details.member.placementParent
                      ? `${details.member.placementParent.name} · ${details.member.placementSide || 'side not set'}`
                      : 'No placement parent'
                  }
                />

                <DetailSection
                  title="Direct Referrals"
                  value={`${details.directReferrals.length} member(s)`}
                />

                <DetailSection
                  title="Indirect Referrals"
                  value={`${details.indirectReferralCount} member(s)`}
                />

                <DetailSection
                  title="Level"
                  value={`Level ${details.level ?? 0}`}
                />

                <DetailSection
                  title="Left / Right Team"
                  value={`${details.leftTeam.length} / ${details.rightTeam.length}`}
                />

                <AdminMemberActions
                  details={details}
                  memberId={details.member._id}
                  onUpdated={async () => {
                    await openMember(selected)
                    await load()
                  }}
                  onDeleted={async () => {
                    setSelected(null)
                    setDetails(null)
                    await load()
                  }}
                />

                <div>
                  <h3 className="mb-2 font-semibold text-slate-800">
                    Commission History
                  </h3>

                  {details.commissionHistory.length ? (
                    details.commissionHistory.map((item) => (
                      <div
                        key={item._id}
                        className="flex justify-between border-b border-gray-100 py-3 text-sm"
                      >
                        <span>{item.category}</span>
                        <strong>₹{item.amount}</strong>
                      </div>
                    ))
                  ) : (
                    <p className="text-sm text-gray-400">
                      No commission records.
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {showCreate && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/40 p-4">
          <form
            onSubmit={createMember}
            className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold text-slate-800">
                  Create Member Account
                </h2>

                <p className="mt-1 text-sm text-gray-500">
                  Leave sponsor and placement fields empty to create the first network root.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setShowCreate(false)}
                disabled={createLoading}
                aria-label="Close create member form"
              >
                <X />
              </button>
            </div>

            {createError && (
              <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                {createError}
              </div>
            )}

            {createSuccess && (
              <div className="mt-4 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700">
                {createSuccess}
              </div>
            )}

            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {[
                ['name', 'Full name', 'text'],
                ['email', 'Email', 'email'],
                ['phone', 'Phone', 'text'],
                ['username', 'Username', 'text'],
                ['password', 'Password', 'password'],
                ['confirmPassword', 'Confirm password', 'password']
              ].map(([field, label, type]) => (
                <input
                  key={field}
                  type={type}
                  required
                  value={createForm[field]}
                  onChange={(e) =>
                    setCreateForm({
                      ...createForm,
                      [field]: e.target.value
                    })
                  }
                  placeholder={label}
                  className="rounded-lg border border-gray-200 px-3 py-2 text-sm"
                />
              ))}

              <input
                value={createForm.sponsorId}
                onChange={(e) =>
                  setCreateForm({
                    ...createForm,
                    sponsorId: e.target.value
                  })
                }
                placeholder="Sponsor member ID (optional)"
                className="sm:col-span-2 rounded-lg border border-gray-200 px-3 py-2 text-sm"
              />

              <input
                value={createForm.placementParentId}
                onChange={(e) =>
                  setCreateForm({
                    ...createForm,
                    placementParentId: e.target.value
                  })
                }
                placeholder="Placement parent member ID (optional)"
                className="rounded-lg border border-gray-200 px-3 py-2 text-sm"
              />

              <select
                value={createForm.placementSide}
                onChange={(e) =>
                  setCreateForm({
                    ...createForm,
                    placementSide: e.target.value
                  })
                }
                className="rounded-lg border border-gray-200 px-3 py-2 text-sm"
              >
                <option value="">Placement side (optional)</option>
                <option value="left">Left</option>
                <option value="right">Right</option>
              </select>
            </div>

            <div className="mt-5 flex gap-3">
              <button
                type="submit"
                disabled={createLoading}
                className="flex-1 rounded-lg bg-blue-600 py-2.5 text-sm text-white disabled:bg-gray-200 disabled:text-gray-600"
              >
                {createLoading ? 'Creating...' : 'Create Account'}
              </button>

              <button
                type="button"
                onClick={() => setShowCreate(false)}
                disabled={createLoading}
                className="flex-1 rounded-lg border border-gray-200 py-2.5 text-sm disabled:bg-gray-100 disabled:text-gray-600"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  )
}

function DetailSection({ title, value }) {
  return (
    <div>
      <p className="text-xs uppercase tracking-wide text-gray-400">
        {title}
      </p>
      <p className="mt-1 text-sm font-medium text-slate-800">
        {value}
      </p>
    </div>
  )
}
