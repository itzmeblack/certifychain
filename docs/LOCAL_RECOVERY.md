# Local Hardhat/DB recovery (safe)

## Symptom
After restarting Hardhat, the chain is empty but PostgreSQL/SQLite still contains old `CONFIRMED` transactions/documents.
Symptoms can include:
- health shows blockchain reachable but stale-state warning / degraded
- verify/reference may show DB record but on-chain proof missing for old records

## Safe diagnosis (no changes)
```powershell
cd backend
.\.venv\Scripts\python.exe manage.py check_blockchain
.\.venv\Scripts\python.exe manage.py reconcile_transactions --limit 100
```

## Recovery options
### Option A (recommended for demo): redeploy + create fresh demo certification
1. Start Hardhat node.
2. Deploy contract (`npm run deploy:local` in `blockchain/`).
3. Ensure `backend/.env` has correct `CONTRACT_ADDRESS`.
4. Certify a new sample PDF through UI/API.
5. Keep old DB rows for audit/history unless you explicitly want cleanup.

### Option B (explicit stale marking, no deletion)
Marks stale confirmed records as FAILED when on-chain record is missing **after** a detected local chain reset.
Dry run:
```powershell
cd backend
.\.venv\Scripts\python.exe manage.py reset_local_chain_state --mark-stale
```
Apply (manual, explicit):
```powershell
cd backend
.\.venv\Scripts\python.exe manage.py reset_local_chain_state --mark-stale --apply
```
This does **not** delete rows.

### Option C (full local reset) — requires your approval/manual action
Only if you want a clean local demo DB:
- stop backend
- backup DB
- remove/reset local DB (SQLite) or recreate Postgres DB
- migrate + seed_demo
- redeploy contract
- re-certify sample docs

Do not perform destructive reset automatically.
