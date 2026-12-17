import { useEffect, useState } from 'react'
import { Copy, Network, UserCheck, Wallet } from 'lucide-react'
import api from '../../services/api'
import { Card, EmptyState, ErrorState, LoadingState, StatusBadge } from '../../components/admin/AdminUI'

const money = (value) => `₹${Number(value || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
const date = (value) => value ? new Date(value).toLocaleDateString('en-IN') : '-'

export default function MemberOverview() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    api.get('/member/dashboard')
      .then(({ data: response }) => setData(response.data))
      .catch((err) => setError(err.response?.data?.message || 'Unable to load member dashboard.'))
      .finally(() => setLoading(false))
  }, [])

  const copyReferralLink = async () => {
    const link = `${window.location.origin}/register?ref=${data.profile.referralCode}`
    await navigator.clipboard.writeText(link)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1500)
  }

  if (loading) return <LoadingState label="Loading member dashboard..." />
  if (error) return <ErrorState message={error} />
  if (!data) return <EmptyState message="No member dashboard data available." />

  const referralLink = `${window.location.origin}/register?ref=${data.profile.referralCode || ''}`

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-800">Member Dashboard</h1>
        <p className="mt-1 text-sm text-gray-500">Your account, referrals, network and actual financial records.</p>
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric icon={UserCheck} label="Direct Referrals" value={data.directReferralCount} />
        <Metric icon={Network} label="Indirect Referrals" value={data.indirectReferralCount} />
        <Metric icon={Network} label="Binary Downline" value={data.binaryDownlineCount} />
        <Metric icon={Wallet} label="Available Wallet" value={money(data.walletBalance)} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Profile" description="Your registered member account">
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <Detail label="Full name" value={data.profile.name} />
            <Detail label="Member ID" value={data.profile.memberId || '-'} />
            <Detail label="Email" value={data.profile.email} />
            <Detail label="Phone" value={data.profile.phone || '-'} />
            <Detail label="Username" value={data.profile.username || '-'} />
            <Detail label="Account status" value={<StatusBadge value={data.profile.status} />} />
            <Detail label="Level" value={`Level ${data.profile.level ?? 0}`} />
            <Detail label="Sponsor" value={data.sponsor ? `${data.sponsor.name} (${data.sponsor.memberId || '-'})` : 'No sponsor'} />
            <Detail label="Placement" value={data.placementParent ? `${data.placementParent.name} · ${data.placementSide || 'side not set'}` : 'No placement parent'} />
          </div>
        </Card>

        <Card title="Referral Information" description="Share your referral link with a new member">
          <div className="p-5">
            <Detail label="Referral code" value={data.profile.referralCode || '-'} />
            <div className="mt-4">
              <p className="text-xs uppercase tracking-wide text-gray-400">Referral link</p>
              <div className="mt-2 flex gap-2">
                <input readOnly value={referralLink} className="min-w-0 flex-1 rounded-lg border border-gray-200 px-3 py-2 text-sm" />
                <button onClick={copyReferralLink} className="flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-sm text-white">
                  <Copy size={16} />{copied ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>
            <div className="mt-5 grid grid-cols-2 gap-3">
              <div className="rounded-lg bg-red-50 p-3 text-center">
                <p className="text-xl font-bold text-red-700">{data.directReferralCount}</p>
                <p className="text-xs text-red-600">Direct referrals</p>
              </div>
              <div className="rounded-lg bg-yellow-50 p-3 text-center">
                <p className="text-xl font-bold text-yellow-700">{data.indirectReferralCount}</p>
                <p className="text-xs text-yellow-600">Indirect referrals</p>
              </div>
            </div>
          </div>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <HistoryCard title="Commission & Transaction History" rows={data.transactionHistory} />
        <HistoryCard title="Payment History" rows={data.paymentHistory} />
        <HistoryCard title="Withdrawal History" rows={data.withdrawalHistory} />
      </div>
    </div>
  )
}

function Metric({ icon: Icon, label, value }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-5">
      <span className="inline-flex rounded-lg bg-blue-50 p-3 text-blue-600"><Icon size={20} /></span>
      <p className="mt-4 text-sm text-gray-500">{label}</p>
      <p className="mt-1 text-xl font-bold text-slate-800">{value}</p>
    </div>
  )
}

function Detail({ label, value }) {
  return (
    <div>
      <p className="text-xs uppercase tracking-wide text-gray-400">{label}</p>
      <div className="mt-1 text-sm font-medium text-slate-800">{value}</div>
    </div>
  )
}

function HistoryCard({ title, rows }) {
  return (
    <Card title={title}>
      {rows?.length ? (
        <div className="divide-y divide-gray-100">
          {rows.slice(0, 10).map((row) => (
            <div key={row._id} className="flex items-center justify-between px-5 py-4 text-sm">
              <div>
                <p className="font-medium text-slate-800">{row.category || row.requestId || row.status}</p>
                <p className="text-xs text-gray-500">{date(row.createdAt)}</p>
              </div>
              <div className="text-right">
                {row.amount !== undefined && <p className="font-semibold">{money(row.amount)}</p>}
                <StatusBadge value={row.status} />
              </div>
            </div>
          ))}
        </div>
      ) : <EmptyState message="No records available." />}
    </Card>
  )
}
