import {
  BadgeCheck,
  Blocks,
  Building2,
  Clock,
  FileText,
  GraduationCap,
  Network,
  ShieldCheck,
  ShieldX,
  Users,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { DocumentsTable } from '../components/DocumentsTable'
import { ErrorAlert } from '../components/ErrorAlert'
import { HashText } from '../components/HashText'
import { PageHeader } from '../components/PageHeader'
import { Spinner } from '../components/Spinner'
import { StatCard } from '../components/StatCard'
import { api, errorMessage } from '../lib/api'
import { useAuth } from '../lib/auth'
import { formatDateTime } from '../lib/format'
import type { DashboardStats, HealthResponse } from '../lib/types'

const descriptions: Record<string, string> = {
  ADMIN: 'Vue d’ensemble des documents, des organisations et de l’activité du registre.',
  ISSUER: 'Suivez les certificats émis par votre organisation et leur état sur la chaîne.',
  STUDENT: 'Retrouvez les documents certifiés à votre nom.',
}

export function DashboardPage() {
  const { user } = useAuth()
  const [stats, setStats] = useState<DashboardStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [health, setHealth] = useState<HealthResponse | null>(null)

  useEffect(() => {
    let active = true
    setLoading(true)
    api
      .get<DashboardStats>('/dashboard/stats/')
      .then((data) => {
        if (active) {
          setStats(data)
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
  }, [])

  useEffect(() => {
    let active = true
    fetch('/api/health/', { credentials: 'include', headers: { Accept: 'application/json' } })
      .then(async (response) => (await response.json()) as HealthResponse)
      .then((data) => {
        if (active) setHealth(data)
      })
      .catch(() => {
        if (active) setHealth(null)
      })
    return () => {
      active = false
    }
  }, [])

  if (!user) return null

  const role = user.role
  const documents = stats?.documents ?? { total:0, active:0, pending:0, revoked:0, failed:0 }
  const recent = stats?.recent_documents ?? []

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={role === 'STUDENT' ? 'Espace étudiant' : 'Pilotage'}
        title="Dashboard"
        description={descriptions[role]}
        actions={
          <>
            {role === 'ISSUER' ? (
              <Link to="/certify" className="btn btn-primary">
                <BadgeCheck className="h-4 w-4" />
                Certify a PDF
              </Link>
            ) : null}
            {role === 'ADMIN' ? (
              <>
                <Link to="/organizations" className="btn btn-primary">
                  <Building2 className="h-4 w-4" />
                  Organizations
                </Link>
                <Link to="/audit" className="btn btn-secondary">
                  Log d’audit
                </Link>
              </>
            ) : null}
            <Link to="/verify" className="btn btn-secondary">
              <ShieldCheck className="h-4 w-4" />
              Verify
            </Link>
          </>
        }
      />

      <ErrorAlert message={error} />

      {loading && !stats ? (
        <div className="card flex items-center justify-center gap-2 py-16 text-sm text-[var(--muted)]">
          <Spinner className="text-primary" />
          Chargement des statistiques…
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Documents"
              value={documents.total ?? 0}
              hint={role === 'STUDENT' ? 'Documents à votre nom' : 'Documents visibles'}
              icon={FileText}
              tone="primary"
            />
            <StatCard
              label="Certifieds actifs"
              value={documents.active ?? 0}
              hint="Preuve on-chain valide"
              icon={BadgeCheck}
              tone="success"
            />
            <StatCard
              label="Revokeds"
              value={documents.revoked ?? 0}
              hint="Certificats invalidés"
              icon={ShieldX}
              tone="danger"
            />
            <StatCard
              label="Pending"
              value={documents.pending ?? 0}
              hint={
                documents.failed
                  ? `${documents.failed} failed to process`
                  : 'Transactions to confirm'
              }
              icon={Clock}
              tone="warning"
            />
          </div>

          {role === 'ADMIN' ? (
            <div className="grid gap-4 sm:grid-cols-3">
              <StatCard
                label="Organizations"
                value={stats?.organizations ?? 0}
                hint={`${stats?.active_organizations ?? 0} active(s)`}
                icon={Building2}
              />
              <StatCard
                label="Users"
                value={stats?.users ?? 0}
                hint="All rôles confondus"
                icon={Users}
              />
              <StatCard
                label="Transactions confirmées"
                value={stats?.transactions?.confirmed ?? 0}
                hint={
                  stats?.transactions?.pending ?? 0
                    ? `${stats?.transactions?.pending ?? 0} pending`
                    : 'Registry up to date'
                }
                icon={Blocks}
              />
            </div>
          ) : null}

          {role === 'ISSUER' ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <StatCard
                label="Étudiants actifs"
                value={stats?.students ?? 0}
                hint="Comptes rattachés à votre organisation"
                icon={GraduationCap}
              />
              <StatCard
                label="Faileds à traiter"
                value={documents.failed ?? 0}
                hint="Documents pouvant être réessayés"
                icon={Clock}
                tone={documents.failed ? 'warning' : 'default'}
              />
            </div>
          ) : null}
        </>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-lg font-bold text-[var(--text)]">Documents récents</h2>
            <Link to="/documents" className="link text-sm">
              Tout voir
            </Link>
          </div>
          <DocumentsTable
            documents={recent}
            loading={loading && !stats}
            showOrganization={role !== 'ISSUER'}
            emptyTitle="No documents pour le moment"
            emptyDescription={
              role === 'ISSUER'
                 ? 'Certifiez un premier PDF pour le voir apparaître ici.'
                : role === 'STUDENT'
                   ? 'No documents certifié n’est encore associé à votre compte.'
                  : 'No documents n’a encore été certifié.'
            }
          />
        </div>

        <div className="card p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-[var(--text)]">État du réseau</h2>
            {health ? (
              <span
                className={`badge ${
                  health.status === 'ok'
                     ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/20'
                    : 'bg-amber-50 text-amber-700 ring-1 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/20'
                }`}
              >
                {health.status === 'ok' ? 'Opérationnel' : 'Dégradé'}
              </span>
            ) : null}
          </div>

          {!health ? (
            <div className="mt-6 flex items-center gap-2 text-sm text-[var(--muted)]">
              <Spinner size={16} />
              Interrogation du service…
            </div>
          ) : (
            <div className="mt-4 space-y-3 text-sm">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[var(--muted)]">Base de données</span>
                <span className={health.database ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600'}>
                  {health.database ? 'Connectée' : 'Unavailable'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-[var(--muted)]">Blockkchain</span>
                <span
                  className={
                    health.blockchain.connected
                       ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400'
                  }
                >
                  {health.blockchain.connected ? 'Connectée' : 'Unavailable'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-[var(--muted)]">Network</span>
                <span className="font-medium text-[var(--text)]">{health.blockchain.network}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-[var(--muted)]">Chain ID</span>
                <span className="font-mono text-xs text-[var(--text)]">
                  {health.blockchain.chain_id}
                </span>
              </div>
              {health.blockchain.block_number ? (
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[var(--muted)]">Dernier bloc</span>
                  <span className="font-mono text-xs text-[var(--text)]">
                    {health.blockchain.block_number}
                  </span>
                </div>
              ) : null}
              <div className="flex items-center justify-between gap-3">
                <span className="text-[var(--muted)]">Contract</span>
                <span
                  className={
                    health.blockchain.contract_available
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }
                >
                  {health.blockchain.contract_available ? 'Disponible' : 'Indisponible'}
                </span>
              </div>
              {health.blockchain.contract_address ? (
                <div>
                  <p className="text-[var(--muted)]">Adresse du contrat</p>
                  <HashText value={health.blockchain.contract_address} label="l'adresse du contrat" />
                </div>
              ) : (
                <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-200">
                  Aucun contrat configuré : les certifications sont désactivées.
                </p>
              )}
              {health.blockchain.error ? (
                <p className="text-xs text-red-600 dark:text-red-400">{health.blockchain.error}</p>
              ) : null}
              {health.warnings?.length ? (
                <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-200">
                  {health.warnings.map((warning) => (
                    <p key={warning}>{warning}</p>
                  ))}
                </div>
              ) : null}
              <p className="border-t pt-3 text-[11px] text-[var(--muted)]">
                <Network className="mr-1 inline h-3.5 w-3.5" />
                Vérifié le {formatDateTime(health.timestamp)}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
