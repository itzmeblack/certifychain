# GitHub setup & CI

## Local git status
- Repo is already initialized locally (`.git` exists).
- No remote is configured by this assistant.
- No commit/push was performed.

## Before publishing (manual)
1. Review for secrets: `.env` must not be committed (already ignored).
2. Create an empty GitHub repository (owner action).
3. Add remote and push:
```bash
git remote add origin <YOUR_REPO_URL>
git branch -M main
git push -u origin main
```

## CI workflows prepared
- `.github/workflows/backend-tests.yml` — Django tests on push/PR (`backend/`)
- `.github/workflows/frontend-lint-build.yml` — npm lint + build (`frontend/`)
- `.github/workflows/blockchain-tests.yml` — Hardhat tests (`blockchain/`)

These run on GitHub Actions when pushed. They use no production secrets.

## Suggested branch protection (manual)
- Require PR before merge to `main`
- Require CI checks to pass
- Do not allow force-push

## What not to commit
- `backend/.env` / any `.env*` except `*.env.example`
- private keys, RPC secrets, DB passwords
- local DB/media/log files
