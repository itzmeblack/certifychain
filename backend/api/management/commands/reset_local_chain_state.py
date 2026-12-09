from __future__ import annotations

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.db.models import Max
from django.utils import timezone

from api.models import Document, Transaction
from api.services import blockchain as chain


class Command(BaseCommand):
    help = (
        "Safe local recovery helper for Hardhat restarts. "
        "By default it performs a dry run. It never deletes DB rows."
    )

    def add_arguments(self, parser):
        parser.add_argument("--apply", action="store_true", help="Apply changes. Without this flag, dry-run only.")
        parser.add_argument(
            "--mark-stale",
            action="store_true",
            help="Mark confirmed tx/docs as FAILED when on-chain record is missing after a local chain reset.",
        )
        parser.add_argument("--limit", type=int, default=200, help="Max records to inspect.")

    def handle(self, *args, **options):
        apply = options["apply"]
        mark_stale = options["mark_stale"]
        limit = options["limit"]

        try:
            info = chain.check_connection()
        except chain.BlockchainError as exc:
            raise CommandError(f"Blockchain unavailable: {exc}") from exc

        self.stdout.write(f"connected={info.get('connected')} contract_available={info.get('contract_available')} block={info.get('block_number')}")
        if not info.get("contract_available"):
            raise CommandError(
                "Contract is not available. Redeploy the local contract before running recovery. "
                f"Detail: {info.get('error')}"
            )

        max_block = Transaction.objects.filter(status=Transaction.Status.CONFIRMED).aggregate(m=Max("block_number"))["m"]
        chain_block = int(info.get("block_number") or 0)
        stale_chain = max_block is not None and chain_block < int(max_block)
        self.stdout.write(f"db_max_confirmed_block={max_block} chain_block={chain_block} stale_chain={stale_chain}")

        qs = (
            Transaction.objects.filter(status=Transaction.Status.CONFIRMED, action=Transaction.Action.CERTIFY)
            .select_related("document")
            .order_by("-created_at")[:limit]
        )
        missing = []
        for tx in qs:
            doc = tx.document
            try:
                record = chain.get_chain_record(doc.sha256_hash)
            except chain.BlockchainError as exc:
                self.stdout.write(self.style.WARNING(f"skip tx={tx.tx_hash}: cannot read chain record ({exc})"))
                continue
            if not record.exists:
                missing.append((tx, doc))

        self.stdout.write(f"missing_onchain_records={len(missing)} (checked {min(qs.count(), limit)})")
        for tx, doc in missing[:20]:
            self.stdout.write(f" - {doc.reference} tx={tx.tx_hash[:16]}... doc_status={doc.status}")

        if not mark_stale:
            self.stdout.write(self.style.WARNING("Dry-run only. No changes applied. Re-run with --mark-stale --apply to mark stale CONFIRMED records as FAILED when on-chain proof is missing."))
            return
        if not apply:
            self.stdout.write(self.style.WARNING("Dry-run: --mark-stale was requested but --apply was not set. No changes applied."))
            return
        if not missing:
            self.stdout.write(self.style.SUCCESS("No missing on-chain records found. No changes applied."))
            return
        if not stale_chain:
            self.stdout.write(self.style.WARNING(
                "Chain height is not behind DB, but confirmed records are missing on-chain. "
                "This can happen after a local Hardhat restart followed by new activity. "
                "Proceeding only because --mark-stale --apply was explicitly requested."
            ))

        now = timezone.now()
        changed = 0
        with transaction.atomic():
            for tx, doc in missing:
                tx.status = Transaction.Status.FAILED
                tx.error_message = "Local chain reset detected: on-chain record missing. Re-certify after redeploy."
                tx.confirmed_at = None
                tx.save(update_fields=["status", "error_message", "confirmed_at", "updated_at"])
                doc.status = Document.Status.FAILED
                doc.issued_at = None
                doc.revoked_at = None
                doc.updated_at = now
                doc.save(update_fields=["status", "issued_at", "revoked_at", "updated_at"])
                changed += 1
        self.stdout.write(self.style.SUCCESS(f"Marked {changed} stale document(s)/transaction(s) as FAILED. No rows deleted."))
