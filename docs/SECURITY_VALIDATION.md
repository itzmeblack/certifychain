# Security & functionality validation (local)

## Automated checks (passed)
- Backend: `python manage.py test -v 1` → 42 tests OK (includes auth, CSRF, RBAC, upload validation, verify, revoke, health).
- Blockchain: `npm test` → 13 passing.
- Frontend: `npm run lint` and `npm run build` passed.

## Security controls present (code-level)
- Session auth + CSRF (`X-CSRFToken`) for state-changing endpoints.
- Role-based permissions: ADMIN / ISSUER / STUDENT + public verify routes.
- PDF validation: extension/content-type, `%PDF-` signature, max size (`MAX_PDF_SIZE`).
- No PDF stored; only SHA-256 hash is computed and persisted.
- No personal data on-chain (contract stores hash + issuer address + timestamps/status).
- Duplicate certification prevented (DB uniqueness + contract `AlreadyCertified`).
- Revoke restricted to original issuer (contract) and role checks (API).
- Secrets loaded from environment; `.env` ignored.
- Security headers/settings available for production (`SECURE_SSL_REDIRECT`, HSTS when DEBUG=False, secure cookies settings).

## Functionality validated by smoke test
Script: `scripts/integration_smoke_test.py` (uses unique temp PDF per run; additive local records).
Observed results on local running stack:
- Health endpoint reachable.
- Issuer login OK.
- Certification OK (tx confirmed).
- Verify original PDF => `VALIDE` / on-chain verified.
- Verify modified PDF => `NON_CERTIFIE`.
- Reference lookup => returns status (not proof of file integrity).
- Revoke OK.
- Verify after revocation => `REVOQUE`.

## Remaining manual security checks (recommended)
- Run dependency audit in your environment (`npm audit`, `pip audit`) and review.
- Confirm production CORS/CSRF domains are exact.
- Confirm no secrets in built frontend or API responses.
- Validate with a non-authorized user in UI (student cannot certify/revoke; issuer cannot access admin-only endpoints).
