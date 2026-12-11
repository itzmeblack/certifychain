from __future__ import annotations

import logging
import re
from dataclasses import dataclass

import requests
from django.conf import settings
from eth_account import Account
from hexbytes import HexBytes
from web3 import Web3
from web3.exceptions import (
    ContractCustomError,
    ContractLogicError,
    ContractPanicError,
    PersistentConnectionError,
    ProviderConnectionError,
    TimeExhausted,
)

from api.contracts.registry_abi import REGISTRY_ABI

logger = logging.getLogger(__name__)

_TRANSPORT_ERRORS = (
    ProviderConnectionError,
    PersistentConnectionError,
    requests.RequestException,
    OSError,
    TimeoutError,
)
_REVERT_ERRORS = (ContractLogicError, ContractCustomError, ContractPanicError)
_URL_RE = re.compile(r"https?://[^\s'\"<>]+", re.IGNORECASE)


class BlockchainError(Exception):
    """Base class for blockchain integration failures."""


class BlockchainNotConfigured(BlockchainError):
    """Raised when required environment settings are missing."""


class BlockchainUnavailable(BlockchainError):
    """Raised when the RPC endpoint cannot be reached."""


class BlockchainTransactionError(BlockchainError):
    """Raised when a transaction is rejected or reverts."""

    def __init__(self, message: str, tx_hash: str | None = None):
        super().__init__(message)
        self.tx_hash = tx_hash


class BlockchainPending(BlockchainError):
    """Raised when a sent transaction is not mined before the timeout."""

    def __init__(self, message: str, tx_hash: str):
        super().__init__(message)
        self.tx_hash = tx_hash


# Backward-compatible aliases for earlier misspelled names.
BlockkchainError = BlockchainError
BlockkchainNotConfigured = BlockchainNotConfigured
BlockkchainUnavailable = BlockchainUnavailable
BlockkchainTransactionError = BlockchainTransactionError
BlockkchainPending = BlockchainPending


@dataclass(frozen=True)
class ChainRecord:
    exists: bool
    issuer: str | None
    issued_at: int | None
    revoked: bool
    revoked_at: int | None


def _web3() -> Web3:
    if not settings.WEB3_PROVIDER_URL:
        raise BlockchainNotConfigured("WEB3_PROVIDER_URL n'est pas configurAc.")
    return Web3(
        Web3.HTTPProvider(
            settings.WEB3_PROVIDER_URL,
            request_kwargs={"timeout": 20},
        )
    )


def _contract(w3: Web3):
    if not settings.CONTRACT_ADDRESS:
        raise BlockchainNotConfigured("CONTRACT_ADDRESS n'est pas configurAc.")
    if not Web3.is_address(settings.CONTRACT_ADDRESS):
        raise BlockchainNotConfigured("CONTRACT_ADDRESS est invalide.")
    _require_expected_chain(w3)
    return w3.eth.contract(
        address=Web3.to_checksum_address(settings.CONTRACT_ADDRESS),
        abi=REGISTRY_ABI,
    )


def _require_connected(w3: Web3) -> None:
    try:
        if not w3.is_connected():
            raise BlockchainUnavailable("Le noeud blockchain est injoignable.")
    except BlockchainUnavailable:
        raise
    except Exception as exc:
        raise BlockchainUnavailable("Le noeud blockchain est injoignable.") from exc


def _require_expected_chain(w3: Web3) -> int:
    try:
        chain_id = int(w3.eth.chain_id)
    except Exception as exc:
        raise BlockchainUnavailable("RPC network could not be identified.") from exc
    if chain_id != settings.WEB3_CHAIN_ID:
        raise BlockchainUnavailable("RPC network does not match the configured chain ID.")
    return chain_id


def _private_key(setting_name: str, label: str) -> str:
    value = getattr(settings, setting_name, "")
    if not value:
        raise BlockchainNotConfigured(f"La clAc {label} n'est pas configurAce sur le serveur.")
    try:
        Account.from_key(value)
    except Exception as exc:
        raise BlockchainNotConfigured(f"La clAc {label} est invalide.") from exc
    return value


def check_connection() -> dict:
    w3 = _web3()
    _require_connected(w3)
    contract_configured = bool(settings.CONTRACT_ADDRESS and Web3.is_address(settings.CONTRACT_ADDRESS))
    chain_id = int(w3.eth.chain_id)
    chain_matches = chain_id == settings.WEB3_CHAIN_ID
    contract_deployed = False
    contract_available = False
    issuer_authorized = False
    if not chain_matches:
        contract_error = "RPC network does not match the configured chain ID."
    elif not contract_configured:
        contract_error = "Registry contract address is missing or invalid."
    else:
        contract_error = None
        try:
            address = Web3.to_checksum_address(settings.CONTRACT_ADDRESS)
            contract_deployed = bool(w3.eth.get_code(address))
            if contract_deployed:
                registry = _contract(w3)
                registry.functions.verifyDocument(bytes(32)).call()
                issuer = current_issuer_address()
                issuer_authorized = bool(
                    issuer and registry.functions.isIssuerAuthorized(issuer).call()
                )
                contract_available = True
                if not issuer_authorized:
                    contract_error = "The configured issuer cannot sign for this registry."
            else:
                contract_error = "No contract bytecode found at configured address."
        except Exception:
            contract_error = "Registry contract could not be validated."

    return {
        "connected": True,
        "network": settings.BLOCKCHAIN_NETWORK_NAME,
        "chain_id": chain_id,
        "chain_matches": chain_matches,
        "block_number": int(w3.eth.block_number),
        "contract_address": settings.CONTRACT_ADDRESS if contract_configured else "",
        "contract_configured": contract_configured,
        "contract_deployed": contract_deployed,
        "contract_available": contract_available,
        "issuer_authorized": issuer_authorized,
        "error": contract_error,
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
        raise BlockchainUnavailable("Impossible de lire l'autorisation de l'Ã©metteur.") from exc


def get_chain_record(sha256_hash: str) -> ChainRecord:
    w3 = _web3()
    _require_connected(w3)
    contract = _contract(w3)
    try:
        result = contract.functions.verifyDocument(bytes.fromhex(sha256_hash)).call()
    except Exception as exc:
        raise BlockchainUnavailable("Impossible de lire l'enregistrement blockchain.") from exc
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

    chain_id = _require_expected_chain(w3)
    account = Account.from_key(private_key)
    sender = account.address

    try:
        fn.call({"from": sender})
    except Exception as exc:
        _raise_for_tx_step(exc, "Simulation de la transaction impossible sur la blockchain.")

    try:
        gas_estimate = fn.estimate_gas({"from": sender})
    except Exception as exc:
        _raise_for_tx_step(exc, "Simulation de la transaction impossible sur la blockchain.")

    try:
        tx = fn.build_transaction(
            {
                "from": sender,
                "nonce": w3.eth.get_transaction_count(sender, "pending"),
                "chainId": chain_id,
                "gas": int(gas_estimate * 1.25),
                "gasPrice": w3.eth.gas_price,
            }
        )
    except Exception as exc:
        _raise_for_tx_step(exc, "Preparation de la transaction impossible sur la blockchain.")

    try:
        signed = account.sign_transaction(tx)
        raw = getattr(signed, "raw_transaction", None)
        if raw is None:
            raw = getattr(signed, "rawTransaction")
        tx_hash = w3.eth.send_raw_transaction(raw)
    except Exception as exc:
        _raise_for_tx_step(exc, "Envoi de la transaction impossible sur la blockchain.")

    return tx_hash.hex(), sender


def get_transaction_receipt(tx_hash: str) -> dict | None:
    w3 = _web3()
    _require_connected(w3)
    try:
        receipt = w3.eth.get_transaction_receipt(HexBytes(tx_hash))
    except Exception as exc:
        raise BlockchainUnavailable("Impossible de lire le recu de transaction.") from exc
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
        raise BlockchainPending(
            "La transaction a ete envoyee mais n'est pas encore confirmee. "
            "Elle sera rÃ©conciliÃ©e automatiquement.",
            tx_hash,
        ) from exc
    except Exception as exc:
        raise BlockchainUnavailable("Impossible de lire le recu de transaction.") from exc

    if int(receipt.status) != 1:
        raise BlockchainTransactionError("La transaction a ete rejetee par la blockchain.", tx_hash)

    return {
        "block_number": int(receipt.blockNumber),
        "from": receipt["from"],
        "status": int(receipt.status),
    }


def certify_hash(sha256_hash: str) -> tuple[str, str]:
    w3 = _web3()
    contract = _contract(w3)
    key = _private_key("ISSUER_PRIVATE_KEY", "de l'Ã©metteur")
    return _sign_and_send(contract.functions.certifyDocument(bytes.fromhex(sha256_hash)), key)


def revoke_hash(sha256_hash: str) -> tuple[str, str]:
    w3 = _web3()
    contract = _contract(w3)
    key = _private_key("ISSUER_PRIVATE_KEY", "de l'Ã©metteur")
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


def _sanitize_error_text(text: str) -> str:
    """Redact RPC URLs and configured secrets before returning error details."""
    cleaned = text
    for secret in (
        getattr(settings, "WEB3_PROVIDER_URL", ""),
        getattr(settings, "ISSUER_PRIVATE_KEY", ""),
        getattr(settings, "ADMIN_PRIVATE_KEY", ""),
    ):
        if secret:
            cleaned = cleaned.replace(secret, "[redacted]")
    cleaned = _URL_RE.sub("[redacted-url]", cleaned)
    return " ".join(cleaned.split())


def _is_revert_error(exc: Exception) -> bool:
    return isinstance(exc, _REVERT_ERRORS) or "execution reverted" in str(exc).lower()


def _raise_for_tx_step(exc: Exception, fallback_message: str) -> None:
    if isinstance(exc, _TRANSPORT_ERRORS):
        logger.warning("Blockchain RPC transport error (%s).", type(exc).__name__)
        raise BlockchainUnavailable("Le noeud blockchain est injoignable.") from exc
    if _is_revert_error(exc):
        raise BlockchainTransactionError(_clean_revert_message(exc)) from exc
    logger.warning("Blockchain transaction step failed (%s).", type(exc).__name__)
    raise BlockchainTransactionError(fallback_message) from exc


def _clean_revert_message(exc: Exception) -> str:
    if _is_revert_error(exc):
        sanitized = _sanitize_error_text(str(exc))
        if sanitized:
            return f"La blockchain a refuse l'operation : {sanitized}"
        return "La blockchain a refuse l'operation."
    return "Simulation de la transaction impossible sur la blockchain."


