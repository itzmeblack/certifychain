import { AlertCircle, CheckCircle2, X } from 'lucide-react'

interface AlertProps {
  message: string | null
  onClose?: () => void
  title?: string
}

export function ErrorAlert({ message, onClose, title = 'An error occurred' }: AlertProps) {
  if (!message) return null
  return (
    <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-200">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500 dark:text-red-400" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{title}</p>
        <p className="mt-0.5 break-words text-red-700 dark:text-red-300">{message}</p>
      </div>
      {onClose ? (
        <button
          type="button"
          onClick={onClose}
          className="rounded-md p-1 text-red-500 transition-colors hover:bg-red-100 hover:text-red-700 dark:hover:bg-red-500/10"
          aria-label="Close"
        >
          <X className="h-4 w-4" />
        </button>
      ) : null}
    </div>
  )
}

export function SuccessAlert({
  message,
  children,
  onClose,
}: {
  message: string | null
  children?: React.ReactNode
  onClose?: () => void
}) {
  if (!message) return null
  return (
    <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-200">
      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500 dark:text-emerald-400" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{message}</p>
        {children ? <div className="mt-1 text-emerald-700 dark:text-emerald-300">{children}</div> : null}
      </div>
      {onClose ? (
        <button
          type="button"
          onClick={onClose}
          className="rounded-md p-1 text-emerald-500 transition-colors hover:bg-emerald-100 hover:text-emerald-700 dark:hover:bg-emerald-500/10"
          aria-label="Close"
        >
          <X className="h-4 w-4" />
        </button>
      ) : null}
    </div>
  )
}
