"""
Private document storage.

Originals are immutable: a re-upload writes a new version under a new key and
never overwrites an existing object. Keys are opaque and derived from the
content hash, so nothing about the tenant, case or filename leaks into a path
that might later be exposed.

Local disk today. The interface is intentionally narrow -- put, open, exists --
so an S3/MinIO backend can replace it without changing callers.
"""

from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass
from pathlib import Path
from typing import BinaryIO

from app.config import settings

#: Magic-byte signatures. The browser-supplied Content-Type is advisory only;
#: a file is accepted on what it actually contains.
_SIGNATURES: tuple[tuple[bytes, str], ...] = (
    (b"%PDF-", "application/pdf"),
    (b"\xff\xd8\xff", "image/jpeg"),
    (b"\x89PNG\r\n\x1a\n", "image/png"),
)


class UnsupportedFile(ValueError):
    """Raised when content does not match an accepted type."""


def detect_mime(head: bytes) -> str | None:
    for signature, mime in _SIGNATURES:
        if head.startswith(signature):
            return mime
    # WebP is RIFF....WEBP
    if head[:4] == b"RIFF" and head[8:12] == b"WEBP":
        return "image/webp"
    return None


def count_pdf_pages(data: bytes) -> int | None:
    """
    Best-effort page count for a PDF.

    Counts `/Type /Page` objects, which is right for ordinary documents and
    wrong for some generated or compressed ones -- so the result is advisory
    and may be None. Nothing enforces a limit on it yet.
    """
    if not data.startswith(b"%PDF-"):
        return None
    pages = len(re.findall(rb"/Type\s*/Page[^s]", data))
    return pages or None


@dataclass(frozen=True)
class StoredObject:
    storage_key: str
    content_hash: str
    size: int
    detected_mime: str
    page_count: int | None


class LocalStorage:
    def __init__(self, root: Path | None = None) -> None:
        self.root = Path(root or settings.STORAGE_ROOT)

    def _path(self, storage_key: str) -> Path:
        return self.root / storage_key

    def put(self, data: bytes, declared_mime: str | None = None) -> StoredObject:
        if not data:
            raise UnsupportedFile("The file is empty.")
        if len(data) > settings.MAX_UPLOAD_BYTES:
            raise UnsupportedFile(
                f"File exceeds the {settings.MAX_UPLOAD_BYTES // (1024 * 1024)}MB limit."
            )

        detected = detect_mime(data[:32])
        if detected is None or detected not in settings.ALLOWED_MIME:
            raise UnsupportedFile(
                "Unsupported file type. Accepted: PDF, JPEG, PNG, WebP."
            )

        digest = hashlib.sha256(data).hexdigest()
        # Fan out over two levels so one directory never holds every object.
        storage_key = f"{digest[:2]}/{digest[2:4]}/{digest}"
        target = self._path(storage_key)

        # Identical bytes already stored: reuse the object rather than
        # writing it twice. The version row still records this upload.
        if not target.exists():
            target.parent.mkdir(parents=True, exist_ok=True)
            tmp = target.with_suffix(".part")
            tmp.write_bytes(data)
            tmp.replace(target)
            # Originals are never modified after writing.
            try:
                target.chmod(0o444)
            except OSError:
                pass

        return StoredObject(
            storage_key=storage_key,
            content_hash=digest,
            size=len(data),
            detected_mime=detected,
            page_count=count_pdf_pages(data),
        )

    def open(self, storage_key: str) -> BinaryIO:
        path = self._path(storage_key)
        if not path.is_file():
            raise FileNotFoundError(storage_key)
        return path.open("rb")

    def exists(self, storage_key: str) -> bool:
        return self._path(storage_key).is_file()


storage = LocalStorage()
