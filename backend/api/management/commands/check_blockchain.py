from __future__ import annotations

from django.core.management.base import BaseCommand
from django.db.models import Max

from api.models import Document, Transaction
from api.services import blockchain as chain


class Command(BaseCommand):
    help = "Read-only blockchain/DB sync diagnostic for CertifyChain."

    def handle(self, *args, **options):
        try:
            info = chain.check_connection()
        except chain.BlockchainError as exc:
            self.stderr.write(self.style.ERROR(f"Blockchain check failed: {exc}"))
            return

        for key in [
            "connected",
            "network",
            "chain_id",
            "block_number",
            "contract_address",
            "contract_configured",
            "contract_deployed",
            "contract_available",
            "error",
        ]:
            self.stdout.write(f"{key}: {info.get(key)}")

        confirmed = Transaction.objects.filter(status=Transaction.Status.CONFIRMED)
        pending = Transaction.objects.filter(status=Transaction.Status.PENDING)
        active_docs = Document.objects.filter(status=Document.Status.ACTIVE)
        max_block = confirmed.aggregate(m=Max("block_number"))["m"]
        self.stdout.write(f"db.confirmed_transactions: {confirmed.count()}")
        self.stdout.write(f"db.pending_transactions: {pending.count()}")
        self.stdout.write(f"db.active_documents: {active_docs.count()}")
        self.stdout.write(f"db.max_confirmed_block: {max_block}")

        if info.get("connected") and info.get("contract_available") and max_block is not None:
            if int(info.get("block_number") or 0) < int(max_block):
                self.stdout.write(self.style.WARNING(
                    "STALE LOCAL STATE: chain block height is lower than confirmed DB records. "
                    "After a local Hardhat restart, redeploy and re-certify demo data, or run an explicit local reset procedure with approval."
                ))
            else:
                self.stdout.write(self.style.SUCCESS("Chain height is consistent with confirmed DB records."))
        elif info.get("connected") and not info.get("contract_available"):
            self.stdout.write(self.style.WARNING(
                "CONTRACT UNAVAILABLE: RPC is reachable but no contract is deployed at the configured address."
            ))
