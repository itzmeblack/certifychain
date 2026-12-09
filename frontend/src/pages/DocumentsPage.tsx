import { BadgeCheck, Filter, Search, ShieldCheck, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { DocumentsTable } from '../components/DocumentsTable'
import { ErrorAlert } from '../components/ErrorAlert'
import { PageHeader } from '../components/PageHeader'
import { Pagination } from '../components/Pagination'
import { api, errorMessage } from '../lib/api'
import { useAuth } from '../lib/auth'
import { DOCUMENT_STATUSES, DOCUMENT_TYPES } from '../lib/format'
import type { DocumentListItem, Paginated } from '../lib/types'

const PAGE_SIZE = 10

export function DocumentsPage() {
  const { user } = useAuth()
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [type, setType] = useState('')
  const [page, setPage] = useState(0)
  const [data, setData] = useState<Paginated<DocumentListItem> | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    const params = new URLSearchParams()
    params.set('page', String(page + 1))
    params.set('page_size', String(PAGE_SIZE))
    if (search.trim()) params.set('search', search.trim())
    if (status) params.set('status', status)
    if (type) params.set('document_type', type)

    setLoading(true)
    api
      .get<Paginated<DocumentListItem>>(`/documents/?${params.toString()}`)
      .then((response) => {
        if (active) {
          setData(response)
          setError(null)
        }
      })
      .catch((err) => {
        if (active) setError(errorMessage(err))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [search, status, type, page])

  if (!user) return null

  const hasFilters = Boolean(search || status || type)

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Registre"
        title="Documents certifiés"
        description={
          user.role === 'STUDENT'
             ? 'Liste des documents certifiés associés à votre compte.'
            : user.role === 'ISSUER'
               ? 'All les documents certifiés par votre organisation.'
              : 'All les documents enregistrés dans CertifyChain.'
        }
        actions={
          user.role === 'ISSUER' ? (
            <Link to="/certify" className="btn btn-primary">
              <BadgeCheck className="h-4 w-4" />
              Certify a PDF
            </Link>
          ) : (
            <Link to="/verify" className="btn btn-secondary">
              <ShieldCheck className="h-4 w-4" />
              Verify a PDF
            </Link>
          )
        }
      />

      <ErrorAlert message={error} />

      <div className="card p-4">
        <div className="grid gap-3 md:grid-cols-[1fr_auto_auto_auto]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" />
            <input
              className="input pl-10"
              placeholder="Search par référence, titre, titulaire ou empreinte…"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value)
                setPage(0)
              }}
              aria-label="Search un document"
            />
          </div>
          <select
            className="select md:w-44"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value)
              setPage(0)
            }}
            aria-label="Filter par statut"
          >
            <option value="">All les statuts</option>
            {DOCUMENT_STATUSES.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <select
            className="select md:w-52"
            value={type}
            onChange={(event) => {
              setType(event.target.value)
              setPage(0)
            }}
            aria-label="Filter par type"
          >
            <option value="">All les types</option>
            {DOCUMENT_TYPES.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          {hasFilters ? (
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                setSearch('')
                setStatus('')
                setType('')
                setPage(0)
              }}
            >
              <X className="h-4 w-4" />
              Réinitialiser
            </button>
          ) : (
            <span className="hidden items-center gap-1.5 text-xs text-[var(--muted)] md:flex">
              <Filter className="h-3.5 w-3.5" />
              Filtres
            </span>
          )}
        </div>
      </div>

      <div>
        <div className="mb-3 flex items-center justify-between">
          <p className="text-sm text-[var(--muted)]">
            {data ? `${data.count} document(s)` : 'Chargement…'}
          </p>
        </div>
        <DocumentsTable
          documents={data?.results ?? []}
          loading={loading}
          showOrganization={user.role !== 'ISSUER'}
          emptyTitle={hasFilters ? 'No documents ne correspond' : 'No documents'}
          emptyDescription={
            hasFilters
               ? 'Essayez d’élargir la recherche ou de retirer un filtre.'
              : user.role === 'ISSUER'
                 ? 'Certifiez un premier PDF pour alimenter le registre.'
                : 'Les documents certifiés apparaîtront ici.'
          }
        />
        {data && data.count > 0 ? (
          <div className="card mt-0 rounded-t-none border-t-0">
            <Pagination
              page={page}
              pageSize={PAGE_SIZE}
              count={data.count}
              onPageChange={setPage}
              disabled={loading}
            />
          </div>
        ) : null}
      </div>
    </div>
  )
}