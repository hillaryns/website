import { useEffect, useState } from 'react'
import api from '../../services/api'
import { StatusBadge } from './AdminUI'

export default function AdminMemberActions({
  details,
  memberId,
  onUpdated,
  onDeleted,
  onDirtyChange,
  onSubmittingChange
}) {
  const [profile, setProfile] = useState({ name: '', email: '', phone: '', username: '' })
  const [sponsorId, setSponsorId] = useState('')
  const [placementParentId, setPlacementParentId] = useState('')
  const [placementSide, setPlacementSide] = useState('')
  const [positionStatus, setPositionStatus] = useState(null)
  const [memberOptions, setMemberOptions] = useState([])
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [baseline, setBaseline] = useState(null)

  useEffect(() => {
    if (!details?.member) return
    const nextProfile = {
      name: details.member.name || '',
      email: details.member.email || '',
      phone: details.member.phone || '',
      username: details.member.username || ''
    }
    const nextSponsor = details.member.sponsor?._id || ''
    const nextPlacementParent = details.member.placementParent?._id || ''
    const nextPlacementSide = details.member.placementSide || ''
    setProfile(nextProfile)
    setSponsorId(nextSponsor)
    setPlacementParentId(nextPlacementParent)
    setPlacementSide(nextPlacementSide)
    setBaseline({
      profile: nextProfile,
      sponsorId: nextSponsor,
      placementParentId: nextPlacementParent,
      placementSide: nextPlacementSide
    })
  }, [details])

  useEffect(() => {
    if (!baseline) return
    const dirty =
      JSON.stringify(profile) !== JSON.stringify(baseline.profile) ||
      sponsorId !== baseline.sponsorId ||
      placementParentId !== baseline.placementParentId ||
      placementSide !== baseline.placementSide
    onDirtyChange?.(dirty)
  }, [profile, sponsorId, placementParentId, placementSide, baseline, onDirtyChange])

  useEffect(() => {
    onSubmittingChange?.(saving)
  }, [saving, onSubmittingChange])

  useEffect(() => {
    api.get('/admin/members', { params: { limit: 100 } })
      .then(({ data }) => setMemberOptions(data.data || []))
      .catch(() => setMemberOptions([]))
  }, [])

  const searchMemberOptions = (value) => {
    if (!value) return
    api.get('/admin/members', { params: { search: value, limit: 100 } })
      .then(({ data }) => setMemberOptions(data.data || []))
      .catch(() => setMemberOptions([]))
  }

  const runAction = async (action, request) => {
    setSaving(true)
    setError('')
    setMessage('')
    try {
      await request()
      setMessage(action)
      await onUpdated()
      onDirtyChange?.(false)
      setBaseline({
        profile,
        sponsorId,
        placementParentId,
        placementSide
      })
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to update member.')
    } finally {
      setSaving(false)
    }
  }

  const saveProfile = () => runAction(
    'Profile updated.',
    () => api.patch(`/admin/members/${memberId}/profile`, profile)
  )

  const saveSponsor = () => runAction(
    'Sponsor updated. Placement was not changed.',
    () => api.patch(`/admin/members/${memberId}/relationships`, {
      sponsorId: sponsorId || null
    })
  )

  const checkPlacement = async () => {
    setError('')
    setPositionStatus(null)
    if (!placementParentId || !placementSide) {
      setError('Select a placement parent and side.')
      return
    }
    try {
      const { data } = await api.get('/admin/members/placement-status', {
        params: {
          placementParentId,
          placementSide,
          excludeMemberId: memberId
        }
      })
      setPositionStatus(data.data)
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to check placement position.')
    }
  }

  const savePlacement = () => {
    if (positionStatus?.occupied) {
      setError('This placement position is occupied. No member was moved.')
      return
    }
    runAction(
      'Placement updated. Sponsor was not changed.',
      () => api.patch(`/admin/members/${memberId}/relationships`, {
        placementParentId: placementParentId || null,
        placementSide: placementSide || null
      })
    )
  }

  const changeStatus = (status) => {
    const label = status === 'active' ? 'reactivate' : 'suspend'
    if (!window.confirm(`Are you sure you want to ${label} this member?`)) return
    runAction(
      `Member ${status === 'active' ? 'reactivated' : 'suspended'}.`,
      () => api.patch(`/admin/members/${memberId}/status`, { status })
    )
  }
  
  const deleteMember = async () => {
    const confirmed = window.confirm(
      `Permanently delete ${details.member.name} (${details.member.memberId})?\n\nThis will also delete their transactions, payment requests, withdrawal requests and KYC records. This cannot be undone.`
    )

    if (!confirmed) return

    setSaving(true)
    setError('')
    setMessage('')

    try {
      await api.delete(`/admin/members/${memberId}`)
      await onDeleted?.()
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to delete member.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-5">
      {message && <div className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700">{message}</div>}
      {error && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}

      <AdminSection title="Edit Profile">
        <input value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} placeholder="Full name" className="admin-control" />
        <input type="email" value={profile.email} onChange={(e) => setProfile({ ...profile, email: e.target.value })} placeholder="Email" className="admin-control" />
        <input value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} placeholder="Phone" className="admin-control" />
        <input value={profile.username} onChange={(e) => setProfile({ ...profile, username: e.target.value })} placeholder="Username" className="admin-control" />
        <button disabled={saving} onClick={saveProfile} className="admin-primary-button">Save Profile</button>
      </AdminSection>

      <AdminSection title="Change Sponsor">
        <p className="text-xs text-gray-500">Changing sponsor does not alter placement.</p>
        <input list="admin-member-options" value={sponsorId} onChange={(e) => {
          setSponsorId(e.target.value)
          searchMemberOptions(e.target.value)
        }}
          placeholder="Sponsor member ID" className="admin-control" />
        <button disabled={saving} onClick={saveSponsor} className="admin-primary-button">Save Sponsor</button>
      </AdminSection>

      <AdminSection title="Change Placement">
        <p className="text-xs text-gray-500">Changing placement does not alter sponsor.</p>
        <input list="admin-member-options" value={placementParentId} onChange={(e) => {
          setPlacementParentId(e.target.value)
          setPositionStatus(null)
          searchMemberOptions(e.target.value)
        }} placeholder="Placement parent member ID" className="admin-control" />
        <select value={placementSide} onChange={(e) => {
          setPlacementSide(e.target.value)
          setPositionStatus(null)
        }} className="admin-control">
          <option value="">Select placement side</option>
          <option value="left">Left</option>
          <option value="right">Right</option>
        </select>
        <button disabled={saving} onClick={checkPlacement} className="admin-secondary-button">Check Position</button>
        {positionStatus && (
          <div className={`rounded-lg p-3 text-sm ${positionStatus.occupied ? 'bg-orange-50 text-orange-700' : 'bg-green-50 text-green-700'}`}>
            {positionStatus.occupied
              ? `Occupied by ${positionStatus.occupiedBy?.name || 'another member'} (${positionStatus.occupiedBy?.memberId || '-'})`
              : 'Position is available.'}
          </div>
        )}
        <button disabled={saving || positionStatus?.occupied} onClick={savePlacement} className="admin-primary-button">Save Placement</button>
      </AdminSection>


      <AdminSection title="Account Management">
        <div className="flex items-center justify-between">
          <span className="text-sm text-gray-600">Current status</span>
          <StatusBadge value={details.member?.status} />
        </div>

        {details.member?.status === 'active'
          ? <button disabled={saving} onClick={() => changeStatus('suspended')} className="admin-danger-button">Suspend Member</button>
          : <button disabled={saving} onClick={() => changeStatus('active')} className="admin-primary-button">Reactivate Member</button>}

        {details.member?.memberId !== 'BCM2E2F7512E0' && (
          <button
            disabled={saving}
            onClick={deleteMember}
            className="admin-danger-button"
          >
            {saving ? 'Deleting...' : 'Delete Member Permanently'}
          </button>
        )}
      </AdminSection>

            <datalist id="admin-member-options">
        {memberOptions.map((member) => (
          <option key={member._id} value={member.memberId || member._id}>
            {member.name}
          </option>
        ))}
      </datalist>
    </div>
  )
}


function AdminSection({ title, children }) {
  return (
    <section className="rounded-lg border border-gray-200 p-4">
      <h3 className="mb-3 font-semibold text-slate-800">{title}</h3>
      <div className="grid gap-3">{children}</div>
    </section>
  )
}
