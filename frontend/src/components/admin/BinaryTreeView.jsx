import { useEffect, useMemo, useRef, useState } from 'react'
import { Expand, RotateCcw, Search, X, ZoomIn, ZoomOut } from 'lucide-react'
import api from '../../services/api'
import { ErrorState, LoadingState, StatusBadge } from './AdminUI'
import AdminMemberActions from './AdminMemberActions'

const NODE_WIDTH = 190
const NODE_HEIGHT = 78
const LEVEL_GAP = 115
const BRANCH_GAP = 52

const money = (value) => `₹${Number(value || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`

const nodeStyle = (node) => {
  if (node.relationshipColor === 'direct') {
    return { fill: '#FEF2F2', stroke: '#EF4444', text: '#7F1D1D' }
  }
  if (node.relationshipColor === 'indirect') {
    return { fill: '#FFFBEB', stroke: '#EAB308', text: '#713F12' }
  }
  if (node.relationshipColor === 'other') {
    return { fill: '#EFF6FF', stroke: '#2563EB', text: '#1E3A8A' }
  }
  if (node.relationshipColor === 'self') {
    return { fill: '#1E3A5F', stroke: '#1E3A5F', text: '#FFFFFF' }
  }
  return { fill: '#FFFFFF', stroke: '#CBD5E1', text: '#1E293B' }
}

const layoutNode = (node, depth = 0) => {
  if (!node) return null
  const left = layoutNode(node.left, depth + 1)
  const right = layoutNode(node.right, depth + 1)
  const leftWidth = left?.width || 0
  const rightWidth = right?.width || 0
  const width = Math.max(NODE_WIDTH, leftWidth + rightWidth + (left && right ? BRANCH_GAP : 0))
  const nodeX = width / 2 - NODE_WIDTH / 2
  const leftOffset = 0
  const rightOffset = leftWidth + (left && right ? BRANCH_GAP : 0)
  return {
    node,
    x: nodeX,
    y: depth * LEVEL_GAP,
    width,
    left,
    right,
    leftOffset,
    rightOffset
  }
}

const getLayoutNodes = (layout, offsetX = 0, offsetY = 0, output = []) => {
  if (!layout) return output
  const current = {
    ...layout.node,
    x: offsetX + layout.x,
    y: offsetY + layout.y,
    width: layout.width
  }
  output.push(current)
  if (layout.left) getLayoutNodes(layout.left, offsetX + layout.leftOffset, offsetY, output)
  if (layout.right) getLayoutNodes(layout.right, offsetX + layout.rightOffset, offsetY, output)
  return output
}

const getConnectors = (layout, offsetX = 0, offsetY = 0, output = []) => {
  if (!layout) return output
  const parentX = offsetX + layout.x + NODE_WIDTH / 2
  const parentY = offsetY + layout.y + NODE_HEIGHT
  if (layout.left) {
    const childX = offsetX + layout.leftOffset + layout.left.x + NODE_WIDTH / 2
    const childY = offsetY + layout.left.y
    output.push({ x1: parentX, y1: parentY, x2: childX, y2: childY })
    getConnectors(layout.left, offsetX + layout.leftOffset, offsetY, output)
  }
  if (layout.right) {
    const childX = offsetX + layout.rightOffset + layout.right.x + NODE_WIDTH / 2
    const childY = offsetY + layout.right.y
    output.push({ x1: parentX, y1: parentY, x2: childX, y2: childY })
    getConnectors(layout.right, offsetX + layout.rightOffset, offsetY, output)
  }
  return output
}

const pruneTree = (node, expanded) => {
  if (!node) return null
  const clone = { ...node }
  if (!expanded.has(node.id)) {
    clone.left = null
    clone.right = null
  } else {
    clone.left = pruneTree(node.left, expanded)
    clone.right = pruneTree(node.right, expanded)
  }
  return clone
}

const replaceNode = (node, targetId, replacement) => {
  if (!node) return null
  if (node.id === targetId) return replacement
  return {
    ...node,
    left: replaceNode(node.left, targetId, replacement),
    right: replaceNode(node.right, targetId, replacement)
  }
}

const collectLoadedIds = (node, output = new Set()) => {
  if (!node || node.vacant || node.loaded === false) return output
  output.add(node.id)
  collectLoadedIds(node.left, output)
  collectLoadedIds(node.right, output)
  return output
}

export default function BinaryTreeView({
  apiPath,
  title,
  description,
  perspectiveMemberId,
  perspectiveLabel,
  adminMode = false
}) {
  const [tree, setTree] = useState(null)
  const [details, setDetails] = useState(null)
  const [search, setSearch] = useState('')
  const [searchMatches, setSearchMatches] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [expanded, setExpanded] = useState(new Set())
  const [scale, setScale] = useState(0.72)
  const [pan, setPan] = useState({ x: 40, y: 40 })
  const [drag, setDrag] = useState(null)
  const svgRef = useRef(null)
  const contentRef = useRef(null)
  const treeRequestRef = useRef(0)
  const detailsRequestRef = useRef(0)
  const [detailsDirty, setDetailsDirty] = useState(false)
  const [detailsSubmitting, setDetailsSubmitting] = useState(false)

  const loadRoot = async (searchQuery = '') => {
    const requestId = ++treeRequestRef.current
    ++detailsRequestRef.current
    setLoading(true)
    setError('')
    try {
      const { data } = await api.get(apiPath, {
        params: {
          depth: 3,
          search: searchQuery || undefined,
          perspectiveMemberId: perspectiveMemberId || undefined
        }
      })
      if (requestId !== treeRequestRef.current) return
      setTree(data.data.root)
      setSearchMatches(data.data.searchMatches || [])
      setDetails(null)
      setExpanded(collectLoadedIds(data.data.root))
    } catch (err) {
      if (requestId === treeRequestRef.current) {
        setError(err.response?.data?.message || 'Unable to load binary tree.')
      }
    } finally {
      if (requestId === treeRequestRef.current) setLoading(false)
    }
  }

  useEffect(() => {
    loadRoot()
  }, [apiPath, perspectiveMemberId])

  const visibleTree = useMemo(() => pruneTree(tree, expanded), [tree, expanded])
  const layout = useMemo(() => layoutNode(visibleTree), [visibleTree])
  const nodes = useMemo(() => getLayoutNodes(layout), [layout])
  const connectors = useMemo(() => getConnectors(layout), [layout])

  const loadSubtree = async (memberId) => {
    const requestId = ++treeRequestRef.current
    try {
      const { data } = await api.get(`${apiPath}/${memberId}`, {
        params: {
          depth: 3,
          perspectiveMemberId: perspectiveMemberId || undefined
        }
      })
      if (requestId !== treeRequestRef.current) return
      setTree((current) => replaceNode(current, memberId, data.data.root))
      setExpanded((current) => {
        const next = new Set(current)
        next.add(memberId)
        collectLoadedIds(data.data.root, next)
        return next
      })
    } catch (err) {
      if (requestId === treeRequestRef.current) {
        setError(err.response?.data?.message || 'Unable to load this branch.')
      }
    }
  }

  const openDetails = async (memberId) => {
    const requestId = ++detailsRequestRef.current
    try {
      const { data } = await api.get(`${apiPath}/${memberId}`, {
        params: {
          depth: 1,
          perspectiveMemberId: perspectiveMemberId || undefined
        }
      })
      if (requestId === detailsRequestRef.current) setDetails(data.data.details)
    } catch (err) {
      if (requestId === detailsRequestRef.current) {
        setError(err.response?.data?.message || 'Unable to load member details.')
      }
    }
  }

  const refreshAfterChange = async (memberId) => {
    const requestId = ++treeRequestRef.current
    const detailsRequest = ++detailsRequestRef.current
    setLoading(true)
    setError('')
    setDetailsDirty(false)
    try {
      const treeResponse = await api.get(apiPath, {
        params: {
          depth: 3,
          search: search || undefined,
          perspectiveMemberId: perspectiveMemberId || undefined
        }
      })
      if (requestId !== treeRequestRef.current) return
      setTree(treeResponse.data.data.root)
      setSearchMatches(treeResponse.data.data.searchMatches || [])
      setExpanded(collectLoadedIds(treeResponse.data.data.root))

      const detailsResponse = await api.get(`${apiPath}/${memberId}`, {
        params: {
          depth: 1,
          perspectiveMemberId: perspectiveMemberId || undefined
        }
      })
      if (detailsRequest === detailsRequestRef.current) {
        setDetails(detailsResponse.data.data.details)
      }
    } catch (err) {
      if (requestId === treeRequestRef.current) {
        setError(err.response?.data?.message || 'Unable to refresh binary tree.')
      }
    } finally {
      if (requestId === treeRequestRef.current) setLoading(false)
    }
  }

  const closeDetails = () => {
    if (detailsSubmitting) return
    if (detailsDirty && !window.confirm('Discard unsaved member changes?')) return
    setDetails(null)
    setDetailsDirty(false)
  }

  useEffect(() => {
    if (!details) return undefined
    const handleEscape = (event) => {
      if (event.key === 'Escape') closeDetails()
    }
    window.addEventListener('keydown', handleEscape)
    return () => window.removeEventListener('keydown', handleEscape)
  }, [details, detailsDirty, detailsSubmitting])

  const toggleNode = (node) => {
    if (node.childrenLoaded === false && (node.hasLeft || node.hasRight)) {
      loadSubtree(node.id)
      return
    }
    setExpanded((current) => {
      const next = new Set(current)
      if (next.has(node.id)) next.delete(node.id)
      else next.add(node.id)
      return next
    })
  }

  const fitToScreen = () => {
    const svg = svgRef.current
    const content = contentRef.current
    if (!svg || !content) return
    const box = content.getBBox()
    const width = svg.clientWidth || 900
    const height = svg.clientHeight || 650
    const nextScale = Math.min(1.1, Math.max(0.25, Math.min(
      (width - 80) / Math.max(1, box.width),
      (height - 80) / Math.max(1, box.height)
    )))
    setScale(nextScale)
    setPan({
      x: (width - box.width * nextScale) / 2 - box.x * nextScale,
      y: (height - box.height * nextScale) / 2 - box.y * nextScale
    })
  }

  const pointerDown = (event) => {
    if (event.target.closest?.('[data-node]')) return
    setDrag({ x: event.clientX, y: event.clientY, panX: pan.x, panY: pan.y })
    event.currentTarget.setPointerCapture?.(event.pointerId)
  }
  const pointerMove = (event) => {
    if (!drag) return
    setPan({
      x: drag.panX + event.clientX - drag.x,
      y: drag.panY + event.clientY - drag.y
    })
  }
  const pointerUp = () => setDrag(null)

  const submitSearch = (event) => {
    event.preventDefault()
    loadRoot(search)
  }

  if (loading && !tree) return <LoadingState label="Loading binary tree..." />

  return (
    <div>
      <div className="mb-5 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">{title}</h1>
          <p className="mt-1 text-sm text-gray-500">{description}</p>
        </div>
        <form onSubmit={submitSearch} className="flex gap-2">
          <div className="relative">
            <Search size={17} className="absolute left-3 top-3 text-gray-400" />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name or member ID"
              className="w-64 rounded-lg border border-gray-200 py-2.5 pl-9 pr-3 text-sm" />
          </div>
          <button className="rounded-lg bg-blue-600 px-4 py-2 text-sm text-white">Search</button>
        </form>
      </div>

      {error && <div className="mb-5"><ErrorState message={error} /></div>}

      {searchMatches.length > 0 && (
        <div className="mb-5 rounded-xl border border-gray-200 bg-white p-4">
          <p className="mb-3 text-xs uppercase tracking-wide text-gray-400">Search results</p>
          <div className="flex flex-wrap gap-2">
            {searchMatches.map((member) => (
              <button key={member._id} onClick={() => openDetails(member._id)}
                className="rounded-lg border border-gray-200 px-3 py-2 text-sm hover:border-blue-400">
                {member.name} · {member.memberId || 'No member ID'}
              </button>
            ))}
          </div>
        </div>
      )}

      {!tree ? (
        <div className="rounded-xl border border-gray-200 bg-white py-16 text-center text-gray-400">
          No members in the network yet.
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
          <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
            <p className="text-xs text-gray-500">Drag to pan · Scroll or use controls to zoom · Click a node for details</p>
            <div className="flex items-center gap-2">
              <button onClick={() => setScale((value) => Math.min(1.8, value + 0.12))} className="rounded-lg border border-gray-200 p-2" aria-label="Zoom in"><ZoomIn size={18} /></button>
              <button onClick={() => setScale((value) => Math.max(0.25, value - 0.12))} className="rounded-lg border border-gray-200 p-2" aria-label="Zoom out"><ZoomOut size={18} /></button>
              <button onClick={fitToScreen} className="rounded-lg border border-gray-200 p-2" aria-label="Fit to screen"><Expand size={18} /></button>
              <button onClick={() => { setScale(0.72); setPan({ x: 40, y: 40 }) }} className="rounded-lg border border-gray-200 p-2" aria-label="Reset view"><RotateCcw size={18} /></button>
            </div>
          </div>
          {loading && (
            <div className="border-b border-blue-100 bg-blue-50 px-4 py-2 text-sm text-blue-700">
              Refreshing binary tree...
            </div>
          )}
          {(apiPath === '/member/tree' || adminMode) && (
            <div className="flex flex-wrap gap-4 border-b border-gray-100 px-4 py-3 text-xs text-gray-600">
              <span className="flex items-center gap-2"><i className="h-3 w-3 rounded-full bg-[#EF4444]" />Direct Referrals</span>
              <span className="flex items-center gap-2"><i className="h-3 w-3 rounded-full bg-[#EAB308]" />Indirect Referrals</span>
              <span className="flex items-center gap-2"><i className="h-3 w-3 rounded-full bg-[#2563EB]" />Other Network Members</span>
              <span className="flex items-center gap-2"><i className="h-3 w-3 rounded-full bg-[#1E3A5F]" />Selected Member</span>
            </div>
          )}
          {perspectiveLabel && (
            <div className="border-b border-gray-100 px-4 py-3 text-sm text-gray-600">
              Viewing colors as <strong className="text-slate-800">{perspectiveLabel}</strong>
            </div>
          )}
          <svg ref={svgRef} viewBox="0 0 1200 650"
            className="h-[650px] w-full touch-none bg-[#F8FAFC]"
            onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerUp}
            onWheel={(event) => {
              event.preventDefault()
              setScale((value) => Math.min(1.8, Math.max(0.25, value + (event.deltaY < 0 ? 0.08 : -0.08))))
            }}>
            <g ref={contentRef} transform={`translate(${pan.x} ${pan.y}) scale(${scale})`}>
              {connectors.map((line, index) => (
                <line key={index} x1={line.x1} y1={line.y1} x2={line.x2} y2={line.y2}
                  stroke="#CBD5E1" strokeWidth="2" />
              ))}
              {nodes.map((node) => (
                <g key={node.id} data-node="true" transform={`translate(${node.x} ${node.y})`}
                  onClick={() => !node.vacant && node.loaded !== false && openDetails(node.id)}
                  className={!node.vacant && node.loaded !== false ? 'cursor-pointer' : ''}>
                  {node.vacant ? (
                    <>
                      <rect width={NODE_WIDTH} height={NODE_HEIGHT} rx="10" fill="#F8FAFC" stroke="#CBD5E1" strokeDasharray="6 5" />
                      <text x="95" y="35" textAnchor="middle" fontSize="13" fontWeight="600" fill="#64748B">Vacant position</text>
                      <text x="95" y="56" textAnchor="middle" fontSize="11" fill="#94A3B8">{node.placementSide} branch</text>
                    </>
                  ) : node.loaded === false ? (
                    <>
                      <rect width={NODE_WIDTH} height={NODE_HEIGHT} rx="10" fill="#FFFFFF" stroke="#93C5FD" strokeDasharray="5 4" />
                      <text x="95" y="36" textAnchor="middle" fontSize="12" fontWeight="600" fill="#2563EB">Branch not loaded</text>
                      <text x="95" y="56" textAnchor="middle" fontSize="11" fill="#64748B">Expand to load</text>
                    </>
                  ) : (
                    <>
                      <rect width={NODE_WIDTH} height={NODE_HEIGHT} rx="10"
                        fill={nodeStyle(node).fill} stroke={nodeStyle(node).stroke} />
                      <circle cx="18" cy="21" r="5" fill={node.status === 'active' ? '#22C55E' : '#F59E0B'} />
                      <text x="31" y="26" fontSize="13" fontWeight="700" fill={nodeStyle(node).text}>{node.name?.slice(0, 24)}</text>
                      <text x="18" y="49" fontSize="11" fill={nodeStyle(node).text} opacity="0.75">{node.memberId || 'Company root'}</text>
                      <text x="18" y="66" fontSize="10" fill={nodeStyle(node).text} opacity="0.65">Level {node.treeLevel ?? 0} · {node.status}</text>
                      <g onClick={(event) => event.stopPropagation()} className="cursor-pointer">
                        <rect x="150" y="13" width="28" height="20" rx="6" fill="#EFF6FF" />
                        <text x="164" y="27" textAnchor="middle" fontSize="11" fill="#2563EB">i</text>
                      </g>
                    </>
                  )}
                  {!node.vacant && node.loaded !== false && (node.hasLeft || node.hasRight) && (
                    <g onClick={(event) => { event.stopPropagation(); toggleNode(node) }} className="cursor-pointer">
                      <circle cx="95" cy={NODE_HEIGHT + 17} r="12" fill="#FFFFFF" stroke="#CBD5E1" />
                      <text x="95" y={NODE_HEIGHT + 21} textAnchor="middle" fontSize="16" fill="#2563EB">
                        {expanded.has(node.id) ? '−' : '+'}
                      </text>
                    </g>
                  )}
                </g>
              ))}
            </g>
          </svg>
        </div>
      )}

      {details && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/30" onClick={closeDetails}>
          <aside
            className="h-full w-full max-w-lg overflow-y-auto bg-white p-6 shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold text-slate-800">Member Details</h2>
              <button onClick={closeDetails} aria-label="Close details"><X /></button>
            </div>
            <div className="mt-6 space-y-6">
              <div className="rounded-xl bg-gray-50 p-4">
                <p className="text-lg font-semibold text-slate-800">{details.member?.name}</p>
                <p className="mt-1 text-sm text-gray-500">{details.member?.memberId || 'Company root'} · Level {details.treeLevel ?? 0}</p>
                <div className="mt-3"><StatusBadge value={details.member?.status} /></div>
              </div>
              <DetailRow label="Sponsor" value={details.sponsor ? `${details.sponsor.name} (${details.sponsor.memberId || '-'})` : 'No sponsor'} />
              <DetailRow label="Placement parent" value={details.placementParent ? `${details.placementParent.name} (${details.placementParent.memberId || '-'}) · ${details.member?.placementSide || 'side not set'}` : 'No placement parent'} />
              <DetailRow label="Direct referrals" value={`${details.directReferrals?.length || 0} member(s)`} />
              <DetailRow label="Indirect referrals" value={`${details.indirectReferralCount || 0} member(s)`} />
              <DetailRow label="Downline" value={`${details.downlineCount || 0} member(s)`} />
              <div>
                <p className="text-xs uppercase tracking-wide text-gray-400">Pair progress</p>
                <div className="mt-2 grid grid-cols-3 gap-2 text-center text-xs">
                  <div className={`rounded-lg p-3 ${details.pairProgress?.leftOccupied ? 'bg-green-50 text-green-700' : 'bg-gray-50 text-gray-500'}`}>Left {details.pairProgress?.leftOccupied ? 'occupied' : 'available'}</div>
                  <div className={`rounded-lg p-3 ${details.pairProgress?.rightOccupied ? 'bg-green-50 text-green-700' : 'bg-gray-50 text-gray-500'}`}>Right {details.pairProgress?.rightOccupied ? 'occupied' : 'available'}</div>
                  <div className="rounded-lg bg-blue-50 p-3 text-blue-700">{details.paidPairs || 0} paid pair(s)</div>
                </div>
              </div>
              {adminMode && (
                <AdminMemberActions
                  details={details}
                  memberId={details.member?._id}
                  onUpdated={() => refreshAfterChange(details.member?._id)}
                  onDirtyChange={setDetailsDirty}
                  onSubmittingChange={setDetailsSubmitting}
                />
              )}
              <div>
                <p className="text-xs uppercase tracking-wide text-gray-400">Commission records</p>
                <div className="mt-2 divide-y divide-gray-100 rounded-lg border border-gray-100">
                  <CommissionRow label="Direct referral" value={details.commissionSummary?.directReferral} />
                  <CommissionRow label="Binary pair" value={details.commissionSummary?.binaryPair} />
                  <CommissionRow label="Level bonus" value={details.commissionSummary?.levelBonus} />
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  )
}

function DetailRow({ label, value }) {
  return (
    <div>
      <p className="text-xs uppercase tracking-wide text-gray-400">{label}</p>
      <p className="mt-1 text-sm font-medium text-slate-800">{value}</p>
    </div>
  )
}

function CommissionRow({ label, value }) {
  return (
    <div className="flex items-center justify-between px-3 py-3 text-sm">
      <span className="text-gray-600">{label}</span>
      <span className="font-semibold text-slate-800">{money(value?.total)} · {value?.count || 0} record(s)</span>
    </div>
  )
}
