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
