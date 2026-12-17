import { AlertCircle, LoaderCircle } from 'lucide-react'

export function PageHeader({ title, description, action }) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between mb-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-800">{title}</h1>
        {description && <p className="text-sm text-gray-500 mt-1">{description}</p>}
      </div>
      {action}
    </div>
  )
}

export function LoadingState({ label = 'Loading...' }) {
  return (
    <div className="flex items-center justify-center gap-3 py-16 text-gray-500">
      <LoaderCircle className="animate-spin" size={20} />
      <span>{label}</span>
    </div>
  )
}

export function ErrorState({ message }) {
  return (
    <div className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
      <AlertCircle size={18} className="mt-0.5 shrink-0" />
      <span>{message}</span>
    </div>
  )
}

export function EmptyState({ message = 'No records found.' }) {
  return <div className="py-14 text-center text-sm text-gray-400">{message}</div>
}

export function StatusBadge({ value }) {
  const normalized = String(value || '').toLowerCase()
  const styles = {
    active: 'bg-green-50 text-green-700',
    approved: 'bg-green-50 text-green-700',
    paid: 'bg-green-50 text-green-700',
    completed: 'bg-green-50 text-green-700',
    pending: 'bg-orange-50 text-orange-700',
    suspended: 'bg-orange-50 text-orange-700',
    inactive: 'bg-gray-100 text-gray-600',
    rejected: 'bg-red-50 text-red-700',
    failed: 'bg-red-50 text-red-700',
    unused: 'bg-blue-50 text-blue-700',
    assigned: 'bg-purple-50 text-purple-700',
    used: 'bg-gray-100 text-gray-600'
  }
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${styles[normalized] || 'bg-gray-100 text-gray-600'}`}>
      {value || 'Unknown'}
    </span>
  )
}

export function Pagination({ pagination, onPage }) {
  if (!pagination || pagination.pages <= 1) return null
  return (
    <div className="flex items-center justify-between border-t border-gray-100 px-5 py-4 text-sm">
      <span className="text-gray-500">
        Page {pagination.page} of {pagination.pages}
      </span>
      <div className="flex gap-2">
        <button disabled={pagination.page <= 1} onClick={() => onPage(pagination.page - 1)}
          className="rounded-lg border border-gray-200 px-3 py-2 disabled:bg-gray-100 disabled:text-gray-500 disabled:cursor-not-allowed">Previous</button>
        <button disabled={pagination.page >= pagination.pages} onClick={() => onPage(pagination.page + 1)}
          className="rounded-lg border border-gray-200 px-3 py-2 disabled:bg-gray-100 disabled:text-gray-500 disabled:cursor-not-allowed">Next</button>
      </div>
    </div>
  )
}

export function Card({ title, description, children, className = '' }) {
  return (
    <section className={`rounded-xl border border-gray-200 bg-white ${className}`}>
      {(title || description) && (
        <div className="border-b border-gray-100 px-5 py-4">
          {title && <h2 className="font-semibold text-slate-800">{title}</h2>}
          {description && <p className="mt-1 text-sm text-gray-500">{description}</p>}
        </div>
      )}
      {children}
    </section>
  )
}
