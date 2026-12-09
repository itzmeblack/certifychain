# CertifyChain

Academic prototype for certifying and verifying academic documents using a SHA-256 hash anchored on an Ethereum-compatible smart contract.

## Stack
- Frontend: React + Vite + TypeScript + Tailwind
- Backend: Django + Django REST Framework + PostgreSQL/SQLite
- Blockchain: Solidity + Hardhat local network (Web3.py integration)
- Infra: Docker Compose (local), GitHub Actions CI

## What it does
- Issuer uploads a PDF (not stored permanently; SHA-256 computed server-side)
- Backend anchors certification on-chain (`certifyDocument`)
- Public verification recomputes file hash and checks on-chain status
- Issuer/Admin can revoke certificate (`revokeDocument`)
- Audit logs record key actions

## Local development (Windows)
### 1) Blockchain
```powershell
cd blockchain
npm install
# terminal 1
npm run node
# terminal 2
npm run deploy:local
```
Copy printed `CONTRACT_ADDRESS` into `backend/.env`.

### 2) Backend
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env  # then fill CONTRACT_ADDRESS and local keys
python manage.py migrate
python manage.py seed_demo
python manage.py runserver
```

### 3) Frontend
```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`.

## Demo accounts (local only)
Created by `python manage.py seed_demo` (fictional data):
- Admin: `admin@certifychain.test` / `AdminDemo2026!`
- Issuer: `emetteur@certifychain.test` / `EmetteurDemo2026!`
- Student: `etudiant@certifychain.test` / `EtudiantDemo2026!`

## Useful commands
```powershell
# backend
cd backend
.\.venv\Scripts\python.exe manage.py test -v 1
.\.venv\Scripts\python.exe manage.py check_blockchain
.\.venv\Scripts\python.exe manage.py reconcile_transactions

# blockchain
cd blockchain
npm test

# frontend
cd frontend
npm run lint
npm run build
```

## Docker (local reproducible run)
Docker config is provided (`docker-compose.yml`, `backend/Dockerfile`, `frontend/Dockerfile`).
See `docs/DOCKER.md`.

## Cloud / GitHub
- Cloud deployment guide: `docs/CLOUD_DEPLOYMENT.md`
- GitHub publication/CI guide: `docs/GITHUB_SETUP.md`

## Security notes
- No secrets committed (`.env` ignored). Use `.env.example`.
- PDFs are validated as real `%PDF-` files and not stored.
- Only hash/reference/status metadata go on-chain.
- Session auth + CSRF protection for state-changing routes.

## Academic deliverables
See `academic_deliverables/` and `docs/`.
