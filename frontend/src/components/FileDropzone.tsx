import { FileText, UploadCloud, X } from 'lucide-react'
import { useRef, useState, type DragEvent } from 'react'
import { formatFileSize } from '../lib/format'

export function FileDropzone({
  file,
  onFileChange,
  disabled = false,
  maxSizeMb = 5,
}: {
  file: File | null
  onFileChange: (file: File | null) => void
  disabled: boolean
  maxSizeMb?: number
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)

  const validate = (candidate: File): string | null => {
    const isPdf =
      candidate.type === 'application/pdf' || candidate.name.toLowerCase().endsWith('.pdf')
    if (!isPdf) return 'Only PDF files are accepted.'
    if (candidate.size > maxSizeMb * 1024 * 1024) {
      return `The file exceeds the limit of ${maxSizeMb} Mo.`
    }
    return null
  }

  const accept = (candidate: File | null) => {
    if (!candidate) {
      onFileChange(null)
      setLocalError(null)
      return
    }
    const error = validate(candidate)
    if (error) {
      setLocalError(error)
      onFileChange(null)
      return
    }
    setLocalError(null)
    onFileChange(candidate)
  }

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setDragging(false)
    if (disabled) return
    accept(event.dataTransfer.files?.[0] ?? null)
  }

  const openPicker = () => {
    if (disabled) return
    inputRef.current?.click()
  }

  return (
    <div>
      <input
        ref={inputRef}
        type="file"
        accept=".pdf,application/pdf"
        className="hidden"
        disabled={disabled}
        onChange={(event) => {
          accept(event.target.files?.[0] ?? null)
          event.target.value = ''
        }}
      />

      {file ? (
        <div className="flex items-center gap-3 rounded-xl border bg-[var(--surface-2)] px-4 py-4">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <FileText className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-[var(--text)]">{file.name}</p>
            <p className="mt-0.5 text-xs text-[var(--muted)]">
              {formatFileSize(file.size)} · PDF ready to be certified
            </p>
          </div>
          <button
            type="button"
            onClick={() => accept(null)}
            disabled={disabled}
            className="rounded-lg p-2 text-[var(--muted)] transition-colors hover:bg-[var(--surface-3)] hover:text-red-600 disabled:opacity-50"
            aria-label="Remove file"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <div
          role="button"
          tabIndex={disabled ? -1 : 0}
          aria-disabled={disabled}
          onClick={openPicker}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              openPicker()
            }
          }}
          onDragOver={(event) => {
            event.preventDefault()
            if (!disabled) setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors ${
            dragging
               ? 'border-primary bg-primary/5'
              : 'border-[var(--border)] bg-[var(--surface-2)]/50 hover:border-primary/60 hover:bg-[var(--surface-2)]'
          } ${disabled ? 'cursor-not-allowed opacity-60' : ''}`}
        >
          <span className="mb-3 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <UploadCloud className="h-6 w-6" />
          </span>
          <p className="text-sm font-semibold text-[var(--text)]">Déposez le PDF ici</p>
          <p className="mt-1 text-xs text-[var(--muted)]">
            ou cliquez pour sélectionner · PDF uniquement · {maxSizeMb} Mo max
          </p>
        </div>
      )}

      {localError ? <p className="mt-2 text-xs font-medium text-red-600 dark:text-red-400">{localError}</p> : null}
    </div>
  )
}