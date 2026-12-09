import { BadgeCheck, Clock, FileText, GraduationCap, ShieldCheck, ShieldX } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { DocumentsTable } from '../components/DocumentsTable'
import { ErrorAlert } from '../components/ErrorAlert'
import { PageHeader } from '../components/PageHeader'
import { Spinner } from '../components/Spinner'
import { StatCard } from '../components/StatCard'
import { api, errorMessage } from '../lib/api'
import { useAuth } from '../lib/auth'
import type { DashboardStats } from '../lib/types'

export function StudentPage() {
  const { user } = useAuth()
  const [stats, setStats] = useState<DashboardStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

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

  if (!user) return null

  const documents = stats?.documents ?? {total:0,active:0,pending:0,revoked:0,failed:0}

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Espace étudiant"
        title={`Bonjour ${user.full_name.split(' ')[0]}`}
        description="Retrouvez les documents académiques certifiés à votre nom et vérifiez leur intégrité à tout moment."
        actions={
          <Link to="/verify" className="btn btn-primary">
            <ShieldCheck className="h-4 w-4" />
            Verify a PDF
          </Link>
        }
      />

      <ErrorAlert message={error} />

      <div className="overflow-hidden rounded-2xl border bg-[var(--sidebar)] p-6 sm:p-8">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-4">
            <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/10 text-accent">
              <GraduationCap className="h-6 w-6" />
            </span>
            <div>
              <h2 className="font-heading text-xl font-bold text-white">
                Vos diplômes, vérifiables par tous
              </h2>
              <p className="mt-1 max-w-xl text-sm leading-relaxed text-[var(--sidebar-text)]">
                Chaque document certifié possède une empreinte unique. Partagez le PDF : votre
                établissement ou un employeur peut vérifier qu’il n’a pas été modifié.
              </p>
            </div>
          </div>
          <Link to="/documents" className="btn btn-primary shrink-0">
            My documents
          </Link>
        </div>
      </div>

      {loading && !stats ? (
        <div className="card flex items-center justify-center gap-2 py-16 text-sm text-[var(--muted)]">
          <Spinner className="text-primary" />
          Loading your documents...</div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Documents"
            value={documents.total ?? 0}
            hint="Associés à votre nom"
            icon={FileText}
            tone="primary"
          />
          <StatCard
            label="Active"
            value={documents.active ?? 0}
            hint="Valid certificates"
            icon={BadgeCheck}
            tone="success"
          />
          <StatCard
            label="Revoked"
            value={documents.revoked ?? 0}
            hint="Certificats invalidés"
            icon={ShieldX}
            tone="danger"
          />
          <StatCard
            label="Pending"
            value={(documents.pending ?? 0) + (documents.failed ?? 0)}
            hint="À confirmer par l’établissement"
            icon={Clock}
            tone="warning"
          />
        </div>
      )}

      <div>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold text-[var(--text)]">My documents récents</h2>
          <Link to="/documents" className="link text-sm">
            View all
          </Link>
        </div>
        <DocumentsTable
          documents={stats?.recent_documents ?? []}
          loading={loading && !stats}
          emptyTitle="No documents certifié"
          emptyDescription="Lorsque votre établissement certifiera un document à votre nom, il apparaîtra ici. Contactez-le si vous pensez qu’un document manque."
        />
      </div>
    </div>
  )
}