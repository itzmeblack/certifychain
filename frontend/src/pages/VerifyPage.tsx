import {
  CloudOff,
  Clock,
  FileSearch,
  Fingerprint,
  RotateCcw,
  Search,
  ShieldCheck,
  ShieldQuestion,
  ShieldX,
  XCircle,
} from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ErrorAlert } from '../components/ErrorAlert'
import { FileDropzone } from '../components/FileDropzone'
import { HashText } from '../components/HashText'
import { PublicFooter, PublicHeader } from '../components/PublicHeader'
import { Spinner } from '../components/Spinner'
import { StatusBadge } from '../components/StatusBadge'
import { ApiError, api, errorMessage } from '../lib/api'
import { formatDateTime, statusClasses, statusLabel } from '../lib/format'
import type { PublicCertificate, VerifyResponse } from '../lib/types'

function ResultIcon({ status }: { status: string }) {
  switch (status) {
    case 'CERTIFIE_ACTIF':
      return <ShieldCheck className="h-5 w-5" />
    case 'REVOQUE':
      return <ShieldX className="h-5 w-5" />
    case 'NON_RECONNU':
      return <ShieldQuestion className="h-5 w-5" />
    case 'EN_ATTENTE':
      return <Clock className="h-5 w-5" />
    case 'ECHEC':
      return <XCircle className="h-5 w-5" />
    case 'INDISPONIBLE':
      return <CloudOff className="h-5 w-5" />
    default:
      return <ShieldQuestion className="h-5 w-5" />
  }
}

function resultHeadline(status: string): string {
  switch (status) {
    case 'CERTIFIE_ACTIF':
      return 'Ce document correspond à un certificat actif.'
    case 'REVOQUE':
      return 'Ce document correspond à un certificat révoqué.'
    case 'NON_RECONNU':
      return 'Aucune empreinte correspondante n’a été trouvée.'
    case 'EN_ATTENTE':
      return 'Une certification est en attente de confirmation.'
    case 'ECHEC':
      return 'La certification de ce document a échoué.'
    case 'INDISPONIBLE':
      return 'La vérification blockchain est indisponible.'
    default:
      return statusLabel(status, status)
  }
}

export function VerifyPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [file, setFile] = useState<File | null>(null)
  const [verifying, setVerifying] = useState(false)
  const [fileError, setFileError] = useState<string | null>(null)
  const [result, setResult] = useState<VerifyResponse | null>(null)

  const [reference, setReference] = useState(searchParams.get('ref') ?? '')
  const [lookupLoading, setLookupLoading] = useState(false)
  const [lookupError, setLookupError] = useState<string | null>(null)
  const [certificate, setCertificate] = useState<PublicCertificate | null>(null)

  const lookupReference = useCallback(async (rawReference: string) => {
    const value = rawReference.trim()
    if (!value) {
      setLookupError('Saisissez une référence de certificat.')
      return
    }
    setLookupLoading(true)
    setLookupError(null)
    setCertificate(null)
    try {
      const data = await api.get<PublicCertificate>(
        `/certificates/${encodeURIComponent(value)}/`,
      )
      setCertificate(data)
    } catch (err) {
      setLookupError(errorMessage(err))
    } finally {
      setLookupLoading(false)
    }
  }, [])

  useEffect(() => {
    const ref = searchParams.get('ref')
    if (!ref) return
    setReference(ref)
    void lookupReference(ref)
  }, [searchParams, lookupReference])

  const handleVerify = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!file) {
      setFileError('Sélectionnez un fichier PDF à vérifier.')
      return
    }
    setVerifying(true)
    setFileError(null)
    setResult(null)
    const formData = new FormData()
    formData.append('file', file)
    try {
      const data = await api.upload<VerifyResponse>('/verify/', formData)
      setResult(data)
    } catch (err) {
      if (
        err instanceof ApiError &&
        err.payload &&
        typeof err.payload === 'object' &&
        'status' in err.payload
      ) {
        setResult(err.payload as VerifyResponse)
      } else {
        setFileError(errorMessage(err))
      }
    } finally {
      setVerifying(false)
    }
  }

  const handleLookup = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const value = reference.trim()
    if (!value) {
      setLookupError('Saisissez une référence de certificat.')
      return
    }
    setSearchParams({ ref: value })
  }

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg)]">
      <PublicHeader />

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-10 sm:px-6 lg:py-14">
        <div className="text-center">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">
            Verification publique
          </p>
          <h1 className="mt-2 font-heading text-3xl font-extrabold tracking-tight text-[var(--text)] sm:text-4xl">
            Ce document est-il authentique 
          </h1>
          <p className="mx-auto mt-3 max-w-2xl text-sm leading-relaxed text-[var(--muted)]">
            Déposez le PDF reçu. Son empreinte SHA-256 sera comparée au registre. Aucun compte
            requis et aucun fichier conservé.
          </p>
        </div>

        <div className="mt-8 card p-5 sm:p-6">
          <form onSubmit={(event) => void handleVerify(event)} className="space-y-4">
            <div className="flex items-center gap-3">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Fingerprint className="h-5 w-5" />
              </span>
              <div>
                <h2 className="text-base font-bold text-[var(--text)]">Verify un fichier PDF</h2>
                <p className="text-xs text-[var(--muted)]">
                  Le verdict porte sur l’empreinte exacte du fichier.
                </p>
              </div>
            </div>

            <FileDropzone file={file} onFileChange={setFile} disabled={verifying} />
            <ErrorAlert message={fileError} onClose={() => setFileError(null)} />

            <div className="flex flex-wrap items-center gap-3">
              <button type="submit" className="btn btn-primary" disabled={verifying || !file}>
                {verifying ? <Spinner size={16} /> : <FileSearch className="h-4 w-4" />}
                {verifying ? 'Verification…' : 'Verify ce document'}
              </button>
              {result ? (
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => {
                    setResult(null)
                    setFile(null)
                  }}
                >
                  <RotateCcw className="h-4 w-4" />
                  Réinitialiser
                </button>
              ) : null}
            </div>
          </form>
        </div>

        {result ? (
          <div className="mt-6 card overflow-hidden">
            <div className={`border-b px-5 py-5 sm:px-6 ${statusClasses(result.status)}`}>
              <div className="flex items-start gap-3">
                <span className="mt-0.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/60 dark:bg-white/10">
                  <ResultIcon status={result.status} />
                </span>
                <div className="min-w-0">
                  <p className="text-base font-bold">{resultHeadline(result.status)}</p>
                  <p className="mt-1 text-sm opacity-80">{result.detail ?? result.note ?? ''}</p>
                </div>
              </div>
            </div>

            <div className="space-y-5 px-5 py-5 sm:px-6">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={result.status} label={result.status_label} />
                <span className="text-xs text-[var(--muted)]">
                  Verification blockchain : {result.chain_verified ? 'effectuée' : 'non disponible'}
                </span>
              </div>

              {result.document ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <p className="label">Reference</p>
                    <p className="font-mono text-sm text-[var(--text)]">
                      {result.document.reference ?? '-'}
                    </p>
                  </div>
                  <div>
                    <p className="label">Document type</p>
                    <p className="text-sm text-[var(--text)]">
                      {result.document.document_type_label ?? '-'}
                    </p>
                  </div>
                  <div>
                    <p className="label">Organization</p>
                    <p className="text-sm text-[var(--text)]">
                      {result.document.organization_name ?? '-'}
                    </p>
                  </div>
                  <div>
                    <p className="label">Émis le</p>
                    <p className="text-sm text-[var(--text)]">
                      {formatDateTime(result.document.issued_at)}
                    </p>
                  </div>
                  {result.document.revoked_at ? (
                    <div>
                      <p className="label">Revoked le</p>
                      <p className="text-sm text-[var(--text)]">
                        {formatDateTime(result.document.revoked_at)}
                      </p>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {result.issuer_address ? (
                <div>
                  <p className="label">Adresse de l’émetteur</p>
                  <HashText value={result.issuer_address} label="l’adresse de l’émetteur" />
                </div>
              ) : null}

              {result.integrity ? (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-800 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-200">
                  {result.integrity}
                </div>
              ) : null}

              <p className="text-xs leading-relaxed text-[var(--muted)]">
                {result.note ?? 'Verification proves the file matches the recorded fingerprint, not the academic truth of the document.'}
              </p>
            </div>
          </div>
        ) : null}

        <div className="mt-6 card p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--surface-2)] text-primary">
              <Search className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-bold text-[var(--text)]">Consulter par référence</h2>
              <p className="text-xs text-[var(--muted)]">
                Vérifie l’existence et le statut de l’enregistrement, pas l’intégrité d’un fichier.
              </p>
            </div>
          </div>

          <form onSubmit={handleLookup} className="mt-4 flex flex-col gap-2 sm:flex-row">
            <input
              className="input font-mono"
              placeholder="CERT-2026-XXXXXXXX"
              value={reference}
              onChange={(event) => setReference(event.target.value)}
              aria-label="Certificate reference"
            />
            <button type="submit" className="btn btn-secondary shrink-0" disabled={lookupLoading}>
              {lookupLoading ? <Spinner size={16} /> : <Search className="h-4 w-4" />}
              Search
            </button>
          </form>

          <ErrorAlert message={lookupError} onClose={() => setLookupError(null)} />

          {certificate ? (
            <div className="mt-4 rounded-xl border bg-[var(--surface-2)]/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-mono text-sm font-semibold text-[var(--text)]">
                  {certificate.reference}
                </p>
                <StatusBadge status={certificate.status} label={certificate.status_label} />
              </div>
              <div className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <p className="label">Type</p>
                  <p className="text-[var(--text)]">{certificate.document_type_label}</p>
                </div>
                <div>
                  <p className="label">Organization</p>
                  <p className="text-[var(--text)]">{certificate.organization_name}</p>
                </div>
                <div>
                  <p className="label">Émis le</p>
                  <p className="text-[var(--text)]">{formatDateTime(certificate.issued_at)}</p>
                </div>
                <div>
                  <p className="label">Chaîne</p>
                  <p className="text-[var(--text)]">
                    {certificate.chain_verified ? 'Vérifiée on-chain' : 'Non vérifiée'}
                  </p>
                </div>
              </div>
              {certificate.issuer_address ? (
                <div className="mt-3">
                  <p className="label">Issuer</p>
                  <HashText value={certificate.issuer_address} label="l’adresse de l’émetteur" />
                </div>
              ) : null}
              <p className="mt-3 text-xs leading-relaxed text-[var(--muted)]">{certificate.note}</p>
            </div>
          ) : null}
        </div>

        <div className="mt-8 rounded-xl border border-dashed px-4 py-4 text-xs leading-relaxed text-[var(--muted)]">
          <strong className="text-[var(--text)]">Comment ça marche :</strong> CertifyChain ne lit
          pas le contenu du PDF. Il calcule son empreinte SHA-256 et la compare à celle inscrite
          dans le registre. Une simple modification du fichier produit une empreinte différente.
        </div>
      </main>

      <PublicFooter />
    </div>
  )
}