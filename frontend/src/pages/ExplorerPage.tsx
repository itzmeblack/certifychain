import { Blocks, ExternalLink, Network, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { EmptyState } from '../components/EmptyState'
import { ErrorAlert } from '../components/ErrorAlert'
import { HashText } from '../components/HashText'
import { PageHeader } from '../components/PageHeader'
import { Pagination } from '../components/Pagination'
import { Spinner } from '../components/Spinner'
import { StatusBadge } from '../components/StatusBadge'
import { api, errorMessage } from '../lib/api'
import { formatDateTime } from '../lib/format'
import type { HealthResponse, Paginated, Transaction } from '../lib/types'

const PAGE_SIZE = 10

export function ExplorerPage() {
  const [data, setData] = useState<Paginated<Transaction> | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [action, setAction] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(0)
  const [health, setHealth] = useState<HealthResponse | null>(null)

  useEffect(() => {
    let active = true
    const params = new URLSearchParams()
    params.set('page', String(page + 1))
    params.set('page_size', String(PAGE_SIZE))
    if (search.trim()) params.set('search', search.trim())
    if (action) params.set('action', action)
    if (status) params.set('status', status)

    setLoading(true)
    api
      .get<Paginated<Transaction>>(`/transactions/?${params.toString()}`)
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
  }, [search, action, status, page])

  useEffect(() => {
    let active = true
    fetch('/api/health/', { credentials: 'include', headers: { Accept: 'application/json' } })
      .then(async (response) => (await response.json()) as HealthResponse)
      .then((payload) => {
        if (active) setHealth(payload)
      })
      .catch(() => {
        if (active) setHealth(null)
      })
    return () => {
      active = false
    }
  }, [])

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Confiance"
        title="Blockkchain explorer"
        description="Transactions de certification et de révocation enregistrées dans le registre local."
      />

      <ErrorAlert message={error} onClose={() => setError(null)} />

      <div className="card p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Network className="h-5 w-5" />
            </span>
            <div>
              <p className="text-sm font-semibold text-[var(--text)]">
                {health?.blockchain?.network ?? 'Network local'}
              </p>
              <p className="text-[11px] text-[var(--muted)]">
                Chain ID {health?.blockchain?.chain_id ?? '—'} · Block{' '}
                {health?.blockchain?.block_number ?? '—'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <span
              className={`inline-flex items-center gap-1.5 font-semibold ${
                health?.blockchain?.connected
                   ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-red-600 dark:text-red-400'
              }`}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-current" />
              {health?.blockchain?.connected ? 'Connectée' : 'Unavailable'}
            </span>
            {health?.blockchain?.contract_address ? (
              <div>
                <span className="text-[var(--muted)]">Contract </span>
                <HashText value={health?.blockchain?.contract_address} label="l’adresse du contrat" />
              </div>
            ) : null}
          </div>
        </div>
      </div>

      <div className="card flex flex-col gap-3 p-4 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" />
          <input
            className="input pl-10"
            placeholder="Search par hash de transaction ou référence…"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value)
              setPage(0)
            }}
            aria-label="Search une transaction"
          />
        </div>
        <select
          className="select lg:w-44"
          value={action}
          onChange={(event) => {
            setAction(event.target.value)
            setPage(0)
          }}
          aria-label="Filter par action"
        >
          <option value="">All actions</option>
          <option value="CERTIFY">Certification</option>
          <option value="REVOKE">Revocation</option>
        </select>
        <select
          className="select lg:w-44"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value)
            setPage(0)
          }}
          aria-label="Filter par statut"
        >
          <option value="">All les statuts</option>
          <option value="CONFIRMED">Confirmée</option>
          <option value="PENDING">Pending</option>
          <option value="FAILED">Échouée</option>
        </select>
        <p className="text-sm text-[var(--muted)]">
          {data ? `${data.count} transaction(s)` : 'Chargement…'}
        </p>
      </div>

      <div className="card overflow-hidden">
        {loading && !data ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-[var(--muted)]">
            <Spinner className="text-primary" />
            Chargement des transactions…
          </div>
        ) : !data || data.results.length === 0 ? (
          <EmptyState
            icon={Blocks}
            title="Aucune transaction"
            description="Les certifications et révocations apparaîtront ici après leur soumission on-chain."
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Transaction</th>
                    <th>Document</th>
                    <th>Action</th>
                    <th>Status</th>
                    <th>Block</th>
                    <th>Depuis</th>
                  </tr>
                </thead>
                <tbody>
                  {data.results.map((transaction) => (
                    <tr key={transaction.id} className="table-row-hover">
                      <td className="whitespace-nowrap text-xs text-[var(--muted)]">
                        {formatDateTime(transaction.confirmed_at ?? transaction.created_at)}
                      </td>
                      <td>
                        <HashText value={transaction.tx_hash} label="le hash de transaction" />
                        {transaction.explorer_url ? (
                          <a
                            href={transaction.explorer_url}
                            target="_blank"
                            rel="noreferrer"
                            className="link mt-1 inline-flex items-center gap-1 text-[11px]"
                          >
                            Explorateur
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : null}
                      </td>
                      <td>
                        <Link
                          to={`/documents/${transaction.document}`}
                          className="font-mono text-xs font-semibold text-primary hover:underline"
                        >
                          {transaction.document_reference}
                        </Link>
                      </td>
                      <td>
                        <span
                          className={`badge ${
                            transaction.action === 'REVOKE'
                               ? 'bg-red-50 text-red-700 ring-1 ring-red-200 dark:bg-red-500/10 dark:text-red-300 dark:ring-red-500/20'
                              : 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/20'
                          }`}
                        >
                          {transaction.action_label}
                        </span>
                      </td>
                      <td>
                        <StatusBadge
                          status={transaction.status}
                          label={transaction.status_label}
                        />
                        {transaction.error_message ? (
                          <p className="mt-1 max-w-xs text-[11px] text-red-600 dark:text-red-400">
                            {transaction.error_message}
                          </p>
                        ) : null}
                      </td>
                      <td className="font-mono text-xs text-[var(--muted)]">
                        {transaction.block_number ?? '—'}
                      </td>
                      <td>
                        <HashText value={transaction.from_address} label="l’adresse émettrice" />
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
        Les données proviennent du registre Hardhat local. En l’absence d’explorateur public
        configuré, les hash restent consultables ici et via l’API.
      </p>
    </div>
  )
}