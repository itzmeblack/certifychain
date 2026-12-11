# Cloud integration and deployment approval

The frontend is served by Vercel and the Django API by Render. A direct read-only check of the saved Neon connection verified the application migration and demo accounts. Render currently reports database connectivity and an unavailable blockchain. This guide describes the cutover that still requires approval.

## Recommended deployment: school-hosted Besu QBFT

Keep Vercel, Render and Neon. Ask ISMAGI to supply or operate a private, persistent Besu QBFT network within existing school resources. Use four permissioned validators for the academic topology. Where possible, distribute them across school hosts. If all validators share one VM, document that VM as a single failure point. The school operates the validators, persistent node data, backups and HTTPS RPC gateway. The application uses Render as a client of that service. This can satisfy a managed educational blockchain scope if the supervisor accepts it. Render's free web service lacks persistent disks and cannot receive private-network traffic. It does not provide a suitable host for this chain. [Besu QBFT](https://docs.besu-eth.org/private-networks/how-to/configure/consensus/qbft) ? [Render free tier](https://render.com/docs/free)

Provision the school network with a unique approved chain ID, an EVM fork compatible with the Solidity artifact, and two dedicated project signers whose public addresses receive fictional genesis balances. Owner and issuer private keys stay separate from validator keys. Use the chain's normal fee rules backed by these balances. No faucet, real cryptocurrency, paid product, or personal wallet is needed. Confirm hosting and operations fit existing school capacity before proceeding.

Have the operator provide the chain ID, genesis block hash, and an authenticated HTTPS JSON-RPC endpoint reachable from Render. Keep validator and administration ports private. Restrict the gateway to the required Ethereum RPC methods, including chain identity, blocks, contract reads, estimation, fee and nonce reads, raw signed transaction submission, and receipts. An IP allowlist can supplement authentication. Render regional egress ranges are shared. Dedicated egress is unnecessary for this plan. [Render outbound IPs](https://render.com/docs/outbound-ip-addresses)

**Next external action:** Ask the supervisor to approve the school-hosted Besu plan and name the school operator who can provide the protected RPC endpoint and persistent storage. No school endpoint or operator has been confirmed.

## Prepare the registry deployment

After approval of the specific network and deployment, set these values in a secure environment on the deployment machine.

| Name | Value |
|---|---|
| `HARDHAT_NETWORK` | `educational` |
| `EDUCATIONAL_RPC_URL` | Approved HTTPS RPC endpoint |
| `EDUCATIONAL_CHAIN_ID` | Approved numeric chain ID, independently confirmed against the endpoint and network |
| `EDUCATIONAL_OWNER_PRIVATE_KEY` | Dedicated educational registry owner |
| `EDUCATIONAL_ISSUER_PRIVATE_KEY` | Separate dedicated educational issuer |

From `blockchain/`, use `npm run compile` and then `node scripts/deploy.js`. The script uses locally configured signers, checks the chain ID before a transaction, and verifies owner deployment and issuer authorization receipts. Record the chain ID, address, owner and issuer addresses, and both receipt hashes. If the authorization step fails, privately inspect the owner's deployment receipt before retrying. An already deployed registry can be authorized by the owner without deploying another copy. The prepared path has been verified on loopback Hardhat with temporary project signers. Network-specific execution still needs approval and testing. [Hardhat network configuration](https://hardhat.org/docs/reference/configuration)

## Render cutover

### Read-only database identity gate

The saved Neon profile was verified through a read-only database transaction. Cloud liveness only reports connectivity. With authorized Render dashboard access, privately compare the deployed `DATABASE_URL` database name and Neon endpoint hostname with those in the intended Neon branch's connection details. For a pooled Neon URI, normalize the `-pooler` suffix on the endpoint label before comparing. If Render inherits the value from an environment group, verify the effective source and confirm the latest successful deploy includes it. Record only match or mismatch. If it uses individual PostgreSQL settings, compare `POSTGRES_HOST`, `POSTGRES_PORT` and `POSTGRES_DB`. Keep usernames, passwords and full connection strings out of evidence. [Render environment settings](https://render.com/docs/configure-environment-variables)

### Runtime cutover after publication approval

Keep the existing Neon database and reconcile confirmed historical records against their original registry before any chain switch. Read-only readiness samples recent confirmation evidence for the configured chain. A cross-chain migration or replay requires its own approved data plan.

| Setting | Value or check |
|---|---|
| `WEB3_PROVIDER_URL`, `WEB3_CHAIN_ID`, `CONTRACT_ADDRESS` | Approved RPC, verified numeric chain ID, and confirmed registry address |
| `ISSUER_PRIVATE_KEY` | Project issuer whose public address matches the intended organization's signing address and is authorized on the registry |
| `ADMIN_PRIVATE_KEY` | Registry owner only if the demo requires Django's on-chain admin actions. Otherwise keep the owner outside the web service |
| `BLOCKCHAIN_NETWORK_NAME`, `BLOCKCHAIN_EXPLORER_URL` | Approved network label and explorer base URL, when an explorer is available |
| `DATABASE_URL`, `DB_SSLMODE` | Existing intended Neon database, with `require`. Verify Render's target privately and retain existing records |
| `DJANGO_DEBUG`, `DJANGO_SECRET_KEY`, `DJANGO_ALLOWED_HOSTS` | `False`, strong unique secret, exact backend host. Rotate previously exposed credentials through their providers |
| `COOKIE_SECURE`, `SECURE_SSL_REDIRECT` | `True` for production |
| `CORS_ALLOWED_ORIGINS`, `CSRF_TRUSTED_ORIGINS`, `FRONTEND_URL` | Exact Vercel HTTPS origin |
| `SESSION_COOKIE_SAMESITE`, `CSRF_COOKIE_SAMESITE` | `None` for the existing cross-site design. Verify the authenticated session cookie and login in a browser |

Use `/api/health/live/` for the service liveness check and `/api/health/ready/` as the dependency gate. Review `manage.py check --deploy` with the actual approved production settings and check migrations before rollout. Verify any proxy HTTPS headers are set by trusted infrastructure. [Django deployment checklist](https://docs.djangoproject.com/en/dev/howto/deployment/checklist/)

The Vercel build uses `VITE_API_BASE_URL=https://certifychain-zzlk.onrender.com/api`. Test login, refresh, logout, CSRF, and API calls in target browsers, including with third-party cookies blocked. If the current cross-site arrangement fails, prepare a separate preview using a same-origin Vercel API rewrite before the SPA fallback and `VITE_API_BASE_URL=/api`. Confirm cookie scope, origin checks, forwarded headers, and uncached personalized responses before promoting a rewrite. [Vercel external rewrites](https://vercel.com/docs/routing/rewrites)

After approval and rollout, use fictional data to certify, verify original, modified and unregistered PDFs, revoke, verify again, and check student and anonymous denials. Capture masked HTTP evidence and public chain receipts. Run the demo after a hosted service restart to confirm retained state.
