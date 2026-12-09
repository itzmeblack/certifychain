# Script de soutenance (10-15 min)

## 1. Introduction (1-2 min)
Bonjour, nous présentons CertifyChain, un prototype Cloud/Blockchain pour certifier et vérifier des documents académiques fictifs. Le problème visé est la lenteur et le risque de falsification lors des vérifications manuelles.

## 2. Problème et objectif (1-2 min)
Objectif: permettre à un émetteur autorisé de certifier un PDF, puis à un vérificateur de confirmer l'intégrité du fichier via son empreinte SHA-256 ancrée sur blockchain.

## 3. Architecture (2-3 min)
- Frontend React/Vite (UI rôles).
- Backend Django/DRF (auth, RBAC, hash, API, audit).
- PostgreSQL/SQLite (métadonnées).
- Contrat Solidity (preuve d'empreinte).
- Web3.py + RPC (Hardhat local / testnet managé en cible cloud).

## 4. Démonstration (4-5 min)
1. Connexion émetteur.
2. Certification d'un PDF fictif.
3. Vérification du même PDF => valide.
4. Vérification d'un PDF modifié => non certifié.
5. Révocation => statut révoqué.
6. `/api/health/` montre état DB + blockchain + contrat.

## 5. Sécurité et limites (2 min)
- Aucun PDF stocké, aucun nom sur la chaîne.
- RBAC + CSRF/session.
- Limite: prototype pédagogique, réseau test, dépendance RPC.

## 6. Conclusion (1 min)
Le prototype valide le flux complet de certification/vérification/révocation avec traçabilité. Les prochaines étapes sont déploiement testnet managé, CI/CD complet et preuves de déploiement.
