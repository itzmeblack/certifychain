from __future__ import annotations

from datetime import datetime, timezone as dt_timezone

from django.core.management.base import BaseCommand
from django.utils import timezone

from api.models import Document, Transaction
from api.services import blockchain as chain


class Command(BaseCommand):
    help = "Réconcilie les transactions en attente avec l'état réel de la blockchain."

    def add_arguments(self, parser):
        parser.add_argument(
            "--limit",
            type=int,
            default=100,
            help="Namebre maximum de transactions à examiner (défaut : 100).",
        )

    def handle(self, *args, **options):
        try:
            status_info = chain.check_connection()
        except chain.BlockchainError as exc:
            self.stderr.write(self.style.ERROR(f"Blockchain unavailable: {exc}"))
            return
        if not status_info.get("contract_available"):
            self.stderr.write(
                self.style.ERROR(
                    "Contract is not available at the configured address. "
                    f"{status_info.get('error') or ''} "
                    "If this is a local Hardhat restart, redeploy the contract, then rerun reconciliation or use an explicit demo reset procedure."
                )
            )
            return

        from django.db.models import Max

        max_block = Transaction.objects.filter(status=Transaction.Status.CONFIRMED).aggregate(m=Max("block_number"))["m"]
        chain_block = status_info.get("block_number")
        if max_block is not None and chain_block is not None and int(chain_block) < int(max_block):
            self.stdout.write(self.style.WARNING(
                "Warning: local chain block height is lower than confirmed DB records. "
                "This indicates a restarted local chain; on-chain records may be missing. "
                "Do not delete DB records automatically. Use an explicit local demo reset/reseed procedure after approval."
            ))

        pending = (
            Transaction.objects.filter(status=Transaction.Status.PENDING)
            .select_related("document")
            .order_by("created_at")[: options["limit"]]
        )
        examined = 0
        updated = 0

        for transaction in pending:
            examined += 1
            document = transaction.document
            try:
                record = chain.get_chain_record(document.sha256_hash)
            except chain.BlockchainError as exc:
                self.stdout.write(self.style.WARNING(f"{transaction.tx_hash}: ignorAce ({exc})"))
                continue

            try:
                receipt = chain.get_transaction_receipt(transaction.tx_hash)
            except chain.BlockchainError:
                receipt = None

            if receipt and receipt.get("status") == 0:
                transaction.status = Transaction.Status.FAILED
                transaction.error_message = "Transaction rejetée on-chain."
                transaction.save(update_fields=["status", "error_message", "updated_at"])
                if transaction.action == Transaction.Action.CERTIFY:
                    document.status = Document.Status.FAILED
                document.save(update_fields=["status", "updated_at"])
                updated += 1
                self.stdout.write(self.style.WARNING(f"{transaction.tx_hash}: échec confirmé"))
                continue

            if transaction.action == Transaction.Action.CERTIFY and record.exists:
                document.status = (
                    Document.Status.REVOKED if record.revoked else Document.Status.ACTIVE
                )
                if record.issued_at:
                    document.issued_at = datetime.fromtimestamp(
                        record.issued_at, tz=dt_timezone.utc
                    )
                if record.revoked and record.revoked_at:
                    document.revoked_at = datetime.fromtimestamp(
                        record.revoked_at, tz=dt_timezone.utc
                    )
                document.save()
                transaction.status = Transaction.Status.CONFIRMED
                transaction.confirmed_at = timezone.now()
                if receipt:
                    transaction.block_number = receipt.get("block_number")
                    transaction.from_address = receipt.get("from") or transaction.from_address
                transaction.error_message = ""
                transaction.save()
                updated += 1
                self.stdout.write(
                    self.style.SUCCESS(f"{transaction.tx_hash}: certification confirmée")
                )
                continue

            if transaction.action == Transaction.Action.REVOKE and record.revoked:
                document.status = Document.Status.REVOKED
                if record.revoked_at:
                    document.revoked_at = datetime.fromtimestamp(
                        record.revoked_at, tz=dt_timezone.utc
                    )
                document.save(update_fields=["status", "revoked_at", "updated_at"])
                transaction.status = Transaction.Status.CONFIRMED
                transaction.confirmed_at = timezone.now()
                if receipt:
                    transaction.block_number = receipt.get("block_number")
                    transaction.from_address = receipt.get("from") or transaction.from_address
                transaction.error_message = ""
                transaction.save()
                updated += 1
                self.stdout.write(
                    self.style.SUCCESS(f"{transaction.tx_hash}: révocation confirmée")
                )

        self.stdout.write(
            self.style.SUCCESS(
                f"Réconciliation terminée : {examined} examinée(s), {updated} mise(s) à jour."
            )
        )
