# CertifyChain ? Source Map

**Generated for audit handoff.** This document maps key source files and includes their actual source code.

- No passwords, private keys, API tokens, or `.env` secret values are included.
- `backend/.env.example` is included as a safe template; `backend/.env` is intentionally not included.

## Solidity smart contract

### `blockchain/contracts/CertifyChainRegistry.sol`

**Purpose:** Defines the on-chain registry for document hashes. Stores only hash, issuer address, timestamps, and revoked status; enforces owner/issuer authorization and emits certification/revocation events.

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title CertifyChainRegistry
/// @notice Minimal on-chain registry for academic document fingerprints.
/// @dev Only hashes and issuer addresses are stored. No personal data or files.
contract CertifyChainRegistry {
    struct Certificate {
        bytes32 documentHash;
        address issuer;
        uint64 issuedAt;
        bool revoked;
        uint64 revokedAt;
    }

    address public immutable owner;

    mapping(bytes32 => Certificate) private _certificates;
    mapping(bytes32 => bool) private _registered;
    mapping(address => bool) public authorizedIssuers;

    event IssuerAuthorized(address indexed issuer, address indexed admin);
    event IssuerRemoved(address indexed issuer, address indexed admin);
    event DocumentCertified(bytes32 indexed documentHash, address indexed issuer, uint64 issuedAt);
    event DocumentRevoked(bytes32 indexed documentHash, address indexed actor, uint64 revokedAt);

    error NotOwner();
    error NotAuthorizedIssuer();
    error NotDocumentIssuer();
    error DocumentAlreadyExists();
    error DocumentNotFound();
    error AlreadyRevoked();
    error InvalidHash();
    error InvalidAddress();

    constructor() {
        owner = msg.sender;
    }

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier onlyAuthorizedIssuer() {
        if (!authorizedIssuers[msg.sender]) revert NotAuthorizedIssuer();
        _;
    }

    /// @notice Authorizes an issuer address. Only the contract owner can call this.
    function authorizeIssuer(address issuer) external onlyOwner {
        if (issuer == address(0)) revert InvalidAddress();
        authorizedIssuers[issuer] = true;
        emit IssuerAuthorized(issuer, msg.sender);
    }

    /// @notice Removes an issuer. Existing certificates remain valid until revoked.
    function removeIssuer(address issuer) external onlyOwner {
        authorizedIssuers[issuer] = false;
        emit IssuerRemoved(issuer, msg.sender);
    }

    /// @notice Registers a document hash. Only authorized issuers can certify.
    function certifyDocument(bytes32 documentHash) external onlyAuthorizedIssuer {
        if (documentHash == bytes32(0)) revert InvalidHash();
        if (_registered[documentHash]) revert DocumentAlreadyExists();

        _registered[documentHash] = true;
        _certificates[documentHash] = Certificate({
            documentHash: documentHash,
            issuer: msg.sender,
            issuedAt: uint64(block.timestamp),
            revoked: false,
            revokedAt: 0
        });

        emit DocumentCertified(documentHash, msg.sender, uint64(block.timestamp));
    }

    /// @notice Revokes a certificate previously issued by the caller.
    function revokeDocument(bytes32 documentHash) external onlyAuthorizedIssuer {
        Certificate storage cert = _certificates[documentHash];
        if (!_registered[documentHash]) revert DocumentNotFound();
        if (cert.issuer != msg.sender) revert NotDocumentIssuer();
        if (cert.revoked) revert AlreadyRevoked();

        cert.revoked = true;
        cert.revokedAt = uint64(block.timestamp);
        emit DocumentRevoked(documentHash, msg.sender, uint64(block.timestamp));
    }

    /// @notice Administrative revocation for compromised or removed issuers.
    function adminRevokeDocument(bytes32 documentHash) external onlyOwner {
        Certificate storage cert = _certificates[documentHash];
        if (!_registered[documentHash]) revert DocumentNotFound();
        if (cert.revoked) revert AlreadyRevoked();

        cert.revoked = true;
        cert.revokedAt = uint64(block.timestamp);
        emit DocumentRevoked(documentHash, msg.sender, uint64(block.timestamp));
    }

    /// @notice Returns the public certificate record for a document hash.
    function verifyDocument(bytes32 documentHash)
        external
        view
        returns (
            bool exists,
            address issuer,
            uint64 issuedAt,
            bool revoked,
            uint64 revokedAt
        )
    {
        Certificate storage cert = _certificates[documentHash];
        if (!_registered[documentHash]) {
            return (false, address(0), 0, false, 0);
        }
        return (true, cert.issuer, cert.issuedAt, cert.revoked, cert.revokedAt);
    }

    function isIssuerAuthorized(address issuer) external view returns (bool) {
        return authorizedIssuers[issuer];
    }
}
```

## Blockchain integration service

### `backend/api/services/blockchain.py`

**Purpose:** Django-side Web3 service. Connects to RPC, validates config, reads contract state, signs/sends certify/revoke/admin/issuer-management transactions, waits for receipts, and normalizes blockchain errors.

```python
from __future__ import annotations

import logging
from dataclasses import dataclass

from django.conf import settings
from eth_account import Account
from hexbytes import HexBytes
from web3 import Web3
from web3.exceptions import TimeExhausted

from api.contracts.registry_abi import REGISTRY_ABI

logger = logging.getLogger(__name__)


class BlockkchainError(Exception):
    """Base class for blockchain integration failures."""


class BlockkchainNotConfigured(BlockkchainError):
    """Raised when required environment settings are missing."""


class BlockkchainUnavailable(BlockkchainError):
    """Raised when the RPC endpoint cannot be reached."""


class BlockkchainTransactionError(BlockkchainError):
    """Raised when a transaction is rejected or reverts."""

    def __init__(self, message: str, tx_hash: str | None = None):
        super().__init__(message)
        self.tx_hash = tx_hash


class BlockkchainPending(BlockkchainError):
    """Raised when a sent transaction is not mined before the timeout."""

    def __init__(self, message: str, tx_hash: str):
        super().__init__(message)
        self.tx_hash = tx_hash


@dataclass(frozen=True)
class ChainRecord:
    exists: bool
    issuer: str | None
    issued_at: int | None
    revoked: bool
    revoked_at: int | None


def _web3() -> Web3:
    if not settings.WEB3_PROVIDER_URL:
        raise BlockkchainNotConfigured("WEB3_PROVIDER_URL n'est pas configuré.")
    return Web3(
        Web3.HTTPProvider(
            settings.WEB3_PROVIDER_URL,
            request_kwargs={"timeout": 20},
        )
    )


def _contract(w3: Web3):
    if not settings.CONTRACT_ADDRESS:
        raise BlockkchainNotConfigured("CONTRACT_ADDRESS n'est pas configuré.")
    if not Web3.is_address(settings.CONTRACT_ADDRESS):
        raise BlockkchainNotConfigured("CONTRACT_ADDRESS est invalide.")
    return w3.eth.contract(
        address=Web3.to_checksum_address(settings.CONTRACT_ADDRESS),
        abi=REGISTRY_ABI,
    )


def _require_connected(w3: Web3) -> None:
    try:
        if not w3.is_connected():
            raise BlockkchainUnavailable("Le nœud blockchain est injoignable.")
    except BlockkchainUnavailable:
        raise
    except Exception as exc:
        raise BlockkchainUnavailable("Le nœud blockchain est injoignable.") from exc


def _private_key(setting_name: str, label: str) -> str:
    value = getattr(settings, setting_name, "")
    if not value:
        raise BlockkchainNotConfigured(f"La clé {label} n'est pas configurée sur le serveur.")
    try:
        Account.from_key(value)
    except Exception as exc:
        raise BlockkchainNotConfigured(f"La clé {label} est invalide.") from exc
    return value


def check_connection() -> dict:
    w3 = _web3()
    _require_connected(w3)
    contract_configured = bool(settings.CONTRACT_ADDRESS and Web3.is_address(settings.CONTRACT_ADDRESS))
    return {
        "connected": True,
        "network": settings.BLOCKCHAIN_NETWORK_NAME,
        "chain_id": w3.eth.chain_id,
        "block_number": w3.eth.block_number,
        "contract_address": settings.CONTRACT_ADDRESS,
        "contract_configured": contract_configured,
    }


def current_issuer_address() -> str | None:
    if not settings.ISSUER_PRIVATE_KEY:
        return None
    try:
        return Account.from_key(settings.ISSUER_PRIVATE_KEY).address
    except Exception:
        return None


def issuer_is_authorized(address: str) -> bool:
    w3 = _web3()
    _require_connected(w3)
    contract = _contract(w3)
    try:
        return bool(contract.functions.isIssuerAuthorized(Web3.to_checksum_address(address)).call())
    except Exception as exc:
        raise BlockkchainUnavailable("Impossible de lire l'autorisation de l'émetteur.") from exc


def get_chain_record(sha256_hash: str) -> ChainRecord:
    w3 = _web3()
    _require_connected(w3)
    contract = _contract(w3)
    try:
        result = contract.functions.verifyDocument(bytes.fromhex(sha256_hash)).call()
    except Exception as exc:
        raise BlockkchainUnavailable("Impossible de lire l'enregistrement blockchain.") from exc
    return ChainRecord(
        exists=bool(result[0]),
        issuer=result[1] or None,
        issued_at=int(result[2]) if result[0] else None,
        revoked=bool(result[3]),
        revoked_at=int(result[4]) if result[4] else None,
    )


def _sign_and_send(fn, private_key: str) -> tuple[str, str]:
    w3 = _web3()
    _require_connected(w3)

    account = Account.from_key(private_key)
    sender = account.address

    try:
        fn.call({"from": sender})
    except Exception as exc:
        raise BlockkchainTransactionError(_clean_revert_message(exc)) from exc

    try:
        gas_estimate = fn.estimate_gas({"from": sender})
    except Exception as exc:
        raise BlockkchainTransactionError(_clean_revert_message(exc)) from exc

    tx = fn.build_transaction(
        {
            "from": sender,
            "nonce": w3.eth.get_transaction_count(sender, "pending"),
            "chainId": w3.eth.chain_id,
            "gas": int(gas_estimate * 1.25),
            "gasPrice": w3.eth.gas_price,
        }
    )

    try:
        signed = account.sign_transaction(tx)
        raw = getattr(signed, "raw_transaction", None)
        if raw is None:
            raw = getattr(signed, "rawTransaction")
        tx_hash = w3.eth.send_raw_transaction(raw)
    except Exception as exc:
        raise BlockkchainTransactionError(f"Envoi de la transaction impossible : {exc}") from exc

    return tx_hash.hex(), sender


def get_transaction_receipt(tx_hash: str) -> dict | None:
    w3 = _web3()
    _require_connected(w3)
    try:
        receipt = w3.eth.get_transaction_receipt(HexBytes(tx_hash))
    except Exception as exc:
        raise BlockkchainUnavailable("Impossible de lire le reçu de transaction.") from exc
    if receipt is None:
        return None
    return {
        "block_number": int(receipt.blockNumber),
        "from": receipt["from"],
        "status": int(receipt.status),
    }


def wait_for_receipt(tx_hash: str) -> dict:
    w3 = _web3()
    _require_connected(w3)
    try:
        receipt = w3.eth.wait_for_transaction_receipt(
            HexBytes(tx_hash),
            timeout=settings.BLOCKCHAIN_TX_TIMEOUT,
            poll_latency=1.0,
        )
    except TimeExhausted as exc:
        raise BlockkchainPending(
            "La transaction a été envoyée mais n'est pas encore confirmée. "
            "Elle sera réconciliée automatiquement.",
            tx_hash,
        ) from exc
    except Exception as exc:
        raise BlockkchainUnavailable("Impossible de lire le reçu de transaction.") from exc

    if int(receipt.status) != 1:
        raise BlockkchainTransactionError("La transaction a été rejetée par la blockchain.", tx_hash)

    return {
        "block_number": int(receipt.blockNumber),
        "from": receipt["from"],
        "status": int(receipt.status),
    }


def certify_hash(sha256_hash: str) -> tuple[str, str]:
    w3 = _web3()
    contract = _contract(w3)
    key = _private_key("ISSUER_PRIVATE_KEY", "de l'émetteur")
    return _sign_and_send(contract.functions.certifyDocument(bytes.fromhex(sha256_hash)), key)


def revoke_hash(sha256_hash: str) -> tuple[str, str]:
    w3 = _web3()
    contract = _contract(w3)
    key = _private_key("ISSUER_PRIVATE_KEY", "de l'émetteur")
    return _sign_and_send(contract.functions.revokeDocument(bytes.fromhex(sha256_hash)), key)


def admin_revoke_hash(sha256_hash: str) -> tuple[str, str]:
    w3 = _web3()
    contract = _contract(w3)
    key = _private_key("ADMIN_PRIVATE_KEY", "administrateur")
    return _sign_and_send(contract.functions.adminRevokeDocument(bytes.fromhex(sha256_hash)), key)


def authorize_issuer(address: str) -> tuple[str, str]:
    w3 = _web3()
    contract = _contract(w3)
    key = _private_key("ADMIN_PRIVATE_KEY", "administrateur")
    return _sign_and_send(
        contract.functions.authorizeIssuer(Web3.to_checksum_address(address)),
        key,
    )


def remove_issuer(address: str) -> tuple[str, str]:
    w3 = _web3()
    contract = _contract(w3)
    key = _private_key("ADMIN_PRIVATE_KEY", "administrateur")
    return _sign_and_send(
        contract.functions.removeIssuer(Web3.to_checksum_address(address)),
        key,
    )


def _clean_revert_message(exc: Exception) -> str:
    message = str(exc)
    if "execution reverted" in message.lower():
        return f"La blockchain a refusé l'opération : {message}"
    return f"Simulation de la transaction impossible : {message}"
```

### `backend/api/contracts/registry_abi.py`

**Purpose:** Python ABI mirror for the deployed CertifyChainRegistry contract used by web3.py.

```python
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
```

## SHA-256 hashing service

### `backend/api/services/hashing.py`

**Purpose:** Validates uploaded PDF input (presence, size, .pdf extension, %PDF- header) and computes SHA-256 hash in memory without storing the PDF.

```python
from __future__ import annotations

import hashlib

from django.conf import settings
from rest_framework.exceptions import ValidationError

PDF_MAGIC = b"%PDF-"


def sha256_hex(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def validate_pdf_and_hash(uploaded_file) -> tuple[str, int]:
    """Validate an uploaded PDF and return its SHA-256 fingerprint and byte size.

    The file bytes are only kept in memory for the duration of the request.
    Nothing is written to disk by CertifyChain.
    """
    if uploaded_file is None:
        raise ValidationError({"file": "Aucun fichier fourni."})

    size = getattr(uploaded_file, "size", 0) or 0
    if size <= 0:
        raise ValidationError({"file": "Le fichier est vide."})
    if size > settings.MAX_PDF_SIZE:
        limit_mb = settings.MAX_PDF_SIZE / (1024 * 1024)
        raise ValidationError({"file": f"The file exceeds the limit of {limit_mb:.0f} Mo."})

    name = (getattr(uploaded_file, "name", "") or "").lower()
    if not name.endswith(".pdf"):
        raise ValidationError({"file": "Le fichier doit être un PDF (.pdf)."})

    uploaded_file.seek(0)
    header = uploaded_file.read(len(PDF_MAGIC))
    uploaded_file.seek(0)
    if header != PDF_MAGIC:
        raise ValidationError({"file": "Le contenu du fichier n'est pas un PDF valide."})

    data = uploaded_file.read()
    uploaded_file.seek(0)
    if len(data) > settings.MAX_PDF_SIZE:
        limit_mb = settings.MAX_PDF_SIZE / (1024 * 1024)
        raise ValidationError({"file": f"The file exceeds the limit of {limit_mb:.0f} Mo."})

    return sha256_hex(data), len(data)


def validate_sha256_hex(value: str) -> str:
    if not isinstance(value, str) or len(value) != 64:
        raise ValidationError({"hash": "Hash SHA-256 invalide."})
    try:
        int(value, 16)
    except ValueError as exc:
        raise ValidationError({"hash": "Hash SHA-256 invalide."}) from exc
    return value.lower()
```

## Database models

### `backend/api/models.py`

**Purpose:** Defines core data model: Organization, custom email-based User with roles, Document fingerprint/status metadata, Transaction tracking, and AuditLog trail.

```python
from __future__ import annotations

import re
import secrets
from datetime import datetime

from django.contrib.auth.base_user import AbstractBaseUser, BaseUserManager
from django.contrib.auth.models import PermissionsMixin
from django.core.exceptions import ValidationError
from django.db import models
from django.utils import timezone

ADDRESS_RE = re.compile(r"^0x[0-9a-fA-F]{40}$")
HASH_RE = re.compile(r"^[0-9a-f]{64}$")


def generate_reference() -> str:
    return f"CERT-{timezone.now().year}-{secrets.token_hex(4).upper()}"


class UserManager(BaseUserManager):
    use_in_migrations = True

    def create_user(self, email: str, password: str | None = None, **extra_fields):
        if not email:
            raise ValueError("L'adresse e-mail est obligatoire.")
        email = self.normalize_email(email)
        user = self.model(email=email, **extra_fields)
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_superuser(self, email: str, password: str | None = None, **extra_fields):
        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_superuser", True)
        extra_fields.setdefault("is_active", True)
        extra_fields.setdefault("role", User.Role.ADMIN)
        if extra_fields.get("is_staff") is not True:
            raise ValueError("Le superutilisateur doit avoir is_staff=True.")
        if extra_fields.get("is_superuser") is not True:
            raise ValueError("Le superutilisateur doit avoir is_superuser=True.")
        return self.create_user(email, password, **extra_fields)


class Organization(models.Model):
    name = models.CharField(max_length=160, unique=True)
    code = models.CharField(max_length=32, unique=True)
    signing_address = models.CharField(max_length=42, blank=True)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["name"]
        verbose_name = "organisation"
        verbose_name_plural = "organisations"

    def clean(self):
        super().clean()
        if self.signing_address and not ADDRESS_RE.fullmatch(self.signing_address):
            raise ValidationError({"signing_address": "Adresse Ethereum invalide (0x + 40 caractères hexadécimaux)."})

    def __str__(self) -> str:
        return f"{self.name} ({self.code})"


class User(AbstractBaseUser, PermissionsMixin):
    class Role(models.TextChoices):
        ADMIN = "ADMIN", "Administrateur"
        ISSUER = "ISSUER", "Issuer"
        STUDENT = "STUDENT", "Étudiant"

    email = models.EmailField(unique=True)
    full_name = models.CharField(max_length=160)
    role = models.CharField(max_length=16, choices=Role.choices, default=Role.STUDENT)
    organization = models.ForeignKey(
        Organization,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="users",
    )
    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)
    date_joined = models.DateTimeField(default=timezone.now)

    objects = UserManager()

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = ["full_name", "role"]

    class Meta:
        ordering = ["email"]
        verbose_name = "utilisateur"
        verbose_name_plural = "utilisateurs"

    def __str__(self) -> str:
        return self.email

    @property
    def role_label(self) -> str:
        return self.get_role_display()


class Document(models.Model):
    class DocumentType(models.TextChoices):
        DIPLOME = "DIPLOME", "Diplôme"
        ATTESTATION_SCOLARITE = "ATTESTATION_SCOLARITE", "Attestation de scolarité"
        RELEVE_NOTES = "RELEVE_NOTES", "Relevé de notes"
        ATTESTATION_STAGE = "ATTESTATION_STAGE", "Attestation de stage"
        AUTRE = "AUTRE", "Autre document académique"

    class Status(models.TextChoices):
        PENDING = "PENDING", "Pending de confirmation"
        ACTIVE = "ACTIVE", "Certified actif"
        REVOKED = "REVOKED", "Revoked"
        FAILED = "FAILED", "Failed de certification"

    reference = models.CharField(max_length=32, unique=True, default=generate_reference)
    sha256_hash = models.CharField(max_length=64, unique=True, db_index=True)
    title = models.CharField(max_length=255)
    document_type = models.CharField(max_length=32, choices=DocumentType.choices)
    issuer = models.ForeignKey(
        User,
        on_delete=models.PROTECT,
        related_name="issued_documents",
    )
    organization = models.ForeignKey(
        Organization,
        on_delete=models.PROTECT,
        related_name="documents",
    )
    holder = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="held_documents",
    )
    holder_name = models.CharField(max_length=160, blank=True)
    status = models.CharField(
        max_length=16,
        choices=Status.choices,
        default=Status.PENDING,
        db_index=True,
    )
    issued_at = models.DateTimeField(null=True, blank=True)
    revoked_at = models.DateTimeField(null=True, blank=True)
    created_by = models.ForeignKey(
        User,
        on_delete=models.PROTECT,
        related_name="created_documents",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "document"
        verbose_name_plural = "documents"
        indexes = [
            models.Index(fields=["status", "created_at"]),
            models.Index(fields=["organization", "status"]),
            models.Index(fields=["issuer", "status"]),
        ]

    def clean(self):
        super().clean()
        if not HASH_RE.fullmatch(self.sha256_hash or ""):
            raise ValidationError({"sha256_hash": "Le hash doit contenir 64 caractères hexadécimaux minuscules."})

    def save(self, *args, **kwargs):
        if self.sha256_hash:
            self.sha256_hash = self.sha256_hash.lower()
        if self.holder and not self.holder_name:
            self.holder_name = self.holder.full_name
        super().save(*args, **kwargs)

    @property
    def status_label(self) -> str:
        return self.get_status_display()

    @property
    def document_type_label(self) -> str:
        return self.get_document_type_display()

    def __str__(self) -> str:
        return f"{self.reference} — {self.title}"


class Transaction(models.Model):
    class Action(models.TextChoices):
        CERTIFY = "CERTIFY", "Certification"
        REVOKE = "REVOKE", "Revocation"

    class Status(models.TextChoices):
        PENDING = "PENDING", "Pending"
        CONFIRMED = "CONFIRMED", "Confirmée"
        FAILED = "FAILED", "Échouée"

    document = models.ForeignKey(Document, on_delete=models.CASCADE, related_name="transactions")
    action = models.CharField(max_length=16, choices=Action.choices)
    tx_hash = models.CharField(max_length=66, unique=True, db_index=True)
    network = models.CharField(max_length=64, default="Hardhat local")
    chain_id = models.PositiveIntegerField(default=31337)
    status = models.CharField(
        max_length=16,
        choices=Status.choices,
        default=Status.PENDING,
        db_index=True,
    )
    block_number = models.PositiveBigIntegerField(null=True, blank=True)
    from_address = models.CharField(max_length=42, blank=True)
    error_message = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    confirmed_at = models.DateTimeField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "transaction"
        verbose_name_plural = "transactions"
        indexes = [
            models.Index(fields=["status", "created_at"]),
            models.Index(fields=["document", "action"]),
        ]

    def __str__(self) -> str:
        return f"{self.get_action_display()} {self.tx_hash}"


class AuditLog(models.Model):
    user = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="audit_logs",
    )
    organization = models.ForeignKey(
        Organization,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="audit_logs",
    )
    action = models.CharField(max_length=64)
    target_type = models.CharField(max_length=64, blank=True)
    target_id = models.CharField(max_length=128, blank=True)
    metadata = models.JSONField(default=dict, blank=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "journal d'audit"
        verbose_name_plural = "journaux d'audit"
        indexes = [
            models.Index(fields=["action", "created_at"]),
            models.Index(fields=["organization", "created_at"]),
        ]

    def __str__(self) -> str:
        stamp = datetime.isoformat(self.created_at) if self.created_at else "?"
        return f"{stamp} {self.action}"
```

### `backend/api/migrations/0001_initial.py`

**Purpose:** Initial Django migration creating the database schema for the models above.

```python
# Generated by Django 6.1.3 on 2026-11-30 19:37

import api.models
import django.db.models.deletion
import django.utils.timezone
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    initial = True

    dependencies = [
        ('auth', '0012_alter_user_first_name_max_length'),
    ]

    operations = [
        migrations.CreateModel(
            name='Organization',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('name', models.CharField(max_length=160, unique=True)),
                ('code', models.CharField(max_length=32, unique=True)),
                ('signing_address', models.CharField(blank=True, max_length=42)),
                ('is_active', models.BooleanField(default=True)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
            ],
            options={
                'verbose_name': 'organisation',
                'verbose_name_plural': 'organisations',
                'ordering': ['name'],
            },
        ),
        migrations.CreateModel(
            name='User',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('password', models.CharField(max_length=128, verbose_name='password')),
                ('last_login', models.DateTimeField(blank=True, null=True, verbose_name='last login')),
                ('is_superuser', models.BooleanField(default=False, help_text='Designates that this user has all permissions without explicitly assigning them.', verbose_name='superuser status')),
                ('email', models.EmailField(max_length=254, unique=True)),
                ('full_name', models.CharField(max_length=160)),
                ('role', models.CharField(choices=[('ADMIN', 'Administrateur'), ('ISSUER', 'Issuer'), ('STUDENT', 'Étudiant')], default='STUDENT', max_length=16)),
                ('is_active', models.BooleanField(default=True)),
                ('is_staff', models.BooleanField(default=False)),
                ('date_joined', models.DateTimeField(default=django.utils.timezone.now)),
                ('groups', models.ManyToManyField(blank=True, help_text='The groups this user belongs to. A user will get all permissions granted to each of their groups.', related_name='user_set', related_query_name='user', to='auth.group', verbose_name='groups')),
                ('user_permissions', models.ManyToManyField(blank=True, help_text='Specific permissions for this user.', related_name='user_set', related_query_name='user', to='auth.permission', verbose_name='user permissions')),
                ('organization', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='users', to='api.organization')),
            ],
            options={
                'verbose_name': 'utilisateur',
                'verbose_name_plural': 'utilisateurs',
                'ordering': ['email'],
            },
            managers=[
                ('objects', api.models.UserManager()),
            ],
        ),
        migrations.CreateModel(
            name='Document',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('reference', models.CharField(default=api.models.generate_reference, max_length=32, unique=True)),
                ('sha256_hash', models.CharField(db_index=True, max_length=64, unique=True)),
                ('title', models.CharField(max_length=255)),
                ('document_type', models.CharField(choices=[('DIPLOME', 'Diplôme'), ('ATTESTATION_SCOLARITE', 'Attestation de scolarité'), ('RELEVE_NOTES', 'Relevé de notes'), ('ATTESTATION_STAGE', 'Attestation de stage'), ('AUTRE', 'Autre document académique')], max_length=32)),
                ('holder_name', models.CharField(blank=True, max_length=160)),
                ('status', models.CharField(choices=[('PENDING', 'Pending de confirmation'), ('ACTIVE', 'Certified actif'), ('REVOKED', 'Revoked'), ('FAILED', 'Failed de certification')], db_index=True, default='PENDING', max_length=16)),
                ('issued_at', models.DateTimeField(blank=True, null=True)),
                ('revoked_at', models.DateTimeField(blank=True, null=True)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('created_by', models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name='created_documents', to=settings.AUTH_USER_MODEL)),
                ('holder', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='held_documents', to=settings.AUTH_USER_MODEL)),
                ('issuer', models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name='issued_documents', to=settings.AUTH_USER_MODEL)),
                ('organization', models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name='documents', to='api.organization')),
            ],
            options={
                'verbose_name': 'document',
                'verbose_name_plural': 'documents',
                'ordering': ['-created_at'],
            },
        ),
        migrations.CreateModel(
            name='AuditLog',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('action', models.CharField(max_length=64)),
                ('target_type', models.CharField(blank=True, max_length=64)),
                ('target_id', models.CharField(blank=True, max_length=128)),
                ('metadata', models.JSONField(blank=True, default=dict)),
                ('ip_address', models.GenericIPAddressField(blank=True, null=True)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('user', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='audit_logs', to=settings.AUTH_USER_MODEL)),
                ('organization', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='audit_logs', to='api.organization')),
            ],
            options={
                'verbose_name': "journal d'audit",
                'verbose_name_plural': "journaux d'audit",
                'ordering': ['-created_at'],
            },
        ),
        migrations.CreateModel(
            name='Transaction',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('action', models.CharField(choices=[('CERTIFY', 'Certification'), ('REVOKE', 'Revocation')], max_length=16)),
                ('tx_hash', models.CharField(db_index=True, max_length=66, unique=True)),
                ('network', models.CharField(default='Hardhat local', max_length=64)),
                ('chain_id', models.PositiveIntegerField(default=31337)),
                ('status', models.CharField(choices=[('PENDING', 'Pending'), ('CONFIRMED', 'Confirmée'), ('FAILED', 'Échouée')], db_index=True, default='PENDING', max_length=16)),
                ('block_number', models.PositiveBigIntegerField(blank=True, null=True)),
                ('from_address', models.CharField(blank=True, max_length=42)),
                ('error_message', models.TextField(blank=True)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('confirmed_at', models.DateTimeField(blank=True, null=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('document', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='transactions', to='api.document')),
            ],
            options={
                'verbose_name': 'transaction',
                'verbose_name_plural': 'transactions',
                'ordering': ['-created_at'],
            },
        ),
        migrations.AddIndex(
            model_name='document',
            index=models.Index(fields=['status', 'created_at'], name='api_documen_status_3e5585_idx'),
        ),
        migrations.AddIndex(
            model_name='document',
            index=models.Index(fields=['organization', 'status'], name='api_documen_organiz_d35d61_idx'),
        ),
        migrations.AddIndex(
            model_name='document',
            index=models.Index(fields=['issuer', 'status'], name='api_documen_issuer__c0c9ca_idx'),
        ),
        migrations.AddIndex(
            model_name='auditlog',
            index=models.Index(fields=['action', 'created_at'], name='api_auditlo_action_e69819_idx'),
        ),
        migrations.AddIndex(
            model_name='auditlog',
            index=models.Index(fields=['organization', 'created_at'], name='api_auditlo_organiz_4f46f2_idx'),
        ),
        migrations.AddIndex(
            model_name='transaction',
            index=models.Index(fields=['status', 'created_at'], name='api_transac_status_a41e3a_idx'),
        ),
        migrations.AddIndex(
            model_name='transaction',
            index=models.Index(fields=['document', 'action'], name='api_transac_documen_0717ac_idx'),
        ),
    ]
```

## API routes and views

### `backend/config/urls.py`

**Purpose:** Project URL root; mounts Django admin and the /api/ app routes.

```python
from django.contrib import admin
from django.urls import include, path

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/", include("api.urls")),
]
```

### `backend/api/urls.py`

**Purpose:** API route map for auth, health, dashboard, verification, public certificate lookup, and DRF viewsets.

```python
from django.urls import path
from rest_framework.routers import DefaultRouter

from api import views

router = DefaultRouter()
router.register("documents", views.DocumentViewSet, basename="document")
router.register("organizations", views.OrganizationViewSet, basename="organization")
router.register("users", views.UserViewSet, basename="user")
router.register("transactions", views.TransactionViewSet, basename="transaction")
router.register("audit-logs", views.AuditLogViewSet, basename="auditlog")

urlpatterns = [
    path("auth/csrf/", views.csrf_view, name="auth-csrf"),
    path("auth/session/", views.session_view, name="auth-session"),
    path("auth/login/", views.login_view, name="auth-login"),
    path("auth/logout/", views.logout_view, name="auth-logout"),
    path("auth/profile/", views.profile_view, name="auth-profile"),
    path("auth/change-password/", views.change_password_view, name="auth-change-password"),
    path("health/", views.health_view, name="health"),
    path("dashboard/stats/", views.dashboard_stats_view, name="dashboard-stats"),
    path("verify/", views.verify_view, name="public-verify"),
    path(
        "certificates/<str:reference>/",
        views.public_certificate_view,
        name="public-certificate",
    ),
    *router.urls,
]
```

### `backend/api/views.py`

**Purpose:** Main API behavior: auth/session/profile/password, health/stats, certification/retry/revoke flows, public verification/reference lookup, and admin/issuer/student viewsets.

```python
from __future__ import annotations

from datetime import datetime, timezone as dt_timezone

from django.conf import settings
from django.contrib.auth import authenticate, login, logout, update_session_auth_hash
from django.db import IntegrityError, connection
from django.db import transaction as db_transaction
from django.db.models import Count, Q
from django.middleware.csrf import get_token
from django.utils import timezone
from django.views.decorators.csrf import ensure_csrf_cookie
from rest_framework import status, viewsets
from rest_framework.decorators import action, api_view, permission_classes, throttle_classes
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle

from api.audit import log_action
from api.models import AuditLog, Document, Organization, Transaction, User
from api.permissions import IsAdminOrIssuer, IsAdminRole
from api.serializers import (
    AuditLogSerializer,
    CertifyRequestSerializer,
    ChangePasswordSerializer,
    DocumentDetailSerializer,
    DocumentListSerializer,
    OrganizationSerializer,
    OrganizationWriteSerializer,
    ProfileUpdateSerializer,
    RevokeRequestSerializer,
    TransactionSerializer,
    UserCreateSerializer,
    UserSerializer,
    UserUpdateSerializer,
    VerifyRequestSerializer,
)
from api.services import blockchain as chain

PUBLIC_STATUS_LABELS = {
    "CERTIFIE_ACTIF": "Certified actif",
    "REVOQUE": "Revoked",
    "NON_RECONNU": "Not recognized",
    "EN_ATTENTE": "Pending de confirmation",
    "ECHEC": "Failed de certification",
    "INDISPONIBLE": "Verification indisponible",
}


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _fresh_document(document: Document) -> Document:
    return (
        Document.objects.select_related("issuer", "organization", "holder", "created_by")
        .prefetch_related("transactions")
        .get(pk=document.pk)
    )


def _document_payload(document: Document) -> dict:
    return DocumentDetailSerializer(_fresh_document(document)).data


def _visible_documents(user) -> "QuerySet[Document]":
    qs = (
        Document.objects.select_related("issuer", "organization", "holder", "created_by")
        .prefetch_related("transactions")
        .order_by("-created_at")
    )
    if user.role == User.Role.ADMIN:
        return qs
    if user.role == User.Role.ISSUER:
        return qs.filter(organization=user.organization)
    if user.role == User.Role.STUDENT:
        return qs.filter(holder=user)
    return qs.none()


def _issuer_organization(user) -> Organization:
    if user.role != User.Role.ISSUER:
        raise PermissionDenied("Cette action est réservée aux émetteurs.")
    organization = user.organization
    if organization is None or not organization.is_active:
        raise ValidationError({"detail": "Votre organisation est introuvable ou désactivée."})
    if not organization.signing_address:
        raise ValidationError(
            {"detail": "Aucune adresse de signature n'est configurée pour votre organisation."}
        )
    return organization


def _signing_address_for(organization: Organization) -> str:
    signing_address = chain.current_issuer_address()
    if not signing_address:
        raise chain.BlockkchainNotConfigured(
            "La clé de signature de l'émetteur n'est pas configurée sur le serveur."
        )
    if signing_address.lower() != organization.signing_address.lower():
        raise ValidationError(
            {
                "detail": (
                    "Incohérence de configuration : la clé de signature du serveur ne correspond "
                    "pas à l'adresse de signature de l'organisation."
                )
            }
        )
    return signing_address


def _resolve_holder(organization: Organization, holder_email: str, holder_name: str):
    email = (holder_email or "").strip()
    name = (holder_name or "").strip()
    if not email:
        return None, name

    holder = User.objects.filter(
        email__iexact=email,
        role=User.Role.STUDENT,
        organization=organization,
    ).first()
    if holder is None:
        raise ValidationError(
            {"holder_email": "Aucun étudiant avec cet e-mail dans votre organisation."}
        )
    if not holder.is_active:
        raise ValidationError({"holder_email": "Ce compte étudiant est désactivé."})
    return holder, holder.full_name


def _reconcile_document(document: Document, record: chain.ChainRecord) -> Document:
    if not record.exists:
        return document

    changed_fields: list[str] = []
    if record.revoked:
        if document.status != Document.Status.REVOKED:
            document.status = Document.Status.REVOKED
            changed_fields.append("status")
        revoked_at = (
            datetime.fromtimestamp(record.revoked_at, tz=dt_timezone.utc)
            if record.revoked_at
            else timezone.now()
        )
        if document.revoked_at != revoked_at:
            document.revoked_at = revoked_at
            changed_fields.append("revoked_at")
    else:
        if document.status != Document.Status.ACTIVE:
            document.status = Document.Status.ACTIVE
            changed_fields.append("status")
        issued_at = (
            datetime.fromtimestamp(record.issued_at, tz=dt_timezone.utc)
            if record.issued_at
            else timezone.now()
        )
        if document.issued_at != issued_at:
            document.issued_at = issued_at
            changed_fields.append("issued_at")

    if changed_fields:
        document.save(update_fields=[*changed_fields, "updated_at"])
    return document


# ---------------------------------------------------------------------------
# Authentication
# ---------------------------------------------------------------------------


@api_view(["GET"])
@permission_classes([AllowAny])
@ensure_csrf_cookie
def csrf_view(request):
    return Response({"csrfToken": get_token(request)})


@api_view(["GET"])
@permission_classes([AllowAny])
@ensure_csrf_cookie
def session_view(request):
    if request.user.is_authenticated:
        return Response(
            {
                "authenticated": True,
                "user": UserSerializer(request.user).data,
                "csrfToken": get_token(request),
            }
        )
    return Response(
        {"authenticated": False, "user": None, "csrfToken": get_token(request)}
    )


@api_view(["POST"])
@permission_classes([AllowAny])
@ensure_csrf_cookie
def login_view(request):
    email = str(request.data.get("email", "")).strip().lower()
    password = str(request.data.get("password", ""))
    if not email or not password:
        return Response(
            {"detail": "Adresse e-mail et mot de passe requis."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    user = authenticate(request, username=email, password=password)
    if user is None or not user.is_active:
        log_action(
            request,
            "LOGIN_FAILED",
            metadata={"reason": "invalid_credentials"},
        )
        return Response(
            {"detail": "Identifiants invalides ou compte désactivé."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    login(request, user)
    log_action(request, "LOGIN", target_type="User", target_id=user.pk)
    return Response(
        {
            "detail": "Log in réussie.",
            "user": UserSerializer(user).data,
            "csrfToken": get_token(request),
        }
    )


login_view.csrf_exempt = False


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def logout_view(request):
    log_action(request, "LOGOUT", target_type="User", target_id=request.user.pk)
    logout(request)
    return Response(status=status.HTTP_204_NO_CONTENT)


@api_view(["GET", "PATCH"])
@permission_classes([IsAuthenticated])
def profile_view(request):
    if request.method == "PATCH":
        serializer = ProfileUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        request.user.full_name = serializer.validated_data["full_name"]
        request.user.save(update_fields=["full_name"])
        log_action(request, "PROFILE_UPDATED", target_type="User", target_id=request.user.pk)
    return Response(UserSerializer(request.user).data)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def change_password_view(request):
    serializer = ChangePasswordSerializer(data=request.data, context={"request": request})
    serializer.is_valid(raise_exception=True)
    request.user.set_password(serializer.validated_data["new_password"])
    request.user.save(update_fields=["password"])
    update_session_auth_hash(request, request.user)
    log_action(request, "PASSWORD_CHANGED", target_type="User", target_id=request.user.pk)
    return Response({"detail": "Password mis à jour."})


# ---------------------------------------------------------------------------
# Health and dashboard
# ---------------------------------------------------------------------------


@api_view(["GET"])
@permission_classes([AllowAny])
def health_view(request):
    database_ok = True
    try:
        connection.ensure_connection()
    except Exception:
        database_ok = False

    blockchain = {
        "connected": False,
        "network": settings.BLOCKCHAIN_NETWORK_NAME,
        "chain_id": settings.WEB3_CHAIN_ID,
        "contract_configured": bool(settings.CONTRACT_ADDRESS),
    }
    try:
        blockchain.update(chain.check_connection())
    except chain.BlockkchainError as exc:
        blockchain["error"] = str(exc)

    healthy = database_ok and blockchain["connected"]
    return Response(
        {
            "status": "ok" if healthy else "degraded",
            "database": database_ok,
            "blockchain": blockchain,
            "timestamp": timezone.now(),
        },
        status=status.HTTP_200_OK if healthy else status.HTTP_503_SERVICE_UNAVAILABLE,
    )


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def dashboard_stats_view(request):
    user = request.user
    documents = _visible_documents(user)
    counts = documents.aggregate(
        total=Count("id"),
        active=Count("id", filter=Q(status=Document.Status.ACTIVE)),
        revoked=Count("id", filter=Q(status=Document.Status.REVOKED)),
        pending=Count("id", filter=Q(status=Document.Status.PENDING)),
        failed=Count("id", filter=Q(status=Document.Status.FAILED)),
    )
    recent = documents.order_by("-created_at")[:5]

    payload = {
        "documents": counts,
        "recent_documents": DocumentListSerializer(recent, many=True).data,
        "role": user.role,
    }

    if user.role == User.Role.ADMIN:
        payload["organizations"] = Organization.objects.count()
        payload["active_organizations"] = Organization.objects.filter(is_active=True).count()
        payload["users"] = User.objects.count()
        payload["transactions"] = Transaction.objects.aggregate(
            total=Count("id"),
            confirmed=Count("id", filter=Q(status=Transaction.Status.CONFIRMED)),
            pending=Count("id", filter=Q(status=Transaction.Status.PENDING)),
            failed=Count("id", filter=Q(status=Transaction.Status.FAILED)),
        )
    elif user.role == User.Role.ISSUER:
        payload["students"] = User.objects.filter(
            role=User.Role.STUDENT,
            organization=user.organization,
            is_active=True,
        ).count()
    return Response(payload)


# ---------------------------------------------------------------------------
# Documents
# ---------------------------------------------------------------------------


class DocumentViewSet(viewsets.ReadOnlyModelViewSet):
    permission_classes = [IsAuthenticated]
    filterset_fields = ["status", "document_type", "organization"]
    search_fields = ["reference", "title", "holder_name", "sha256_hash"]
    ordering_fields = ["created_at", "issued_at", "status", "reference"]

    def get_queryset(self):
        return _visible_documents(self.request.user)

    def get_serializer_class(self):
        if self.action == "list":
            return DocumentListSerializer
        return DocumentDetailSerializer

    def create(self, request, *args, **kwargs):
        if request.user.role != User.Role.ISSUER:
            raise PermissionDenied("Seul un émetteur peut certifier un document.")

        serializer = CertifyRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        sha256_hash = serializer.pdf_hash

        try:
            organization = _issuer_organization(request.user)
            signing_address = _signing_address_for(organization)
            if not chain.issuer_is_authorized(signing_address):
                return Response(
                    {
                        "detail": (
                            "L'adresse de signature de votre organisation n'est pas autorisée "
                            "sur la blockchain. Contactez un administrateur."
                        )
                    },
                    status=status.HTTP_409_CONFLICT,
                )
            record = chain.get_chain_record(sha256_hash)
        except (chain.BlockkchainNotConfigured, chain.BlockkchainUnavailable) as exc:
            return Response(
                {"detail": f"Blockkchain indisponible : {exc}"},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        existing = Document.objects.filter(sha256_hash=sha256_hash).first()

        if record.exists:
            if existing is None:
                return Response(
                    {
                        "detail": "Ce document est déjà enregistré on-chain.",
                        "onchain_issuer": record.issuer,
                    },
                    status=status.HTTP_409_CONFLICT,
                )
            _reconcile_document(existing, record)
            log_action(
                request,
                "CERTIFY_ALREADY_ONCHAIN",
                target_type="Document",
                target_id=existing.reference,
                organization=existing.organization,
                metadata={"status": existing.status},
            )
            return Response(
                {
                    "detail": "Enregistrement déjà présent on-chain ; statut réconcilié.",
                    "document": _document_payload(existing),
                },
                status=status.HTTP_200_OK,
            )

        if existing and existing.status in {Document.Status.ACTIVE, Document.Status.REVOKED}:
            return Response(
                {"detail": "Ce document est déjà certifié dans CertifyChain."},
                status=status.HTTP_409_CONFLICT,
            )
        if existing and existing.status == Document.Status.PENDING:
            return Response(
                {
                    "detail": "Une certification est déjà en cours pour ce document.",
                    "document": _document_payload(existing),
                },
                status=status.HTTP_202_ACCEPTED,
            )
        if existing and existing.organization_id != organization.id:
            return Response(
                {"detail": "Ce document est déjà référencé par une autre organisation."},
                status=status.HTTP_409_CONFLICT,
            )
        if existing and existing.issuer_id != request.user.id:
            return Response(
                {"detail": "Cette certification appartient à un autre émetteur."},
                status=status.HTTP_409_CONFLICT,
            )

        holder, holder_name = _resolve_holder(
            organization,
            serializer.validated_data.get("holder_email", ""),
            serializer.validated_data.get("holder_name", ""),
        )

        if existing and existing.status == Document.Status.FAILED:
            existing.title = serializer.validated_data["title"]
            existing.document_type = serializer.validated_data["document_type"]
            existing.holder = holder
            existing.holder_name = holder_name
            existing.status = Document.Status.PENDING
            existing.save()
            document = existing
            log_action(
                request,
                "CERTIFY_RETRY",
                target_type="Document",
                target_id=document.reference,
                organization=organization,
            )
        else:
            try:
                document = Document.objects.create(
                    sha256_hash=sha256_hash,
                    title=serializer.validated_data["title"],
                    document_type=serializer.validated_data["document_type"],
                    issuer=request.user,
                    organization=organization,
                    holder=holder,
                    holder_name=holder_name,
                    created_by=request.user,
                    status=Document.Status.PENDING,
                )
            except IntegrityError:
                return Response(
                    {"detail": "Ce document est déjà référencé (conflit concurrent)."},
                    status=status.HTTP_409_CONFLICT,
                )

        log_action(
            request,
            "CERTIFY_REQUESTED",
            target_type="Document",
            target_id=document.reference,
            organization=organization,
            metadata={"document_type": document.document_type},
        )
        return _send_certification(document, request)

    @action(detail=True, methods=["post"])
    def retry(self, request, pk=None):
        document = self.get_object()
        if request.user.role != User.Role.ISSUER or document.issuer_id != request.user.pk:
            raise PermissionDenied("Seul l'émetteur à l'origine de la demande peut réessayer.")
        if document.status != Document.Status.FAILED:
            return Response(
                {"detail": "Seul un document en échec peut être réessayé."},
                status=status.HTTP_409_CONFLICT,
            )

        try:
            organization = _issuer_organization(request.user)
            signing_address = _signing_address_for(organization)
            if not chain.issuer_is_authorized(signing_address):
                return Response(
                    {"detail": "L'adresse de signature n'est plus autorisée on-chain."},
                    status=status.HTTP_409_CONFLICT,
                )
            record = chain.get_chain_record(document.sha256_hash)
        except (chain.BlockkchainNotConfigured, chain.BlockkchainUnavailable) as exc:
            return Response(
                {"detail": f"Blockkchain indisponible : {exc}"},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        if record.exists:
            _reconcile_document(document, record)
            return Response(
                {
                    "detail": "Enregistrement réconcilié depuis la blockchain.",
                    "document": _document_payload(document),
                }
            )

        document.status = Document.Status.PENDING
        document.save(update_fields=["status", "updated_at"])
        log_action(
            request,
            "CERTIFY_RETRY",
            target_type="Document",
            target_id=document.reference,
            organization=organization,
        )
        return _send_certification(document, request)

    @action(detail=True, methods=["post"])
    def revoke(self, request, pk=None):
        document = self.get_object()
        serializer = RevokeRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        reason = serializer.validated_data.get("reason", "")

        if document.status != Document.Status.ACTIVE:
            return Response(
                {"detail": "Seul un document certifié actif peut être révoqué."},
                status=status.HTTP_409_CONFLICT,
            )

        is_admin = request.user.role == User.Role.ADMIN
        if not is_admin:
            if request.user.role != User.Role.ISSUER or document.issuer_id != request.user.pk:
                raise PermissionDenied("Vous ne pouvez révoquer que vos propres documents.")
            if document.organization_id != request.user.organization_id:
                raise PermissionDenied("Ce document appartient à une autre organisation.")

        try:
            if is_admin:
                record = chain.get_chain_record(document.sha256_hash)
            else:
                organization = _issuer_organization(request.user)
                signing_address = _signing_address_for(organization)
                if not chain.issuer_is_authorized(signing_address):
                    return Response(
                        {
                            "detail": (
                                "Votre adresse n'est plus autorisée on-chain. "
                                "Un administrateur doit effectuer la révocation."
                            )
                        },
                        status=status.HTTP_409_CONFLICT,
                    )
                record = chain.get_chain_record(document.sha256_hash)
        except (chain.BlockkchainNotConfigured, chain.BlockkchainUnavailable) as exc:
            return Response(
                {"detail": f"Blockkchain indisponible : {exc}"},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        if not record.exists:
            return Response(
                {"detail": "Ce document est absent de la blockchain ; révocation impossible."},
                status=status.HTTP_409_CONFLICT,
            )
        if record.revoked:
            _reconcile_document(document, record)
            return Response(
                {
                    "detail": "Ce document est déjà révoqué on-chain.",
                    "document": _document_payload(document),
                }
            )

        try:
            if is_admin:
                tx_hash, from_address = chain.admin_revoke_hash(document.sha256_hash)
            else:
                tx_hash, from_address = chain.revoke_hash(document.sha256_hash)
        except (chain.BlockkchainNotConfigured, chain.BlockkchainUnavailable) as exc:
            return Response(
                {"detail": f"Blockkchain indisponible : {exc}"},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        except chain.BlockkchainTransactionError as exc:
            log_action(
                request,
                "REVOKE_FAILED",
                target_type="Document",
                target_id=document.reference,
                organization=document.organization,
                metadata={"error": str(exc), "reason": reason},
            )
            return Response({"detail": str(exc)}, status=status.HTTP_502_BAD_GATEWAY)

        transaction = Transaction.objects.create(
            document=document,
            action=Transaction.Action.REVOKE,
            tx_hash=tx_hash,
            network=settings.BLOCKCHAIN_NETWORK_NAME,
            chain_id=settings.WEB3_CHAIN_ID,
            status=Transaction.Status.PENDING,
            from_address=from_address,
        )
        log_action(
            request,
            "REVOKE_SUBMITTED",
            target_type="Document",
            target_id=document.reference,
            organization=document.organization,
            metadata={"tx_hash": tx_hash, "reason": reason},
        )

        try:
            receipt = chain.wait_for_receipt(tx_hash)
        except (chain.BlockkchainPending, chain.BlockkchainUnavailable) as exc:
            log_action(
                request,
                "REVOKE_PENDING",
                target_type="Document",
                target_id=document.reference,
                organization=document.organization,
                metadata={"tx_hash": tx_hash},
            )
            return Response(
                {
                    "detail": "Transaction de révocation envoyée, en attente de confirmation.",
                    "document": _document_payload(document),
                    "transaction": TransactionSerializer(transaction).data,
                    "error": str(exc),
                },
                status=status.HTTP_202_ACCEPTED,
            )
        except chain.BlockkchainTransactionError as exc:
            transaction.status = Transaction.Status.FAILED
            transaction.error_message = str(exc)
            transaction.save(update_fields=["status", "error_message", "updated_at"])
            log_action(
                request,
                "REVOKE_FAILED",
                target_type="Document",
                target_id=document.reference,
                organization=document.organization,
                metadata={"tx_hash": tx_hash, "error": str(exc)},
            )
            return Response(
                {
                    "detail": str(exc),
                    "transaction": TransactionSerializer(transaction).data,
                },
                status=status.HTTP_502_BAD_GATEWAY,
            )

        revoked_at = timezone.now()
        try:
            refreshed = chain.get_chain_record(document.sha256_hash)
            if refreshed.revoked_at:
                revoked_at = datetime.fromtimestamp(refreshed.revoked_at, tz=dt_timezone.utc)
        except chain.BlockkchainError:
            pass

        with db_transaction.atomic():
            document.status = Document.Status.REVOKED
            document.revoked_at = revoked_at
            document.save(update_fields=["status", "revoked_at", "updated_at"])
            transaction.status = Transaction.Status.CONFIRMED
            transaction.block_number = receipt["block_number"]
            transaction.from_address = receipt.get("from") or transaction.from_address
            transaction.confirmed_at = timezone.now()
            transaction.error_message = ""
            transaction.save(
                update_fields=[
                    "status",
                    "block_number",
                    "from_address",
                    "confirmed_at",
                    "error_message",
                    "updated_at",
                ]
            )

        log_action(
            request,
            "REVOKE_CONFIRMED",
            target_type="Document",
            target_id=document.reference,
            organization=document.organization,
            metadata={"tx_hash": tx_hash, "reason": reason},
        )
        return Response(
            {
                "detail": "Document révoqué et confirmation on-chain enregistrée.",
                "document": _document_payload(document),
                "transaction": TransactionSerializer(transaction).data,
            }
        )


def _send_certification(document: Document, request):
    try:
        tx_hash, from_address = chain.certify_hash(document.sha256_hash)
    except (chain.BlockkchainNotConfigured, chain.BlockkchainUnavailable) as exc:
        document.status = Document.Status.FAILED
        document.save(update_fields=["status", "updated_at"])
        log_action(
            request,
            "CERTIFY_FAILED",
            target_type="Document",
            target_id=document.reference,
            organization=document.organization,
            metadata={"error": str(exc)},
        )
        return Response(
            {"detail": f"Blockkchain indisponible : {exc}"},
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )
    except chain.BlockkchainTransactionError as exc:
        document.status = Document.Status.FAILED
        document.save(update_fields=["status", "updated_at"])
        log_action(
            request,
            "CERTIFY_FAILED",
            target_type="Document",
            target_id=document.reference,
            organization=document.organization,
            metadata={"error": str(exc)},
        )
        return Response({"detail": str(exc)}, status=status.HTTP_502_BAD_GATEWAY)

    transaction = Transaction.objects.create(
        document=document,
        action=Transaction.Action.CERTIFY,
        tx_hash=tx_hash,
        network=settings.BLOCKCHAIN_NETWORK_NAME,
        chain_id=settings.WEB3_CHAIN_ID,
        status=Transaction.Status.PENDING,
        from_address=from_address,
    )
    log_action(
        request,
        "CERTIFY_SUBMITTED",
        target_type="Document",
        target_id=document.reference,
        organization=document.organization,
        metadata={"tx_hash": tx_hash},
    )

    try:
        receipt = chain.wait_for_receipt(tx_hash)
    except (chain.BlockkchainPending, chain.BlockkchainUnavailable) as exc:
        log_action(
            request,
            "CERTIFY_PENDING",
            target_type="Document",
            target_id=document.reference,
            organization=document.organization,
            metadata={"tx_hash": tx_hash},
        )
        return Response(
            {
                "detail": (
                    "Transaction envoyée. La confirmation on-chain est en attente ; "
                    "la réconciliation mettra à jour le statut."
                ),
                "document": _document_payload(document),
                "transaction": TransactionSerializer(transaction).data,
                "error": str(exc),
            },
            status=status.HTTP_202_ACCEPTED,
        )
    except chain.BlockkchainTransactionError as exc:
        transaction.status = Transaction.Status.FAILED
        transaction.error_message = str(exc)
        transaction.save(update_fields=["status", "error_message", "updated_at"])
        document.status = Document.Status.FAILED
        document.save(update_fields=["status", "updated_at"])
        log_action(
            request,
            "CERTIFY_FAILED",
            target_type="Document",
            target_id=document.reference,
            organization=document.organization,
            metadata={"tx_hash": tx_hash, "error": str(exc)},
        )
        return Response(
            {
                "detail": str(exc),
                "document": _document_payload(document),
                "transaction": TransactionSerializer(transaction).data,
            },
            status=status.HTTP_502_BAD_GATEWAY,
        )

    issued_at = timezone.now()
    try:
        record = chain.get_chain_record(document.sha256_hash)
        if record.exists and record.issued_at:
            issued_at = datetime.fromtimestamp(record.issued_at, tz=dt_timezone.utc)
    except chain.BlockkchainError:
        pass

    with db_transaction.atomic():
        document.status = Document.Status.ACTIVE
        document.issued_at = issued_at
        document.save(update_fields=["status", "issued_at", "updated_at"])
        transaction.status = Transaction.Status.CONFIRMED
        transaction.block_number = receipt["block_number"]
        transaction.from_address = receipt.get("from") or transaction.from_address
        transaction.confirmed_at = timezone.now()
        transaction.error_message = ""
        transaction.save(
            update_fields=[
                "status",
                "block_number",
                "from_address",
                "confirmed_at",
                "error_message",
                "updated_at",
            ]
        )

    log_action(
        request,
        "CERTIFY_CONFIRMED",
        target_type="Document",
        target_id=document.reference,
        organization=document.organization,
        metadata={"tx_hash": tx_hash},
    )
    return Response(
        {
            "detail": "Document certifié et confirmation on-chain enregistrée.",
            "document": _document_payload(document),
            "transaction": TransactionSerializer(transaction).data,
        },
        status=status.HTTP_201_CREATED,
    )


# ---------------------------------------------------------------------------
# Public verification
# ---------------------------------------------------------------------------


@api_view(["POST"])
@permission_classes([AllowAny])
@throttle_classes([AnonRateThrottle])
def verify_view(request):
    serializer = VerifyRequestSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    sha256_hash = serializer.pdf_hash

    try:
        record = chain.get_chain_record(sha256_hash)
    except chain.BlockkchainError:
        return Response(
            {
                "status": "INDISPONIBLE",
                "status_label": PUBLIC_STATUS_LABELS["INDISPONIBLE"],
                "chain_verified": False,
                "detail": "La vérification blockchain est momentanément indisponible.",
            },
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )

    document = (
        Document.objects.select_related("organization", "issuer")
        .filter(sha256_hash=sha256_hash)
        .first()
    )

    if not record.exists:
        if document and document.status == Document.Status.PENDING:
            result = "EN_ATTENTE"
        elif document and document.status == Document.Status.FAILED:
            result = "ECHEC"
        else:
            result = "NON_RECONNU"
        log_action(
            request,
            "PUBLIC_VERIFY",
            target_type="Document",
            target_id=document.reference if document else "",
            organization=document.organization if document else None,
            metadata={"result": result},
        )
        return Response(
            {
                "status": result,
                "status_label": PUBLIC_STATUS_LABELS[result],
                "chain_verified": True,
                "detail": (
                    "Aucune empreinte correspondante n'est enregistrée sur la blockchain."
                    if result == "NON_RECONNU"
                    else "L'enregistrement existe hors chaîne mais n'est pas encore confirmé on-chain."
                ),
            }
        )

    if document:
        _reconcile_document(document, record)

    organization_name = document.organization.name if document else None
    if not organization_name and record.issuer:
        organization = Organization.objects.filter(signing_address__iexact=record.issuer).first()
        organization_name = organization.name if organization else None

    issued_at = (
        datetime.fromtimestamp(record.issued_at, tz=dt_timezone.utc)
        if record.issued_at
        else None
    )
    revoked_at = (
        datetime.fromtimestamp(record.revoked_at, tz=dt_timezone.utc)
        if record.revoked_at
        else None
    )
    result = "REVOQUE" if record.revoked else "CERTIFIE_ACTIF"

    log_action(
        request,
        "PUBLIC_VERIFY",
        target_type="Document",
        target_id=document.reference if document else "",
        organization=document.organization if document else None,
        metadata={"result": result},
    )

    return Response(
        {
            "status": result,
            "status_label": PUBLIC_STATUS_LABELS[result],
            "chain_verified": True,
            "document": {
                "reference": document.reference if document else None,
                "document_type": document.document_type if document else None,
                "document_type_label": document.get_document_type_display() if document else None,
                "organization_name": organization_name,
                "issued_at": issued_at,
                "revoked_at": revoked_at,
            },
            "issuer_address": record.issuer,
            "integrity": "Le fichier téléversé correspond à l'empreinte enregistrée on-chain.",
            "note": (
                "Cette vérification prouve la correspondance du fichier avec l'empreinte "
                "enregistrée, pas la véracité académique du document."
            ),
        }
    )


@api_view(["GET"])
@permission_classes([AllowAny])
def public_certificate_view(request, reference):
    document = (
        Document.objects.select_related("organization", "issuer")
        .filter(reference__iexact=str(reference).strip())
        .first()
    )
    if document is None:
        return Response(
            {"detail": "Reference inconnue dans CertifyChain."},
            status=status.HTTP_404_NOT_FOUND,
        )

    chain_verified = False
    record: chain.ChainRecord | None = None
    try:
        record = chain.get_chain_record(document.sha256_hash)
        chain_verified = True
    except chain.BlockkchainError:
        pass

    if record is not None:
        if not record.exists:
            result = "NON_RECONNU"
            issued_at = None
            revoked_at = None
        else:
            _reconcile_document(document, record)
            result = "REVOQUE" if record.revoked else "CERTIFIE_ACTIF"
            issued_at = (
                datetime.fromtimestamp(record.issued_at, tz=dt_timezone.utc)
                if record.issued_at
                else None
            )
            revoked_at = (
                datetime.fromtimestamp(record.revoked_at, tz=dt_timezone.utc)
                if record.revoked_at
                else None
            )
    else:
        result = document.status
        issued_at = document.issued_at
        revoked_at = document.revoked_at

    status_label = PUBLIC_STATUS_LABELS.get(result, document.get_status_display())
    log_action(
        request,
        "PUBLIC_REFERENCE_LOOKUP",
        target_type="Document",
        target_id=document.reference,
        organization=document.organization,
        metadata={"result": result, "chain_verified": chain_verified},
    )

    return Response(
        {
            "reference": document.reference,
            "status": result,
            "status_label": status_label,
            "document_type": document.document_type,
            "document_type_label": document.get_document_type_display(),
            "organization_name": document.organization.name,
            "issued_at": issued_at,
            "revoked_at": revoked_at,
            "chain_verified": chain_verified,
            "issuer_address": record.issuer if record and record.exists else None,
            "note": (
                "La consultation par référence vérifie l'existence de l'enregistrement, "
                "pas l'intégrité du fichier. Téléversez le PDF pour comparer son empreinte SHA-256."
            ),
        }
    )


# ---------------------------------------------------------------------------
# Administration
# ---------------------------------------------------------------------------


class OrganizationViewSet(viewsets.ModelViewSet):
    permission_classes = [IsAdminRole]
    serializer_class = OrganizationSerializer
    search_fields = ["name", "code", "signing_address"]
    ordering_fields = ["name", "created_at"]

    def get_queryset(self):
        return Organization.objects.annotate(
            user_count=Count("users", distinct=True),
            document_count=Count("documents", distinct=True),
        ).order_by("name")

    def get_serializer_class(self):
        if self.action in {"create", "update", "partial_update"}:
            return OrganizationWriteSerializer
        return OrganizationSerializer

    def create(self, request, *args, **kwargs):
        serializer = OrganizationWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        organization = serializer.save()
        log_action(
            request,
            "ORGANIZATION_CREATED",
            target_type="Organization",
            target_id=organization.pk,
            organization=organization,
            metadata={"code": organization.code},
        )
        organization = self.get_queryset().get(pk=organization.pk)
        return Response(OrganizationSerializer(organization).data, status=status.HTTP_201_CREATED)

    def update(self, request, *args, **kwargs):
        organization = self.get_object()
        serializer = OrganizationWriteSerializer(
            organization,
            data=request.data,
            partial=kwargs.get("partial", False),
        )
        serializer.is_valid(raise_exception=True)
        organization = serializer.save()
        log_action(
            request,
            "ORGANIZATION_UPDATED",
            target_type="Organization",
            target_id=organization.pk,
            organization=organization,
        )
        organization = self.get_queryset().get(pk=organization.pk)
        return Response(OrganizationSerializer(organization).data)

    @action(detail=True, methods=["post"], url_path="authorize-issuer")
    def authorize_issuer(self, request, pk=None):
        organization = self.get_object()
        if not organization.signing_address:
            return Response(
                {"detail": "Renseignez d'abord une adresse de signature pour cette organisation."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        return _issuer_authorization_action(request, organization, authorize=True)

    @action(detail=True, methods=["post"], url_path="remove-issuer")
    def remove_issuer(self, request, pk=None):
        organization = self.get_object()
        if not organization.signing_address:
            return Response(
                {"detail": "Cette organisation n'a pas d'adresse de signature."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        return _issuer_authorization_action(request, organization, authorize=False)


def _issuer_authorization_action(request, organization: Organization, *, authorize: bool):
    try:
        if authorize:
            tx_hash, from_address = chain.authorize_issuer(organization.signing_address)
        else:
            tx_hash, from_address = chain.remove_issuer(organization.signing_address)
    except (chain.BlockkchainNotConfigured, chain.BlockkchainUnavailable) as exc:
        return Response(
            {"detail": f"Blockkchain indisponible : {exc}"},
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )
    except chain.BlockkchainTransactionError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_502_BAD_GATEWAY)

    try:
        receipt = chain.wait_for_receipt(tx_hash)
    except (chain.BlockkchainPending, chain.BlockkchainUnavailable):
        return Response(
            {
                "detail": "Transaction envoyée, en attente de confirmation.",
                "tx_hash": tx_hash,
                "from_address": from_address,
            },
            status=status.HTTP_202_ACCEPTED,
        )
    except chain.BlockkchainTransactionError as exc:
        return Response({"detail": str(exc), "tx_hash": tx_hash}, status=status.HTTP_502_BAD_GATEWAY)

    log_action(
        request,
        "ISSUER_AUTHORIZED" if authorize else "ISSUER_REMOVED",
        target_type="Organization",
        target_id=organization.pk,
        organization=organization,
        metadata={"tx_hash": tx_hash, "signing_address": organization.signing_address},
    )
    return Response(
        {
            "detail": (
                "Issuer autorisé on-chain."
                if authorize
                else "Issuer retiré on-chain. Les certificats existants restent valides."
            ),
            "tx_hash": tx_hash,
            "block_number": receipt["block_number"],
        }
    )


class UserViewSet(viewsets.ModelViewSet):
    permission_classes = [IsAuthenticated]
    serializer_class = UserSerializer
    search_fields = ["email", "full_name"]
    filterset_fields = ["role", "organization", "is_active"]
    ordering_fields = ["email", "full_name", "date_joined"]

    def get_queryset(self):
        queryset = User.objects.select_related("organization").order_by("email")
        user = self.request.user
        if user.role == User.Role.ADMIN:
            return queryset
        if user.role == User.Role.ISSUER:
            return queryset.filter(role=User.Role.STUDENT, organization=user.organization)
        return queryset.filter(pk=user.pk)

    def get_serializer_class(self):
        if self.action == "create":
            return UserCreateSerializer
        if self.action in {"update", "partial_update"}:
            return UserUpdateSerializer
        return UserSerializer

    def get_permissions(self):
        if self.action in {"list", "retrieve"}:
            return [IsAdminOrIssuer()]
        return [IsAdminRole()]

    def create(self, request, *args, **kwargs):
        serializer = UserCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        log_action(
            request,
            "USER_CREATED",
            target_type="User",
            target_id=user.pk,
            organization=user.organization,
            metadata={"role": user.role},
        )
        return Response(UserSerializer(user).data, status=status.HTTP_201_CREATED)

    def update(self, request, *args, **kwargs):
        user = self.get_object()
        serializer = UserUpdateSerializer(
            user,
            data=request.data,
            partial=kwargs.get("partial", False),
        )
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        log_action(
            request,
            "USER_UPDATED",
            target_type="User",
            target_id=user.pk,
            organization=user.organization,
        )
        return Response(UserSerializer(user).data)

    def destroy(self, request, *args, **kwargs):
        user = self.get_object()
        if user.pk == request.user.pk:
            return Response(
                {"detail": "Vous ne pouvez pas désactiver votre propre compte."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        user.is_active = False
        user.save(update_fields=["is_active"])
        log_action(
            request,
            "USER_DEACTIVATED",
            target_type="User",
            target_id=user.pk,
            organization=user.organization,
        )
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=["post"], url_path="authorize-issuer")
    def authorize_issuer(self, request, pk=None):
        target = self.get_object()
        return _user_issuer_authorization(request, target, authorize=True)

    @action(detail=True, methods=["post"], url_path="remove-issuer")
    def remove_issuer(self, request, pk=None):
        target = self.get_object()
        return _user_issuer_authorization(request, target, authorize=False)


def _user_issuer_authorization(request, target: User, *, authorize: bool):
    if target.role != User.Role.ISSUER:
        return Response(
            {"detail": "Cet utilisateur n'a pas le rôle émetteur."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    organization = target.organization
    if organization is None or not organization.signing_address:
        return Response(
            {"detail": "Aucune adresse de signature n'est configurée pour son organisation."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    return _issuer_authorization_action(request, organization, authorize=authorize)


class TransactionViewSet(viewsets.ReadOnlyModelViewSet):
    permission_classes = [IsAuthenticated]
    serializer_class = TransactionSerializer
    filterset_fields = ["action", "status", "network"]
    search_fields = ["tx_hash", "document__reference"]
    ordering_fields = ["created_at", "confirmed_at", "block_number"]

    def get_queryset(self):
        queryset = Transaction.objects.select_related(
            "document", "document__organization", "document__issuer"
        ).order_by("-created_at")
        user = self.request.user
        if user.role == User.Role.ADMIN:
            return queryset
        if user.role == User.Role.ISSUER:
            return queryset.filter(document__organization=user.organization)
        if user.role == User.Role.STUDENT:
            return queryset.filter(document__holder=user)
        return queryset.none()


class AuditLogViewSet(viewsets.ReadOnlyModelViewSet):
    permission_classes = [IsAdminOrIssuer]
    serializer_class = AuditLogSerializer
    filterset_fields = ["action"]
    search_fields = ["action", "target_type", "target_id"]
    ordering_fields = ["created_at"]

    def get_queryset(self):
        queryset = AuditLog.objects.select_related("user", "organization").order_by("-created_at")
        user = self.request.user
        if user.role == User.Role.ADMIN:
            return queryset
        if user.role == User.Role.ISSUER:
            return queryset.filter(organization=user.organization)
        return queryset.none()
```

### `backend/api/serializers.py`

**Purpose:** Request/response validation and serialization for users, organizations, documents, transactions, audit logs, certification/verification inputs.

```python
from __future__ import annotations

import re

from django.conf import settings
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

from api.models import AuditLog, Document, Organization, Transaction, User
from api.services.hashing import validate_pdf_and_hash

ADDRESS_RE = re.compile(r"^0x[0-9a-fA-F]{40}$")
_MISSING = object()


class OrganizationBriefSerializer(serializers.ModelSerializer):
    class Meta:
        model = Organization
        fields = ("id", "name", "code", "signing_address", "is_active")


class UserBriefSerializer(serializers.ModelSerializer):
    role_label = serializers.CharField(source="get_role_display", read_only=True)

    class Meta:
        model = User
        fields = ("id", "email", "full_name", "role", "role_label")


class UserSerializer(serializers.ModelSerializer):
    role_label = serializers.CharField(source="get_role_display", read_only=True)
    organization = OrganizationBriefSerializer(read_only=True)

    class Meta:
        model = User
        fields = (
            "id",
            "email",
            "full_name",
            "role",
            "role_label",
            "organization",
            "is_active",
            "is_staff",
            "date_joined",
        )


class UserCreateSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, min_length=10, trim_whitespace=False)
    organization_id = serializers.IntegerField(write_only=True, required=False, allow_null=True)

    class Meta:
        model = User
        fields = ("email", "full_name", "role", "organization_id", "password")

    def validate(self, attrs):
        role = attrs.get("role")
        organization_id = attrs.get("organization_id")
        if role in {User.Role.ISSUER, User.Role.STUDENT} and not organization_id:
            raise serializers.ValidationError(
                {"organization_id": "Une organisation est requise pour ce rôle."}
            )
        if organization_id:
            try:
                organization = Organization.objects.get(pk=organization_id)
            except Organization.DoesNotExist as exc:
                raise serializers.ValidationError(
                    {"organization_id": "Organization introuvable."}
                ) from exc
            if not organization.is_active:
                raise serializers.ValidationError(
                    {"organization_id": "Cette organisation est désactivée."}
                )
            attrs["organization"] = organization
        attrs.pop("organization_id", None)

        try:
            validate_password(attrs["password"])
        except DjangoValidationError as exc:
            raise serializers.ValidationError({"password": list(exc.messages)}) from exc
        return attrs

    def create(self, validated_data):
        password = validated_data.pop("password")
        return User.objects.create_user(password=password, **validated_data)


class UserUpdateSerializer(serializers.ModelSerializer):
    organization_id = serializers.IntegerField(write_only=True, required=False, allow_null=True)

    class Meta:
        model = User
        fields = ("full_name", "organization_id", "is_active")

    def validate_organization_id(self, value):
        if value is None:
            return None
        try:
            organization = Organization.objects.get(pk=value)
        except Organization.DoesNotExist as exc:
            raise serializers.ValidationError("Organization introuvable.") from exc
        if not organization.is_active:
            raise serializers.ValidationError("Cette organisation est désactivée.")
        return value

    def update(self, instance, validated_data):
        organization_id = validated_data.pop("organization_id", _MISSING)
        for key, value in validated_data.items():
            setattr(instance, key, value)
        if organization_id is not _MISSING:
            instance.organization_id = organization_id
        instance.save()
        return instance


class OrganizationSerializer(serializers.ModelSerializer):
    user_count = serializers.IntegerField(read_only=True)
    document_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = Organization
        fields = (
            "id",
            "name",
            "code",
            "signing_address",
            "is_active",
            "user_count",
            "document_count",
            "created_at",
            "updated_at",
        )


class OrganizationWriteSerializer(serializers.ModelSerializer):
    class Meta:
        model = Organization
        fields = ("id", "name", "code", "signing_address", "is_active")

    def validate_signing_address(self, value):
        if value and not ADDRESS_RE.fullmatch(value):
            raise serializers.ValidationError(
                "Adresse Ethereum invalide (0x suivi de 40 caractères hexadécimaux)."
            )
        return value


class TransactionSerializer(serializers.ModelSerializer):
    action_label = serializers.CharField(source="get_action_display", read_only=True)
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    document_reference = serializers.CharField(source="document.reference", read_only=True)
    explorer_url = serializers.SerializerMethodField()

    class Meta:
        model = Transaction
        fields = (
            "id",
            "document",
            "document_reference",
            "action",
            "action_label",
            "tx_hash",
            "network",
            "chain_id",
            "status",
            "status_label",
            "block_number",
            "from_address",
            "error_message",
            "created_at",
            "confirmed_at",
            "explorer_url",
        )

    def get_explorer_url(self, obj):
        base = settings.BLOCKCHAIN_EXPLORER_URL.rstrip("/")
        if not base:
            return None
        return f"{base}/tx/{obj.tx_hash}"


class DocumentListSerializer(serializers.ModelSerializer):
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    document_type_label = serializers.CharField(source="get_document_type_display", read_only=True)
    organization = OrganizationBriefSerializer(read_only=True)
    issuer = UserBriefSerializer(read_only=True)
    verification_url = serializers.SerializerMethodField()

    class Meta:
        model = Document
        fields = (
            "id",
            "reference",
            "title",
            "document_type",
            "document_type_label",
            "status",
            "status_label",
            "organization",
            "issuer",
            "holder_name",
            "issued_at",
            "revoked_at",
            "created_at",
            "verification_url",
        )

    def get_verification_url(self, obj):
        return f"{settings.FRONTEND_URL}/verify?ref={obj.reference}"


class DocumentSerializer(DocumentListSerializer):
    latest_transaction = serializers.SerializerMethodField()
    has_pending_revocation = serializers.SerializerMethodField()

    class Meta(DocumentListSerializer.Meta):
        fields = DocumentListSerializer.Meta.fields + (
            "sha256_hash",
            "holder",
            "created_by",
            "updated_at",
            "latest_transaction",
            "has_pending_revocation",
        )

    def get_latest_transaction(self, obj):
        tx = next(iter(obj.transactions.all()), None)
        return TransactionSerializer(tx).data if tx else None

    def get_has_pending_revocation(self, obj):
        return any(
            tx.action == Transaction.Action.REVOKE and tx.status == Transaction.Status.PENDING
            for tx in obj.transactions.all()
        )


class DocumentDetailSerializer(DocumentSerializer):
    transactions = TransactionSerializer(many=True, read_only=True)

    class Meta(DocumentSerializer.Meta):
        fields = DocumentSerializer.Meta.fields + ("transactions",)


class AuditLogSerializer(serializers.ModelSerializer):
    user = UserBriefSerializer(read_only=True)
    organization = OrganizationBriefSerializer(read_only=True)

    class Meta:
        model = AuditLog
        fields = (
            "id",
            "user",
            "organization",
            "action",
            "target_type",
            "target_id",
            "metadata",
            "ip_address",
            "created_at",
        )


class CertifyRequestSerializer(serializers.Serializer):
    file = serializers.FileField(write_only=True)
    title = serializers.CharField(max_length=255)
    document_type = serializers.ChoiceField(choices=Document.DocumentType.choices)
    holder_email = serializers.EmailField(required=False, allow_blank=True)
    holder_name = serializers.CharField(required=False, allow_blank=True, max_length=160)

    def validate_title(self, value):
        value = value.strip()
        if len(value) < 3:
            raise serializers.ValidationError("Le titre doit contenir au moins 3 caractères.")
        return value

    def validate_file(self, value):
        sha256_hash, size = validate_pdf_and_hash(value)
        self.pdf_hash = sha256_hash
        self.pdf_size = size
        return value


class VerifyRequestSerializer(serializers.Serializer):
    file = serializers.FileField(write_only=True)

    def validate_file(self, value):
        sha256_hash, size = validate_pdf_and_hash(value)
        self.pdf_hash = sha256_hash
        self.pdf_size = size
        return value


class RevokeRequestSerializer(serializers.Serializer):
    reason = serializers.CharField(required=False, allow_blank=True, max_length=500)


class ProfileUpdateSerializer(serializers.Serializer):
    full_name = serializers.CharField(max_length=160)

    def validate_full_name(self, value):
        value = value.strip()
        if len(value) < 3:
            raise serializers.ValidationError("Le nom doit contenir au moins 3 caractères.")
        return value


class ChangePasswordSerializer(serializers.Serializer):
    current_password = serializers.CharField(write_only=True, trim_whitespace=False)
    new_password = serializers.CharField(write_only=True, min_length=10, trim_whitespace=False)

    def validate_current_password(self, value):
        user = self.context["request"].user
        if not user.check_password(value):
            raise serializers.ValidationError("Password actuel incorrect.")
        return value

    def validate_new_password(self, value):
        try:
            validate_password(value, self.context["request"].user)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(list(exc.messages)) from exc
        return value
```

## Authentication and permissions

### `backend/api/permissions.py`

**Purpose:** DRF permission classes enforcing ADMIN/ISSUER/STUDENT role access rules.

```python
from rest_framework.permissions import SAFE_METHODS, BasePermission


def role_of(user) -> str | None:
    return getattr(user, "role", None) if getattr(user, "is_authenticated", False) else None


class IsAdminRole(BasePermission):
    message = "Cette action est réservée aux administrateurs."

    def has_permission(self, request, view):
        return role_of(request.user) == "ADMIN"


class IsIssuerRole(BasePermission):
    message = "Cette action est réservée aux émetteurs."

    def has_permission(self, request, view):
        return role_of(request.user) == "ISSUER"


class IsStudentRole(BasePermission):
    message = "Cette action est réservée aux étudiants."

    def has_permission(self, request, view):
        return role_of(request.user) == "STUDENT"


class IsAdminOrIssuer(BasePermission):
    message = "Cette action est réservée aux administrateurs et aux émetteurs."

    def has_permission(self, request, view):
        return role_of(request.user) in {"ADMIN", "ISSUER"}


class IsAdminOrIssuerReadOnly(BasePermission):
    message = "Action non autorisée."

    def has_permission(self, request, view):
        role = role_of(request.user)
        if role == "ADMIN":
            return True
        return role == "ISSUER" and request.method in SAFE_METHODS
```

### `backend/api/audit.py`

**Purpose:** Audit logging helper used by auth and business actions to persist actor/target/IP/metadata events.

```python
from __future__ import annotations

from django.utils import timezone

from api.models import AuditLog, Organization, User


def client_ip(request) -> str | None:
    if request is None:
        return None
    forwarded = request.META.get("HTTP_X_FORWARDED_FOR", "")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.META.get("REMOTE_ADDR") or None


def log_action(
    request,
    action: str,
    *,
    target_type: str = "",
    target_id: str = "",
    organization: Organization | None = None,
    metadata: dict | None = None,
) -> AuditLog:
    user = getattr(request, "user", None)
    if not isinstance(user, User) or not user.is_authenticated:
        user = None
    if organization is None and user is not None:
        organization = user.organization

    return AuditLog.objects.create(
        user=user,
        organization=organization,
        action=action,
        target_type=target_type,
        target_id=str(target_id)[:128],
        metadata=metadata or {},
        ip_address=client_ip(request),
    )


def stamp() -> str:
    return timezone.now().isoformat()
```

### `frontend/src/lib/auth.tsx`

**Purpose:** Frontend auth context: loads session, stores current user, performs login/logout, refreshes CSRF-aware session state.

```tsx
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import { api, setCsrfToken } from './api'
import type { LoginResponse, SessionResponse, User } from './types'

interface AuthContextValue {
  user: User | null
  loading: boolean
  login: (email: string, password: string) => Promise<User>
  logout: () => Promise<void>
  refresh: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    try {
      const data = await api.get<SessionResponse>('/auth/session/')
      setCsrfToken(data.csrfToken)
      setUser(data.user)
    } catch {
      setUser(null)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const login = useCallback(async (email: string, password: string) => {
    const data = await api.post<LoginResponse>('/auth/login/', { email, password })
    setCsrfToken(data.csrfToken)
    setUser(data.user)
    return data.user
  }, [])

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout/')
    } finally {
      setCsrfToken(null)
      setUser(null)
    }
  }, [])

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, refresh }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth doit être utilisé dans AuthProvider.')
  }
  return context
}
```

## Frontend API integration

### `frontend/src/lib/api.ts`

**Purpose:** Frontend fetch wrapper for /api calls: cookie credentials, JSON/multipart handling, CSRF token injection, and API error normalization.

```typescript
const FIELD_LABELS: Record<string, string> = {
  detail: 'Error',
  file: 'File',
  title: 'Titre',
  document_type: 'Document type',
  holder_email: 'Holder email',
  holder_name: 'Holder name',
  email: 'Email',
  full_name: 'Full name',
  password: 'Password',
  new_password: 'New password',
  current_password: 'Password actuel',
  organization_id: 'Organization',
  name: 'Name',
  code: 'Code',
  signing_address: 'Signing address',
  reason: 'Reason',
  non_field_errors: 'Error',
}

function messageFromValue(value: unknown): string | null {
  if (typeof value === 'string') return value
  if (Array.isArray(value)) {
    const parts = value.map(messageFromValue).filter(Boolean) as string[]
    return parts.length ? parts.join(' ') : null
  }
  if (value && typeof value === 'object') {
    const nested = Object.values(value as Record<string, unknown>)
      .map(messageFromValue)
      .filter(Boolean) as string[]
    return nested.length ? nested.join(' ') : null
  }
  return null
}

export function extractErrorMessage(payload: unknown): string {
  if (!payload) return 'An error occurred.'
  if (typeof payload === 'string') return payload
  if (typeof payload !== 'object') return String(payload)

  const record = payload as Record<string, unknown>
  if (typeof record.detail === 'string') return record.detail
  const parts: string[] = []
  for (const [key, value] of Object.entries(record)) {
    if (key === 'detail') continue
    const message = messageFromValue(value)
    if (!message) continue
    const label = FIELD_LABELS[key]
    parts.push(label ? `${label}: ${message}` : message)
  }
  return parts.length ? parts.join(' · ') : 'An error occurred.'
}

export class ApiError extends Error {
  status: number
  payload: unknown

  constructor(status: number, payload: unknown) {
    super(extractErrorMessage(payload))
    this.name = 'ApiError'
    this.status = status
    this.payload = payload
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message
  if (error instanceof Error) return error.message
  return 'An unexpected error occurred.'
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null
  const prefix = `${name}=`
  const match = document.cookie.split('; ').find((row) => row.startsWith(prefix))
  if (!match) return null
  return decodeURIComponent(match.slice(prefix.length))
}

let csrfToken: string | null = null

export function setCsrfToken(token: string | null) {
  csrfToken = token
}

export async function ensureCsrfToken(): Promise<string> {
  if (csrfToken) return csrfToken
  const response = await fetch('/api/auth/csrf/', {
    credentials: 'include',
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) throw new ApiError(response.status, await response.text())
  const data = (await response.json()) as { csrfToken: string }
  csrfToken = data.csrfToken
  return data.csrfToken
}

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase()
  const headers = new Headers(options.headers)
  headers.set('Accept', 'application/json')

  const isFormData = options.body instanceof FormData
  if (options.body && !isFormData && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    const token = csrfToken ?? readCookie('csrftoken') ?? (await ensureCsrfToken())
    if (token) headers.set('X-CSRFToken', token)
  }

  const response = await fetch(`/api${path}`, {
    ...options,
    method,
    headers,
    credentials: 'include',
  })

  if (response.status === 204) {
    return undefined as T
  }

  const contentType = response.headers.get('content-type') ?? ''
  const payload: unknown = contentType.includes('application/json')
    ? await response.json()
    : await response.text()

  if (!response.ok) {
    throw new ApiError(response.status, payload)
  }
  return payload as T
}

export const api = {
  get: <T>(path: string) => apiFetch<T>(path),
  post: <T>(path: string, body?: unknown) =>
    apiFetch<T>(path, {
      method: 'POST',
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  patch: <T>(path: string, body: unknown) =>
    apiFetch<T>(path, { method: 'PATCH', body: JSON.stringify(body) }),
  delete: <T>(path: string) => apiFetch<T>(path, { method: 'DELETE' }),
  upload: <T>(path: string, formData: FormData) =>
    apiFetch<T>(path, { method: 'POST', body: formData }),
}
```

### `frontend/src/lib/types.ts`

**Purpose:** TypeScript API/domain types shared by frontend pages/components.

```typescript
export type Role = 'ADMIN' | 'ISSUER' | 'STUDENT'

export type DocumentStatus = 'PENDING' | 'ACTIVE' | 'REVOKED' | 'FAILED'

export type DocumentType =
  | 'DIPLOME'
  | 'ATTESTATION_SCOLARITE'
  | 'RELEVE_NOTES'
  | 'ATTESTATION_STAGE'
  | 'AUTRE'

export type TransactionAction = 'CERTIFY' | 'REVOKE'

export type TransactionStatus = 'PENDING' | 'CONFIRMED' | 'FAILED'

export interface OrganizationBrief {
  id: number
  name: string
  code: string
  signing_address: string
  is_active: boolean
}

export interface Organization extends OrganizationBrief {
  user_count: number
  document_count: number
  created_at: string
  updated_at: string
}

export interface User {
  id: number
  email: string
  full_name: string
  role: Role
  role_label: string
  organization: OrganizationBrief | null
  is_active: boolean
  is_staff: boolean
  date_joined: string
}

export interface UserBrief {
  id: number
  email: string
  full_name: string
  role: Role
  role_label: string
}

export interface Transaction {
  id: number
  document: number
  document_reference: string
  action: TransactionAction
  action_label: string
  tx_hash: string
  network: string
  chain_id: number
  status: TransactionStatus
  status_label: string
  block_number: number | null
  from_address: string
  error_message: string
  created_at: string
  confirmed_at: string | null
  explorer_url: string | null
}

export interface DocumentListItem {
  id: number
  reference: string
  title: string
  document_type: DocumentType
  document_type_label: string
  status: DocumentStatus
  status_label: string
  organization: OrganizationBrief
  issuer: UserBrief
  holder_name: string
  issued_at: string | null
  revoked_at: string | null
  created_at: string
  verification_url: string
}

export interface DocumentDetail extends DocumentListItem {
  sha256_hash: string
  holder: number | null
  created_by: number
  updated_at: string
  latest_transaction: Transaction | null
  has_pending_revocation: boolean
  transactions: Transaction[]
}

export interface Paginated<T> {
  count: number
  next: string | null
  previous: string | null
  results: T[]
}

export interface SessionResponse {
  authenticated: boolean
  user: User | null
  csrfToken: string
}

export interface LoginResponse {
  detail: string
  user: User
  csrfToken: string
}

export interface DashboardStats {
  role: Role
  documents: {
    total: number
    active: number
    revoked: number
    pending: number
    failed: number
  }
  recent_documents: DocumentListItem[]
  organizations: number
  active_organizations: number
  users: number
  transactions: {
    total: number
    confirmed: number
    pending: number
    failed: number
  }
  students: number
}

export interface CertifyResponse {
  detail: string
  document: DocumentDetail
  transaction: Transaction
  error: string
  onchain_issuer: string
}

export interface RevokeResponse {
  detail: string
  document: DocumentDetail
  transaction: Transaction
  error: string
}

export interface VerifyDocumentInfo {
  reference: string | null
  document_type: DocumentType | null
  document_type_label: string | null
  organization_name: string | null
  issued_at: string | null
  revoked_at: string | null
}

export interface VerifyResponse {
  status: string
  status_label: string
  chain_verified: boolean
  detail: string
  document: VerifyDocumentInfo
  issuer_address: string
  integrity: string
  note: string
}

export interface PublicCertificate {
  reference: string
  status: string
  status_label: string
  document_type: DocumentType
  document_type_label: string
  organization_name: string
  issued_at: string | null
  revoked_at: string | null
  chain_verified: boolean
  issuer_address: string | null
  note: string
}

export interface AuditLog {
  id: number
  user: UserBrief | null
  organization: OrganizationBrief | null
  action: string
  target_type: string
  target_id: string
  metadata: Record<string, unknown>
  ip_address: string | null
  created_at: string
}

export interface HealthResponse {
  status: 'ok' | 'degraded'
  database: boolean
  blockchain: {
    connected: boolean
    network: string
    chain_id: number
    block_number: number
    contract_address: string
    contract_configured: boolean
    error: string
  }
  timestamp: string
}

export interface BlockkchainActionResult {
  detail: string
  tx_hash: string
  block_number: number
  from_address: string
}
```

### `frontend/src/App.tsx`

**Purpose:** React route tree and role-based route guards wiring pages to auth context.

```tsx
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { Layout } from './components/Layout'
import { ProtectedRoute } from './components/ProtectedRoute'
import { AuthProvider } from './lib/auth'
import { ThemeProvider } from './lib/theme'
import { AuditPage } from './pages/AuditPage'
import { CertifyPage } from './pages/CertifyPage'
import { DashboardPage } from './pages/DashboardPage'
import { DocumentDetailPage } from './pages/DocumentDetailPage'
import { DocumentsPage } from './pages/DocumentsPage'
import { ExplorerPage } from './pages/ExplorerPage'
import { LandingPage } from './pages/LandingPage'
import { LoginPage } from './pages/LoginPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { OrganizationsPage } from './pages/OrganizationsPage'
import { SettingsPage } from './pages/SettingsPage'
import { StudentPage } from './pages/StudentPage'
import { UsersPage } from './pages/UsersPage'
import { VerifyPage } from './pages/VerifyPage'

export default function App() {
  return (
    <ThemeProvider>
      <BrowserRouter>
        <AuthProvider>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/verify" element={<VerifyPage />} />

            <Route element={<ProtectedRoute allowedRoles={['ADMIN','ISSUER','STUDENT']} />}>
              <Route element={<Layout />}>
                <Route path="/documents" element={<DocumentsPage />} />
                <Route path="/documents/:id" element={<DocumentDetailPage />} />
                <Route path="/explorer" element={<ExplorerPage />} />
                <Route path="/settings" element={<SettingsPage />} />

                <Route element={<ProtectedRoute allowedRoles={['ADMIN', 'ISSUER']} />}>
                  <Route path="/dashboard" element={<DashboardPage />} />
                  <Route path="/audit" element={<AuditPage />} />
                  <Route path="/users" element={<UsersPage />} />
                </Route>

                <Route element={<ProtectedRoute allowedRoles={['STUDENT']} />}>
                  <Route path="/student" element={<StudentPage />} />
                </Route>

                <Route element={<ProtectedRoute allowedRoles={['ISSUER']} />}>
                  <Route path="/certify" element={<CertifyPage />} />
                </Route>

                <Route element={<ProtectedRoute allowedRoles={['ADMIN']} />}>
                  <Route path="/organizations" element={<OrganizationsPage />} />
                </Route>
              </Route>
            </Route>

            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </AuthProvider>
      </BrowserRouter>
    </ThemeProvider>
  )
}
```

### `frontend/vite.config.ts`

**Purpose:** Vite dev config including /api proxy to local Django backend.

```typescript
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
})
```

## Blockchain deployment scripts

### `blockchain/scripts/deploy.js`

**Purpose:** Deploys CertifyChainRegistry to the selected Hardhat network and authorizes a demo issuer account; prints env values.

```javascript
import { network } from "hardhat";

async function main() {
  const { ethers } = await network.connect(process.env.HARDHAT_NETWORK ?? "localhost");
  const signers = await ethers.getSigners();

  if (signers.length < 2) {
    throw new Error("At least two signers are required: owner and issuer.");
  }

  const [owner, issuer] = signers;
  const registry = await ethers.deployContract("CertifyChainRegistry", { signer: owner });
  await registry.waitForDeployment();

  const address = await registry.getAddress();
  const tx = await registry.authorizeIssuer(issuer.address);
  await tx.wait();

  const networkInfo = await ethers.provider.getNetwork();

  console.log("CertifyChainRegistry deployed");
  console.log(`  address: ${address}`);
  console.log(`  owner:   ${owner.address}`);
  console.log(`  issuer:  ${issuer.address}`);
  console.log(`  chainId: ${networkInfo.chainId}`);
  console.log("");
  console.log("Add these values to backend/.env:");
  console.log(`CONTRACT_ADDRESS=${address}`);
  console.log(`WEB3_CHAIN_ID=${networkInfo.chainId}`);
  console.log("ISSUER_PRIVATE_KEY=<private key of the issuer account>");
  console.log("ADMIN_PRIVATE_KEY=<private key of the owner account>");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
```

### `blockchain/hardhat.config.js`

**Purpose:** Hardhat configuration (Solidity version, localhost network settings, tests).

```javascript
import { defineConfig } from "hardhat/config";
import hardhatToolboxMochaEthers from "@nomicfoundation/hardhat-toolbox-mocha-ethers";

export default defineConfig({
  plugins: [hardhatToolboxMochaEthers],
  solidity: {
    version: "0.8.24",
    settings: {
      optimizer: {
        enabled: true,
        runs: 200,
      },
    },
  },
  networks: {
    localhost: {
      type: "http",
      url: process.env.RPC_URL ?? "http://127.0.0.1:8545",
      chainId: Number(process.env.CHAIN_ID ?? 31337),
    },
  },
  test: {
    mocha: {
      timeout: 40_000,
    },
  },
});
```

### `blockchain/package.json`

**Purpose:** Blockchain package scripts/dependencies for compile, node, deploy, and tests.

```json
{
  "name": "certifychain-blockchain",
  "version": "1.0.0",
  "description": "CertifyChain Solidity registry and tests",
  "main": "index.js",
  "directories": {
    "test": "test"
  },
  "scripts": {
    "test": "hardhat test",
    "compile": "hardhat compile",
    "node": "hardhat node",
    "deploy:local": "hardhat run scripts/deploy.js --network localhost"
  },
  "keywords": [],
  "author": "",
  "license": "ISC",
  "type": "module",
  "devDependencies": {
    "@nomicfoundation/hardhat-toolbox-mocha-ethers": "^4.0.0",
    "hardhat": "^3.23.0"
  }
}
```

## Application configuration

### `backend/config/settings.py`

**Purpose:** Django settings: env loading, DB selection (SQLite/PostgreSQL), DRF/auth/CSRF/CORS/security settings, blockchain and upload config.

```python
"""Django settings for the CertifyChain academic prototype."""

from __future__ import annotations

import os
from pathlib import Path
from urllib.parse import unquote, urlparse

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")


def env_bool(name: str, default: bool = False) -> bool:
    return os.environ.get(name, str(default)).strip().lower() in {"1", "true", "yes", "on"}


def env_list(name: str, default: str = "") -> list[str]:
    raw = os.environ.get(name, default)
    return [item.strip() for item in raw.split(",") if item.strip()]


SECRET_KEY = os.environ.get(
    "DJANGO_SECRET_KEY",
    "django-insecure-certifychain-local-development-only-change-me",
)
DEBUG = env_bool("DJANGO_DEBUG", True)
ALLOWED_HOSTS = env_list("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1,testserver")

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "rest_framework",
    "corsheaders",
    "django_filters",
    "api",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"


def database_config() -> dict:
    database_url = os.environ.get("DATABASE_URL", "").strip()
    if database_url.startswith(("postgres://", "postgresql://")):
        parsed = urlparse(database_url)
        return {
            "ENGINE": "django.db.backends.postgresql",
            "NAME": unquote(parsed.path.lstrip("/")),
            "USER": unquote(parsed.username or ""),
            "PASSWORD": unquote(parsed.password or ""),
            "HOST": parsed.hostname or "localhost",
            "PORT": str(parsed.port or 5432),
            "CONN_MAX_AGE": 600,
            "OPTIONS": {"sslmode": os.environ.get("DB_SSLMODE", "require")},
        }

    if os.environ.get("DB_ENGINE", "sqlite").lower() == "postgresql":
        return {
            "ENGINE": "django.db.backends.postgresql",
            "NAME": os.environ.get("POSTGRES_DB", "certifychain"),
            "USER": os.environ.get("POSTGRES_USER", "certifychain"),
            "PASSWORD": os.environ.get("POSTGRES_PASSWORD", ""),
            "HOST": os.environ.get("POSTGRES_HOST", "127.0.0.1"),
            "PORT": os.environ.get("POSTGRES_PORT", "5432"),
            "CONN_MAX_AGE": 600,
            "OPTIONS": {"sslmode": os.environ.get("DB_SSLMODE", "prefer")},
        }

    return {
        "ENGINE": "django.db.backends.sqlite3",
        "NAME": BASE_DIR / "db.sqlite3",
    }


DATABASES = {"default": database_config()}

AUTH_USER_MODEL = "api.User"

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {
        "NAME": "django.contrib.auth.password_validation.MinimumLengthValidator",
        "OPTIONS": {"min_length": 10},
    },
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "en-us"
TIME_ZONE = "Africa/Casablanca"
USE_I18N = True
USE_TZ = True
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    "staticfiles": {"BACKEND": "whitenoise.storage.CompressedManifestStaticFilesStorage"},
}

MEDIA_URL = "media/"
MEDIA_ROOT = BASE_DIR / "media"

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "rest_framework.authentication.SessionAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": [
        "rest_framework.permissions.IsAuthenticated",
    ],
    "DEFAULT_PAGINATION_CLASS": "api.pagination.StandardResultsSetPagination",
    "PAGE_SIZE": 10,
    "DEFAULT_FILTER_BACKENDS": [
        "django_filters.rest_framework.DjangoFilterBackend",
        "rest_framework.filters.SearchFilter",
        "rest_framework.filters.OrderingFilter",
    ],
    "DEFAULT_THROTTLE_CLASSES": [
        "rest_framework.throttling.AnonRateThrottle",
        "rest_framework.throttling.UserRateThrottle",
    ],
    "DEFAULT_THROTTLE_RATES": {
        "anon": "60/min",
        "user": "300/min",
    },
    "DEFAULT_PARSER_CLASSES": [
        "rest_framework.parsers.JSONParser",
        "rest_framework.parsers.MultiPartParser",
        "rest_framework.parsers.FormParser",
    ],
}

CORS_ALLOWED_ORIGINS = env_list(
    "CORS_ALLOWED_ORIGINS",
    "http://localhost:5173,http://127.0.0.1:5173",
)
CORS_ALLOW_CREDENTIALS = True
CSRF_TRUSTED_ORIGINS = env_list(
    "CSRF_TRUSTED_ORIGINS",
    "http://localhost:5173,http://127.0.0.1:5173",
)

CSRF_COOKIE_HTTPONLY = False
CSRF_COOKIE_SAMESITE = "Lax"
CSRF_COOKIE_SECURE = env_bool("COOKIE_SECURE", False)
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Lax"
SESSION_COOKIE_SECURE = env_bool("COOKIE_SECURE", False)
SESSION_COOKIE_AGE = 60 * 60 * 8

SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
USE_X_FORWARDED_HOST = True
SECURE_SSL_REDIRECT = env_bool("SECURE_SSL_REDIRECT", False)
SECURE_CONTENT_TYPE_NOSNIFF = True
X_FRAME_OPTIONS = "DENY"
if not DEBUG:
    SECURE_HSTS_SECONDS = int(os.environ.get("SECURE_HSTS_SECONDS", "31536000"))
    SECURE_HSTS_INCLUDE_SUBDOMAINS = True
    SECURE_HSTS_PRELOAD = True

DATA_UPLOAD_MAX_MEMORY_SIZE = 6 * 1024 * 1024
FILE_UPLOAD_MAX_MEMORY_SIZE = 6 * 1024 * 1024
DATA_UPLOAD_MAX_NUMBER_FILES = 1

MAX_PDF_SIZE = int(os.environ.get("MAX_PDF_SIZE", str(5 * 1024 * 1024)))

WEB3_PROVIDER_URL = os.environ.get("WEB3_PROVIDER_URL", "http://127.0.0.1:8545")
WEB3_CHAIN_ID = int(os.environ.get("WEB3_CHAIN_ID", "31337"))
CONTRACT_ADDRESS = os.environ.get("CONTRACT_ADDRESS", "")
ISSUER_PRIVATE_KEY = os.environ.get("ISSUER_PRIVATE_KEY", "")
ADMIN_PRIVATE_KEY = os.environ.get("ADMIN_PRIVATE_KEY", "")
BLOCKCHAIN_NETWORK_NAME = os.environ.get("BLOCKCHAIN_NETWORK_NAME", "Hardhat local")
BLOCKCHAIN_EXPLORER_URL = os.environ.get("BLOCKCHAIN_EXPLORER_URL", "")
BLOCKCHAIN_TX_TIMEOUT = int(os.environ.get("BLOCKCHAIN_TX_TIMEOUT", "180"))

FRONTEND_URL = os.environ.get("FRONTEND_URL", "http://localhost:5173").rstrip("/")

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {
        "default": {"format": "[{asctime}] {levelname} {name}: {message}", "style": "{"},
    },
    "handlers": {
        "console": {"class": "logging.StreamHandler", "formatter": "default"},
    },
    "root": {"handlers": ["console"], "level": os.environ.get("LOG_LEVEL", "INFO")},
}
```

### `backend/.env.example`

**Purpose:** Environment variable template (no secrets) for backend/blockchain configuration.

```
# Django
DJANGO_DEBUG=True
DJANGO_SECRET_KEY=change-me-in-production
DJANGO_ALLOWED_HOSTS=localhost,127.0.0.1
FRONTEND_URL=http://localhost:5173

# Database: SQLite by default. Set DB_ENGINE=postgresql and fill the POSTGRES_* values
# (or provide a DATABASE_URL) to use PostgreSQL.
DB_ENGINE=sqlite
# DATABASE_URL=postgresql://user:password@host:5432/certifychain
# DB_SSLMODE=require
# POSTGRES_DB=certifychain
# POSTGRES_USER=certifychain
# POSTGRES_PASSWORD=change-me
# POSTGRES_HOST=127.0.0.1
# POSTGRES_PORT=5432

# CORS / CSRF
CORS_ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
CSRF_TRUSTED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
COOKIE_SECURE=False
SECURE_SSL_REDIRECT=False

# Blockchain
WEB3_PROVIDER_URL=http://127.0.0.1:8545
WEB3_CHAIN_ID=31337
CONTRACT_ADDRESS=
ISSUER_PRIVATE_KEY=
ADMIN_PRIVATE_KEY=
BLOCKCHAIN_NETWORK_NAME=Hardhat local
BLOCKCHAIN_EXPLORER_URL=
BLOCKCHAIN_TX_TIMEOUT=180

# Upload limit (bytes)
MAX_PDF_SIZE=5242880
```

### `backend/requirements.txt`

**Purpose:** Backend Python dependencies.

```text
Django==6.1.3
djangorestframework==3.18.3
django-cors-headers==4.9.0
django-filter==26.2
psycopg[binary]==3.3.9
web3==8.0.0
python-dotenv==1.1.1
gunicorn==27.0.1
whitenoise==6.12.0
```

### `frontend/package.json`

**Purpose:** Frontend scripts and dependencies.

```json
{
  "name": "frontend",
  "private": true,
  "version": "0.0.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc -b && vite build",
    "lint": "oxlint",
    "preview": "vite preview"
  },
  "dependencies": {
    "@tailwindcss/vite": "^4.3.5",
    "lucide-react": "^1.84.0",
    "react": "^19.3.1",
    "react-dom": "^19.3.1",
    "react-router-dom": "^7.18.7",
    "tailwindcss": "^4.3.5"
  },
  "devDependencies": {
    "@types/node": "^26.6.6",
    "@types/react": "^19.3.0",
    "@types/react-dom": "^19.3.0",
    "@vitejs/plugin-react": "^6.3.0",
    "oxlint": "^1.94.0",
    "typescript": "~7.0.2",
    "vite": "^8.4.0"
  }
}
```

### `.gitignore`

**Purpose:** Repository ignore rules for env files, DB/logs, build artifacts, and local dependencies.

```gitignore
# Environment files
.env
.env.*
!.env.example

# Python
__pycache__/
*.py[cod]
*.egg-info/
.venv/
.pytest_cache/
.mypy_cache/
.ruff_cache/
.coverage
htmlcov/

# Django
db.sqlite3
db.sqlite3-journal
staticfiles/
media/
backend/.pgdata/
backend/pg.log

# Node
node_modules/
dist/
.vite/
coverage/

# Hardhat generated files
blockchain/artifacts/
blockchain/cache/
blockchain/types/

# Logs
*.log
logs/

# OS and editor
.DS_Store
Thumbs.db
.idea/
.vscode/
*.swp
```

## Backend and blockchain tests

### `backend/api/tests.py`

**Purpose:** Django/DRF tests covering hashing, models, auth/CSRF, certification, revocation, visibility, public verification, and admin flows (blockchain mocked).

```python
from __future__ import annotations

import hashlib
from datetime import datetime, timezone as dt_timezone
from unittest.mock import patch

from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from rest_framework.exceptions import ValidationError as DRFValidationError
from rest_framework.test import APIClient

from api.models import AuditLog, Document, Organization, Transaction, User
from api.services import blockchain as chain
from api.services.hashing import sha256_hex, validate_pdf_and_hash

PDF_BYTES = (
    b"%PDF-1.4\n"
    b"1 0 obj\n<< /Type /Catalog >>\nendobj\n"
    b"trailer\n<< /Root 1 0 R >>\n"
    b"%%EOF\n"
)
PDF_HASH = hashlib.sha256(PDF_BYTES).hexdigest()
ISSUER_ADDRESS = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8"
ADMIN_ADDRESS = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266"
TX_HASH = "0x" + "1" * 64
REVOKE_TX_HASH = "0x" + "2" * 64


def not_found_record() -> chain.ChainRecord:
    return chain.ChainRecord(
        exists=False, issuer=None, issued_at=None, revoked=False, revoked_at=None
    )


def active_record() -> chain.ChainRecord:
    return chain.ChainRecord(
        exists=True,
        issuer=ISSUER_ADDRESS,
        issued_at=1_750_000_000,
        revoked=False,
        revoked_at=None,
    )


def revoked_record() -> chain.ChainRecord:
    return chain.ChainRecord(
        exists=True,
        issuer=ISSUER_ADDRESS,
        issued_at=1_750_000_000,
        revoked=True,
        revoked_at=1_750_000_500,
    )


class BaseAPITestCase(TestCase):
    def setUp(self):
        self.organization = Organization.objects.create(
            name="Institut National des Sciences Appliquées",
            code="INSA-DEMO",
            signing_address=ISSUER_ADDRESS,
        )
        self.other_organization = Organization.objects.create(
            name="Faculté de Technologie Fictive",
            code="FTF-DEMO",
            signing_address="0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC",
        )
        self.admin = User.objects.create_user(
            email="admin@certifychain.test",
            password="AdminPass123!",
            full_name="Administrateur Démo",
            role=User.Role.ADMIN,
            is_staff=True,
        )
        self.issuer = User.objects.create_user(
            email="emetteur@certifychain.test",
            password="IssuerPass123!",
            full_name="Émetteur Démo",
            role=User.Role.ISSUER,
            organization=self.organization,
        )
        self.other_issuer = User.objects.create_user(
            email="autre@certifychain.test",
            password="IssuerPass123!",
            full_name="Autre Émetteur",
            role=User.Role.ISSUER,
            organization=self.other_organization,
        )
        self.student = User.objects.create_user(
            email="etudiant@certifychain.test",
            password="StudentPass123!",
            full_name="Étudiant Démo",
            role=User.Role.STUDENT,
            organization=self.organization,
        )
        self.other_student = User.objects.create_user(
            email="etudiant2@certifychain.test",
            password="StudentPass123!",
            full_name="Autre Étudiant",
            role=User.Role.STUDENT,
            organization=self.organization,
        )
        self.client = APIClient()

    def authenticate(self, user):
        self.client.force_authenticate(user=user)

    def make_document(self, *, holder=None, status=Document.Status.ACTIVE) -> Document:
        return Document.objects.create(
            sha256_hash=PDF_HASH,
            title="Diplôme fictif",
            document_type=Document.DocumentType.DIPLOME,
            issuer=self.issuer,
            organization=self.organization,
            holder=holder or self.student,
            holder_name=(holder or self.student).full_name,
            created_by=self.issuer,
            status=status,
            issued_at=datetime(2025, 1, 1, tzinfo=dt_timezone.utc),
        )


class HashingTests(TestCase):
    def test_sha256_is_deterministic(self):
        self.assertEqual(sha256_hex(b"abc"), hashlib.sha256(b"abc").hexdigest())

    def test_valid_pdf(self):
        uploaded = SimpleUploadedFile("doc.pdf", PDF_BYTES, content_type="application/pdf")
        digest, size = validate_pdf_and_hash(uploaded)
        self.assertEqual(digest, PDF_HASH)
        self.assertEqual(size, len(PDF_BYTES))

    def test_rejects_non_pdf_content(self):
        uploaded = SimpleUploadedFile("doc.pdf", b"not a pdf", content_type="application/pdf")
        with self.assertRaises(DRFValidationError):
            validate_pdf_and_hash(uploaded)

    def test_rejects_non_pdf_extension(self):
        uploaded = SimpleUploadedFile("doc.txt", PDF_BYTES, content_type="text/plain")
        with self.assertRaises(DRFValidationError):
            validate_pdf_and_hash(uploaded)

    @override_settings(MAX_PDF_SIZE=10)
    def test_rejects_oversized_file(self):
        uploaded = SimpleUploadedFile("doc.pdf", PDF_BYTES, content_type="application/pdf")
        with self.assertRaises(DRFValidationError):
            validate_pdf_and_hash(uploaded)


class ModelTests(BaseAPITestCase):
    def test_reference_is_generated(self):
        document = self.make_document()
        self.assertTrue(document.reference.startswith("CERT-"))

    def test_hash_is_normalized_to_lowercase(self):
        document = Document.objects.create(
            sha256_hash=PDF_HASH.upper(),
            title="Test",
            document_type=Document.DocumentType.AUTRE,
            issuer=self.issuer,
            organization=self.organization,
            created_by=self.issuer,
        )
        self.assertEqual(document.sha256_hash, PDF_HASH.lower())

    def test_invalid_hash_fails_validation(self):
        document = Document(
            sha256_hash="abc",
            title="Test",
            document_type=Document.DocumentType.AUTRE,
            issuer=self.issuer,
            organization=self.organization,
            created_by=self.issuer,
        )
        with self.assertRaises(DjangoValidationError):
            document.full_clean()


class AuthTests(BaseAPITestCase):
    def test_session_anonymous(self):
        response = self.client.get("/api/auth/session/")
        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.data["authenticated"])
        self.assertIn("csrfToken", response.data)

    def test_login_and_logout(self):
        response = self.client.post(
            "/api/auth/login/",
            {"email": self.admin.email, "password": "AdminPass123!"},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["user"]["email"], self.admin.email)

        response = self.client.get("/api/auth/session/")
        self.assertTrue(response.data["authenticated"])

        response = self.client.post("/api/auth/logout/")
        self.assertEqual(response.status_code, 204)
        response = self.client.get("/api/auth/session/")
        self.assertFalse(response.data["authenticated"])

    def test_login_rejects_bad_credentials(self):
        response = self.client.post(
            "/api/auth/login/",
            {"email": self.admin.email, "password": "wrong-password"},
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("detail", response.data)

    def test_csrf_is_required_for_login(self):
        client = APIClient(enforce_csrf_checks=True)
        response = client.post(
            "/api/auth/login/",
            {"email": self.admin.email, "password": "AdminPass123!"},
            format="json",
        )
        self.assertEqual(response.status_code, 403)

        client.get("/api/auth/csrf/")
        token = client.cookies["csrftoken"].value
        response = client.post(
            "/api/auth/login/",
            {"email": self.admin.email, "password": "AdminPass123!"},
            format="json",
            HTTP_X_CSRFTOKEN=token,
        )
        self.assertEqual(response.status_code, 200)

    def test_change_password(self):
        self.authenticate(self.student)
        response = self.client.post(
            "/api/auth/change-password/",
            {"current_password": "StudentPass123!", "new_password": "NewStudentPass456!"},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.student.refresh_from_db()
        self.assertTrue(self.student.check_password("NewStudentPass456!"))


class CertificationTests(BaseAPITestCase):
    def setUp(self):
        super().setUp()
        self.authenticate(self.issuer)
        self.patches = [
            patch("api.views.chain.current_issuer_address", return_value=ISSUER_ADDRESS),
            patch("api.views.chain.issuer_is_authorized", return_value=True),
            patch("api.views.chain.get_chain_record", return_value=not_found_record()),
            patch("api.views.chain.certify_hash", return_value=(TX_HASH, ISSUER_ADDRESS)),
            patch(
                "api.views.chain.wait_for_receipt",
                return_value={"block_number": 42, "from": ISSUER_ADDRESS, "status": 1},
            ),
        ]
        for patcher in self.patches:
            patcher.start()
            self.addCleanup(patcher.stop)

    def upload(self, holder_email=None, title="Diplôme fictif"):
        data = {
            "file": SimpleUploadedFile("diplome.pdf", PDF_BYTES, content_type="application/pdf"),
            "title": title,
            "document_type": Document.DocumentType.DIPLOME,
            "holder_email": holder_email or self.student.email,
        }
        return self.client.post("/api/documents/", data, format="multipart")

    def test_issuer_certifies_document(self):
        response = self.upload()
        self.assertEqual(response.status_code, 201, response.data)
        document = Document.objects.get(sha256_hash=PDF_HASH)
        self.assertEqual(document.status, Document.Status.ACTIVE)
        self.assertEqual(document.holder, self.student)
        transaction = Transaction.objects.get(document=document)
        self.assertEqual(transaction.status, Transaction.Status.CONFIRMED)
        self.assertEqual(transaction.block_number, 42)
        self.assertTrue(AuditLog.objects.filter(action="CERTIFY_CONFIRMED").exists())

    def test_student_cannot_certify(self):
        self.authenticate(self.student)
        response = self.upload()
        self.assertEqual(response.status_code, 403)

    def test_duplicate_document_is_rejected(self):
        self.upload()
        response = self.upload()
        self.assertEqual(response.status_code, 409)

    def test_duplicate_hash_from_other_organization_is_rejected(self):
        Document.objects.create(
            sha256_hash=PDF_HASH,
            title="Déjà pris",
            document_type=Document.DocumentType.AUTRE,
            issuer=self.other_issuer,
            organization=self.other_organization,
            created_by=self.other_issuer,
            status=Document.Status.ACTIVE,
        )
        response = self.upload()
        self.assertEqual(response.status_code, 409)

    def test_holder_must_belong_to_same_organization(self):
        response = self.upload(holder_email="unknown@certifychain.test")
        self.assertEqual(response.status_code, 400)
        self.assertIn("holder_email", response.data)

    def test_revokes_active_document(self):
        document = self.make_document()
        with (
            patch("api.views.chain.get_chain_record", side_effect=[active_record(), revoked_record()]),
            patch("api.views.chain.revoke_hash", return_value=(REVOKE_TX_HASH, ISSUER_ADDRESS)),
            patch(
                "api.views.chain.wait_for_receipt",
                return_value={"block_number": 43, "from": ISSUER_ADDRESS, "status": 1},
            ),
        ):
            response = self.client.post(f"/api/documents/{document.pk}/revoke/", {}, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        document.refresh_from_db()
        self.assertEqual(document.status, Document.Status.REVOKED)
        self.assertIsNotNone(document.revoked_at)

    def test_other_issuer_cannot_revoke(self):
        document = self.make_document()
        self.authenticate(self.other_issuer)
        response = self.client.post(f"/api/documents/{document.pk}/revoke/", {}, format="json")
        self.assertIn(response.status_code, (403, 404))

    def test_admin_can_revoke_with_admin_key(self):
        document = self.make_document()
        self.authenticate(self.admin)
        with (
            patch("api.views.chain.get_chain_record", side_effect=[active_record(), revoked_record()]),
            patch("api.views.chain.admin_revoke_hash", return_value=(REVOKE_TX_HASH, ADMIN_ADDRESS)),
            patch(
                "api.views.chain.wait_for_receipt",
                return_value={"block_number": 44, "from": ADMIN_ADDRESS, "status": 1},
            ),
        ):
            response = self.client.post(f"/api/documents/{document.pk}/revoke/", {}, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        document.refresh_from_db()
        self.assertEqual(document.status, Document.Status.REVOKED)

    def test_chain_unavailable_during_submission_marks_failed(self):
        with patch(
            "api.views.chain.certify_hash",
            side_effect=chain.BlockchainUnavailable("RPC down"),
        ):
            response = self.upload()
        self.assertEqual(response.status_code, 503)
        document = Document.objects.get(sha256_hash=PDF_HASH)
        self.assertEqual(document.status, Document.Status.FAILED)

    def test_pending_transaction_returns_202(self):
        with patch(
            "api.views.chain.wait_for_receipt",
            side_effect=chain.BlockchainPending("timeout", TX_HASH),
        ):
            response = self.upload()
        self.assertEqual(response.status_code, 202)
        document = Document.objects.get(sha256_hash=PDF_HASH)
        self.assertEqual(document.status, Document.Status.PENDING)
        self.assertEqual(document.transactions.first().status, Transaction.Status.PENDING)


class VisibilityTests(BaseAPITestCase):
    def setUp(self):
        super().setUp()
        self.doc = self.make_document()
        self.other_doc = Document.objects.create(
            sha256_hash="a" * 64,
            title="Document autre étudiant",
            document_type=Document.DocumentType.AUTRE,
            issuer=self.issuer,
            organization=self.organization,
            holder=self.other_student,
            holder_name=self.other_student.full_name,
            created_by=self.issuer,
            status=Document.Status.ACTIVE,
        )

    def test_student_sees_only_own_documents(self):
        self.authenticate(self.student)
        response = self.client.get("/api/documents/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 1)
        self.assertEqual(response.data["results"][0]["reference"], self.doc.reference)

    def test_issuer_sees_organization_documents(self):
        self.authenticate(self.issuer)
        response = self.client.get("/api/documents/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 2)

    def test_anonymous_cannot_list_documents(self):
        response = self.client.get("/api/documents/")
        self.assertIn(response.status_code, (401, 403))

    def test_issuer_can_list_students_in_own_organization(self):
        self.authenticate(self.issuer)
        response = self.client.get("/api/users/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 2)
        self.assertTrue(all(row["role"] == User.Role.STUDENT for row in response.data["results"]))


class PublicVerificationTests(BaseAPITestCase):
    def setUp(self):
        super().setUp()
        self.doc = self.make_document()

    def verify(self):
        return self.client.post(
            "/api/verify/",
            {"file": SimpleUploadedFile("doc.pdf", PDF_BYTES, content_type="application/pdf")},
            format="multipart",
        )

    def test_active_document_is_verified_without_private_data(self):
        with patch("api.views.chain.get_chain_record", return_value=active_record()):
            response = self.verify()
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["status"], "CERTIFIE_ACTIF")
        self.assertEqual(response.data["document"]["reference"], self.doc.reference)
        self.assertNotIn("holder_name", response.data["document"])
        self.assertNotIn(self.student.full_name, str(response.data))
        self.assertNotIn(self.doc.title, str(response.data))

    def test_revoked_document_is_reported(self):
        with patch("api.views.chain.get_chain_record", return_value=revoked_record()):
            response = self.verify()
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["status"], "REVOQUE")

    def test_unknown_document_is_reported(self):
        with patch("api.views.chain.get_chain_record", return_value=not_found_record()):
            response = self.verify()
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["status"], "NON_RECONNU")

    def test_blockchain_unavailable_returns_503(self):
        with patch(
            "api.views.chain.get_chain_record",
            side_effect=chain.BlockchainUnavailable("down"),
        ):
            response = self.verify()
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.data["status"], "INDISPONIBLE")

    def test_reference_lookup_returns_limited_public_data(self):
        with patch("api.views.chain.get_chain_record", return_value=active_record()):
            response = self.client.get(f"/api/certificates/{self.doc.reference}/")
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["reference"], self.doc.reference)
        self.assertEqual(response.data["organization_name"], self.organization.name)
        self.assertNotIn("holder_name", response.data)
        self.assertNotIn(self.doc.title, str(response.data))

    def test_unknown_reference_returns_404(self):
        response = self.client.get("/api/certificates/CERT-9999-UNKNOWN/")
        self.assertEqual(response.status_code, 404)


class AdministrationTests(BaseAPITestCase):
    def test_admin_can_create_organization(self):
        self.authenticate(self.admin)
        response = self.client.post(
            "/api/organizations/",
            {
                "name": "Nouvelle Organisation Fictive",
                "code": "NOF-DEMO",
                "signing_address": "0x90F79bf6EB2c4f870365E785982E1f101E93b906",
                "is_active": True,
            },
            format="json",
        )
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data["code"], "NOF-DEMO")

    def test_admin_can_create_student(self):
        self.authenticate(self.admin)
        response = self.client.post(
            "/api/users/",
            {
                "email": "nouveau@certifychain.test",
                "full_name": "Nouvel Étudiant",
                "role": User.Role.STUDENT,
                "organization_id": self.organization.pk,
                "password": "StudentPass123!",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 201, response.data)
        self.assertTrue(
            User.objects.filter(email="nouveau@certifychain.test", role=User.Role.STUDENT).exists()
        )

    def test_non_admin_cannot_create_user(self):
        self.authenticate(self.issuer)
        response = self.client.post(
            "/api/users/",
            {
                "email": "interdit@certifychain.test",
                "full_name": "Interdit",
                "role": User.Role.STUDENT,
                "organization_id": self.organization.pk,
                "password": "StudentPass123!",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 403)

    def test_admin_authorizes_issuer_on_chain(self):
        self.authenticate(self.admin)
        with (
            patch("api.views.chain.authorize_issuer", return_value=(TX_HASH, ADMIN_ADDRESS)),
            patch(
                "api.views.chain.wait_for_receipt",
                return_value={"block_number": 50, "from": ADMIN_ADDRESS, "status": 1},
            ),
        ):
            response = self.client.post(f"/api/users/{self.issuer.pk}/authorize-issuer/", {}, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        self.assertTrue(AuditLog.objects.filter(action="ISSUER_AUTHORIZED").exists())

    def test_non_admin_cannot_authorize_issuer(self):
        self.authenticate(self.issuer)
        response = self.client.post(f"/api/users/{self.issuer.pk}/authorize-issuer/", {}, format="json")
        self.assertEqual(response.status_code, 403)

    def test_admin_dashboard_counts(self):
        self.make_document()
        self.authenticate(self.admin)
        response = self.client.get("/api/dashboard/stats/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["documents"]["total"], 1)
        self.assertEqual(response.data["organizations"], 2)


class HealthTests(BaseAPITestCase):
    def test_health_ok(self):
        with patch(
            "api.views.chain.check_connection",
            return_value={
                "connected": True,
                "network": "Hardhat local",
                "chain_id": 31337,
                "block_number": 1,
                "contract_address": "0x" + "a" * 40,
                "contract_configured": True,
            },
        ):
            response = self.client.get("/api/health/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["status"], "ok")

    def test_health_degraded_when_chain_down(self):
        with patch(
            "api.views.chain.check_connection",
            side_effect=chain.BlockchainUnavailable("down"),
        ):
            response = self.client.get("/api/health/")
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.data["status"], "degraded")
```

### `blockchain/test/CertifyChainRegistry.test.js`

**Purpose:** Hardhat/Mocha tests for contract authorization, certification, revocation, admin revocation, and edge cases.

```javascript
import { expect } from "chai";
import { network } from "hardhat";

const DOCUMENT_HASH = `0x${"ab".repeat(32)}`;
const OTHER_HASH = `0x${"cd".repeat(32)}`;
const ZERO_HASH = `0x${"00".repeat(32)}`;

describe("CertifyChainRegistry", function () {
  let ethers;
  let registry;
  let owner;
  let issuer;
  let otherIssuer;

  beforeEach(async function () {
    ({ ethers } = await network.connect());
    [owner, issuer, otherIssuer] = await ethers.getSigners();

    registry = await ethers.deployContract("CertifyChainRegistry", { signer: owner });
    await registry.waitForDeployment();
    await (await registry.authorizeIssuer(issuer.address)).wait();
    await (await registry.authorizeIssuer(otherIssuer.address)).wait();
  });

  it("sets the deployer as owner", async function () {
    expect(await registry.owner()).to.equal(owner.address);
  });

  it("authorizes and removes issuers", async function () {
    expect(await registry.isIssuerAuthorized(issuer.address)).to.equal(true);
    await (await registry.removeIssuer(issuer.address)).wait();
    expect(await registry.isIssuerAuthorized(issuer.address)).to.equal(false);
  });

  it("rejects issuer authorization from a non-owner", async function () {
    await expect(
      registry.connect(issuer).authorizeIssuer(otherIssuer.address),
    ).to.be.revertedWithCustomError(registry, "NotOwner");
  });

  it("certifies a document and exposes its public record", async function () {
    await expect(registry.connect(issuer).certifyDocument(DOCUMENT_HASH))
      .to.emit(registry, "DocumentCertified")
      .withArgs(DOCUMENT_HASH, issuer.address, (value) => value > 0n);

    const record = await registry.verifyDocument(DOCUMENT_HASH);
    expect(record.exists).to.equal(true);
    expect(record.issuer).to.equal(issuer.address);
    expect(record.issuedAt).to.be.greaterThan(0n);
    expect(record.revoked).to.equal(false);
    expect(record.revokedAt).to.equal(0n);
  });

  it("rejects duplicate document hashes", async function () {
    await (await registry.connect(issuer).certifyDocument(DOCUMENT_HASH)).wait();
    await expect(
      registry.connect(issuer).certifyDocument(DOCUMENT_HASH),
    ).to.be.revertedWithCustomError(registry, "DocumentAlreadyExists");
  });

  it("rejects certification by an unauthorized signer", async function () {
    const [, , , outsider] = await ethers.getSigners();
    await expect(
      registry.connect(outsider).certifyDocument(OTHER_HASH),
    ).to.be.revertedWithCustomError(registry, "NotAuthorizedIssuer");
  });

  it("rejects the zero hash", async function () {
    await expect(
      registry.connect(issuer).certifyDocument(ZERO_HASH),
    ).to.be.revertedWithCustomError(registry, "InvalidHash");
  });

  it("lets the issuing address revoke its own document", async function () {
    await (await registry.connect(issuer).certifyDocument(DOCUMENT_HASH)).wait();
    await expect(registry.connect(issuer).revokeDocument(DOCUMENT_HASH))
      .to.emit(registry, "DocumentRevoked")
      .withArgs(DOCUMENT_HASH, issuer.address, (value) => value > 0n);

    const record = await registry.verifyDocument(DOCUMENT_HASH);
    expect(record.revoked).to.equal(true);
    expect(record.revokedAt).to.be.greaterThan(0n);
  });

  it("prevents another issuer from revoking a document", async function () {
    await (await registry.connect(issuer).certifyDocument(DOCUMENT_HASH)).wait();
    await expect(
      registry.connect(otherIssuer).revokeDocument(DOCUMENT_HASH),
    ).to.be.revertedWithCustomError(registry, "NotDocumentIssuer");
  });

  it("prevents double revocation", async function () {
    await (await registry.connect(issuer).certifyDocument(DOCUMENT_HASH)).wait();
    await (await registry.connect(issuer).revokeDocument(DOCUMENT_HASH)).wait();
    await expect(
      registry.connect(issuer).revokeDocument(DOCUMENT_HASH),
    ).to.be.revertedWithCustomError(registry, "AlreadyRevoked");
  });

  it("lets the owner revoke a document administratively", async function () {
    await (await registry.connect(issuer).certifyDocument(DOCUMENT_HASH)).wait();
    await expect(registry.connect(owner).adminRevokeDocument(DOCUMENT_HASH))
      .to.emit(registry, "DocumentRevoked")
      .withArgs(DOCUMENT_HASH, owner.address, (value) => value > 0n);

    const record = await registry.verifyDocument(DOCUMENT_HASH);
    expect(record.revoked).to.equal(true);
  });

  it("blocks removed issuers from certifying and revoking", async function () {
    await (await registry.connect(issuer).certifyDocument(DOCUMENT_HASH)).wait();
    await (await registry.removeIssuer(issuer.address)).wait();

    await expect(
      registry.connect(issuer).certifyDocument(OTHER_HASH),
    ).to.be.revertedWithCustomError(registry, "NotAuthorizedIssuer");
    await expect(
      registry.connect(issuer).revokeDocument(DOCUMENT_HASH),
    ).to.be.revertedWithCustomError(registry, "NotAuthorizedIssuer");

    const record = await registry.verifyDocument(DOCUMENT_HASH);
    expect(record.exists).to.equal(true);
    expect(record.revoked).to.equal(false);
  });

  it("returns an empty record for an unknown hash", async function () {
    const record = await registry.verifyDocument(OTHER_HASH);
    expect(record.exists).to.equal(false);
    expect(record.issuer).to.equal("0x0000000000000000000000000000000000000000");
  });
});
```

### `scripts/integration_smoke_test.py`

**Purpose:** Local end-to-end smoke script against running Django+Hardhat services (not run during this audit; mutates state).

```python
"""End-to-end smoke test against a running CertifyChain backend and Hardhat node.

Usage:
    python scripts/integration_smoke_test.py

Requires the Django server on http://127.0.0.1:8000 and the local Hardhat node
with the registry deployed. Uses only the Python standard library.
"""

from __future__ import annotations

import http.cookiejar
import json
import mimetypes
import secrets
import sys
import urllib.error
import urllib.request
from pathlib import Path

BASE_URL = "http://127.0.0.1:8000"
ROOT = Path(__file__).resolve().parent.parent
ORIGINAL = ROOT / "docs" / "samples" / "specimen_diplome.pdf"
MODIFIED = ROOT / "docs" / "samples" / "specimen_diplome_modifie.pdf"
EMAIL = "emetteur@certifychain.test"
PASSWORD = "EmetteurDemo2026!"


class Session:
    def __init__(self):
        self.jar = http.cookiejar.CookieJar()
        self.opener = urllib.request.build_opener(
            urllib.request.ProxyHandler({}),
            urllib.request.HTTPCookieProcessor(self.jar),
        )
        self.csrf = ""

    def request(self, method: str, path: str, *, data=None, headers=None):
        request = urllib.request.Request(
            f"{BASE_URL}{path}",
            data=data,
            method=method,
            headers=headers or {},
        )
        try:
            with self.opener.open(request, timeout=240) as response:
                body = response.read()
                return response.status, body
        except urllib.error.HTTPError as exc:
            return exc.code, exc.read()

    def get_json(self, path: str):
        status, body = self.request("GET", path)
        return status, json.loads(body or b"{}")

    def post_json(self, path: str, payload: dict):
        body = json.dumps(payload).encode("utf-8")
        headers = {"Content-Type": "application/json"}
        if self.csrf:
            headers["X-CSRFToken"] = self.csrf
        status, raw = self.request("POST", path, data=body, headers=headers)
        return status, json.loads(raw or b"{}")

    def post_multipart(self, path: str, fields: dict, file_field: str, file_path: Path):
        boundary = f"----CertifyChain{secrets.token_hex(8)}"
        chunks: list[bytes] = []
        for name, value in fields.items():
            chunks.append(f"--{boundary}\r\n".encode())
            chunks.append(f'Content-Disposition: form-data; name="{name}"\r\n\r\n'.encode())
            chunks.append(str(value).encode("utf-8"))
            chunks.append(b"\r\n")
        content_type = mimetypes.guess_type(file_path.name)[0] or "application/pdf"
        chunks.append(f"--{boundary}\r\n".encode())
        chunks.append(
            (
                f'Content-Disposition: form-data; name="{file_field}"; '
                f'filename="{file_path.name}"\r\n'
                f"Content-Type: {content_type}\r\n\r\n"
            ).encode()
        )
        chunks.append(file_path.read_bytes())
        chunks.append(b"\r\n")
        chunks.append(f"--{boundary}--\r\n".encode())
        body = b"".join(chunks)
        headers = {"Content-Type": f"multipart/form-data; boundary={boundary}"}
        if self.csrf:
            headers["X-CSRFToken"] = self.csrf
        status, raw = self.request("POST", path, data=body, headers=headers)
        return status, json.loads(raw or b"{}")


def show(label: str, status: int, payload):
    print(f"\n=== {label} (HTTP {status}) ===")
    print(json.dumps(payload, indent=2, ensure_ascii=False, default=str))


def main() -> int:
    session = Session()

    status, payload = session.get_json("/api/auth/csrf/")
    session.csrf = payload.get("csrfToken", "")
    print(f"CSRF cookie acquired: {bool(session.csrf)} (HTTP {status})")

    status, payload = session.post_json(
        "/api/auth/login/", {"email": EMAIL, "password": PASSWORD}
    )
    show("Login", status, payload)
    if status != 200:
        return 1
    session.csrf = payload.get("csrfToken", session.csrf)

    fields = {
        "title": "Diplôme fictif de démonstration",
        "document_type": "DIPLOME",
        "holder_email": "etudiant@certifychain.test",
    }
    status, payload = session.post_multipart("/api/documents/", fields, "file", ORIGINAL)
    show("Certification", status, payload)
    if status not in {200, 201}:
        return 1

    document = payload["document"]
    reference = document["reference"]
    document_id = document["id"]

    status, payload = session.post_multipart("/api/verify/", {}, "file", ORIGINAL)
    show("Verify original PDF", status, payload)

    status, payload = session.post_multipart("/api/verify/", {}, "file", MODIFIED)
    show("Verify modified PDF", status, payload)

    status, payload = session.get_json(f"/api/certificates/{reference}/")
    show("Reference lookup", status, payload)

    status, payload = session.post_json(
        f"/api/documents/{document_id}/revoke/",
        {"reason": "Test d'intégration — révocation fictive"},
    )
    show("Revocation", status, payload)
    if status not in {200, 201}:
        return 1

    status, payload = session.post_multipart("/api/verify/", {}, "file", ORIGINAL)
    show("Verify after revocation", status, payload)
    if payload.get("status") != "REVOQUE":
        print("Expected REVOQUE after revocation.")
        return 1

    print("\nSmoke test completed successfully.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
```
