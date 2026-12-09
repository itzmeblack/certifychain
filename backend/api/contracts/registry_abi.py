"""ABI for CertifyChainRegistry.sol (keep in sync with blockchain/contracts)."""

REGISTRY_ABI = [
    {
        "inputs": [],
        "stateMutability": "nonpayable",
        "type": "constructor",
    },
    {
        "inputs": [],
        "name": "AlreadyRevoked",
        "type": "error",
    },
    {
        "inputs": [],
        "name": "DocumentAlreadyExists",
        "type": "error",
    },
    {
        "inputs": [],
        "name": "DocumentNotFound",
        "type": "error",
    },
    {
        "inputs": [],
        "name": "InvalidAddress",
        "type": "error",
    },
    {
        "inputs": [],
        "name": "InvalidHash",
        "type": "error",
    },
    {
        "inputs": [],
        "name": "NotAuthorizedIssuer",
        "type": "error",
    },
    {
        "inputs": [],
        "name": "NotDocumentIssuer",
        "type": "error",
    },
    {
        "inputs": [],
        "name": "NotOwner",
        "type": "error",
    },
    {
        "anonymous": False,
        "inputs": [
            {"indexed": True, "internalType": "bytes32", "name": "documentHash", "type": "bytes32"},
            {"indexed": True, "internalType": "address", "name": "issuer", "type": "address"},
            {"indexed": False, "internalType": "uint64", "name": "issuedAt", "type": "uint64"},
        ],
        "name": "DocumentCertified",
        "type": "event",
    },
    {
        "anonymous": False,
        "inputs": [
            {"indexed": True, "internalType": "bytes32", "name": "documentHash", "type": "bytes32"},
            {"indexed": True, "internalType": "address", "name": "actor", "type": "address"},
            {"indexed": False, "internalType": "uint64", "name": "revokedAt", "type": "uint64"},
        ],
        "name": "DocumentRevoked",
        "type": "event",
    },
    {
        "anonymous": False,
        "inputs": [
            {"indexed": True, "internalType": "address", "name": "issuer", "type": "address"},
            {"indexed": True, "internalType": "address", "name": "admin", "type": "address"},
        ],
        "name": "IssuerAuthorized",
        "type": "event",
    },
    {
        "anonymous": False,
        "inputs": [
            {"indexed": True, "internalType": "address", "name": "issuer", "type": "address"},
            {"indexed": True, "internalType": "address", "name": "admin", "type": "address"},
        ],
        "name": "IssuerRemoved",
        "type": "event",
    },
    {
        "inputs": [{"internalType": "bytes32", "name": "documentHash", "type": "bytes32"}],
        "name": "adminRevokeDocument",
        "outputs": [],
        "stateMutability": "nonpayable",
        "type": "function",
    },
    {
        "inputs": [{"internalType": "address", "name": "issuer", "type": "address"}],
        "name": "authorizeIssuer",
        "outputs": [],
        "stateMutability": "nonpayable",
        "type": "function",
    },
    {
        "inputs": [{"internalType": "address", "name": "", "type": "address"}],
        "name": "authorizedIssuers",
        "outputs": [{"internalType": "bool", "name": "", "type": "bool"}],
        "stateMutability": "view",
        "type": "function",
    },
    {
        "inputs": [{"internalType": "bytes32", "name": "documentHash", "type": "bytes32"}],
        "name": "certifyDocument",
        "outputs": [],
        "stateMutability": "nonpayable",
        "type": "function",
    },
    {
        "inputs": [{"internalType": "address", "name": "issuer", "type": "address"}],
        "name": "isIssuerAuthorized",
        "outputs": [{"internalType": "bool", "name": "", "type": "bool"}],
        "stateMutability": "view",
        "type": "function",
    },
    {
        "inputs": [],
        "name": "owner",
        "outputs": [{"internalType": "address", "name": "", "type": "address"}],
        "stateMutability": "view",
        "type": "function",
    },
    {
        "inputs": [{"internalType": "address", "name": "issuer", "type": "address"}],
        "name": "removeIssuer",
        "outputs": [],
        "stateMutability": "nonpayable",
        "type": "function",
    },
    {
        "inputs": [{"internalType": "bytes32", "name": "documentHash", "type": "bytes32"}],
        "name": "revokeDocument",
        "outputs": [],
        "stateMutability": "nonpayable",
        "type": "function",
    },
    {
        "inputs": [{"internalType": "bytes32", "name": "documentHash", "type": "bytes32"}],
        "name": "verifyDocument",
        "outputs": [
            {"internalType": "bool", "name": "exists", "type": "bool"},
            {"internalType": "address", "name": "issuer", "type": "address"},
            {"internalType": "uint64", "name": "issuedAt", "type": "uint64"},
            {"internalType": "bool", "name": "revoked", "type": "bool"},
            {"internalType": "uint64", "name": "revokedAt", "type": "uint64"},
        ],
        "stateMutability": "view",
        "type": "function",
    },
]
