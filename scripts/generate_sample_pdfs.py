"""Generate small, clearly fictional PDF specimens for CertifyChain demos.

No external dependency is required. The PDFs contain no personal data and are
marked as specimens. Run from the project root:

    python scripts/generate_sample_pdfs.py
"""

from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUTPUT = ROOT / "docs" / "samples"


def _escape(text: str) -> str:
    return text.replace("\\", r"\\").replace("(", r"\(").replace(")", r"\)")


def build_pdf(lines: list[tuple[int, str]]) -> bytes:
    content = ["BT"]
    y = 780
    for size, text in lines:
        content.append(f"/F1 {size} Tf")
        content.append(f"70 {y} Td")
        content.append(f"({_escape(text)}) Tj")
        y -= size + 12
    content.append("ET")
    stream = "\n".join(content).encode("latin-1")

    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        (
            b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] "
            b"/Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>"
        ),
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
        b"<< /Length " + str(len(stream)).encode("ascii") + b" >>\nstream\n"
        + stream
        + b"\nendstream",
    ]

    out = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
    offsets = [0]
    for index, body in enumerate(objects, start=1):
        offsets.append(len(out))
        out.extend(f"{index} 0 obj\n".encode("ascii"))
        out.extend(body)
        out.extend(b"\nendobj\n")

    xref_offset = len(out)
    out.extend(f"xref\n0 {len(objects) + 1}\n".encode("ascii"))
    out.extend(b"0000000000 65535 f \n")
    for offset in offsets[1:]:
        out.extend(f"{offset:010d} 00000 n \n".encode("ascii"))
    out.extend(
        (
            f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\n"
            f"startxref\n{xref_offset}\n%%EOF\n"
        ).encode("ascii")
    )
    return bytes(out)


def main() -> None:
    OUTPUT.mkdir(parents=True, exist_ok=True)

    original = build_pdf(
        [
            (18, "SPECIMEN - NON OFFICIEL"),
            (13, "CertifyChain - document academique fictif"),
            (12, "Institution : Institut National des Sciences Appliquees (fictif)"),
            (12, "Titre : Diplome de demonstration"),
            (12, "Titulaire : Etudiant Demo"),
            (10, "Ce document ne possede aucune valeur officielle."),
        ]
    )
    modified = build_pdf(
        [
            (18, "SPECIMEN - NON OFFICIEL"),
            (13, "CertifyChain - document academique fictif"),
            (12, "Institution : Institut National des Sciences Appliquees (fictif)"),
            (12, "Titre : Diplome de demonstration MODIFIE"),
            (12, "Titulaire : Etudiant Demo"),
            (10, "Ce document ne possede aucune valeur officielle."),
        ]
    )

    (OUTPUT / "specimen_diplome.pdf").write_bytes(original)
    (OUTPUT / "specimen_diplome_modifie.pdf").write_bytes(modified)
    print(f"Generated sample PDFs in {OUTPUT}")


if __name__ == "__main__":
    main()
