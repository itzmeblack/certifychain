# Cloud deployment guide (prepared, not executed)

This project is cloud-ready in configuration, but actual deployment requires your own accounts/credentials.

## Recommended target (matches conception)
- Frontend: Vercel (PaaS)
- Backend: Render (PaaS) or equivalent
- Database: Neon PostgreSQL (DBaaS)
- Blockchain access: Ethereum-compatible testnet via managed RPC provider (BaaS-style access). **Confirm provider choice with professor**.

## Important constraints
- No real crypto / no mainnet.
- Use testnet only (e.g. Sepolia) and fictional demo data.
- Never put private keys in frontend, GitHub, or docs.
- Keep `COOKIE_SECURE=True`, `SECURE_SSL_REDIRECT=True`, HTTPS only in production.

## Backend (Render) env vars
Set these in Render dashboard (manual):
- `DJANGO_DEBUG=False`
- `DJANGO_SECRET_KEY=<strong-random-secret>`
- `DJANGO_ALLOWED_HOSTS=<your-backend-domain>`
- `DATABASE_URL=<neon-postgres-url>`
- `DB_SSLMODE=require`
- `CORS_ALLOWED_ORIGINS=https://<your-frontend-domain>`
- `CSRF_TRUSTED_ORIGINS=https://<your-frontend-domain>`
- `FRONTEND_URL=https://<your-frontend-domain>`
- `COOKIE_SECURE=True`
- `SECURE_SSL_REDIRECT=True`
- `WEB3_PROVIDER_URL=<managed-rpc-https-url>`
- `WEB3_CHAIN_ID=<testnet-chain-id>`
- `CONTRACT_ADDRESS=<deployed-contract-address>`
- `ISSUER_PRIVATE_KEY=<server-only-testnet-key>`
- `ADMIN_PRIVATE_KEY=<server-only-testnet-key>`
- `BLOCKCHAIN_NETWORK_NAME=<e.g. Sepolia>`
- `BLOCKCHAIN_EXPLORER_URL=https://sepolia.etherscan.io`

Build/start command (Render):
- Build: `pip install -r requirements.txt && python manage.py collectstatic --noinput && python manage.py migrate`
- Start: `gunicorn config.wsgi:application --bind 0.0.0.0:$PORT`

## Frontend (Vercel)
- Root directory: `frontend`
- Build command: `npm run build`
- Output: Vite default (`dist`)
- Env var: `VITE_API_BASE_URL=https://<your-backend-domain>/api`

If frontend and backend are on different domains, ensure CORS/CSRF/env URLs match exactly.

## Blockchain (testnet)
Manual steps:
1. Create/select a testnet RPC endpoint (managed provider).
2. Create a **testnet-only** deployer/issuer wallet; fund with faucet test ETH only.
3. Deploy contract from `blockchain/` to chosen testnet (Hardhat config update required for that network).
4. Record deployed address and tx hash for report evidence.
5. Put address/keys only in backend secret env vars.

## DB (Neon)
1. Create Neon project/db.
2. Copy connection string to backend `DATABASE_URL`.
3. Run migrations.
4. Run `python manage.py seed_demo` only for demo environment if desired (creates fictional accounts).

## Smoke validation after deploy
- `GET /api/health/` returns `status=ok`, DB connected, blockchain connected, contract available.
- Login as issuer, certify sample PDF, verify original/modified, revoke, verify revoked.
- Confirm no secrets in frontend bundle/network responses.
