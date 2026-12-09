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
