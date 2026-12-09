export type Role = 'ADMIN' | 'ISSUER' | 'STUDENT'

export type DocumentStatus = 'PENDING' | 'ACTIVE' | 'REVOKED' | 'FAILED'

export type DocumentType =
  | 'DIPLOME'
  | 'ATTESTATION_SCOLARITE'
  | 'RELEVE_NOTES'
  | 'ATTESTATION_STAGE'
  | 'AUTRE'

export type TransactionAction = 'CERTIFY' | 'REVOKE'

export type TransactionStatus = 'PENDING' | 'CONFIRMED' | 'FAILED'

export interface OrganizationBrief {
  id: number
  name: string
  code: string
  signing_address: string
  is_active: boolean
}

export interface Organization extends OrganizationBrief {
  user_count: number
  document_count: number
  created_at: string
  updated_at: string
}

export interface User {
  id: number
  email: string
  full_name: string
  role: Role
  role_label: string
  organization: OrganizationBrief | null
  is_active: boolean
  is_staff: boolean
  date_joined: string
}

export interface UserBrief {
  id: number
  email: string
  full_name: string
  role: Role
  role_label: string
}

export interface Transaction {
  id: number
  document: number
  document_reference: string
  action: TransactionAction
  action_label: string
  tx_hash: string
  network: string
  chain_id: number
  status: TransactionStatus
  status_label: string
  block_number: number | null
  from_address: string
  error_message: string
  created_at: string
  confirmed_at: string | null
  explorer_url: string | null
}

export interface DocumentListItem {
  id: number
  reference: string
  title: string
  document_type: DocumentType
  document_type_label: string
  status: DocumentStatus
  status_label: string
  organization: OrganizationBrief
  issuer: UserBrief
  holder_name: string
  issued_at: string | null
  revoked_at: string | null
  created_at: string
  verification_url: string
}

export interface DocumentDetail extends DocumentListItem {
  sha256_hash: string
  holder: number | null
  created_by: number
  updated_at: string
  latest_transaction: Transaction | null
  has_pending_revocation: boolean
  transactions: Transaction[]
}

export interface Paginated<T> {
  count: number
  next: string | null
  previous: string | null
  results: T[]
}

export interface SessionResponse {
  authenticated: boolean
  user: User | null
  csrfToken: string
}

export interface LoginResponse {
  detail: string
  user: User
  csrfToken: string
}

export interface DashboardStats {
  role: Role
  documents: {
    total: number
    active: number
    revoked: number
    pending: number
    failed: number
  }
  recent_documents: DocumentListItem[]
  organizations: number
  active_organizations: number
  users: number
  transactions: {
    total: number
    confirmed: number
    pending: number
    failed: number
  }
  students: number
}

export interface CertifyResponse {
  detail: string
  document: DocumentDetail
  transaction: Transaction
  error: string
  onchain_issuer: string
}

export interface RevokeResponse {
  detail: string
  document: DocumentDetail
  transaction: Transaction
  error: string
}

export interface VerifyDocumentInfo {
  reference: string | null
  document_type: DocumentType | null
  document_type_label: string | null
  organization_name: string | null
  issued_at: string | null
  revoked_at: string | null
}

export interface VerifyResponse {
  status: string
  status_label: string
  chain_verified: boolean
  detail: string
  document: VerifyDocumentInfo
  issuer_address: string
  integrity: string
  note: string
}

export interface PublicCertificate {
  reference: string
  status: string
  status_label: string
  document_type: DocumentType
  document_type_label: string
  organization_name: string
  issued_at: string | null
  revoked_at: string | null
  chain_verified: boolean
  issuer_address: string | null
  note: string
}

export interface AuditLog {
  id: number
  user: UserBrief | null
  organization: OrganizationBrief | null
  action: string
  target_type: string
  target_id: string
  metadata: Record<string, unknown>
  ip_address: string | null
  created_at: string
}

export interface HealthResponse {
  status: 'ok' | 'degraded'
  database: boolean
  database_ok?: boolean
  database_error?: string | null
  blockchain: {
    connected: boolean
    network: string
    chain_id: number
    block_number: number
    contract_address: string
    contract_configured: boolean
    contract_deployed?: boolean
    contract_available?: boolean
    error: string | null
  }
  warnings?: string[]
  timestamp: string
}

export interface BlockkchainActionResult {
  detail: string
  tx_hash: string
  block_number: number
  from_address: string
}