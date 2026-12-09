import { Check, Copy } from 'lucide-react'
import { useState } from 'react'
import { truncateMiddle } from '../lib/format'

export function HashText({
  value,
  label,
  display,
  className = '',
}: {
  value: string | null
  label: string
  display?: string
  className?: string
}) {
  const [copied, setCopied] = useState(false)

  const shown = display ?? truncateMiddle(value ?? '', 10, 8)
  if (!value) {
    return <span className="text-sm text-[var(--muted)]">—</span>
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      setCopied(false)
    }
  }

  return (
    <span className={`inline-flex min-w-0 items-center gap-1.5 ${className}`}>
      <span className="min-w-0 break-all font-mono text-xs text-[var(--muted)]" title={value}>
        {shown}
      </span>
      <button
        type="button"
        onClick={() => void copy()}
        className="shrink-0 rounded-md p-1 text-[var(--muted)] transition-colors hover:bg-[var(--surface-2)] hover:text-primary"
        aria-label={label ? `Copy ${label}` : 'Copy value'}
        title={copied ? 'Copié !' : 'Copier'}
      >
        {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
      </button>
    </span>
  )
}