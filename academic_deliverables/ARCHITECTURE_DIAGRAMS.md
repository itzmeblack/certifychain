# Architecture diagrams (Mermaid)

## System architecture
```mermaid
flowchart LR
  U[Users / Browser] -->|HTTPS| FE[React Frontend]
  FE -->|/api + session/CSRF| BE[Django DRF API]
  BE --> DB[(PostgreSQL/SQLite)]
  BE -->|Web3.py JSON-RPC| RPC[RPC / Hardhat node]
  RPC --> SC[CertifyChainRegistry.sol]
```

## Certification sequence
```mermaid
sequenceDiagram
  participant I as Issuer
  participant FE as Frontend
  participant BE as Backend
  participant DB as DB
  participant BC as Blockchain
  I->>FE: Upload PDF + metadata
  FE->>BE: POST /api/documents/
  BE->>BE: Validate PDF + SHA-256
  BE->>DB: Create Document(PENDING) + Tx
  BE->>BC: certifyDocument(hash)
  BC-->>BE: tx receipt
  BE->>DB: Document ACTIVE + Tx CONFIRMED + AuditLog
  BE-->>FE: 201 Created
```

## Verification sequence
```mermaid
sequenceDiagram
  participant V as Verifier
  participant FE as Frontend
  participant BE as Backend
  participant DB as DB
  participant BC as Blockchain
  V->>FE: Upload PDF
  FE->>BE: POST /api/verify/
  BE->>BE: Compute SHA-256
  BE->>BC: verifyDocument(hash)
  BE->>DB: Lookup metadata by hash
  BE-->>FE: VALIDE / NON_CERTIFIE / REVOQUE / unavailable
```
