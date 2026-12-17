import { useEffect, useState } from 'react'
import BinaryTreeView from '../../components/admin/BinaryTreeView'
import api from '../../services/api'

export default function AdminBinaryTree() {
  const [members, setMembers] = useState([])
  const [perspectiveText, setPerspectiveText] = useState('')
  const [perspectiveMemberId, setPerspectiveMemberId] = useState('')

  useEffect(() => {
    api.get('/admin/members', { params: { limit: 100 } })
      .then(({ data }) => setMembers(data.data || []))
      .catch(() => setMembers([]))
  }, [])

  const selectPerspective = (value) => {
    setPerspectiveText(value)
    if (!value) {
      setPerspectiveMemberId('')
      return
    }
    const member = members.find((item) =>
      item.memberId === value ||
      item.name === value ||
      item._id === value
    )
    setPerspectiveMemberId(member?._id || '')
    if (value) {
      api.get('/admin/members', { params: { search: value, limit: 100 } })
        .then(({ data }) => {
          const results = data.data || []
          setMembers(results)
          const exact = results.find((item) =>
            item.memberId === value ||
            item.name === value ||
            item._id === value
          )
          setPerspectiveMemberId(exact?._id || '')
        })
        .catch(() => setMembers([]))
    }
  }

  const selectedMember = members.find((member) => member._id === perspectiveMemberId)

  return (
    <div>
      <div className="mb-5 rounded-xl border border-gray-200 bg-white p-4">
        <label className="block text-sm font-medium text-slate-800" htmlFor="view-network-as">
          View Network As
        </label>
        <p className="mt-1 text-xs text-gray-500">
          Colors change from this member's perspective without changing placement relationships.
        </p>
        <input
          id="view-network-as"
          list="admin-perspective-members"
          value={perspectiveText}
          onChange={(event) => selectPerspective(event.target.value)}
          placeholder="Entire Network"
          className="mt-3 w-full max-w-md rounded-lg border border-gray-200 px-3 py-2.5 text-sm"
        />
        <datalist id="admin-perspective-members">
          {members.map((member) => (
            <option key={member._id} value={member.memberId || member._id}>
              {member.name}
            </option>
          ))}
        </datalist>
      </div>
      <BinaryTreeView
        apiPath="/admin/tree"
        title="Admin Binary Tree"
        description="Complete placement network generated from actual MongoDB relationships."
        perspectiveMemberId={perspectiveMemberId}
        perspectiveLabel={selectedMember ? `${selectedMember.name} (${selectedMember.memberId || '-'})` : ''}
        adminMode
      />
    </div>
  )
}
