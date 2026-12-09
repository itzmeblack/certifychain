import { statusClasses, statusLabel } from '../lib/format'

export function StatusBadge({ status, label }: { status: string; label: string }) {
  return (
    <span className={`badge ${statusClasses(status)}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
      {statusLabel(status, label)}
    </span>
  )
}