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
