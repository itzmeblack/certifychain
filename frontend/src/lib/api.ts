const FIELD_LABELS: Record<string, string> = {
  detail: 'Error',
  file: 'File',
  title: 'Titre',
  document_type: 'Document type',
  holder_email: 'Holder email',
  holder_name: 'Holder name',
  email: 'Email',
  full_name: 'Full name',
  password: 'Password',
  new_password: 'New password',
  current_password: 'Password actuel',
  organization_id: 'Organization',
  name: 'Name',
  code: 'Code',
  signing_address: 'Signing address',
  reason: 'Reason',
  non_field_errors: 'Error',
}

function messageFromValue(value: unknown): string | null {
  if (typeof value === 'string') return value
  if (Array.isArray(value)) {
    const parts = value.map(messageFromValue).filter(Boolean) as string[]
    return parts.length ? parts.join(' ') : null
  }
  if (value && typeof value === 'object') {
    const nested = Object.values(value as Record<string, unknown>)
      .map(messageFromValue)
      .filter(Boolean) as string[]
    return nested.length ? nested.join(' ') : null
  }
  return null
}

export function extractErrorMessage(payload: unknown): string {
  if (!payload) return 'An error occurred.'
  if (typeof payload === 'string') return payload
  if (typeof payload !== 'object') return String(payload)

  const record = payload as Record<string, unknown>
  if (typeof record.detail === 'string') return record.detail
  const parts: string[] = []
  for (const [key, value] of Object.entries(record)) {
    if (key === 'detail') continue
    const message = messageFromValue(value)
    if (!message) continue
    const label = FIELD_LABELS[key]
    parts.push(label ? `${label}: ${message}` : message)
  }
  return parts.length ? parts.join(' · ') : 'An error occurred.'
}

export class ApiError extends Error {
  status: number
  payload: unknown

  constructor(status: number, payload: unknown) {
    super(extractErrorMessage(payload))
    this.name = 'ApiError'
    this.status = status
    this.payload = payload
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message
  if (error instanceof Error) return error.message
  return 'An unexpected error occurred.'
}

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '/api').replace(/\/$/, '')

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null
  const prefix = `${name}=`
  const match = document.cookie.split('; ').find((row) => row.startsWith(prefix))
  if (!match) return null
  return decodeURIComponent(match.slice(prefix.length))
}

let csrfToken: string | null = null

export function setCsrfToken(token: string | null) {
  csrfToken = token
}

export async function ensureCsrfToken(): Promise<string> {
  if (csrfToken) return csrfToken
  const response = await fetch(`${API_BASE}/auth/csrf/`, {
    credentials: 'include',
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) throw new ApiError(response.status, await response.text())
  const data = (await response.json()) as { csrfToken: string }
  csrfToken = data.csrfToken
  return data.csrfToken
}

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase()
  const headers = new Headers(options.headers)
  headers.set('Accept', 'application/json')

  const isFormData = options.body instanceof FormData
  if (options.body && !isFormData && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    const token = csrfToken ?? readCookie('csrftoken') ?? (await ensureCsrfToken())
    if (token) headers.set('X-CSRFToken', token)
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    method,
    headers,
    credentials: 'include',
  })

  if (response.status === 204) {
    return undefined as T
  }

  const contentType = response.headers.get('content-type') ?? ''
  const payload: unknown = contentType.includes('application/json')
    ? await response.json()
    : await response.text()

  if (!response.ok) {
    throw new ApiError(response.status, payload)
  }
  return payload as T
}

export const api = {
  get: <T>(path: string) => apiFetch<T>(path),
  post: <T>(path: string, body?: unknown) =>
    apiFetch<T>(path, {
      method: 'POST',
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  patch: <T>(path: string, body: unknown) =>
    apiFetch<T>(path, { method: 'PATCH', body: JSON.stringify(body) }),
  delete: <T>(path: string) => apiFetch<T>(path, { method: 'DELETE' }),
  upload: <T>(path: string, formData: FormData) =>
    apiFetch<T>(path, { method: 'POST', body: formData }),
}