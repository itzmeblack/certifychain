# Test evidence (local)

## 2026-12-08 local validation
Environment: Windows local workspace, Hardhat localhost (31337), Django runserver, Vite build.

### Backend
Command:
```powershell
cd backend
.\.venv\Scripts\python.exe manage.py test -v 1
```
Result: `Ran 42 tests ... OK`

### Blockchain
Command:
```powershell
cd blockchain
npm test
```
Result: `13 passing`

### Frontend
Commands:
```powershell
cd frontend
npm run lint
npm run build
```
Result: lint passed; build passed (chunk-size warning only).

### Integration smoke test (real local run)
Command:
```powershell
cd backend
.\.venv\Scripts\python.exe ..\scripts\integration_smoke_test.py
```
Observed:
- Health: HTTP 200 (degraded at time of check because DB had pre-restart confirmed records while chain had restarted; this is expected/stale-state warning).
- Login issuer: HTTP 200
- Certification: HTTP 201, tx confirmed
- Verify original: `VALIDE`
- Verify modified: `NON_CERTIFIE`
- Reference lookup: returned certified reference
- Revoke: HTTP 200, tx confirmed
- Verify after revoke: `REVOQUE`

### Blockchain/DB sync diagnostics
Commands:
```powershell
cd backend
.\.venv\Scripts\python.exe manage.py check_blockchain
.\.venv\Scripts\python.exe manage.py reset_local_chain_state --mark-stale
```
Observed:
- `check_blockchain` detected stale local state after Hardhat restart (chain block lower than max confirmed tx block in DB).
- `reset_local_chain_state` dry-run reported missing on-chain record(s) and made no changes.

## Docker validation (actual, 2026-12-09)
Environment: Docker Desktop (WSL2 engine), Docker 29.10.1, Compose 5.8.1.

Commands executed:
```powershell
docker compose up -d --build
docker compose ps
docker compose exec -T backend python manage.py check_blockchain
docker compose exec -T backend python manage.py seed_demo
docker compose exec -T backend python manage.py test -v 1
docker compose down
docker compose up -d
```

Results:
- Images built and containers started: `project-db-1` (healthy), `project-backend-1` (healthy), `project-frontend-1` (up).
- Frontend served at `http://localhost:8080` (HTTP 200).
- Backend health through nginx/frontend network: `GET /api/health/` returned `status=ok`, DB connected, blockchain connected, contract deployed/available.
- Docker backend connected to host Hardhat via `host.docker.internal` (RPC reachable, contract available).
- Seed command executed in container (4 demo users, 1 org created).
- Integration smoke flow executed against Docker frontend (`http://localhost:8080`): login, certify, verify original=`CERTIFIE_ACTIF`, verify modified=`NON_RECONNU`, reference lookup, revoke, verify after revoke=`REVOQUE` (all passed).
- Backend tests inside container: `Ran 42 tests ... OK`.
- Data persistence check: after `docker compose down` then `docker compose up -d`, Postgres volume `project_postgres_data` preserved data (`users=4 docs=1 tx=2`). No volumes deleted.

Issues found and fixed during validation:
- `frontend/nginx.conf` had UTF-8 BOM causing nginx `unknown directive` startup failure -> rewrote file as UTF-8 without BOM.
- `docker-compose.yml` used `backend/.env.example` only and did not map host blockchain access; backend healthcheck failed on degraded 503 -> updated compose to use `backend/.env`, added `WEB3_PROVIDER_URL_DOCKER` default `http://host.docker.internal:8545`, added `extra_hosts host.docker.internal:host-gateway`, and made backend healthcheck accept HTTP < 500.
- Port conflict: existing local services were using ports 8000/5173; stopped them before Docker run.

## Not executed (blocked/manual)
- Cloud deployment smoke test: requires external accounts/credentials.
- GitHub Actions remote run: requires pushing to GitHub remote.
- Managed testnet deployment evidence: requires testnet wallet/RPC/credentials.
