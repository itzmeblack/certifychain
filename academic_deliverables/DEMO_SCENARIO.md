# Demo scenario

## Preconditions
- Hardhat node running, contract deployed, backend/frontend running.
- Demo users seeded.
- Use sample PDFs from `docs/samples/`.

## Live demo
1. Open frontend dashboard/login.
2. Login as issuer (`emetteur@certifychain.test`).
3. Certify `docs/samples/specimen_diplome.pdf`.
4. Show document details: reference, hash, tx hash, status ACTIVE.
5. Open Verify page; upload same PDF => `VALIDE`.
6. Upload `specimen_diplome_modifie.pdf` => `NON_CERTIFIE`.
7. Revoke the certified document with reason.
8. Verify original again => `REVOQUE`.
9. Show `/api/health/` and explain DB/blockchain/contract checks.

## Fallback if blockchain is down
- Show health endpoint degraded status.
- Explain no false confirmation: certification/revocation returns explicit error.
- Show audit/logs and code path (`blockchain.py` / `views.py`).

## Fallback if local chain restarted
- Run `python manage.py check_blockchain`.
- Explain stale-state warning.
- Redeploy contract and certify a fresh demo document (no destructive DB deletion without approval).
