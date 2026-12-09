import { History, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { EmptyState } from '../components/EmptyState'
import { ErrorAlert } from '../components/ErrorAlert'
import { PageHeader } from '../components/PageHeader'
import { Pagination } from '../components/Pagination'
import { Spinner } from '../components/Spinner'
import { api, errorMessage } from '../lib/api'
import { formatDateTime } from '../lib/format'
import type { AuditLog, Paginated } from '../lib/types'

const PAGE_SIZE = 15

const actionOptions = [
  { value: 'LOGIN', label: 'Log in' },
  { value: 'LOGIN_FAILED', label: 'Failed de connexion' },
  { value: 'LOGOUT', label: 'Log out' },
  { value: 'CERTIFY_REQUESTED', label: 'Certification demandée' },
  { value: 'CERTIFY_CONFIRMED', label: 'Certification confirmée' },
  { value: 'CERTIFY_FAILED', label: 'Certification échouée' },
  { value: 'CERTIFY_ALREADY_ONCHAIN', label: 'Déjà on-chain' },
  { value: 'REVOKE_CONFIRMED', label: 'Revocation confirmée' },
  { value: 'REVOKE_PENDING', label: 'Revocation en attente' },
  { value: 'REVOKE_FAILED', label: 'Revocation échouée' },
  { value: 'ISSUER_AUTHORIZED', label: 'Issuer autorisé' },
  { value: 'ISSUER_REMOVED', label: 'Issuer retiré' },
  { value: 'ORGANIZATION_CREATED', label: 'Organization créée' },
  { value: 'ORGANIZATION_UPDATED', label: 'Organization modifiée' },
  { value: 'USER_CREATED', label: 'Utilisateur créé' },
  { value: 'USER_UPDATED', label: 'Utilisateur modifié' },
  { value: 'USER_DEACTIVATED', label: 'Utilisateur désactivé' },
  { value: 'PASSWORD_CHANGED', label: 'Password modifié' },
  { value: 'PUBLIC_VERIFY', label: 'Verification publique' },
  { value: 'PUBLIC_REFERENCE_LOOKUP', label: 'Consultation par référence' },
]

function actionClasses(action: string): string {
  if (action.includes('FAILED') || action.startsWith('REVOKE')) {
    return 'bg-red-50 text-red-700 ring-1 ring-red-200 dark:bg-red-500/10 dark:text-red-300 dark:ring-red-500/20'
  }
  if (action.startsWith('CERTIFY')) {
    return 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/20'
  }
  if (action.startsWith('ORGANIZATION') || action.startsWith('ISSUER') || action.startsWith('USER')) {
    return 'bg-violet-50 text-violet-700 ring-1 ring-violet-200 dark:bg-violet-500/10 dark:text-violet-300 dark:ring-violet-500/20'
  }
  if (action.startsWith('PUBLIC')) {
    return 'bg-sky-50 text-sky-700 ring-1 ring-sky-200 dark:bg-sky-500/10 dark:text-sky-300 dark:ring-sky-500/20'
  }
  return 'bg-slate-100 text-slate-600 ring-1 ring-slate-200 dark:bg-slate-500/10 dark:text-slate-300 dark:ring-slate-500/20'
}

export function AuditPage() {
  const [data, setData] = useState<Paginated<AuditLog> | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [action, setAction] = useState('')
  const [page, setPage] = useState(0)

  useEffect(() => {
    let active = true
    const params = new URLSearchParams()
    params.set('page', String(page + 1))
    params.set('page_size', String(PAGE_SIZE))
    if (search.trim()) params.set('search', search.trim())
    if (action) params.set('action', action)

    setLoading(true)
    api
      .get<Paginated<AuditLog>>(`/audit-logs/?${params.toString()}`)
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
  }, [search, action, page])

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Traçabilité"
        title="Log d’audit"
        description="All actions sensibles de la plateforme : connexions, certifications, révocations, autorisations et consultations publiques."
      />

      <ErrorAlert message={error} onClose={() => setError(null)} />

      <div className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" />
          <input
            className="input pl-10"
            placeholder="Search par action, cible ou identifiant…"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value)
              setPage(0)
            }}
            aria-label="Search dans le journal"
          />
        </div>
        <select
          className="select sm:w-60"
          value={action}
          onChange={(event) => {
            setAction(event.target.value)
            setPage(0)
          }}
          aria-label="Filter par action"
        >
          <option value="">All actions</option>
          {actionOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <p className="text-sm text-[var(--muted)]">
          {data ? `${data.count} entry(ies)` : 'Chargement…'}
        </p>
      </div>

      <div className="card overflow-hidden">
        {loading && !data ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-[var(--muted)]">
            <Spinner className="text-primary" />
            Chargement du journal…
          </div>
        ) : !data || data.results.length === 0 ? (
          <EmptyState
            icon={History}
            title={search || action ? 'No matching entries' : 'Empty log'}
            description={
              search || action
                 ? 'Essayez une autre recherche ou retirez le filtre d’action.'
                : 'Actions will appear here after the first login.'
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Action</th>
                    <th>Utilisateur</th>
                    <th>Organization</th>
                    <th>Target</th>
                    <th>IP</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {data.results.map((entry) => (
                    <tr key={entry.id} className="table-row-hover align-top">
                      <td className="whitespace-nowrap text-xs text-[var(--muted)]">
                        {formatDateTime(entry.created_at)}
                      </td>
                      <td>
                        <span className={`badge ${actionClasses(entry.action)}`}>{entry.action}</span>
                      </td>
                      <td>
                        <p className="text-sm text-[var(--text)]">
                          {entry.user?.full_name ?? 'Système / anonyme'}
                        </p>
                        {entry.user ? (
                          <p className="text-[11px] text-[var(--muted)]">{entry.user?.email}</p>
                        ) : null}
                      </td>
                      <td>
                        <p className="text-sm text-[var(--text)]">
                          {entry.organization?.name ?? '—'}
                        </p>
                        {entry.organization ? (
                          <p className="font-mono text-[11px] text-[var(--muted)]">
                            {entry.organization.code}
                          </p>
                        ) : null}
                      </td>
                      <td>
                        <p className="text-xs text-[var(--text)]">{entry.target_type || '—'}</p>
                        <p className="font-mono text-[11px] text-[var(--muted)]">
                          {entry.target_id || '—'}
                        </p>
                      </td>
                      <td className="font-mono text-[11px] text-[var(--muted)]">
                        {entry.ip_address ?? '—'}
                      </td>
                      <td>
                        {Object.keys(entry.metadata ?? {}).length > 0 ? (
                          <details>
                            <summary className="cursor-pointer text-xs font-medium text-primary">
                              View
                            </summary>
                            <pre className="mt-1 max-w-xs overflow-x-auto rounded-md bg-[var(--surface-2)] p-2 text-[10px] leading-relaxed text-[var(--muted)]">
                              {JSON.stringify(entry.metadata, null, 2)}
                            </pre>
                          </details>
                        ) : (
                          <span className="text-xs text-[var(--muted)]">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={page}
              pageSize={PAGE_SIZE}
              count={data.count}
              onPageChange={setPage}
              disabled={loading}
            />
          </>
        )}
      </div>

      <p className="text-xs leading-relaxed text-[var(--muted)]">
        The audit log is stored in the local database, not on the blockchain. Revocation reasons
        y figurent, tandis que le registre ne conserve que le statut et l’horodatage.
      </p>
    </div>
  )
}