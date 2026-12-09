import type { DocumentStatus, DocumentType, Role } from './types'

const dateTimeFormatter = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

const dateFormatter = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
})

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '-'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '-'
  return dateTimeFormatter.format(date)
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return '-'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '-'
  return dateFormatter.format(date)
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function truncateMiddle(value: string, start = 10, end = 8): string {
  if (!value || value.length <= start + end + 3) return value
  return `${value.slice(0, start)}...${value.slice(-end)}`
}

export function shortHash(value: string): string {
  if (!value) return '-'
  return `${value.slice(0, 10)}...${value.slice(-8)}`
}

export const DOCUMENT_TYPES: { value: DocumentType; label: string }[] = [
  { value: 'DIPLOME', label: 'Diploma' },
  { value: 'ATTESTATION_SCOLARITE', label: 'Enrollment certificate' },
  { value: 'RELEVE_NOTES', label: 'Transcript' },
  { value: 'ATTESTATION_STAGE', label: 'Internship certificate' },
  { value: 'AUTRE', label: 'Other academic document' },
]

export const DOCUMENT_STATUSES: { value: DocumentStatus; label: string }[] = [
  { value: 'ACTIVE', label: 'Active certified' },
  { value: 'PENDING', label: 'Pending' },
  { value: 'REVOKED', label: 'Revoked' },
  { value: 'FAILED', label: 'Failed' },
]

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: 'Administrator',
  ISSUER: 'Issuer',
  STUDENT: 'Student',
}

export function roleHome(role: Role): string {
  return role === 'STUDENT' ? '/student' : '/dashboard'
}

export function statusClasses(status: string): string {
  switch (status) {
    case 'ACTIVE':
    case 'CERTIFIE_ACTIF':
    case 'CONFIRMED':
      return 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/20'
    case 'PENDING':
    case 'EN_ATTENTE':
      return 'bg-amber-50 text-amber-700 ring-1 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/20'
    case 'REVOKED':
    case 'REVOQUE':
    case 'FAILED':
    case 'ECHEC':
      return 'bg-red-50 text-red-700 ring-1 ring-red-200 dark:bg-red-500/10 dark:text-red-300 dark:ring-red-500/20'
    case 'NON_RECONNU':
    case 'INDISPONIBLE':
      return 'bg-slate-100 text-slate-600 ring-1 ring-slate-200 dark:bg-slate-500/10 dark:text-slate-300 dark:ring-slate-500/20'
    default:
      return 'bg-slate-100 text-slate-600 ring-1 ring-slate-200 dark:bg-slate-500/10 dark:text-slate-300 dark:ring-slate-500/20'
  }
}

export function statusLabel(status: string, fallback: string): string {
  const labels: Record<string, string> = {
    ACTIVE: 'Active certified',
    PENDING: 'Pending confirmation',
    REVOKED: 'Revoked',
    FAILED: 'Certification failed',
    CERTIFIE_ACTIF: 'Active certified',
    REVOQUE: 'Revoked',
    NON_RECONNU: 'Not recognized',
    EN_ATTENTE: 'Pending confirmation',
    ECHEC: 'Certification failed',
    INDISPONIBLE: 'Verification unavailable',
    CONFIRMED: 'Confirmed',
  }
  return fallback ?? labels[status] ?? status
}