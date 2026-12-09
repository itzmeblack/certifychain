# CertifyChain â€” Technical Audit

**Audit date:** 2026-12-08 (workspace date)  
**Auditor mode:** Read-only code/config inspection + safe local test execution (no installs, no deploys, no code changes)  
**Project root inspected:** `C:\Users\PC\Desktop\studies\cloud\certifychain\project`

## 1. Project Overview

**What CertifyChain is (actual implementation):** CertifyChain is a local academic prototype that lets an authorized issuer certify a PDF by computing its SHA-256 hash server-side and recording that hash on a Hardhat EVM smart contract. Verifiers can upload a PDF publicly to compare its hash against the on-chain record; authenticated users can view role-scoped document/transaction/audit data.

**Problem it solves:** Makes tampering with an issued PDF detectable by comparing the exact file fingerprint (SHA-256) to an immutable on-chain record; exposes revocation status.

**Intended users (implemented roles):** `ADMIN` (platform/org/user/issuer authorization), `ISSUER` (certify/retry/revoke own org documents), `STUDENT` (view own documents), and anonymous public verifier (`/verify`, `/certificates/<reference>/`).

**Actual maturity level:** **Working local prototype / demo-ready with caveats**. Core flows, contract, API, React UI, and tests exist. Not production-ready (local Hardhat, server-held private keys, no Docker/CI/Azure deployment assets, no real PDF storage but also no cloud deployment hardening).

**Main implemented features:**
- Session auth + CSRF for SPA (`/api/auth/*`, Django session auth).
- Role-based API/UI (admin/issuer/student) and public verification endpoints.
- PDF validation (`.pdf`, `%PDF-` magic, max size) + SHA-256 hashing in memory; PDF not stored.
- Smart contract registry: authorize/remove issuer, certify hash, revoke by issuer, admin revoke, verify record.
- Django orchestration: create pending document/tx, send tx, wait for receipt, reconcile status; retry failed cert; reconcile pending command.
- Public verification by file hash and reference lookup (limited public data).
- Audit log + transaction explorer + dashboard + org/user admin screens.
- Demo seed command, sample PDFs, integration smoke script.

**Main missing / incomplete features:**
- No Dockerfiles / docker-compose / Azure deployment manifests / IaC / CI workflow definitions (`.github/workflows` empty).
- No real production blockchain network config beyond env placeholders; no explorer URL configured.
- No MFA, no rate-limit tuning beyond DRF defaults, no key vault/HSM, no secret rotation.
- No PDF persistence/retrieval (by design) and no signature/QR issuance artifact.
- No email notifications, no password reset flow, no account self-registration.
- Frontend has no automated tests (lint/build only).
- Language/i18n cleanup incomplete (mojibake/French remnants in backend strings/tests/seed and some frontend copy).

## 2. Technology Stack

| Component | Actual technology | Version / evidence | Status |
|---|---|---|---|
| Frontend | React + TypeScript + Vite (`rolldown-vite`) | `frontend/package.json`: react 19.3.1, react-dom 19.3.1, react-router-dom 7.18.7, vite 8.4.0, typescript ~7.0.2 | Implemented (local) |
| Styling/UI | Tailwind CSS v4, lucide-react | tailwindcss 4.3.5, @tailwindcss/vite 4.3.5, lucide-react 1.84.0 | Implemented |
| Frontend lint | Oxlint | oxlint 1.94.0, `npm run lint` passes | Implemented |
| Backend | Django + Django REST Framework | Django 6.1.3, djangorestframework 3.18.3 (`backend/requirements.txt`) | Implemented |
| Auth | Django session auth + CSRF | `SessionAuthentication`, `/api/auth/*`, CSRF cookie/token flow | Implemented |
| API filtering/throttle | django-filter, DRF throttles | django-filter 26.2; anon 60/min, user 300/min | Implemented |
| DB (configured) | SQLite default; PostgreSQL supported by env | `settings.py` `database_config()`; psycopg[binary] 3.3.9; local `db.sqlite3` present | SQLite local active; PostgreSQL config-ready |
| Blockchain | Solidity + Hardhat + ethers toolbox | Solidity 0.8.24, hardhat 3.23.0, toolbox-mocha-ethers 4.0.0 | Implemented (local) |
| Web3 integration | web3.py + eth-account | web3 8.0.0, python-dotenv 1.1.1 | Implemented |
| Static serving | WhiteNoise | whitenoise 6.12.0 | Configured |
| WSGI/prod server pkg | Gunicorn | gunicorn 27.0.1 | Dependency present, no prod procfile/config |
| Containers/CI/Cloud | None found | no `Dockerfile`, no compose, `.github/workflows` empty | Missing |
| Tooling/scripts | Python scripts, .cmd launchers | `scripts/*`, `backend/start-server.cmd`, `frontend/start-dev.cmd`, `blockchain/start-node.cmd` | Implemented (Windows local) |

## 3. Project Structure

```text
project/
â”œâ”€â”€ .gitignore
â”œâ”€â”€ .github/workflows/                 # empty (no CI)
â”œâ”€â”€ backend/
â”‚   â”œâ”€â”€ .env / .env.example            # local secrets present locally (gitignored) / template
â”‚   â”œâ”€â”€ manage.py
â”‚   â”œâ”€â”€ requirements.txt
â”‚   â”œâ”€â”€ start-server.cmd               # local Django launcher
â”‚   â”œâ”€â”€ config/                        # Django settings/urls/wsgi/asgi
â”‚   â””â”€â”€ api/
â”‚       â”œâ”€â”€ models.py                  # Organization/User/Document/Transaction/AuditLog
â”‚       â”œâ”€â”€ views.py                   # auth, certify/retry/revoke, verify, admin viewsets
â”‚       â”œâ”€â”€ serializers.py             # validation + API shapes
â”‚       â”œâ”€â”€ permissions.py             # role permissions
â”‚       â”œâ”€â”€ urls.py                    # /api routes
â”‚       â”œâ”€â”€ services/hashing.py        # PDF validation + SHA-256
â”‚       â”œâ”€â”€ services/blockchain.py     # web3 read/write/receipt handling
â”‚       â”œâ”€â”€ contracts/registry_abi.py  # contract ABI mirror
â”‚       â”œâ”€â”€ management/commands/       # seed_demo, reconcile_transactions
â”‚       â””â”€â”€ tests.py                   # 41 API/service tests
â”œâ”€â”€ frontend/
â”‚   â”œâ”€â”€ package.json / vite.config.ts
â”‚   â”œâ”€â”€ start-dev.cmd
â”‚   â””â”€â”€ src/
â”‚       â”œâ”€â”€ App.tsx                    # routes + role guards
â”‚       â”œâ”€â”€ lib/                       # api/auth/theme/types/format
â”‚       â”œâ”€â”€ components/                # layout/table/modal/status/etc.
â”‚       â””â”€â”€ pages/                     # public + role pages
â”œâ”€â”€ blockchain/
â”‚   â”œâ”€â”€ contracts/CertifyChainRegistry.sol
â”‚   â”œâ”€â”€ scripts/deploy.js
â”‚   â”œâ”€â”€ test/CertifyChainRegistry.test.js
â”‚   â””â”€â”€ hardhat.config.js
â”œâ”€â”€ scripts/
â”‚   â”œâ”€â”€ generate_sample_pdfs.py
â”‚   â””â”€â”€ integration_smoke_test.py      # real local E2E (mutates chain/db state)
â””â”€â”€ docs/
| `.md` (root) | `CERTIFYCHAIN_TECHNICAL_AUDIT.md` | Internal technical audit document. |
    â””â”€â”€ samples/*.pdf
```

**Entry points:** backend `backend/manage.py` (`config.settings`); frontend `frontend/src/main.tsx` + `App.tsx`; blockchain Hardhat tasks/scripts (`npm run node`, `deploy:local`, `test`).

**Important config files:** `.gitignore`, `backend/.env.example`, `backend/config/settings.py`, `backend/api/urls.py`, `frontend/vite.config.ts`, `frontend/.oxlintrc.json`, `blockchain/hardhat.config.js`, `blockchain/package.json`.

## 4. System Architecture

```mermaid
flowchart LR
  U[Public verifier / Browser] -->|HTTPS local dev :5173| FE[React SPA]
  FE -->|/api proxy| BE[Django + DRF]
  BE -->|ORM| DB[(SQLite local / PostgreSQL-ready)]
  BE -->|SHA-256 in memory| HASH[hashing.py]
  BE -->|web3.py JSON-RPC| RPC[Hardhat node :8545]
  RPC --> SC[CertifyChainRegistry.sol]
  BE -->|audit/tx/document rows| DB
  SC -->|events/state| RPC
```

**Component responsibilities:**
- **Frontend:** role-based UI, file upload, verification UX, admin CRUD screens; calls `/api` with cookie session + CSRF (`frontend/src/lib/api.ts`).
- **Backend:** validation/authz, hashing, DB source of truth for metadata/workflow, blockchain tx submission/read, public verification responses, audit logging.
- **Database:** stores users/orgs/documents/transactions/audit logs; stores document hash/reference/status but not PDF.
- **Smart contract:** stores only hash-keyed certificate record (`issuer`, `issuedAt`, `revoked`, `revokedAt`) and issuer authorization mapping.
- **Blockchain node:** Hardhat local JSON-RPC (chainId 31337) for demo.

**Request/data flow (high level):** browser -> Vite `/api` proxy -> Django view/serializer/permission -> service layer (`hashing`/`blockchain`) -> DB and/or RPC -> JSON response -> UI.

## 5. Frontend Audit

**Routes (`frontend/src/App.tsx`):** `/` Landing, `/login`, `/verify` public; protected: `/documents`, `/documents/:id`, `/explorer`, `/settings` (all roles), `/dashboard` `/audit` `/users` (ADMIN/ISSUER), `/student` (STUDENT), `/certify` (ISSUER), `/organizations` (ADMIN).

**Main pages/components:** `LandingPage`, `LoginPage`, `VerifyPage` (file verify + reference lookup), `DashboardPage`, `DocumentsPage`, `DocumentDetailPage` (retry/revoke), `CertifyPage`, `OrganizationsPage`, `UsersPage`, `AuditPage` (present), `ExplorerPage` (present), `SettingsPage` (present), `NotFoundPage`; shared `Layout/PublicHeader/ProtectedRoute/StatusBadge/ErrorAlert/FileDropzone/Pagination`.

**API communication:** `apiFetch` uses `credentials: 'include'`, JSON by default, multipart for uploads, adds `X-CSRFToken` for non-safe methods (cookie or `/api/auth/csrf/`), normalizes DRF errors (`frontend/src/lib/api.ts`).

**Auth handling:** `AuthProvider` loads `/auth/session/`, stores user in memory, login posts `/auth/login/` and refreshes CSRF token; logout clears state; `ProtectedRoute` enforces login/role.

**Verification UI:** `VerifyPage` uploads PDF to `/api/verify/` and displays on-chain-backed result; also supports reference lookup `/api/certificates/<ref>/` and clearly notes reference lookup does not prove file integrity.

**Document/certification UI:** `CertifyPage` uploads PDF + metadata, optionally links student by email; `DocumentDetailPage` shows hash/txs/status and allows retry (issuer owner, failed) or revoke (issuer owner/admin).

**Admin UI:** organization CRUD + on-chain authorize/remove issuer actions; user CRUD/deactivate + issuer authorization shortcuts.

**Strengths:** clear role separation, proxy avoids CORS complexity in dev, CSRF handling, error normalization, no client-side private keys, public verify flow is simple.

**Weaknesses/risks:** no frontend automated tests; some UI copy still garbled/French remnants (encoding damage visible in several pages/components); API base is hardcoded to `/api` proxy (needs env/config for deployed split origins); no global refresh/token-expiry UX beyond errors.

## 6. Backend Audit

**Framework/config:** Django 6.1.3 + DRF (`backend/config/settings.py`). SessionAuthentication only; IsAuthenticated default. CORS/CSRF configured for localhost:5173; `CSRF_COOKIE_HTTPONLY=False` (needed for SPA header), session cookie HttpOnly. SQLite default, PostgreSQL via `DATABASE_URL` or `DB_*`.

**Main apps/modules:** single app `api` with models/serializers/views/permissions/services/management commands.

**API endpoints (actual, `backend/api/urls.py`):**

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| GET | `/api/auth/csrf/` | public | issue CSRF cookie/token |
| GET | `/api/auth/session/` | public | current session/user |
| POST | `/api/auth/login/` | public | login (email/password) |
| POST | `/api/auth/logout/` | authenticated | logout |
| GET/PATCH | `/api/auth/profile/` | authenticated | profile read/update |
| POST | `/api/auth/change-password/` | authenticated | password change |
| GET | `/api/health/` | public | DB + blockchain health |
| GET | `/api/dashboard/stats/` | authenticated | role-scoped stats |
| POST | `/api/verify/` | public (anon throttled) | verify uploaded PDF hash on-chain |
| GET | `/api/certificates/<reference>/` | public | reference lookup (limited data) |
| GET/POST | `/api/documents/` | auth (create issuer only) | list/create documents |
| GET | `/api/documents/{id}/` | auth (scoped) | detail |
| POST | `/api/documents/{id}/retry/` | issuer owner | retry failed certification |
| POST | `/api/documents/{id}/revoke/` | issuer owner/admin | revoke active document |
| CRUD | `/api/organizations/` + `authorize-issuer/remove-issuer` | admin | org management + chain auth |
| CRUD-ish | `/api/users/` + `authorize-issuer/remove-issuer` | admin/issuer(list) | user management |
| GET | `/api/transactions/` | auth scoped | tx list/read |
| GET | `/api/audit-logs/` | admin/issuer | audit log read |

**Serializers/validation:** PDF checked by extension, `%PDF-` magic, max size (`MAX_PDF_SIZE`, default 5MB), empty-file check; SHA-256 computed from bytes. Ethereum address regex validation for org signing address. Password validation via Django validators (min length 10 configured). Role/org constraints enforced.

**Permissions/roles:** `IsAdminRole`, `IsIssuerRole`, `IsStudentRole`, `IsAdminOrIssuer`, `IsAdminOrIssuerReadOnly`. Querysets are role-scoped (`_visible_documents`): admin all, issuer own org, student own holder docs. Object actions additionally enforce ownership/org.

**Business logic:** certification checks issuer role/org/signing key match/on-chain issuer authorization/existing records; creates or reuses FAILED/PENDING document; submits `certify_hash`; stores Transaction; waits for receipt; marks ACTIVE+CONFIRMED or PENDING/FAILED. Revoke supports issuer (own active doc) and admin (`adminRevokeDocument`). Public verify returns on-chain status + limited metadata; reference lookup returns limited metadata and notes it is not integrity proof.

**Error handling/logging:** custom blockchain exceptions (`NotConfigured/Unavailable/TransactionError/Pending`); DRF validation/permission errors; audit actions logged for key events (login/certify/revoke/admin/public verify etc.). Console logging configured.

## 7. Database Audit

**DB used:** SQLite by default (`backend/db.sqlite3` present). PostgreSQL supported when `DB_ENGINE=postgresql` or `DATABASE_URL` set.

**Models (`backend/api/models.py`):**

| Model | Key fields | Purpose |
|---|---|---|
| Organization | `name` unique, `code` unique, `signing_address`, `is_active`, timestamps | Issuing institution; links signing wallet address |
| User (custom `AbstractBaseUser`) | `email` unique (USERNAME), `full_name`, `role` (ADMIN/ISSUER/STUDENT), `organization` FK nullable, `is_active/is_staff` | Auth + role model |
| Document | `reference` unique, `sha256_hash` unique, `title`, `document_type`, `issuer` FK PROTECT, `organization` FK PROTECT, `holder` FK nullable, `holder_name`, `status` (PENDING/ACTIVE/REVOKED/FAILED), `issued_at/revoked_at`, `created_by`, timestamps | Certified document metadata/fingerprint |
| Transaction | `document` FK CASCADE, `action` (CERTIFY/REVOKE), `tx_hash` unique, `network/chain_id`, `status` (PENDING/CONFIRMED/FAILED), `block_number`, `from_address`, `error_message`, timestamps | Blockchain tx tracking |
| AuditLog | `user` FK nullable, `organization` FK nullable, `action`, `target_type/id`, `metadata` JSON, `ip_address`, `created_at` | Security/business audit trail |

**Relationships:**
- Organization 1â€”N Users/Documents/AuditLogs.
- User (issuer) 1â€”N issued Documents; User (holder) 1â€”N held Documents.
- Document 1â€”N Transactions.
- User 1â€”N AuditLogs.

**Migrations:** `0001_initial.py` present (plus `__init__`).

**Sensitive data handling:** password hashed by Django auth; no PDF stored; only SHA-256 hash stored. Private keys are env vars (server-side). Public endpoints avoid holder name/email/title exposure.

**ERD:**
```mermaid
erDiagram
  ORGANIZATION ||--o{ USER : has
  ORGANIZATION ||--o{ DOCUMENT : owns
  ORGANIZATION ||--o{ AUDIT_LOG : scopes
  USER ||--o{ DOCUMENT : issues
  USER ||--o{ DOCUMENT : holds
  USER ||--o{ AUDIT_LOG : performs
  DOCUMENT ||--o{ TRANSACTION : has

  ORGANIZATION {
    int id PK
    string name UK
    string code UK
    string signing_address
    bool is_active
  }
  USER {
    int id PK
    string email UK
    string full_name
    string role
    int organization_id FK
    bool is_active
  }
  DOCUMENT {
    int id PK
    string reference UK
    string sha256_hash UK
    string title
    string document_type
    string status
    int issuer_id FK
    int organization_id FK
    int holder_id FK
    datetime issued_at
    datetime revoked_at
  }
  TRANSACTION {
    int id PK
    int document_id FK
    string action
    string tx_hash UK
    string status
    int block_number
    string from_address
  }
  AUDIT_LOG {
    int id PK
    int user_id FK
    int organization_id FK
    string action
    string target_type
    string target_id
    json metadata
    string ip_address
  }
```

## 8. Blockchain Audit

**Status:** **Real local blockchain integration implemented** (Hardhat + Solidity contract + web3.py). Not a mock. Deployment/execution evidence exists in code/scripts/logs; not verified against a live node in this audit run.

**Network:** Hardhat local (`localhost`, chainId 31337). `hardhat.config.js` supports RPC_URL/CHAIN_ID envs.

**Smart contract:** `blockchain/contracts/CertifyChainRegistry.sol` (`CertifyChainRegistry`).

**Functions/events:**
- Owner/issuer management: `owner`, `authorizedIssuers`, `authorizeIssuer`, `removeIssuer`, `isIssuerAuthorized`.
- Core: `certifyDocument(bytes32)`, `revokeDocument(bytes32)`, `adminRevokeDocument(bytes32)`, `verifyDocument(bytes32)`.
- Events: `IssuerAuthorized`, `IssuerRemoved`, `DocumentCertified`, `DocumentRevoked`.
- Custom errors: `NotOwner`, `NotAuthorizedIssuer`, `NotDocumentIssuer`, `DocumentAlreadyExists`, `DocumentNotFound`, `AlreadyRevoked`, `InvalidHash`, `InvalidAddress`.

**What is stored on-chain:** only `documentHash` (bytes32), issuer address, `issuedAt`, revoked flag, `revokedAt`. No PDF, no personal data, no metadata.

**How hashing is used:** backend validates PDF and computes SHA-256 hex (`hashing.py`), stores hex in DB, converts to `bytes.fromhex()` for contract calls and verifies by same hash.

**How backend interacts:** `backend/api/services/blockchain.py` builds Web3 HTTP provider, checks connection, reads `verifyDocument`/issuer auth, signs txs with server-side private keys (`ISSUER_PRIVATE_KEY` for certify/revoke, `ADMIN_PRIVATE_KEY` for admin revoke/issuer mgmt), waits for receipt, maps errors.

**Deployment/setup:** `blockchain/scripts/deploy.js` deploys and authorizes Hardhat account #1 as issuer; prints `.env` values. Local start script `blockchain/start-node.cmd`.

**ABI/backend sync:** manual ABI mirror in `backend/api/contracts/registry_abi.py` (matches contract functions/events/errors).

**Contract source (full):**
```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title CertifyChainRegistry
/// @notice Minimal on-chain registry for academic document fingerprints.
/// @dev Only hashes and issuer addresses are stored. No personal data or files.
contract CertifyChainRegistry {
    struct Certificate {
        bytes32 documentHash;
        address issuer;
        uint64 issuedAt;
        bool revoked;
        uint64 revokedAt;
    }

    address public immutable owner;

    mapping(bytes32 => Certificate) private _certificates;
    mapping(bytes32 => bool) private _registered;
    mapping(address => bool) public authorizedIssuers;

    event IssuerAuthorized(address indexed issuer, address indexed admin);
    event IssuerRemoved(address indexed issuer, address indexed admin);
    event DocumentCertified(bytes32 indexed documentHash, address indexed issuer, uint64 issuedAt);
    event DocumentRevoked(bytes32 indexed documentHash, address indexed actor, uint64 revokedAt);

    error NotOwner();
    error NotAuthorizedIssuer();
    error NotDocumentIssuer();
    error DocumentAlreadyExists();
    error DocumentNotFound();
    error AlreadyRevoked();
    error InvalidHash();
    error InvalidAddress();

    constructor() {
        owner = msg.sender;
    }

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier onlyAuthorizedIssuer() {
        if (!authorizedIssuers[msg.sender]) revert NotAuthorizedIssuer();
        _;
    }

    /// @notice Authorizes an issuer address. Only the contract owner can call this.
    function authorizeIssuer(address issuer) external onlyOwner {
        if (issuer == address(0)) revert InvalidAddress();
        authorizedIssuers[issuer] = true;
        emit IssuerAuthorized(issuer, msg.sender);
    }

    /// @notice Removes an issuer. Existing certificates remain valid until revoked.
    function removeIssuer(address issuer) external onlyOwner {
        authorizedIssuers[issuer] = false;
        emit IssuerRemoved(issuer, msg.sender);
    }

    /// @notice Registers a document hash. Only authorized issuers can certify.
    function certifyDocument(bytes32 documentHash) external onlyAuthorizedIssuer {
        if (documentHash == bytes32(0)) revert InvalidHash();
        if (_registered[documentHash]) revert DocumentAlreadyExists();

        _registered[documentHash] = true;
        _certificates[documentHash] = Certificate({
            documentHash: documentHash,
            issuer: msg.sender,
            issuedAt: uint64(block.timestamp),
            revoked: false,
            revokedAt: 0
        });

        emit DocumentCertified(documentHash, msg.sender, uint64(block.timestamp));
    }

    /// @notice Revokes a certificate previously issued by the caller.
    function revokeDocument(bytes32 documentHash) external onlyAuthorizedIssuer {
        Certificate storage cert = _certificates[documentHash];
        if (!_registered[documentHash]) revert DocumentNotFound();
        if (cert.issuer != msg.sender) revert NotDocumentIssuer();
        if (cert.revoked) revert AlreadyRevoked();

        cert.revoked = true;
        cert.revokedAt = uint64(block.timestamp);
        emit DocumentRevoked(documentHash, msg.sender, uint64(block.timestamp));
    }

    /// @notice Administrative revocation for compromised or removed issuers.
    function adminRevokeDocument(bytes32 documentHash) external onlyOwner {
        Certificate storage cert = _certificates[documentHash];
        if (!_registered[documentHash]) revert DocumentNotFound();
        if (cert.revoked) revert AlreadyRevoked();

        cert.revoked = true;
        cert.revokedAt = uint64(block.timestamp);
        emit DocumentRevoked(documentHash, msg.sender, uint64(block.timestamp));
    }

    /// @notice Returns the public certificate record for a document hash.
    function verifyDocument(bytes32 documentHash)
        external
        view
        returns (
            bool exists,
            address issuer,
            uint64 issuedAt,
            bool revoked,
            uint64 revokedAt
        )
    {
        Certificate storage cert = _certificates[documentHash];
        if (!_registered[documentHash]) {
            return (false, address(0), 0, false, 0);
        }
        return (true, cert.issuer, cert.issuedAt, cert.revoked, cert.revokedAt);
    }

    function isIssuerAuthorized(address issuer) external view returns (bool) {
        return authorizedIssuers[issuer];
    }
}
```

**Beginner explanation:** The contract is a public notebook keyed by document fingerprint. The owner can approve or remove issuer wallets. An approved issuer can register a fingerprint once (`certifyDocument`) and later revoke their own record. The owner can revoke in emergencies. Anyone can call `verifyDocument` to see whether that fingerprint exists, who registered it, when, and whether it was revoked. The PDF and names stay off-chain.

## 9. Main Workflows

### A) Certification
```mermaid
sequenceDiagram
  actor Issuer
  participant FE as Frontend
  participant BE as Django API
  participant DB as DB
  participant BC as Hardhat/Contract
  Issuer->>FE: Upload PDF + metadata
  FE->>BE: POST /api/documents/ (multipart, CSRF)
  BE->>BE: Validate PDF + SHA-256
  BE->>BC: check issuer authorized + get record
  BE->>DB: create Document(PENDING) + AuditLog
  BE->>BC: certifyDocument(hash)
  BC-->>BE: tx hash/receipt
  BE->>DB: save Transaction + set Document ACTIVE/FAILED/PENDING
  BE-->>FE: document + transaction status
```

### B) Public verification
```mermaid
sequenceDiagram
  actor Verifier
  participant FE as Frontend
  participant BE as Django API
  participant BC as Contract
  Verifier->>FE: Upload PDF
  FE->>BE: POST /api/verify/
  BE->>BE: Validate PDF + SHA-256
  BE->>BC: verifyDocument(hash)
  BC-->>BE: exists/issuer/issuedAt/revoked/revokedAt
  BE->>DB: optional reconcile + audit
  BE-->>FE: CERTIFIE_ACTIF/REVOQUE/NON_RECONNU/etc.
```

### C) Revocation
```mermaid
sequenceDiagram
  actor User as Issuer/Admin
  participant FE
  participant BE
  participant BC
  participant DB
  User->>FE: Revoke document
  FE->>BE: POST /api/documents/{id}/revoke/
  BE->>BC: read record + revoke/adminRevoke
  BC-->>BE: tx/receipt
  BE->>DB: Transaction + Document REVOKED + AuditLog
  BE-->>FE: updated document
```

### D) Auth / admin / failure handling
- **Auth:** CSRF bootstrap -> login -> session cookie -> role-guarded routes/API.
- **Admin/org:** admin creates org/user; can authorize/remove issuer on-chain (owner key). Issuer address must match server signing key for issuer actions.
- **Failures:** blockchain unavailable/not configured -> 503 or failed/pending states as coded; pending receipts return 202 and can be reconciled via `reconcile_transactions` command.

## 10. Cloud / Azure Preparation

**Current state:** **Local-only implementation; Azure not implemented.**

**Evidence:** no `Dockerfile`, no `docker-compose.yml`, no Bicep/Terraform, no Azure scripts, no GitHub Actions workflows (`.github/workflows` empty). Settings support env vars, PostgreSQL, WhiteNoise, Gunicorn dependency, secure-cookie/SSL flags.

**What would need to change for Azure (planned, not present):**
- Frontend hosting: Azure Static Web Apps or Storage static website + CDN; configure API base URL.
- Backend: Azure App Service/Container Apps with Gunicorn, `DJANGO_DEBUG=False`, secret management (Key Vault), proper `ALLOWED_HOSTS`/CSRF/CORS/HTTPS.
- DB: Azure Database for PostgreSQL; run migrations; backups.
- Blockchain: for real deployment replace Hardhat with managed Ethereum network/provider or permissioned chain; secure signer keys (Key Vault/HSM), tx monitoring.
- CI/CD: build/lint/test, image build/push, deploy workflows; environment-specific secrets.
- Observability: central logs/metrics/alerts, health probes.

## 11. Docker / Deployment Readiness

**Docker files:** none. **docker-compose:** none. **env config:** `.env.example` exists; `.env` exists locally.

**Runnable locally:** yes (evidence from scripts/config): Hardhat node + Django + Vite. Prior local run evidence in handoff/logs shows services started and smoke test previously passed.
- Backend: `python -m venv .venv`, `pip install -r requirements.txt`, `python manage.py migrate`, `python manage.py runserver` (or `start-server.cmd`).
- Blockchain: `npm install`, `npx hardhat node`, `npm run deploy:local`.
- Frontend: `npm install`, `npm run dev`.

**Deployment blockers:** no containerization; secrets/private keys in env files; no production process manager config; SQLite default; no CI/CD; Hardhat local chain assumption; no static frontend hosting config; no migration/release automation.

## 12. Security Audit

**Implemented:**
- Session auth + CSRF (`SessionAuthentication`, CSRF middleware, token endpoint, `X-CSRFToken` on unsafe requests).
- Role-based permissions and queryset scoping.
- Password validation (Django validators, min length 10) + hashed passwords.
- PDF validation (size/ext/magic) and in-memory hashing; no PDF storage.
- Audit logging for sensitive/public actions.
- On-chain authorization checks and server-side key/address consistency check.
- Basic security headers/settings available (`SECURE_*`, HSTS when DEBUG false, no-sniff, X-Frame DENY).

**Risks / missing:**
- **Private key management:** issuer/admin private keys loaded from env and used by backend process (high risk for real use).
- **No MFA / no password reset / no account lockout** beyond auth basics.
- **Local/demo secrets/defaults:** example/default secret key in settings fallback; local `.env`/SQLite/logs present in workspace (gitignored but sensitive).
- **Blockchain trust model:** backend is trusted signer; compromise = fraudulent cert/revocation.
- **No Docker/infra hardening, no WAF/rate-limit tuning beyond basic DRF throttles.**
- **Encoding/data-quality issue:** many user-facing strings contain mojibake (`Aï¿½`, `Ac`, etc.), which can confuse users and hide security messages.
- **Integrity caveat:** reference lookup does not prove file integrity (correctly documented in API/UI).
- **No dependency/SAST scanning in CI** (no CI).

## 13. Testing / Validation

**Tests found:**
- Backend: `backend/api/tests.py` (41 tests) covering hashing, models, auth/CSRF, certification, visibility, public verification, admin actions, etc.
- Blockchain: `blockchain/test/CertifyChainRegistry.test.js` (13 tests) covering auth, certify/revoke/admin revoke, edge cases.
- E2E smoke script: `scripts/integration_smoke_test.py` (requires running backend + Hardhat; mutates state) â€” **not executed**.
- Frontend: no unit/integration tests; lint/build scripts only.

**Executed in this audit (safe, local):**

| Command | Result |
|---|---:|
| `backend\.venv\Scripts\python.exe manage.py test -v 1` (in `backend`) | **FAIL / ERRORS**: ran 41 tests, `FAILED (errors=4)` (80â€“81s). Errors are name mismatches in tests: `BlockchainUnavailable/Pending` vs actual `BlockkchainUnavailable/Pending` in `api.services.blockchain`. |
| `npm.cmd test` (in `blockchain`) | **PASS**: 13 passing. |
| `npm.cmd run lint` (in `frontend`) | **PASS**. |
| `npm.cmd run build` (in `frontend`) | **PASS** (built; chunk-size warning only). |

**Not executed:** `scripts/integration_smoke_test.py` (requires live services and performs certification/revocation side effects), any install/deploy commands.

**Confidence:** medium-high for static architecture understanding; medium for runtime because local services were not exercised during this audit and backend test suite currently errors due test/code naming drift.

## 14. What the Professor Asked For vs What Exists

| Professor requirement (from project context) | Status | Evidence / notes |
|---|---|---|
| Clear problem/solution for document authenticity | Implemented | README-like overview doc, verification flow, hash-on-chain design |
| Web app with roles (admin/issuer/student/public verifier) | Implemented | Django roles + frontend guarded routes |
| PDF certification with hash | Implemented | `hashing.py`, `CertifyPage`, `POST /api/documents/` |
| Blockchain proof / smart contract | Implemented (local) | Solidity contract + Hardhat tests + web3 service |
| Verification page public | Implemented | `/verify` + `/api/verify/` + reference lookup |
| Revocation support | Implemented | issuer/admin revoke endpoints + contract methods |
| Database persistence | Implemented | Django models/migrations, SQLite local |
| Audit/traceability | Implemented | `AuditLog`, tx records, explorer page |
| Security basics (auth, permissions, validation) | Partial/Implemented | present; key mgmt/prod hardening missing |
| Local runnable demo | Implemented | scripts, env example, sample PDFs, prior smoke evidence |
| Docker / containerization | Missing | no Dockerfile/compose |
| Azure cloud deployment | Missing | no Azure manifests/pipeline/config |
| CI/CD pipeline | Missing | `.github/workflows` empty |
| PostgreSQL production use | Partial | config-ready, local uses SQLite |
| Documentation/reporting quality | Partial | overview doc exists; no root README; this audit added |

## 15. Simple Explanation for a Beginner

CertifyChain is like a digital notary for PDFs. When a school issues a PDF, the system calculates a unique fingerprint (SHA-256) for that exact file. That fingerprint is saved on a blockchain registry, which is hard to tamper with. Later, anyone can upload a PDF to check: if the fingerprint matches an active record, the file is the same one that was certified; if it was revoked or never registered, the result changes. The real PDF is not stored on the server or blockchainâ€”only the fingerprint and small proof data.

**Simple terms:** frontend = website screens; backend = rules/brain; database = app memory; blockchain = tamper-resistant receipt book; smart contract = rules for writing/checking receipts.

## 16. How to Explain This Project in a Presentation

**2-minute pitch:** â€œCertifyChain solves fake/modified academic documents by certifying a PDFâ€™s SHA-256 fingerprint on blockchain. The issuer uploads a PDF; the backend hashes it without storing it, records metadata in Django, and writes the hash to a Solidity smart contract. Anyone can verify by re-uploading the PDFâ€”same file gives same hash, modified file gives different hash. We also support revocation, role-based access, and audit logs. Itâ€™s a local Hardhat prototype demonstrating the full workflow.â€

**Slide outline (8-10):**
1. Problem: document fraud / manual verification.
2. Solution: hash + blockchain proof.
3. Architecture (React/Django/DB/Hardhat).
4. Roles & permissions.
5. Certification flow (sequence diagram).
6. Verification flow + revocation.
7. Smart contract data model (hash only, no PII).
8. Demo scenario.
9. Security & limits.
10. Next steps: Docker/Azure/PostgreSQL/CI.

**Live demo scenario:** login issuer -> certify sample PDF -> show document detail/tx -> public verify original PDF (active) -> verify modified PDF (not recognized) -> revoke -> verify original again (revoked).

**Anticipated questions (40):**
1. Q: Why blockchain? A: Provides tamper-evident shared proof of hash status/timestamp.
2. Q: Do you store the PDF? A: No, only SHA-256 hash and metadata.
3. Q: Is SHA-256 enough? A: For file fingerprinting yes; it detects any byte change.
4. Q: What if file changes by one pixel? A: Hash changes completely; verification fails.
5. Q: What is stored on-chain? A: Hash, issuer address, issuedAt, revoked/revokedAt.
6. Q: Is personal data on-chain? A: No.
7. Q: How are users authenticated? A: Django session auth + CSRF.
8. Q: Roles? A: Admin, Issuer, Student, public verifier.
9. Q: Can students certify? A: No, issuer only.
10. Q: Who can revoke? A: Issuer who owns document or admin.
11. Q: What happens if blockchain is down? A: API returns unavailable/pending/failed depending on step.
12. Q: Can you retry failed certification? A: Yes, issuer can retry failed docs.
13. Q: What DB is used? A: SQLite locally; PostgreSQL supported.
14. Q: Why Hardhat? A: Local EVM development/demo network.
15. Q: Is this deployed on Azure? A: No, local prototype only.
16. Q: Is there Docker? A: No.
17. Q: How is issuer trust managed? A: Admin authorizes issuer wallet on-chain.
18. Q: Where are private keys? A: Server env vars (demo risk).
19. Q: What prevents wrong signer? A: Backend checks configured signing key matches org address.
20. Q: What does reference lookup prove? A: Record existence/status, not file integrity.
21. Q: What proves integrity? A: Uploading the actual PDF for hash comparison.
22. Q: Can same PDF be certified twice? A: Contract rejects duplicate hash; API handles conflicts.
23. Q: What about revoked docs? A: Record remains; status becomes revoked.
24. Q: Are there audit logs? A: Yes, DB audit log for key actions.
25. Q: Are there tests? A: Solidity and Django tests exist; frontend lint/build; smoke script exists.
26. Q: Did tests pass now? A: Blockchain/frontend pass; backend test run has 4 naming-drift errors.
27. Q: Why not store files in cloud? A: Privacy/minimization; hash is sufficient for integrity proof.
28. Q: How does frontend call backend? A: `/api` proxy with cookie/CSRF.
29. Q: What if issuer key leaks? A: Attacker could sign fraudulently; needs key vault/HSM/rotation.
30. Q: Can admin remove issuer? A: Yes; existing certs remain verifiable.
31. Q: What is `adminRevokeDocument` for? A: Emergency/admin revocation.
32. Q: How is PDF validity checked? A: Extension, magic `%PDF-`, max size.
33. Q: What is transaction status model? A: Pending/Confirmed/Failed.
34. Q: What is document status model? A: Pending/Active/Revoked/Failed.
35. Q: Can public users see private data? A: Public responses return limited fields.
36. Q: How to deploy next? A: Containerize, PostgreSQL, Key Vault, Azure hosting, CI/CD.
37. Q: Why not put metadata on-chain? A: Cost/privacy; hash is enough.
38. Q: What is the biggest limitation? A: Local chain + server-managed private keys.
39. Q: What is the main strength? A: End-to-end verifiable integrity workflow with clear separation of concerns.
40. Q: What would you improve first? A: Fix test/code naming drift, add CI, Dockerize, secure key management.

## 17. Remaining Work

### Must-fix before presenting
- Fix backend test/code naming drift (`Blockkchain*` vs `Blockchain*`) or align tests; currently `manage.py test` errors (4).
- Clean mojibake/French remnants in backend messages/seed/tests and some frontend strings (visible garbling).
- Ensure demo env has correct `.env` (contract address/keys) and seeded users; verify live demo flow once on presentation machine.
- Add a root README with exact run commands and demo credentials.

### Should improve
- Add CI workflow (backend tests, frontend lint/build, hardhat tests).
- Add frontend tests for critical flows (login, verify, certify, revoke).
- Add Docker Compose for backend/frontend/postgres/hardhat.
- Move secrets to secret manager; remove local `.env` from workspace after rotation.
- Add structured logging and better error observability.

### Optional enhancements
- QR code / verification link on issued certificate.
- Email notification on certification/revocation.
- Public verification by reference + file in one UX step with clearer warnings.
- Multi-issuer key management (per-org keys/HSM).
- Real testnet deployment and explorer links.

**Azure/cloud prep status:** Not started (only env-level readiness).  
**Estimated maturity:** **Prototype / strong local demo** (functional core), **not production-ready**.  
**Biggest next technical milestone:** Containerized reproducible deployment (PostgreSQL + backend + frontend + chain provider config) with CI and secure key management.  
**Biggest demo risk:** environment drift (wrong `.env`/node not running/contract address mismatch) and visible encoding-garbled UI strings.

## Evidence Notes (selected)
- Key files: `backend/config/settings.py`, `backend/api/models.py`, `backend/api/views.py`, `backend/api/services/blockchain.py`, `backend/api/services/hashing.py`, `blockchain/contracts/CertifyChainRegistry.sol`, `frontend/src/App.tsx`, `frontend/src/lib/api.ts`.
- No Docker/CI files found; `.github/workflows` empty.
- Integration smoke script exists but was not run (side effects / requires live services). 

*End of audit.*

## 18. Addendum â€” Docker validation (2026-12-09, actual)

- **Docker/Compose:** Docker Desktop 29.10.1 / Compose v5.8.1 (WSL2 engine) validated.
- **Port conflicts handled:** local ports 8000/5173 were in use by prior dev servers; stopped them before Docker run. Host Postgres 5432 was present but not published by compose (no conflict). Hardhat restarted on `0.0.0.0:8545` for container access.
- **Build/start:** `docker compose up --build -d` succeeded. Containers: `project-db-1` (postgres:16-alpine, healthy), `project-backend-1` (Django/gunicorn, healthy), `project-frontend-1` (nginx SPA, up on 8080).
- **Health/comms:** `http://localhost:8080` => 200. `/api/health/` => `status=ok`, DB connected, blockchain connected, contract deployed/available (`block_number=2`). Backend container reached host Hardhat via `host.docker.internal:8545` (`extra_hosts` mapping).
- **E2E in Docker (actual):** login issuer -> certify PDF -> verify original `CERTIFIE_ACTIF` -> verify modified `NON_RECONNU` -> reference lookup `CERTIFIE_ACTIF` -> revoke -> verify after revoke `REVOQUE`. All passed.
- **Tests in container:** `docker compose exec -T backend python manage.py test -v 1` => `42 tests OK`.
- **Persistence (actual):** after `docker compose down` then `docker compose up -d`, volume `project_postgres_data` retained data (`users=4 docs=1 tx=2`). No volumes/DB records deleted.
- **Fixes applied:** `frontend/nginx.conf` UTF-8 BOM removed (fixed nginx startup crash); `docker-compose.yml` now loads `backend/.env`, sets `WEB3_PROVIDER_URL_DOCKER=http://host.docker.internal:8545`, adds `host.docker.internal:host-gateway`, and healthcheck accepts HTTP < 500 (degraded health returns 503 by design).
- **Remaining blockers/manual:** Docker Desktop install/start was manual (done). Cloud/testnet deployment, GitHub remote push/Actions, and professor BaaS choice still require manual owner actions.
