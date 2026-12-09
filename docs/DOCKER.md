# Docker (local reproducible run)

## Files
- `docker-compose.yml` (root): Postgres + Django backend + React/Nginx frontend
- `backend/Dockerfile`: Django + gunicorn
- `frontend/Dockerfile`: Vite build + Nginx
- `frontend/nginx.conf`: serves SPA and proxies `/api/` and `/admin/` to backend

## Prerequisites
- Docker Desktop / Docker Engine + Compose plugin installed
- For blockchain certification/revocation inside Docker: a running Hardhat node on the host (`blockchain/start-node.cmd` or `npx hardhat node --hostname 0.0.0.0`)

## Run
From project root:
```bash
docker compose up --build -d
```

Services:
- Frontend: http://localhost:8080
- Backend API: http://localhost:8000/api/health/
- Postgres: internal container service `db:5432` (volume persisted)

## Docker + local Hardhat (validated)
- Compose sets `WEB3_PROVIDER_URL_DOCKER` default to `http://host.docker.internal:8545` so the backend container can reach a Hardhat node running on the host.
- Keep contract address/keys in `backend/.env` (gitignored). Compose loads `backend/.env`.
- Start Hardhat with `--hostname 0.0.0.0` if needed for container access.

## Notes
- The compose file uses safe demo Postgres defaults.
- It does **not** copy secrets into images; it reads runtime env from `backend/.env`.
- For a full local demo, you can still use local Hardhat node + Django + Vite dev servers (see README).
- To use a real/test RPC instead of local Hardhat, set `WEB3_PROVIDER_URL`, `WEB3_CHAIN_ID`, `CONTRACT_ADDRESS`, and server-side signing keys in your local `backend/.env` (never commit).

## Manual checks after startup
```bash
docker compose ps
curl http://localhost:8080/
curl http://localhost:8000/api/health/
docker compose exec -T backend python manage.py check_blockchain
```

## Data persistence
- Postgres data is stored in Docker volume `project_postgres_data`.
- `docker compose down` keeps the volume/data. Do not use `docker compose down -v` unless you intentionally want to delete local Docker DB data.
