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
