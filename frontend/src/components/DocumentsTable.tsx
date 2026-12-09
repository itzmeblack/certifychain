import { ArrowUpRight, FileText } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { formatDate, ROLE_LABELS } from '../lib/format'
import type { DocumentListItem } from '../lib/types'
import { EmptyState } from './EmptyState'
import { Spinner } from './Spinner'
import { StatusBadge } from './StatusBadge'

export function DocumentsTable({
  documents,
  loading = false,
  showOrganization = true,
  emptyTitle = 'No documents',
  emptyDescription,
  actions,
}: {
  documents: DocumentListItem[]
  loading: boolean
  showOrganization?: boolean
  emptyTitle: string
  emptyDescription: string
  actions?: (document: DocumentListItem) => ReactNode
}) {
  if (loading) {
    return (
      <div className="card flex items-center justify-center gap-2 py-16 text-sm text-[var(--muted)]">
        <Spinner className="text-primary" />
        Chargement des documents…
      </div>
    )
  }

  if (documents.length === 0) {
    return (
      <div className="card">
        <EmptyState icon={FileText} title={emptyTitle} description={emptyDescription} />
      </div>
    )
  }

  return (
    <div className="card overflow-hidden">
      <div className="overflow-x-auto">
        <table className="table-base">
          <thead>
            <tr>
              <th>Document</th>
              {showOrganization ? <th>Organization</th> : null}
              <th>Titulaire</th>
              <th>Émis le</th>
              <th>Status</th>
              <th className="text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {documents.map((document) => (
              <tr key={document.id} className="table-row-hover">
                <td>
                  <Link
                    to={`/documents/${document.id}`}
                    className="font-semibold text-[var(--text)] hover:text-primary"
                  >
                    {document.title}
                  </Link>
                  <p className="mt-0.5 font-mono text-[11px] text-[var(--muted)]">
                    {document.reference}
                  </p>
                  <p className="text-[11px] text-[var(--muted)]">{document.document_type_label}</p>
                </td>
                {showOrganization ? (
                  <td>
                    <p className="text-sm text-[var(--text)]">{document.organization.name}</p>
                    <p className="font-mono text-[11px] text-[var(--muted)]">
                      {document.organization.code}
                    </p>
                  </td>
                ) : null}
                <td>
                  <p className="text-sm text-[var(--text)]">{document.holder_name || '—'}</p>
                  <p className="text-[11px] text-[var(--muted)]">
                    Issuer : {document.issuer.full_name} ·{' '}
                    {document.issuer.role_label ?? ROLE_LABELS[document.issuer.role]}
                  </p>
                </td>
                <td className="whitespace-nowrap text-sm text-[var(--muted)]">
                  {formatDate(document.issued_at)}
                </td>
                <td>
                  <StatusBadge status={document.status} label={document.status_label} />
                </td>
                <td>
                  <div className="flex items-center justify-end gap-1.5">
                    {actions ? actions(document) : null}
                    <Link
                      to={`/documents/${document.id}`}
                      className="rounded-lg p-2 text-[var(--muted)] transition-colors hover:bg-[var(--surface-2)] hover:text-primary"
                      aria-label={`View ${document.reference}`}
                      title="View details"
                    >
                      <ArrowUpRight className="h-4 w-4" />
                    </Link>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}