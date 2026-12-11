from __future__ import annotations

import hashlib
from datetime import datetime, timezone as dt_timezone
from unittest.mock import patch

import requests
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from eth_account import Account
from rest_framework.exceptions import ValidationError as DRFValidationError
from rest_framework.test import APIClient
from web3.exceptions import ContractLogicError

from api.models import AuditLog, Document, Organization, Transaction, User
from api.services import blockchain as chain
from api.services.hashing import sha256_hex, validate_pdf_and_hash

PDF_BYTES = (
    b"%PDF-1.4\n"
    b"1 0 obj\n<< /Type /Catalog >>\nendobj\n"
    b"trailer\n<< /Root 1 0 R >>\n"
    b"%%EOF\n"
)
PDF_HASH = hashlib.sha256(PDF_BYTES).hexdigest()
ISSUER_ADDRESS = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8"
ADMIN_ADDRESS = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266"
TX_HASH = "0x" + "1" * 64
REVOKE_TX_HASH = "0x" + "2" * 64


def not_found_record() -> chain.ChainRecord:
    return chain.ChainRecord(
        exists=False, issuer=None, issued_at=None, revoked=False, revoked_at=None
    )


def active_record() -> chain.ChainRecord:
    return chain.ChainRecord(
        exists=True,
        issuer=ISSUER_ADDRESS,
        issued_at=1_750_000_000,
        revoked=False,
        revoked_at=None,
    )


def revoked_record() -> chain.ChainRecord:
    return chain.ChainRecord(
        exists=True,
        issuer=ISSUER_ADDRESS,
        issued_at=1_750_000_000,
        revoked=True,
        revoked_at=1_750_000_500,
    )


class BaseAPITestCase(TestCase):
    def setUp(self):
        self.organization = Organization.objects.create(
            name="Institut National des Sciences Appliquées",
            code="INSA-DEMO",
            signing_address=ISSUER_ADDRESS,
        )
        self.other_organization = Organization.objects.create(
            name="Faculté de Technologie Fictive",
            code="FTF-DEMO",
            signing_address="0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC",
        )
        self.admin = User.objects.create_user(
            email="admin@certifychain.test",
            password="AdminPass123!",
            full_name="Administrateur Démo",
            role=User.Role.ADMIN,
            is_staff=True,
        )
        self.issuer = User.objects.create_user(
            email="emetteur@certifychain.test",
            password="IssuerPass123!",
            full_name="Émetteur Démo",
            role=User.Role.ISSUER,
            organization=self.organization,
        )
        self.other_issuer = User.objects.create_user(
            email="autre@certifychain.test",
            password="IssuerPass123!",
            full_name="Autre Émetteur",
            role=User.Role.ISSUER,
            organization=self.other_organization,
        )
        self.student = User.objects.create_user(
            email="etudiant@certifychain.test",
            password="StudentPass123!",
            full_name="Étudiant Démo",
            role=User.Role.STUDENT,
            organization=self.organization,
        )
        self.other_student = User.objects.create_user(
            email="etudiant2@certifychain.test",
            password="StudentPass123!",
            full_name="Autre Étudiant",
            role=User.Role.STUDENT,
            organization=self.organization,
        )
        self.client = APIClient()

    def authenticate(self, user):
        self.client.force_authenticate(user=user)

    def make_document(self, *, holder=None, status=Document.Status.ACTIVE) -> Document:
        return Document.objects.create(
            sha256_hash=PDF_HASH,
            title="Diplôme fictif",
            document_type=Document.DocumentType.DIPLOME,
            issuer=self.issuer,
            organization=self.organization,
            holder=holder or self.student,
            holder_name=(holder or self.student).full_name,
            created_by=self.issuer,
            status=status,
            issued_at=datetime(2025, 1, 1, tzinfo=dt_timezone.utc),
        )


class HashingTests(TestCase):
    def test_sha256_is_deterministic(self):
        self.assertEqual(sha256_hex(b"abc"), hashlib.sha256(b"abc").hexdigest())

    def test_valid_pdf(self):
        uploaded = SimpleUploadedFile("doc.pdf", PDF_BYTES, content_type="application/pdf")
        digest, size = validate_pdf_and_hash(uploaded)
        self.assertEqual(digest, PDF_HASH)
        self.assertEqual(size, len(PDF_BYTES))

    def test_rejects_non_pdf_content(self):
        uploaded = SimpleUploadedFile("doc.pdf", b"not a pdf", content_type="application/pdf")
        with self.assertRaises(DRFValidationError):
            validate_pdf_and_hash(uploaded)

    def test_rejects_non_pdf_extension(self):
        uploaded = SimpleUploadedFile("doc.txt", PDF_BYTES, content_type="text/plain")
        with self.assertRaises(DRFValidationError):
            validate_pdf_and_hash(uploaded)

    @override_settings(MAX_PDF_SIZE=10)
    def test_rejects_oversized_file(self):
        uploaded = SimpleUploadedFile("doc.pdf", PDF_BYTES, content_type="application/pdf")
        with self.assertRaises(DRFValidationError):
            validate_pdf_and_hash(uploaded)


class ModelTests(BaseAPITestCase):
    def test_reference_is_generated(self):
        document = self.make_document()
        self.assertTrue(document.reference.startswith("CERT-"))

    def test_hash_is_normalized_to_lowercase(self):
        document = Document.objects.create(
            sha256_hash=PDF_HASH.upper(),
            title="Test",
            document_type=Document.DocumentType.AUTRE,
            issuer=self.issuer,
            organization=self.organization,
            created_by=self.issuer,
        )
        self.assertEqual(document.sha256_hash, PDF_HASH.lower())

    def test_invalid_hash_fails_validation(self):
        document = Document(
            sha256_hash="abc",
            title="Test",
            document_type=Document.DocumentType.AUTRE,
            issuer=self.issuer,
            organization=self.organization,
            created_by=self.issuer,
        )
        with self.assertRaises(DjangoValidationError):
            document.full_clean()


class AuthTests(BaseAPITestCase):
    def test_session_anonymous(self):
        response = self.client.get("/api/auth/session/")
        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.data["authenticated"])
        self.assertIn("csrfToken", response.data)

    def test_login_and_logout(self):
        response = self.client.post(
            "/api/auth/login/",
            {"email": self.admin.email, "password": "AdminPass123!"},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["user"]["email"], self.admin.email)

        response = self.client.get("/api/auth/session/")
        self.assertTrue(response.data["authenticated"])

        response = self.client.post("/api/auth/logout/")
        self.assertEqual(response.status_code, 204)
        response = self.client.get("/api/auth/session/")
        self.assertFalse(response.data["authenticated"])

    def test_login_rejects_bad_credentials(self):
        response = self.client.post(
            "/api/auth/login/",
            {"email": self.admin.email, "password": "wrong-password"},
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("detail", response.data)

    def test_csrf_is_required_for_login(self):
        client = APIClient(enforce_csrf_checks=True)
        response = client.post(
            "/api/auth/login/",
            {"email": self.admin.email, "password": "AdminPass123!"},
            format="json",
        )
        self.assertEqual(response.status_code, 403)

        client.get("/api/auth/csrf/")
        token = client.cookies["csrftoken"].value
        response = client.post(
            "/api/auth/login/",
            {"email": self.admin.email, "password": "AdminPass123!"},
            format="json",
            HTTP_X_CSRFTOKEN=token,
        )
        self.assertEqual(response.status_code, 200)

    def test_change_password(self):
        self.authenticate(self.student)
        response = self.client.post(
            "/api/auth/change-password/",
            {"current_password": "StudentPass123!", "new_password": "NewStudentPass456!"},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.student.refresh_from_db()
        self.assertTrue(self.student.check_password("NewStudentPass456!"))


class CertificationTests(BaseAPITestCase):
    def setUp(self):
        super().setUp()
        self.authenticate(self.issuer)
        self.patches = [
            patch("api.views.chain.current_issuer_address", return_value=ISSUER_ADDRESS),
            patch("api.views.chain.issuer_is_authorized", return_value=True),
            patch("api.views.chain.get_chain_record", return_value=not_found_record()),
            patch("api.views.chain.certify_hash", return_value=(TX_HASH, ISSUER_ADDRESS)),
            patch(
                "api.views.chain.wait_for_receipt",
                return_value={"block_number": 42, "from": ISSUER_ADDRESS, "status": 1},
            ),
        ]
        for patcher in self.patches:
            patcher.start()
            self.addCleanup(patcher.stop)

    def upload(self, holder_email=None, title="Diplôme fictif"):
        data = {
            "file": SimpleUploadedFile("diplome.pdf", PDF_BYTES, content_type="application/pdf"),
            "title": title,
            "document_type": Document.DocumentType.DIPLOME,
            "holder_email": holder_email or self.student.email,
        }
        return self.client.post("/api/documents/", data, format="multipart")

    def test_issuer_certifies_document(self):
        response = self.upload()
        self.assertEqual(response.status_code, 201, response.data)
        document = Document.objects.get(sha256_hash=PDF_HASH)
        self.assertEqual(document.status, Document.Status.ACTIVE)
        self.assertEqual(document.holder, self.student)
        transaction = Transaction.objects.get(document=document)
        self.assertEqual(transaction.status, Transaction.Status.CONFIRMED)
        self.assertEqual(transaction.block_number, 42)
        self.assertTrue(AuditLog.objects.filter(action="CERTIFY_CONFIRMED").exists())

    def test_student_cannot_certify(self):
        self.authenticate(self.student)
        response = self.upload()
        self.assertEqual(response.status_code, 403)

    def test_duplicate_document_is_rejected(self):
        self.upload()
        response = self.upload()
        self.assertEqual(response.status_code, 409)

    def test_duplicate_hash_from_other_organization_is_rejected(self):
        Document.objects.create(
            sha256_hash=PDF_HASH,
            title="Déjà pris",
            document_type=Document.DocumentType.AUTRE,
            issuer=self.other_issuer,
            organization=self.other_organization,
            created_by=self.other_issuer,
            status=Document.Status.ACTIVE,
        )
        response = self.upload()
        self.assertEqual(response.status_code, 409)

    def test_holder_must_belong_to_same_organization(self):
        response = self.upload(holder_email="unknown@certifychain.test")
        self.assertEqual(response.status_code, 400)
        self.assertIn("holder_email", response.data)

    def test_revokes_active_document(self):
        document = self.make_document()
        with (
            patch("api.views.chain.get_chain_record", side_effect=[active_record(), revoked_record()]),
            patch("api.views.chain.revoke_hash", return_value=(REVOKE_TX_HASH, ISSUER_ADDRESS)),
            patch(
                "api.views.chain.wait_for_receipt",
                return_value={"block_number": 43, "from": ISSUER_ADDRESS, "status": 1},
            ),
        ):
            response = self.client.post(f"/api/documents/{document.pk}/revoke/", {}, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        document.refresh_from_db()
        self.assertEqual(document.status, Document.Status.REVOKED)
        self.assertIsNotNone(document.revoked_at)

    def test_other_issuer_cannot_revoke(self):
        document = self.make_document()
        self.authenticate(self.other_issuer)
        response = self.client.post(f"/api/documents/{document.pk}/revoke/", {}, format="json")
        self.assertIn(response.status_code, (403, 404))

    def test_admin_can_revoke_with_admin_key(self):
        document = self.make_document()
        self.authenticate(self.admin)
        with (
            patch("api.views.chain.get_chain_record", side_effect=[active_record(), revoked_record()]),
            patch("api.views.chain.admin_revoke_hash", return_value=(REVOKE_TX_HASH, ADMIN_ADDRESS)),
            patch(
                "api.views.chain.wait_for_receipt",
                return_value={"block_number": 44, "from": ADMIN_ADDRESS, "status": 1},
            ),
        ):
            response = self.client.post(f"/api/documents/{document.pk}/revoke/", {}, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        document.refresh_from_db()
        self.assertEqual(document.status, Document.Status.REVOKED)

    def test_chain_unavailable_during_submission_marks_failed(self):
        with patch(
            "api.views.chain.certify_hash",
            side_effect=chain.BlockchainUnavailable("RPC down"),
        ):
            response = self.upload()
        self.assertEqual(response.status_code, 503)
        document = Document.objects.get(sha256_hash=PDF_HASH)
        self.assertEqual(document.status, Document.Status.FAILED)

    def test_pending_transaction_returns_202(self):
        with patch(
            "api.views.chain.wait_for_receipt",
            side_effect=chain.BlockchainPending("timeout", TX_HASH),
        ):
            response = self.upload()
        self.assertEqual(response.status_code, 202)
        document = Document.objects.get(sha256_hash=PDF_HASH)
        self.assertEqual(document.status, Document.Status.PENDING)
        self.assertEqual(document.transactions.first().status, Transaction.Status.PENDING)


class VisibilityTests(BaseAPITestCase):
    def setUp(self):
        super().setUp()
        self.doc = self.make_document()
        self.other_doc = Document.objects.create(
            sha256_hash="a" * 64,
            title="Document autre étudiant",
            document_type=Document.DocumentType.AUTRE,
            issuer=self.issuer,
            organization=self.organization,
            holder=self.other_student,
            holder_name=self.other_student.full_name,
            created_by=self.issuer,
            status=Document.Status.ACTIVE,
        )

    def test_student_sees_only_own_documents(self):
        self.authenticate(self.student)
        response = self.client.get("/api/documents/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 1)
        self.assertEqual(response.data["results"][0]["reference"], self.doc.reference)

    def test_issuer_sees_organization_documents(self):
        self.authenticate(self.issuer)
        response = self.client.get("/api/documents/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 2)

    def test_anonymous_cannot_list_documents(self):
        response = self.client.get("/api/documents/")
        self.assertIn(response.status_code, (401, 403))

    def test_issuer_can_list_students_in_own_organization(self):
        self.authenticate(self.issuer)
        response = self.client.get("/api/users/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 2)
        self.assertTrue(all(row["role"] == User.Role.STUDENT for row in response.data["results"]))


class PublicVerificationTests(BaseAPITestCase):
    def setUp(self):
        super().setUp()
        self.doc = self.make_document()

    def verify(self):
        return self.client.post(
            "/api/verify/",
            {"file": SimpleUploadedFile("doc.pdf", PDF_BYTES, content_type="application/pdf")},
            format="multipart",
        )

    def test_active_document_is_verified_without_private_data(self):
        with patch("api.views.chain.get_chain_record", return_value=active_record()):
            response = self.verify()
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["status"], "CERTIFIE_ACTIF")
        self.assertEqual(response.data["document"]["reference"], self.doc.reference)
        self.assertNotIn("holder_name", response.data["document"])
        self.assertNotIn(self.student.full_name, str(response.data))
        self.assertNotIn(self.doc.title, str(response.data))

    def test_revoked_document_is_reported(self):
        with patch("api.views.chain.get_chain_record", return_value=revoked_record()):
            response = self.verify()
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["status"], "REVOQUE")

    def test_unknown_document_is_reported(self):
        with patch("api.views.chain.get_chain_record", return_value=not_found_record()):
            response = self.verify()
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["status"], "NON_RECONNU")

    def test_blockchain_unavailable_returns_503(self):
        with patch(
            "api.views.chain.get_chain_record",
            side_effect=chain.BlockchainUnavailable("down"),
        ):
            response = self.verify()
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.data["status"], "INDISPONIBLE")

    def test_reference_lookup_returns_limited_public_data(self):
        with patch("api.views.chain.get_chain_record", return_value=active_record()):
            response = self.client.get(f"/api/certificates/{self.doc.reference}/")
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["reference"], self.doc.reference)
        self.assertEqual(response.data["organization_name"], self.organization.name)
        self.assertNotIn("holder_name", response.data)
        self.assertNotIn(self.doc.title, str(response.data))

    def test_unknown_reference_returns_404(self):
        response = self.client.get("/api/certificates/CERT-9999-UNKNOWN/")
        self.assertEqual(response.status_code, 404)


class AdministrationTests(BaseAPITestCase):
    def test_admin_can_create_organization(self):
        self.authenticate(self.admin)
        response = self.client.post(
            "/api/organizations/",
            {
                "name": "Nouvelle Organisation Fictive",
                "code": "NOF-DEMO",
                "signing_address": "0x90F79bf6EB2c4f870365E785982E1f101E93b906",
                "is_active": True,
            },
            format="json",
        )
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data["code"], "NOF-DEMO")

    def test_admin_can_create_student(self):
        self.authenticate(self.admin)
        response = self.client.post(
            "/api/users/",
            {
                "email": "nouveau@certifychain.test",
                "full_name": "Nouvel Étudiant",
                "role": User.Role.STUDENT,
                "organization_id": self.organization.pk,
                "password": "StudentPass123!",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 201, response.data)
        self.assertTrue(
            User.objects.filter(email="nouveau@certifychain.test", role=User.Role.STUDENT).exists()
        )

    def test_non_admin_cannot_create_user(self):
        self.authenticate(self.issuer)
        response = self.client.post(
            "/api/users/",
            {
                "email": "interdit@certifychain.test",
                "full_name": "Interdit",
                "role": User.Role.STUDENT,
                "organization_id": self.organization.pk,
                "password": "StudentPass123!",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 403)

    def test_admin_authorizes_issuer_on_chain(self):
        self.authenticate(self.admin)
        with (
            patch("api.views.chain.authorize_issuer", return_value=(TX_HASH, ADMIN_ADDRESS)),
            patch(
                "api.views.chain.wait_for_receipt",
                return_value={"block_number": 50, "from": ADMIN_ADDRESS, "status": 1},
            ),
        ):
            response = self.client.post(f"/api/users/{self.issuer.pk}/authorize-issuer/", {}, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        self.assertTrue(AuditLog.objects.filter(action="ISSUER_AUTHORIZED").exists())

    def test_non_admin_cannot_authorize_issuer(self):
        self.authenticate(self.issuer)
        response = self.client.post(f"/api/users/{self.issuer.pk}/authorize-issuer/", {}, format="json")
        self.assertEqual(response.status_code, 403)

    def test_admin_dashboard_counts(self):
        self.make_document()
        self.authenticate(self.admin)
        response = self.client.get("/api/dashboard/stats/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["documents"]["total"], 1)
        self.assertEqual(response.data["organizations"], 2)


class HealthTests(BaseAPITestCase):
    def test_health_ok(self):
        with patch(
            "api.views.chain.check_connection",
            return_value={
                "connected": True,
                "network": "Hardhat local",
                "chain_id": 31337,
                "block_number": 1,
                "contract_address": "0x" + "a" * 40,
                "contract_configured": True,
                "contract_deployed": True,
                "contract_available": True,
                "issuer_authorized": True,
                "error": None,
            },
        ):
            response = self.client.get("/api/health/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["status"], "ok")
        self.assertTrue(response.data["blockchain"]["contract_available"])

    def test_health_degraded_when_chain_down(self):
        with patch(
            "api.views.chain.check_connection",
            side_effect=chain.BlockchainUnavailable("down"),
        ):
            response = self.client.get("/api/health/")
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.data["status"], "degraded")

    def test_health_degraded_when_contract_missing(self):
        with patch(
            "api.views.chain.check_connection",
            return_value={
                "connected": True,
                "network": "Hardhat local",
                "chain_id": 31337,
                "block_number": 0,
                "contract_address": "0x" + "a" * 40,
                "contract_configured": True,
                "contract_deployed": False,
                "contract_available": False,
                "error": "No contract bytecode found at configured address.",
            },
        ):
            response = self.client.get("/api/health/")
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.data["status"], "degraded")
        self.assertFalse(response.data["blockchain"]["contract_available"])

    @override_settings(CONTRACT_ADDRESS="private configuration value")
    def test_health_does_not_return_dependency_exception_details(self):
        private_detail = "private database or RPC configuration"
        with (
            patch("api.views.connection.ensure_connection", side_effect=RuntimeError(private_detail)),
            patch("api.views.chain.check_connection", side_effect=RuntimeError(private_detail)),
        ):
            response = self.client.get("/api/health/ready/")
        self.assertEqual(response.status_code, 503)
        self.assertNotIn(private_detail, response.content.decode())
        self.assertFalse(response.data["database_ok"])
        self.assertEqual(response.data["blockchain"]["contract_address"], "")

    @override_settings(WEB3_CHAIN_ID=31337)
    def test_wrong_chain_is_rejected_before_inspecting_contract(self):
        with patch("api.services.blockchain._web3") as web3:
            web3.return_value.eth.chain_id = 11155111
            web3.return_value.eth.block_number = 10
            response = self.client.get("/api/health/ready/")
        self.assertEqual(response.status_code, 503)
        self.assertFalse(response.data["blockchain"]["chain_matches"])
        web3.return_value.eth.get_code.assert_not_called()

    @override_settings(
        WEB3_CHAIN_ID=31337,
        CONTRACT_ADDRESS=ISSUER_ADDRESS,
    )
    def test_unrelated_contract_bytecode_is_not_ready(self):
        with patch("api.services.blockchain._web3") as web3:
            eth = web3.return_value.eth
            eth.chain_id = 31337
            eth.block_number = 10
            eth.get_code.return_value = b"\x01"
            eth.contract.return_value.functions.verifyDocument.return_value.call.side_effect = RuntimeError(
                "private RPC diagnostics"
            )
            response = self.client.get("/api/health/ready/")
        self.assertEqual(response.status_code, 503)
        self.assertTrue(response.data["blockchain"]["contract_deployed"])
        self.assertFalse(response.data["blockchain"]["contract_available"])
        self.assertNotIn("private RPC diagnostics", response.content.decode())

    @override_settings(WEB3_CHAIN_ID=31337, CONTRACT_ADDRESS=ISSUER_ADDRESS)
    def test_registry_can_be_read_but_is_not_ready_without_authorized_signer(self):
        with (
            patch("api.services.blockchain._web3") as web3,
            patch("api.services.blockchain.current_issuer_address", return_value=ISSUER_ADDRESS),
        ):
            eth = web3.return_value.eth
            eth.chain_id = 31337
            eth.block_number = 10
            eth.get_code.return_value = b"\x01"
            eth.contract.return_value.functions.isIssuerAuthorized.return_value.call.return_value = False
            response = self.client.get("/api/health/ready/")
        self.assertEqual(response.status_code, 503)
        self.assertTrue(response.data["blockchain"]["contract_available"])
        self.assertFalse(response.data["blockchain"]["issuer_authorized"])

    def test_health_live_reports_liveness_even_when_not_ready(self):
        # liveness should return 200 (process/db reachable) even if readiness would be degraded; we mock DB check by normal test DB.
        response = self.client.get("/api/health/live/")
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data["live"])
from django.core.management import call_command
from django.utils import timezone
from io import StringIO


class ResetLocalChainStateCommandTests(BaseAPITestCase):
    def _confirmed_doc(self, reference="CERT-STALE-1", tx_hash="0x" + "b" * 64, block=10, sha="c" * 64):
        doc = Document.objects.create(
            title="Stale doc",
            document_type=Document.DocumentType.DIPLOME,
            sha256_hash=sha,
            reference=reference,
            issuer=self.issuer,
            created_by=self.issuer,
            organization=self.organization,
            holder_name="Old",
            holder=self.student,
            status=Document.Status.ACTIVE,
            issued_at=timezone.now(),
        )
        Transaction.objects.create(
            document=doc,
            action=Transaction.Action.CERTIFY,
            tx_hash=tx_hash,
            network="Hardhat local",
            chain_id=31337,
            status=Transaction.Status.CONFIRMED,
            block_number=block,
            from_address="0x" + "1" * 40,
            confirmed_at=timezone.now(),
        )
        return doc

    @patch("api.management.commands.reset_local_chain_state.chain.check_connection")
    @patch("api.management.commands.reset_local_chain_state.chain.get_chain_record")
    @patch("api.management.commands.reset_local_chain_state.chain.get_transaction_receipt")
    def test_dry_run_does_not_mutate(self, mock_receipt, mock_record, mock_conn):
        doc = self._confirmed_doc()
        mock_conn.return_value = {"connected": True, "contract_available": True, "block_number": 2, "error": None}
        mock_record.return_value = chain.ChainRecord(False, "0x" + "0" * 40, 0, False, 0)
        mock_receipt.return_value = None
        out = StringIO()
        call_command("reset_local_chain_state", "--mark-stale", stdout=out)
        doc.refresh_from_db()
        tx = doc.transactions.get()
        self.assertEqual(doc.status, Document.Status.ACTIVE)
        self.assertEqual(tx.status, Transaction.Status.CONFIRMED)
        self.assertIn("Dry-run", out.getvalue())

    @patch("api.management.commands.reset_local_chain_state.chain.check_connection")
    @patch("api.management.commands.reset_local_chain_state.chain.get_chain_record")
    @patch("api.management.commands.reset_local_chain_state.chain.get_transaction_receipt")
    def test_apply_marks_only_when_record_and_receipt_missing(self, mock_receipt, mock_record, mock_conn):
        stale = self._confirmed_doc(reference="CERT-STALE-APPLY", tx_hash="0x" + "d" * 64, block=10, sha="c" * 64)
        safe = self._confirmed_doc(reference="CERT-SAFE", tx_hash="0x" + "e" * 64, block=10, sha="d" * 64)
        mock_conn.return_value = {"connected": True, "contract_available": True, "block_number": 2, "error": None}
        mock_record.return_value = chain.ChainRecord(False, "0x" + "0" * 40, 0, False, 0)
        def receipt_side_effect(tx_hash):
            if tx_hash == "0x" + "d" * 64:
                return None
            return {"status": 1, "block_number": 10, "from": "0x" + "1" * 40}
        mock_receipt.side_effect = receipt_side_effect
        out = StringIO()
        call_command("reset_local_chain_state", "--mark-stale", "--apply", stdout=out)
        stale.refresh_from_db(); safe.refresh_from_db()
        stale_tx = stale.transactions.get(); safe_tx = safe.transactions.get()
        self.assertEqual(stale.status, Document.Status.FAILED)
        self.assertEqual(stale_tx.status, Transaction.Status.FAILED)
        self.assertIsNone(stale.issued_at)
        self.assertIn("Local chain reset detected", stale_tx.error_message)
        self.assertEqual(safe.status, Document.Status.ACTIVE)
        self.assertEqual(safe_tx.status, Transaction.Status.CONFIRMED)
        self.assertIn("Marked 1", out.getvalue())


class SigningRpcSanitizationTests(BaseAPITestCase):
    SECRET_URL = "https://eth-sepolia.g.alchemy.com/v2/alchemy-secret-token"
    TEST_KEY = "0x" + "a" * 64
    TEST_ADDRESS = Account.from_key(TEST_KEY).address

    def setUp(self):
        super().setUp()
        self.organization.signing_address = self.TEST_ADDRESS
        self.organization.save(update_fields=["signing_address"])

    def _post_pdf(self):
        self.authenticate(self.issuer)
        return self.client.post(
            "/api/documents/",
            {
                "file": SimpleUploadedFile("diplome.pdf", PDF_BYTES, content_type="application/pdf"),
                "title": "Diplôme test",
                "document_type": Document.DocumentType.DIPLOME,
                "holder_email": self.student.email,
            },
            format="multipart",
        )

    def _mock_ready_contract(self, web3_mock):
        web3_mock.return_value.is_connected.return_value = True
        eth = web3_mock.return_value.eth
        eth.chain_id = 11155111
        contract = eth.contract.return_value
        contract.functions.isIssuerAuthorized.return_value.call.return_value = True
        contract.functions.verifyDocument.return_value.call.return_value = (
            False,
            "0x" + "0" * 40,
            0,
            False,
            0,
        )
        return eth, contract.functions.certifyDocument.return_value

    @override_settings(
        WEB3_PROVIDER_URL=SECRET_URL,
        WEB3_CHAIN_ID=11155111,
        CONTRACT_ADDRESS=TEST_ADDRESS,
        ISSUER_PRIVATE_KEY=TEST_KEY,
    )
    def test_transport_error_during_signing_returns_503_without_leaking_rpc_url(self):
        with patch("api.services.blockchain._web3") as web3:
            _, certify_fn = self._mock_ready_contract(web3)
            certify_fn.call.return_value = None
            certify_fn.estimate_gas.side_effect = requests.exceptions.HTTPError(
                f"401 Client Error: Unauthorized for url: {self.SECRET_URL}"
            )
            response = self._post_pdf()

        self.assertEqual(response.status_code, 503, response.data)
        body = response.content.decode()
        self.assertNotIn("alchemy-secret-token", body)
        self.assertNotIn("https://", body)
        audit = AuditLog.objects.filter(action="CERTIFY_FAILED").latest("created_at")
        self.assertNotIn("alchemy-secret-token", str(audit.metadata))

    @override_settings(
        WEB3_PROVIDER_URL=SECRET_URL,
        WEB3_CHAIN_ID=11155111,
        CONTRACT_ADDRESS=TEST_ADDRESS,
        ISSUER_PRIVATE_KEY=TEST_KEY,
    )
    def test_unexpected_rpc_error_during_send_does_not_leak_details(self):
        secret_detail = f"internal provider error {self.SECRET_URL}"
        with patch("api.services.blockchain._web3") as web3:
            eth, certify_fn = self._mock_ready_contract(web3)
            eth.get_transaction_count.return_value = 1
            eth.gas_price = 1_000_000_000
            eth.send_raw_transaction.side_effect = RuntimeError(secret_detail)
            certify_fn.call.return_value = None
            certify_fn.estimate_gas.return_value = 100_000
            certify_fn.build_transaction.return_value = {
                "from": self.TEST_ADDRESS,
                "nonce": 1,
                "chainId": 11155111,
                "gas": 125_000,
                "gasPrice": 1_000_000_000,
            }
            response = self._post_pdf()

        self.assertEqual(response.status_code, 502, response.data)
        body = response.content.decode()
        self.assertNotIn("alchemy-secret-token", body)
        self.assertNotIn("internal provider error", body)
        self.assertNotIn("https://", body)
        audit = AuditLog.objects.filter(action="CERTIFY_FAILED").latest("created_at")
        self.assertNotIn("alchemy-secret-token", str(audit.metadata))

    @override_settings(
        WEB3_PROVIDER_URL=SECRET_URL,
        WEB3_CHAIN_ID=11155111,
    )
    def test_clean_revert_message_preserves_revert_reason_and_redacts_urls(self):
        err = ContractLogicError(f"execution reverted: NotAuthorized via {self.SECRET_URL}")
        cleaned = chain._clean_revert_message(err)
        self.assertIn("La blockchain a refuse l'operation", cleaned)
        self.assertIn("NotAuthorized", cleaned)
        self.assertNotIn("alchemy-secret-token", cleaned)
        self.assertNotIn("https://", cleaned)
