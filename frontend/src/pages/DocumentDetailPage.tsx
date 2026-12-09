import {
  ArrowLeft,
  Blocks,
  Clock,
  ExternalLink,
  FileText,
  RotateCcw,
  ShieldCheck,
  ShieldX,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { EmptyState } from '../components/EmptyState'
import { ErrorAlert, SuccessAlert } from '../components/ErrorAlert'
import { HashText } from '../components/HashText'
import { Modal } from '../components/Modal'
import { PageHeader } from '../components/PageHeader'
import { Spinner } from '../components/Spinner'
import { StatusBadge } from '../components/StatusBadge'
import { ApiError, api, errorMessage } from '../lib/api'
import { useAuth } from '../lib/auth'
import { formatDateTime } from '../lib/format'
import type {
  CertifyResponse,
  DocumentDetail,
  RevokeResponse,
  Transaction,
} from '../lib/types'

function TransactionRow({ transaction }: { transaction: Transaction }) {
  return (
    <div className="rounded-xl border bg-[var(--surface-2)]/50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex h-8 w-8 items-center justify-center rounded-lg ${
              transaction.action === 'REVOKE'
                 ? 'bg-red-100 text-red-700 dark:bg-red-500/10 dark:text-red-300'
                : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300'
            }`}
          >
            {transaction.action === 'REVOKE' ? (
              <ShieldX className="h-4 w-4" />
            ) : (
              <ShieldCheck className="h-4 w-4" />
            )}
          </span>
          <div>
            <p className="text-sm font-semibold text-[var(--text)]">
              {transaction.action_label}
            </p>
            <p className="text-[11px] text-[var(--muted)]">
              {formatDateTime(transaction.confirmed_at ?? transaction.created_at)}
            </p>
          </div>
        </div>
        <StatusBadge status={transaction.status} label={transaction.status_label} />
      </div>

      <div className="mt-3 space-y-2">
        <div>
          <p className="label">Transaction</p>
          <HashText value={transaction.tx_hash} label="le hash de transaction" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <p className="label">Block</p>
            <p className="font-mono text-xs text-[var(--text)]">
              {transaction.block_number ?? 'Pending'}
            </p>
          </div>
          <div>
            <p className="label">Depuis</p>
            <HashText value={transaction.from_address} label="l’adresse émettrice" />
          </div>
        </div>
        {transaction.error_message ? (
          <p className="text-xs text-red-600 dark:text-red-400">{transaction.error_message}</p>
        ) : null}
        {transaction.explorer_url ? (
          <a
            href={transaction.explorer_url}
            target="_blank"
            rel="noreferrer"
            className="link inline-flex items-center gap-1 text-xs"
          >
            Ouvrir dans l’explorateur
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        ) : null}
      </div>
    </div>
  )
}

export function DocumentDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { user } = useAuth()
  const [document, setDocument] = useState<DocumentDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [revokeOpen, setRevokeOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [busyAction, setBusyAction] = useState<'revoke' | 'retry' | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [actionSuccess, setActionSuccess] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!id) return
    setLoading(true)
    try {
      const data = await api.get<DocumentDetail>(`/documents/${id}/`)
      setDocument(data)
      setError(null)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => {
    void load()
  }, [load])

  if (!user) return null

  const canRevoke =
    document?.status === 'ACTIVE' &&
    (user.role === 'ADMIN' ||
      (user.role === 'ISSUER' && document?.issuer?.id === user?.id))
  const canRetry =
    document?.status === 'FAILED' && user.role === 'ISSUER' && document?.issuer?.id === user?.id

  const handleRevoke = async () => {
    if (!document) return
    setBusyAction('revoke')
    setActionError(null)
    setActionSuccess(null)
    try {
      const response = await api.post<RevokeResponse>(`/documents/${document.id}/revoke/`, {
        reason,
      })
      if (response.document) setDocument(response.document)
      setActionSuccess(response.detail)
      if (response.error) setActionError(response.error)
      setRevokeOpen(false)
      setReason('')
    } catch (err) {
      if (
        err instanceof ApiError &&
        err.payload &&
        typeof err.payload === 'object' &&
        'document' in err.payload
      ) {
        const payload = err.payload as { document: DocumentDetail }
        if (payload.document) setDocument(payload.document)
      }
      setActionError(errorMessage(err))
    } finally {
      setBusyAction(null)
    }
  }

  const handleRetry = async () => {
    if (!document) return
    setBusyAction('retry')
    setActionError(null)
    setActionSuccess(null)
    try {
      const response = await api.post<CertifyResponse>(`/documents/${document.id}/retry/`)
      if (response.document) setDocument(response.document)
      setActionSuccess(response.detail)
      if (response.error) setActionError(response.error)
    } catch (err) {
      setActionError(errorMessage(err))
    } finally {
      setBusyAction(null)
    }
  }

  if (loading && !document) {
    return (
      <div className="card flex items-center justify-center gap-2 py-20 text-sm text-[var(--muted)]">
        <Spinner className="text-primary" />
        Chargement du document…
      </div>
    )
  }

  if (!document) {
    return (
      <div className="space-y-4">
        <Link to="/documents" className="link inline-flex items-center gap-1.5 text-sm">
          <ArrowLeft className="h-4 w-4" />
          Back aux documents
        </Link>
        <ErrorAlert message={error ?? 'Document not found.'} title="Document indisponible" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Document certifié"
        title={document.title}
        description={`Reference ${document.reference}`}
        actions={
          <>
            <Link to="/documents" className="btn btn-secondary">
              <ArrowLeft className="h-4 w-4" />
              Back
            </Link>
            <Link to={`/verifyref=${encodeURIComponent(document.reference)}`} className="btn btn-secondary">
              <ShieldCheck className="h-4 w-4" />
              Verify
            </Link>
            {canRetry ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void handleRetry()}
                disabled={busyAction === 'retry'}
              >
                {busyAction === 'retry' ? <Spinner size={16} /> : <RotateCcw className="h-4 w-4" />}
                Retry
              </button>
            ) : null}
            {canRevoke ? (
              <button type="button" className="btn btn-danger" onClick={() => setRevokeOpen(true)}>
                <ShieldX className="h-4 w-4" />
                Revoke
              </button>
            ) : null}
          </>
        }
      />

      {actionSuccess ? <SuccessAlert message={actionSuccess} /> : null}
      <ErrorAlert message={actionError} onClose={() => setActionError(null)} />

      {document.has_pending_revocation ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-200">
          Une transaction de révocation est en attente de confirmation on-chain.
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <StatusBadge status={document.status} label={document.status_label} />
        <span className="text-xs text-[var(--muted)]">
          Créé le {formatDateTime(document.created_at)}
        </span>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <div className="card p-5 sm:p-6">
            <div className="flex items-center gap-2">
              <FileText className="h-5 w-5 text-primary" />
              <h2 className="text-base font-bold text-[var(--text)]">Informations</h2>
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <p className="label">Reference</p>
                <p className="font-mono text-sm text-[var(--text)]">{document.reference}</p>
              </div>
              <div>
                <p className="label">Type</p>
                <p className="text-sm text-[var(--text)]">{document.document_type_label}</p>
              </div>
              <div>
                <p className="label">Organization</p>
                <p className="text-sm text-[var(--text)]">{document.organization.name}</p>
                <p className="font-mono text-[11px] text-[var(--muted)]">
                  {document.organization.code}
                </p>
              </div>
              <div>
                <p className="label">Issuer</p>
                <p className="text-sm text-[var(--text)]">{document.issuer.full_name}</p>
                <p className="text-[11px] text-[var(--muted)]">{document.issuer.email}</p>
              </div>
              <div>
                <p className="label">Titulaire</p>
                <p className="text-sm text-[var(--text)]">{document.holder_name || '—'}</p>
              </div>
              <div>
                <p className="label">Status</p>
                <StatusBadge status={document.status} label={document.status_label} />
              </div>
              <div>
                <p className="label">Émis le</p>
                <p className="text-sm text-[var(--text)]">{formatDateTime(document.issued_at)}</p>
              </div>
              <div>
                <p className="label">Revoked le</p>
                <p className="text-sm text-[var(--text)]">{formatDateTime(document.revoked_at)}</p>
              </div>
            </div>

            <div className="mt-5 border-t pt-4">
              <p className="label">Fingerprint SHA-256 du PDF</p>
              <HashText value={document.sha256_hash} display={document.sha256_hash} label="l’empreinte SHA-256" />
              <p className="mt-2 text-[11px] leading-relaxed text-[var(--muted)]">
                Toute modification, même mineure, du fichier produit une empreinte différente.
              </p>
            </div>

            <div className="mt-4">
              <p className="label">Signing address de l’organisation</p>
              <HashText
                value={document.organization.signing_address}
                label="l’adresse de signature"
              />
            </div>
          </div>

          <div className="card p-5 sm:p-6">
            <div className="flex items-center gap-2">
              <Blocks className="h-5 w-5 text-primary" />
              <h2 className="text-base font-bold text-[var(--text)]">Preuves blockchain</h2>
            </div>
            <div className="mt-4 space-y-3">
              {(document?.transactions?.length ?? 0) === 0 ? (
                <EmptyState
                  icon={Clock}
                  title="Aucune transaction enregistrée"
                  description="La certification n’a pas encore été soumise à la blockchain."
                />
              ) : (
                (document?.transactions ?? []).map((transaction) => (
                  <TransactionRow key={transaction.id} transaction={transaction} />
                ))
              )}
            </div>
          </div>
        </div>

        <div className="space-y-6">
          <div className="card p-5">
            <h2 className="text-base font-bold text-[var(--text)]">Signification du statut</h2>
            <div className="mt-3 space-y-3 text-sm">
              {document?.status === 'ACTIVE' ? (
                <p className="leading-relaxed text-[var(--muted)]">
                  Le document est certifié et actif. Toute personne peut vérifier l’intégrité du
                  fichier avec le PDF original.
                </p>
              ) : null}
              {document.status === 'REVOKED' ? (
                <p className="leading-relaxed text-[var(--muted)]">
                  Le certificat a été révoqué. L’empreinte reste inscrite dans le registre, mais le
                  document ne doit plus être considéré comme valide.
                </p>
              ) : null}
              {document.status === 'PENDING' ? (
                <p className="leading-relaxed text-[var(--muted)]">
                  La transaction a été envoyée. Le statut sera mis à jour après confirmation
                  on-chain.
                </p>
              ) : null}
              {document?.status === 'FAILED' ? (
                <p className="leading-relaxed text-[var(--muted)]">
                  La certification a échoué. Si vous êtes l’émetteur à l’origine, vous pouvez
                  réessayer.
                </p>
              ) : null}
            </div>
            <div className="mt-4 border-t pt-4">
              <p className="label">Lien de vérification publique</p>
              <Link
                to={`/verifyref=${encodeURIComponent(document.reference)}`}
                className="link break-all text-xs"
              >
                /verifyref={document.reference}
              </Link>
            </div>
          </div>

          {canRevoke || canRetry ? (
            <div className="card border-red-200/60 p-5 dark:border-red-500/20">
              <h2 className="text-base font-bold text-[var(--text)]">Actions sensibles</h2>
              <p className="mt-2 text-xs leading-relaxed text-[var(--muted)]">
                Ces opérations écrivent dans le registre local et sont irréversibles.
              </p>
              <div className="mt-4 space-y-2">
                {canRetry ? (
                  <button
                    type="button"
                    className="btn btn-primary w-full"
                    onClick={() => void handleRetry()}
                    disabled={busyAction === 'retry'}
                  >
                    {busyAction === 'retry' ? <Spinner size={16} /> : <RotateCcw className="h-4 w-4" />}
                    Retry la certification
                  </button>
                ) : null}
                {canRevoke ? (
                  <button
                    type="button"
                    className="btn btn-danger w-full"
                    onClick={() => setRevokeOpen(true)}
                  >
                    <ShieldX className="h-4 w-4" />
                    Revoke ce document
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      </div>

      <Modal
        open={revokeOpen}
        onClose={() => setRevokeOpen(false)}
        title="Revoke ce document "
        description="La révocation inscrit un statut révoqué dans le registre. L’empreinte d’origine reste consultable."
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setRevokeOpen(false)}
              disabled={busyAction === 'revoke'}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => void handleRevoke()}
              disabled={busyAction === 'revoke'}
            >
              {busyAction === 'revoke' ? <Spinner size={16} /> : <ShieldX className="h-4 w-4" />}
              Confirm la révocation
            </button>
          </>
        }
      >
        <label htmlFor="revoke-reason" className="label">
          Reason (optionnel)
        </label>
        <textarea
          id="revoke-reason"
          className="input min-h-24 resize-y"
          maxLength={500}
          placeholder="Ex. : erreur de saisie, doublon, décision administrative…"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
        <p className="mt-2 text-xs leading-relaxed text-[var(--muted)]">
          Le motif est enregistré dans le journal d’audit, pas dans la blockchain.
        </p>
      </Modal>
    </div>
  )
}