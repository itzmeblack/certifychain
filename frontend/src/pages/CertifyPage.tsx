import {
  ArrowRight,
  BadgeCheck,
  FileText,
  Fingerprint,
  Hash,
  Info,
  Lock,
  UserCheck,
} from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ErrorAlert, SuccessAlert } from '../components/ErrorAlert'
import { FileDropzone } from '../components/FileDropzone'
import { HashText } from '../components/HashText'
import { PageHeader } from '../components/PageHeader'
import { Spinner } from '../components/Spinner'
import { StatusBadge } from '../components/StatusBadge'
import { ApiError, api, errorMessage } from '../lib/api'
import { DOCUMENT_TYPES } from '../lib/format'
import type {
  CertifyResponse,
  DocumentDetail,
  DocumentType,
  Paginated,
  User,
} from '../lib/types'

export function CertifyPage() {
  const [file, setFile] = useState<File | null>(null)
  const [title, setTitle] = useState('')
  const [documentType, setDocumentType] = useState<DocumentType>('DIPLOME')
  const [holderEmail, setHolderEmail] = useState('')
  const [holderName, setHolderName] = useState('')
  const [students, setStudents] = useState<User[]>([])
  const [studentsLoading, setStudentsLoading] = useState(true)
  const [studentsError, setStudentsError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [createdDocument, setCreatedDocument] = useState<DocumentDetail | null>(null)

  useEffect(() => {
    let active = true
    setStudentsLoading(true)
    api
      .get<Paginated<User>>('/users/?role=STUDENT&is_active=true&page_size=100')
      .then((data) => {
        if (active) {
          setStudents(data.results)
          setStudentsError(null)
        }
      })
      .catch(() => {
        if (active) setStudentsError('Unable to load students. Enter the name manually.')
      })
      .finally(() => {
        if (active) setStudentsLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const selectedStudent = students.find((student) => student.email === holderEmail)

  const reset = () => {
    setFile(null)
    setTitle('')
    setDocumentType('DIPLOME')
    setHolderEmail('')
    setHolderName('')
    setPending(false)
    setError(null)
    setSuccess(null)
    setCreatedDocument(null)
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)
    setSuccess(null)

    if (!file) {
      setError('Select a PDF file to certify.')
      return
    }
    if (title.trim().length < 3) {
      setError('Le titre doit contenir au moins 3 caractères.')
      return
    }

    const formData = new FormData()
    formData.append('file', file)
    formData.append('title', title.trim())
    formData.append('document_type', documentType)
    if (holderEmail) formData.append('holder_email', holderEmail)
    if (!holderEmail && holderName.trim()) formData.append('holder_name', holderName.trim())

    setSubmitting(true)
    try {
      const response = await api.upload<CertifyResponse>('/documents/', formData)
      setSuccess(response.detail)
      if (response.document) {
        setCreatedDocument(response.document)
        setPending(response.document.status === 'PENDING')
      }
      if (response.error) {
        setPending(true)
      }
      setFile(null)
      setTitle('')
      setHolderEmail('')
      setHolderName('')
    } catch (err) {
      if (
        err instanceof ApiError &&
        err.payload &&
        typeof err.payload === 'object' &&
        'document' in err.payload
      ) {
        const payload = err.payload as { document: DocumentDetail }
        if (payload.document) setCreatedDocument(payload.document)
      }
      setError(errorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Émission"
        title="Certify a document"
        description="Déposez le PDF original. Le serveur calcule son empreinte SHA-256, puis l’émetteur autorisé inscrit la preuve dans le registre local."
        actions={
          <Link to="/documents" className="btn btn-secondary">
            View les documents
          </Link>
        }
      />

      <ErrorAlert message={error} onClose={() => setError(null)} />

      {success ? (
        <SuccessAlert message={success}>
          {createdDocument ? (
            <div className="mt-3 rounded-lg border border-emerald-200/70 bg-white/60 p-3 text-emerald-900 dark:border-emerald-500/20 dark:bg-emerald-950/20 dark:text-emerald-100">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={createdDocument.status} label={createdDocument.status_label} />
                {pending ? (
                  <span className="text-xs">On-chain confirmation pending.</span>
                ) : null}
              </div>
              <p className="mt-2 text-sm font-semibold">{createdDocument.title}</p>
              <p className="font-mono text-xs">{createdDocument.reference}</p>
              <HashText value={createdDocument.sha256_hash} label="l’empreinte SHA-256" />
              <div className="mt-3 flex flex-wrap gap-2">
                <Link to={`/documents/${createdDocument.id}`} className="btn btn-primary btn-sm">
                  View le document
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                <button type="button" className="btn btn-secondary btn-sm" onClick={reset}>
                  Certify another document
                </button>
              </div>
            </div>
          ) : null}
        </SuccessAlert>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <form onSubmit={(event) => void handleSubmit(event)} className="card space-y-5 p-5 sm:p-6 lg:col-span-2">
          <div>
            <label className="label">File PDF</label>
            <FileDropzone file={file} onFileChange={setFile} disabled={submitting} maxSizeMb={5} />
            <p className="mt-2 text-xs text-[var(--muted)]">
              Le PDF n’est jamais stocké. Seule son empreinte SHA-256 est conservée.
            </p>
          </div>

          <div>
            <label htmlFor="title" className="label">
              Titre du document
            </label>
            <input
              id="title"
              className="input"
              placeholder="Ex. : Diplôme de master en informatique"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={255}
              required
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="document-type" className="label">
                Document type
              </label>
              <select
                id="document-type"
                className="select"
                value={documentType}
                onChange={(event) => setDocumentType(event.target.value as DocumentType)}
              >
                {DOCUMENT_TYPES.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="holder" className="label">
                Linked student (optional)
              </label>
              <select
                id="holder"
                className="select"
                value={holderEmail}
                onChange={(event) => {
                  const email = event.target.value
                  setHolderEmail(email)
                  const student = students.find((item) => item.email === email)
                  setHolderName(student ? student.full_name : '')
                }}
                disabled={studentsLoading}
              >
                <option value="">No student account</option>
                {students.map((student) => (
                  <option key={student.id} value={student.email}>
                    {student.full_name} — {student.email}
                  </option>
                ))}
              </select>
              {studentsLoading ? (
                <p className="mt-1 flex items-center gap-1.5 text-xs text-[var(--muted)]">
                  <Spinner size={12} />
                  Chargement des étudiants…
                </p>
              ) : null}
              {studentsError ? (
                <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">{studentsError}</p>
              ) : null}
            </div>
          </div>

          {selectedStudent ? (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-200">
              <UserCheck className="h-3.5 w-3.5" />
              Le document sera rattaché au compte de {selectedStudent.full_name}.
            </div>
          ) : (
            <div>
              <label htmlFor="holder-name" className="label">
                Holder name (sans compte)
              </label>
              <input
                id="holder-name"
                className="input"
                placeholder="Ex. : Amina Diallo"
                value={holderName}
                onChange={(event) => setHolderName(event.target.value)}
                maxLength={160}
              />
              <p className="mt-1 text-xs text-[var(--muted)]">
                S’il s’agit d’un étudiant de votre organisation, sélectionnez son compte pour
                qu’il puisse consulter le document.
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 border-t pt-4">
            <button type="submit" className="btn btn-primary" disabled={submitting || !file}>
              {submitting ? <Spinner size={16} /> : <BadgeCheck className="h-4 w-4" />}
              {submitting ? 'Certification en cours…' : 'Certify this document'}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={reset}
              disabled={submitting}
            >
              Réinitialiser
            </button>
          </div>
        </form>

        <div className="space-y-6">
          <div className="card p-5">
            <div className="flex items-center gap-2">
              <Info className="h-5 w-5 text-primary" />
              <h2 className="text-base font-bold text-[var(--text)]">Ce qui est enregistré</h2>
            </div>
            <ul className="mt-4 space-y-3 text-sm">
              <li className="flex items-start gap-2">
                <Hash className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <span className="text-[var(--muted)]">
                  L’empreinte SHA-256 du fichier, l’adresse de l’émetteur et l’horodatage on-chain.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <Fingerprint className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <span className="text-[var(--muted)]">
                  The certificate status: active or revoked.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <span className="text-[var(--muted)]">
                  Jamais le PDF, ni le nom, ni l’e-mail, ni les métadonnées du document.
                </span>
              </li>
            </ul>
          </div>

          <div className="card p-5">
            <div className="flex items-center gap-2">
              <FileText className="h-5 w-5 text-primary" />
              <h2 className="text-base font-bold text-[var(--text)]">Before certifying</h2>
            </div>
            <ul className="mt-4 space-y-2.5 text-sm leading-relaxed text-[var(--muted)]">
              <li>Vérifiez que le PDF est bien la version finale et définitive.</li>
              <li>Une modification ultérieure du fichier produira une autre empreinte.</li>
              <li>La révocation est possible, mais ne supprime pas l’empreinte du registre.</li>
              <li>La clé de signature de l’organisation doit être autorisée on-chain.</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  )
}