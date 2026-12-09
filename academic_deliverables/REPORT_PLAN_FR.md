# Plan du rapport final (FR)

## Page de garde
- Titre: CertifyChain — Certification et vérification de documents académiques par blockchain
- Module: Cloud Computing / CI2
- Encadrant: Pr. Dr. Oussama HAMAL
- Réalisé par: [NOMS]
- Année: 2026-2027
- Mention: prototype pédagogique, données fictives, réseau test

## Résumé / Abstract
- Problème: vérification manuelle lente/falsification possible.
- Solution: empreinte SHA-256 + ancrage blockchain + API RBAC.
- Résultat: prototype fonctionnel local (certifier/vérifier/révoquer), tests passants.

## Chapitres
1. **Contexte et problématique** — limites de la vérification classique, objectif d'intégrité/traçabilité.
2. **État de l'art / concepts** — blockchain, smart contract, hash SHA-256, BaaS/RPC managé, PaaS/DBaaS.
3. **Besoins et acteurs** — Admin, Émetteur, Étudiant, Vérificateur public; cas d'utilisation.
4. **Conception** — architecture cloud, UML (use case, classes, séquence certification/vérification), modèle de données.
5. **Réalisation** — stack, modules backend/frontend/blockchain, endpoints, contrat.
6. **Sécurité** — RBAC, CSRF/session, validation PDF, secrets env, no-data-on-chain.
7. **Déploiement & DevOps** — Docker, CI GitHub Actions, cible cloud (Vercel/Render/Neon/RPC testnet).
8. **Tests et résultats** — tests unitaires/intégration, smoke test, cas d'erreur (RPC down, contrat absent, PDF modifié).
9. **Limites** — testnet/local, dépendance RPC, pas de signature institutionnelle forte, pas de stockage distribué.
10. **Conclusion & perspectives** — QR, statistiques, CI/CD déploiement, intégration DID/signature.

## Annexes
- Extraits de code clés (contrat, service blockchain, endpoint verify)
- Captures UI
- Résultats de tests
- `.env.example` (sans secrets)
