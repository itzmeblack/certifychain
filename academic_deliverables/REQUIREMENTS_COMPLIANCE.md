# Requirements compliance checklist

Source reviewed: `C:\Users\PC\Desktop\studies\cloud\CertifyChain_Conception.pdf` (text extracted locally).

## Functional requirements
| Requirement | Status | Evidence / note |
|---|---|---|
| Authentication | Done | Django session auth, login/logout/me/CSRF endpoints |
| PDF certification by SHA-256 | Done | Backend computes SHA-256 from uploaded bytes; stores hash; anchors on-chain |
| Public verification | Done | `/api/verify/` and `/api/certificates/{reference}/` |
| Revocation | Done | Issuer/Admin revoke endpoint; contract `revokeDocument` |
| Traceability/audit | Done | `AuditLog` model + audit endpoint/admin logging |
| Roles (Admin/Issuer/Student/Verifier) | Done | Role permissions + UI guards; public verify requires no auth |
| No PDF stored | Done | In-memory upload validation; no file persistence |
| No personal data on-chain | Done | Contract stores hash/issuer/timestamps/revoked only |

## Technical requirements
| Requirement | Status | Evidence / note |
|---|---|---|
| React/Vite/Tailwind frontend | Done | `frontend/` |
| Django/DRF backend | Done | `backend/` |
| PostgreSQL support | Done | `DATABASE_URL` / `DB_ENGINE=postgresql`; Docker compose includes Postgres |
| Solidity + Hardhat + Web3.py | Done | `blockchain/` + `backend/api/services/blockchain.py` |
| Docker reproducibility | Done (local) | Dockerfiles + compose + docs validated on Docker Desktop 29.10.1/Compose 5.8.1; frontend+backend+db up, health OK, E2E smoke passed, tests 42 OK in container, volume persistence verified |
| GitHub + CI/CD | Prepared locally | `.github/workflows/*` created and local commit made; push/remote/Actions execution still requires manual owner steps |
| Managed RPC / BaaS discussion | Prepared | Cloud deployment doc includes managed RPC testnet path; must be validated by professor |

## Security/non-functional
| Requirement | Status | Evidence / note |
|---|---|---|
| Role checks API/contract | Done | DRF permissions + contract issuer/owner checks |
| HTTPS/CORS/validation | Partial/Prepared | CORS/CSRF/validation implemented; HTTPS enforced by prod settings/deployment config |
| Secrets outside Git | Done | `.env` ignored; `.env.example` provided |
| Error handling / no false confirmation | Done | Pending/failed tx states; health degraded states; stale-chain warnings |
| Tests | Done (local) | 42 backend, 13 blockchain, frontend lint/build, integration smoke |

## Remaining / external
- Docker runtime validation: DONE locally (2026-12-09).
- Real testnet + managed RPC deployment evidence (needs accounts/keys).
- Public GitHub remote + Actions run evidence (needs owner push).
- Final French report PDF/Word export (can be written from provided plan).
