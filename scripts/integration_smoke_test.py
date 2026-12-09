"""End-to-end smoke test against a running CertifyChain backend and Hardhat node.

Usage:
    python scripts/integration_smoke_test.py

Requires the Django server on http://127.0.0.1:8000 and the local Hardhat node
with the registry deployed. Uses only the Python standard library.

This script creates a UNIQUE temporary PDF copy for each run to avoid collisions
with existing demo data. It writes only temporary files and creates additive demo
records in the running local database/blockchain.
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


def show(label: str, status: int, payload):
    print(f"\n=== {label} (HTTP {status}) ===")
    print(json.dumps(payload, indent=2, ensure_ascii=False, default=str))


def make_unique_pdf_copy(src: Path, suffix: str) -> Path:
    tmp = Path(tempfile.gettempdir()) / f"certifychain_smoke_{suffix}.pdf"
    data = src.read_bytes()
    # Append a unique PDF comment so hash differs but file remains a valid PDF for our validator.
    data += b"\n% certifychain-smoke-" + suffix.encode() + b"\n"
    tmp.write_bytes(data)
    return tmp


def main() -> int:
    run_id = secrets.token_hex(4)
    original = make_unique_pdf_copy(ORIGINAL, f"{run_id}-original")
    modified = make_unique_pdf_copy(ORIGINAL, f"{run_id}-modified")
    # Make modified content different from original.
    modified.write_bytes(modified.read_bytes() + b"% modified\n")

    session = Session()
    status, payload = session.get_json("/api/health/")
    show("Health", status, payload)

    status, payload = session.get_json("/api/auth/csrf/")
    session.csrf = payload.get("csrfToken", "")
    print(f"CSRF cookie acquired: {bool(session.csrf)} (HTTP {status})")

    status, payload = session.post_json("/api/auth/login/", {"email": EMAIL, "password": PASSWORD})
    show("Login", status, payload)
    if status != 200:
        return 1
    session.csrf = payload.get("csrfToken", session.csrf)

    fields = {
        "title": f"Diplome fictif smoke {run_id}",
        "document_type": "DIPLOME",
        "holder_email": "etudiant@certifychain.test",
    }
    status, payload = session.post_multipart("/api/documents/", fields, "file", original)
    show("Certification", status, payload)
    if status not in {200, 201}:
        return 1

    document = payload["document"]
    reference = document["reference"]
    document_id = document["id"]

    status, payload = session.post_multipart("/api/verify/", {}, "file", original)
    show("Verify original PDF", status, payload)

    status, payload = session.post_multipart("/api/verify/", {}, "file", modified)
    show("Verify modified PDF", status, payload)

    status, payload = session.get_json(f"/api/certificates/{reference}/")
    show("Reference lookup", status, payload)

    status, payload = session.post_json(
        f"/api/documents/{document_id}/revoke/",
        {"reason": f"Test integration revoke {run_id}"},
    )
    show("Revocation", status, payload)
    if status not in {200, 201}:
        return 1

    status, payload = session.post_multipart("/api/verify/", {}, "file", original)
    show("Verify after revocation", status, payload)
    if payload.get("status") != "REVOQUE":
        print("Expected REVOQUE after revocation.")
        return 1

    print("\nSmoke test completed successfully.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
