from __future__ import annotations

import hashlib

from django.conf import settings
from rest_framework.exceptions import ValidationError

PDF_MAGIC = b"%PDF-"


def sha256_hex(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def validate_pdf_and_hash(uploaded_file) -> tuple[str, int]:
    """Validate an uploaded PDF and return its SHA-256 fingerprint and byte size.

    The file bytes are only kept in memory for the duration of the request.
    Nothing is written to disk by CertifyChain.
    """
    if uploaded_file is None:
        raise ValidationError({"file": "Aucun fichier fourni."})

    size = getattr(uploaded_file, "size", 0) or 0
    if size <= 0:
        raise ValidationError({"file": "Le fichier est vide."})
    if size > settings.MAX_PDF_SIZE:
        limit_mb = settings.MAX_PDF_SIZE / (1024 * 1024)
        raise ValidationError({"file": f"The file exceeds the limit of {limit_mb:.0f} Mo."})

    name = (getattr(uploaded_file, "name", "") or "").lower()
    if not name.endswith(".pdf"):
        raise ValidationError({"file": "Le fichier doit être un PDF (.pdf)."})

    uploaded_file.seek(0)
    header = uploaded_file.read(len(PDF_MAGIC))
    uploaded_file.seek(0)
    if header != PDF_MAGIC:
        raise ValidationError({"file": "Le contenu du fichier n'est pas un PDF valide."})

    data = uploaded_file.read()
    uploaded_file.seek(0)
    if len(data) > settings.MAX_PDF_SIZE:
        limit_mb = settings.MAX_PDF_SIZE / (1024 * 1024)
        raise ValidationError({"file": f"The file exceeds the limit of {limit_mb:.0f} Mo."})

    return sha256_hex(data), len(data)


def validate_sha256_hex(value: str) -> str:
    if not isinstance(value, str) or len(value) != 64:
        raise ValidationError({"hash": "Hash SHA-256 invalide."})
    try:
        int(value, 16)
    except ValueError as exc:
        raise ValidationError({"hash": "Hash SHA-256 invalide."}) from exc
    return value.lower()
