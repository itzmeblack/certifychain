from django.urls import path
from rest_framework.routers import DefaultRouter

from api import views

router = DefaultRouter()
router.register("documents", views.DocumentViewSet, basename="document")
router.register("organizations", views.OrganizationViewSet, basename="organization")
router.register("users", views.UserViewSet, basename="user")
router.register("transactions", views.TransactionViewSet, basename="transaction")
router.register("audit-logs", views.AuditLogViewSet, basename="auditlog")

urlpatterns = [
    path("auth/csrf/", views.csrf_view, name="auth-csrf"),
    path("auth/session/", views.session_view, name="auth-session"),
    path("auth/login/", views.login_view, name="auth-login"),
    path("auth/logout/", views.logout_view, name="auth-logout"),
    path("auth/profile/", views.profile_view, name="auth-profile"),
    path("auth/change-password/", views.change_password_view, name="auth-change-password"),
    path("health/", views.health_view, name="health"),
    path("health/live/", views.health_live_view, name="health-live"),
    path("health/ready/", views.health_view, name="health-ready"),
    path("dashboard/stats/", views.dashboard_stats_view, name="dashboard-stats"),
    path("verify/", views.verify_view, name="public-verify"),
    path(
        "certificates/<str:reference>/",
        views.public_certificate_view,
        name="public-certificate",
    ),
    *router.urls,
]
