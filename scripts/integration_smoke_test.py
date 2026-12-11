"""End-to-end smoke test against a running CertifyChain backend and Hardhat node.

Usage:
    python scripts/integration_smoke_test.py

Requires the Django server on http://127.0.0.1:8000 and the local Hardhat node
with the registry deployed. Uses only the Python standard library.

Use rehearse_local.py for a disposable database and chain. Running this smoke
script directly creates additive demo records in the local database and chain
served by the existing Django process.
"""

from __future__ import annotations

import http.cookiejar
import json
import mimetypes
import secrets
import sys
import tempfile
import urllib.error
import urllib.request
from pathlib import Path

BASE_URL = "http://127.0.0.1:8000"
ROOT = Path(__file__).resolve().parent.parent
ORIGINAL = ROOT / "docs" / "samples" / "specimen_diplome.pdf"
EMAIL = "emetteur@certifychain.test"
PASSWORD = "EmetteurDemo2026!"


class Session:
    def __init__(self):
        self.jar = http.cookiejar.CookieJar()
        self.opener = urllib.request.build_opener(
            urllib.request.ProxyHandler({}),
            urllib.request.HTTPCookieProcessor(self.jar),
        )
        self.csrf = ""

    def request(self, method: str, path: str, *, data=None, headers=None):
        request = urllib.request.Request(
            f"{BASE_URL}{path}",
            data=data,
            method=method,
            headers=headers or {},
        )
        try:
            with self.opener.open(request, timeout=240) as response:
                body = response.read()
                return response.status, body
        except urllib.error.HTTPError as exc:
            return exc.code, exc.read()

    def get_json(self, path: str):
        status, body = self.request("GET", path)
        return status, json.loads(body or b"{}")

    def post_json(self, path: str, payload: dict):
        body = json.dumps(payload).encode("utf-8")
        headers = {"Content-Type": "application/json"}
        if self.csrf:
            headers["X-CSRFToken"] = self.csrf
        status, raw = self.request("POST", path, data=body, headers=headers)
        return status, json.loads(raw or b"{}")

    def post_multipart(self, path: str, fields: dict, file_field: str, file_path: Path):
        boundary = f"----CertifyChain{secrets.token_hex(8)}"
        chunks: list[bytes] = []
        for name, value in fields.items():
            chunks.append(f"--{boundary}\r\n".encode())
            chunks.append(f'Content-Disposition: form-data; name="{name}"\r\n\r\n'.encode())
            chunks.append(str(value).encode("utf-8"))
            chunks.append(b"\r\n")
        content_type = mimetypes.guess_type(file_path.name)[0] or "application/pdf"
        chunks.append(f"--{boundary}\r\n".encode())
        chunks.append(
            (
                f'Content-Disposition: form-data; name="{file_field}"; '
                f'filename="{file_path.name}"\r\n'
                f"Content-Type: {content_type}\r\n\r\n"
            ).encode()
        )
        chunks.append(file_path.read_bytes())
        chunks.append(b"\r\n")
        chunks.append(f"--{boundary}--\r\n".encode())
        body = b"".join(chunks)
        headers = {"Content-Type": f"multipart/form-data; boundary={boundary}"}
        if self.csrf:
            headers["X-CSRFToken"] = self.csrf
        status, raw = self.request("POST", path, data=body, headers=headers)
        return status, json.loads(raw or b"{}")


def expect(label: str, http_status: int, payload: dict, expected_http: int, **fields):
    actual = {key: payload.get(key) for key in fields}
    print(f"{label}: HTTP {http_status}; {actual}" if fields else f"{label}: HTTP {http_status}")
    if http_status != expected_http or actual != fields:
        raise SystemExit(f"{label} did not match the expected result.")


def login(session: Session, email: str, password: str, role: str):
    status, payload = session.get_json("/api/auth/csrf/")
    expect("CSRF bootstrap", status, payload, 200)
    session.csrf = payload["csrfToken"]
    status, payload = session.post_json("/api/auth/login/", {"email": email, "password": password})
    expect(f"{role} login", status, payload.get("user") or {}, 200, role=role)
    session.csrf = payload["csrfToken"]
    status, payload = session.get_json("/api/auth/session/")
    expect(f"{role} session", status, payload, 200, authenticated=True)


def main() -> int:
    with tempfile.TemporaryDirectory(prefix="certifychain-pdfs-") as directory:
        return run_workflow(Path(directory))


def run_workflow(directory: Path) -> int:
    run_id = secrets.token_hex(4)
    original = directory / "original.pdf"
    original.write_bytes(ORIGINAL.read_bytes() + f"\n% fictional demo {run_id}\n".encode())
    modified = directory / "modified.pdf"
    modified.write_bytes(original.read_bytes() + b"% modified copy\n")
    unregistered = directory / "unregistered.pdf"
    unregistered.write_bytes(
        ORIGINAL.with_name("specimen_diplome_modifie.pdf").read_bytes()
        + f"\n% independent unregistered specimen {run_id}\n".encode()
    )

    issuer, student, public = Session(), Session(), Session()
    status, payload = public.get_json("/api/health/ready/")
    expect("Readiness", status, payload, 200, ready=True)
    login(issuer, EMAIL, PASSWORD, "ISSUER")
    login(student, "etudiant@certifychain.test", "EtudiantDemo2026!", "STUDENT")
    fields = {
        "title": f"Fictional diploma {run_id}",
        "document_type": "DIPLOME",
        "holder_email": "etudiant@certifychain.test",
    }
    for label, session in [("Anonymous", public), ("Student", student)]:
        status, payload = session.post_multipart("/api/documents/", fields, "file", original)
        expect(f"{label} certification denied", status, payload, 403)

    status, payload = issuer.post_multipart("/api/documents/", fields, "file", original)
    document = payload.get("document", {})
    expect("Certification", status, document, 201, status="ACTIVE")
    reference, document_id = document["reference"], document["id"]

    for path, verdict in [(original, "CERTIFIE_ACTIF"), (modified, "NON_RECONNU"),
                          (unregistered, "NON_RECONNU")]:
        status, payload = public.post_multipart("/api/verify/", {}, "file", path)
        expect(path.name, status, payload, 200, status=verdict, chain_verified=True)

    status, payload = public.get_json(f"/api/certificates/{reference}/")
    expect("Public reference lookup", status, payload, 200, status="CERTIFIE_ACTIF", chain_verified=True)

    revoke_path = f"/api/documents/{document_id}/revoke/"
    status, payload = student.post_json(revoke_path, {"reason": "Unauthorized rehearsal attempt"})
    expect("Student revocation denied", status, payload, 403)
    status, payload = issuer.post_json(revoke_path, {"reason": "Fictional rehearsal"})
    expect("Revocation", status, payload.get("document") or {}, 200, status="REVOKED")

    status, payload = public.post_multipart("/api/verify/", {}, "file", original)
    expect("Original after revocation", status, payload, 200, status="REVOQUE", chain_verified=True)
    status, payload = public.get_json("/api/health/ready/")
    expect("Readiness after revocation", status, payload, 200, ready=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
