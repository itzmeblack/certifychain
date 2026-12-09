from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin

from api.models import AuditLog, Document, Organization, Transaction, User


@admin.register(User)
class UserAdmin(BaseUserAdmin):
    ordering = ("email",)
    list_display = ("email", "full_name", "role", "organization", "is_active", "is_staff")
    list_filter = ("role", "is_active", "is_staff", "organization")
    search_fields = ("email", "full_name")
    fieldsets = (
        (None, {"fields": ("email", "password")}),
        ("Profil", {"fields": ("full_name", "role", "organization")}),
        ("Permissions", {"fields": ("is_active", "is_staff", "is_superuser", "groups", "user_permissions")}),
        ("Dates", {"fields": ("last_login", "date_joined")}),
    )
    add_fieldsets = (
        (
            None,
            {
                "classes": ("wide",),
                "fields": ("email", "full_name", "role", "organization", "password1", "password2"),
            },
        ),
    )


@admin.register(Organization)
class OrganizationAdmin(admin.ModelAdmin):
    list_display = ("name", "code", "signing_address", "is_active", "created_at")
    list_filter = ("is_active",)
    search_fields = ("name", "code", "signing_address")


@admin.register(Document)
class DocumentAdmin(admin.ModelAdmin):
    list_display = ("reference", "title", "document_type", "status", "organization", "issuer", "issued_at")
    list_filter = ("status", "document_type", "organization")
    search_fields = ("reference", "title", "holder_name", "sha256_hash")
    readonly_fields = ("reference", "sha256_hash", "created_at", "updated_at")
    raw_id_fields = ("issuer", "holder", "created_by")


@admin.register(Transaction)
class TransactionAdmin(admin.ModelAdmin):
    list_display = ("tx_hash", "action", "status", "document", "block_number", "created_at")
    list_filter = ("action", "status", "network")
    search_fields = ("tx_hash", "document__reference")
    readonly_fields = ("tx_hash", "block_number", "created_at", "updated_at", "confirmed_at")
    raw_id_fields = ("document",)


@admin.register(AuditLog)
class AuditLogAdmin(admin.ModelAdmin):
    list_display = ("created_at", "action", "user", "organization", "target_type", "target_id")
    list_filter = ("action", "target_type")
    search_fields = ("action", "target_id", "user__email")
    readonly_fields = ("created_at",)
