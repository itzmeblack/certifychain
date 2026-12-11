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
        raise chain.BlockchainNotConfigured(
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


def _health_payload():
    database_ok = True
    database_error = None
    try:
        connection.ensure_connection()
    except Exception as exc:
        database_ok = False
        database_error = str(exc)

    blockchain = {
        "connected": False,
        "network": settings.BLOCKCHAIN_NETWORK_NAME,
        "chain_id": settings.WEB3_CHAIN_ID,
        "contract_address": settings.CONTRACT_ADDRESS,
        "contract_configured": bool(settings.CONTRACT_ADDRESS and chain.Web3.is_address(settings.CONTRACT_ADDRESS)),
        "contract_deployed": False,
        "contract_available": False,
        "error": None,
    }
    try:
        blockchain.update(chain.check_connection())
    except chain.BlockchainError as exc:
        blockchain["error"] = str(exc)
    except Exception as exc:
        blockchain["error"] = f"Unexpected blockchain health error: {exc}"

    blockchain_ok = (
        blockchain.get("connected") is True
        and blockchain.get("contract_configured") is True
        and blockchain.get("contract_deployed") is True
        and blockchain.get("contract_available") is True
    )
    warnings: list[str] = []
    stale_chain_state = False
    if database_ok:
        try:
            if blockchain.get("connected") and not blockchain.get("contract_available"):
                confirmed_txs = Transaction.objects.filter(status=Transaction.Status.CONFIRMED).count()
                active_docs = Document.objects.filter(status=Document.Status.ACTIVE).count()
                if confirmed_txs or active_docs:
                    warnings.append(
                        "Blockchain contract is unavailable but the database contains confirmed/certified records. "
                        "This can happen after a local Hardhat restart. Redeploy the contract and reconcile, or use an explicit demo reset command."
                    )
            if blockchain.get("connected") and blockchain.get("contract_available"):
                from django.db.models import Max

                max_block = Transaction.objects.filter(status=Transaction.Status.CONFIRMED).aggregate(
                    m=Max("block_number")
                )["m"]
                chain_block = blockchain.get("block_number")
                if max_block is not None and chain_block is not None and int(chain_block) < int(max_block):
                    stale_chain_state = True
                    warnings.append(
                        "Blockchain block height is lower than confirmed transaction records in DB. "
                        "This usually means the local chain was restarted. On-chain records may be missing even if the contract is deployed."
                    )
        except Exception as exc:
            warnings.append(f"Unable to evaluate DB/blockchain consistency: {exc}")
    overall_ok = database_ok and blockchain_ok and not stale_chain_state
    payload = {
        "status": "ok" if overall_ok else "degraded",
        "live": True,
        "ready": overall_ok,
        "database": database_ok,
        "database_ok": database_ok,
        "database_error": database_error,
        "blockchain": blockchain,
        "warnings": warnings,
        "timestamp": timezone.now(),
    }
    return payload, overall_ok


@api_view(["GET"])
@permission_classes([AllowAny])
def health_view(request):
    payload, overall_ok = _health_payload()
    return Response(payload, status=status.HTTP_200_OK if overall_ok else status.HTTP_503_SERVICE_UNAVAILABLE)


@api_view(["GET"])
@permission_classes([AllowAny])
def health_live_view(request):
    # Liveness: process is responding. DB status is reported but does not block container liveness.
    database_ok = True
    try:
        connection.ensure_connection()
    except Exception:
        database_ok = False
    return Response(
        {
            "status": "ok" if database_ok else "degraded",
            "live": True,
            "database_ok": database_ok,
            "timestamp": timezone.now(),
        },
        status=status.HTTP_200_OK,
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
        except (chain.BlockchainNotConfigured, chain.BlockchainUnavailable) as exc:
            return Response(
                {"detail": f"Blockchain indisponible : {exc}"},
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
        except (chain.BlockchainNotConfigured, chain.BlockchainUnavailable) as exc:
            return Response(
                {"detail": f"Blockchain indisponible : {exc}"},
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
        except (chain.BlockchainNotConfigured, chain.BlockchainUnavailable) as exc:
            return Response(
                {"detail": f"Blockchain indisponible : {exc}"},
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
        except (chain.BlockchainNotConfigured, chain.BlockchainUnavailable) as exc:
            return Response(
                {"detail": f"Blockchain indisponible : {exc}"},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        except chain.BlockchainTransactionError as exc:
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
        except (chain.BlockchainPending, chain.BlockchainUnavailable) as exc:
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
        except chain.BlockchainTransactionError as exc:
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
        except chain.BlockchainError:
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
    except (chain.BlockchainNotConfigured, chain.BlockchainUnavailable) as exc:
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
            {"detail": f"Blockchain indisponible : {exc}"},
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )
    except chain.BlockchainTransactionError as exc:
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
    except (chain.BlockchainPending, chain.BlockchainUnavailable) as exc:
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
    except chain.BlockchainTransactionError as exc:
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
    except chain.BlockchainError:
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
    except chain.BlockchainError:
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
    except chain.BlockchainError:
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
    except (chain.BlockchainNotConfigured, chain.BlockchainUnavailable) as exc:
        return Response(
            {"detail": f"Blockchain indisponible : {exc}"},
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )
    except chain.BlockchainTransactionError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_502_BAD_GATEWAY)

    try:
        receipt = chain.wait_for_receipt(tx_hash)
    except (chain.BlockchainPending, chain.BlockchainUnavailable):
        return Response(
            {
                "detail": "Transaction envoyée, en attente de confirmation.",
                "tx_hash": tx_hash,
                "from_address": from_address,
            },
            status=status.HTTP_202_ACCEPTED,
        )
    except chain.BlockchainTransactionError as exc:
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
