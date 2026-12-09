import { ChevronLeft, ChevronRight } from 'lucide-react'

export function Pagination({
  page,
  pageSize,
  count,
  onPageChange,
  disabled = false,
}: {
  page: number
  pageSize: number
  count: number
  onPageChange: (page: number) => void
  disabled: boolean
}) {
  const totalPages = Math.max(1, Math.ceil(count / pageSize))
  const start = count === 0 ? 0 : page * pageSize + 1
  const end = Math.min(count, (page + 1) * pageSize)

  return (
    <div className="flex flex-col items-center justify-between gap-3 border-t px-4 py-3 sm:flex-row">
      <p className="text-xs text-[var(--muted)]">
        {count === 0 ? 'No results' : `${start}-${end} of ${count}`}
        <span className="mx-2 text-[var(--border)]">|</span>
        Page {Math.min(page + 1, totalPages)} / {totalPages}
      </p>
      <div className="flex items-center gap-2">
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => onPageChange(Math.max(0, page - 1))}
          disabled={disabled || page <= 0}
        >
          <ChevronLeft className="h-4 w-4" />
          Previous
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => onPageChange(Math.min(totalPages - 1, page + 1))}
          disabled={disabled || page >= totalPages - 1}
        >
          Next
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}
