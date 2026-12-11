# Local Hardhat/DB recovery (safe)

## Symptom
After restarting Hardhat, the chain is empty but PostgreSQL/SQLite still contains old `CONFIRMED` transactions/documents.
Symptoms can include:
- `/api/health/` (readiness) returns `503 degraded` with stale-chain warning (this is intentional; genuine inconsistency is not suppressed)
- `/api/health/live/` returns `200` when the backend process/DB is up (liveness for container/runtime)
- verify/reference may show DB record but on-chain proof missing for old records
- Docker frontend may have been blocked before if backend healthcheck used readiness; compose now uses `/api/health/live/`

## Safe diagnosis (no changes)
```powershell
# Docker stack (actual local demo)
docker compose exec -T backend python manage.py check_blockchain

# Read-only reconciliation check (no DB row deletion)
docker compose exec -T backend python manage.py reconcile_transactions --limit 100

# Health endpoints
curl http://localhost:8000/api/health/live/
curl http://localhost:8000/api/health/
```

## Recovery options
### Option A (recommended for demo): redeploy + create fresh demo certification
1. Start Hardhat node.
2. Deploy contract (`npm run deploy:local` in `blockchain/`).
3. Ensure backend `CONTRACT_ADDRESS` matches deployment.
4. Certify a new sample PDF through UI/API.
5. Keep old DB rows for audit/history unless you explicitly want cleanup.

### Option B (explicit stale marking, no deletion)
Marks stale confirmed certification records as FAILED only when the on-chain record is missing **and** the tx receipt is missing/failed on the current chain (receipt is checked).
Dry run:
```powershell
docker compose exec -T backend python manage.py reset_local_chain_state --mark-stale
```
Apply (manual, explicit):
```powershell
docker compose exec -T backend python manage.py reset_local_chain_state --mark-stale --apply
```
This does **not** delete rows.

### Option C (full local reset) - requires your approval/manual action
Only if you want a clean local demo DB:
- stop backend
- backup DB
- remove/reset local DB (SQLite) or recreate Postgres DB
- migrate + seed_demo
- redeploy contract
- re-certify sample docs

Do not perform destructive reset automatically.

## Safe full local demo restart (no DB deletion)
```powershell
# 1) Start DB
docker compose up -d db

# 2) Start/restart local Hardhat (new chain state)
cd blockchain
npm.cmd run node
# new terminal:
npm.cmd run deploy:local

# 3) Point backend to deployed CONTRACT_ADDRESS (backend/.env or compose env), then start backend/frontend
cd ..
docker compose up -d --build backend
docker compose up -d --no-deps frontend

# 4) Diagnose (expect stale warning if old confirmed txs exist)
docker compose exec -T backend python manage.py check_blockchain
curl http://localhost:8000/api/health/live/
curl http://localhost:8000/api/health/

# 5) Recovery choice
# - Option A: certify a fresh demo document (keeps history)
# - Option B: explicit stale-mark dry-run, then --apply after review
```

## Repeatable isolated rehearsal

From the repository root on Windows, with the backend virtual environment and Node dependencies already installed:

```powershell
Push-Location blockchain
npm.cmd run compile
Pop-Location
.\backend\.venv\Scripts\python.exe -B scripts/rehearse_local.py
```

The runner uses temporary loopback ports, one Hardhat process, a temporary SQLite database, and temporary signers with local-only balances. The HTTP workflow asserts session login, authorization refusals, PDF verdicts and revocation, and checks both confirmed transaction receipts. It shuts down its own node when the run ends. For a browser demonstration that uses an existing local stack, follow the liveness/readiness checks and recovery steps above, and verify the registry against the intended database before using existing records.
