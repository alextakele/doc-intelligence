"""
Runtime configuration.

Values come from the environment. `backend/.env` is read as a fallback so the
FastAPI service and the existing Express service share one source of truth for
the database URL and the JWT secret -- they must agree, or tokens issued by one
will not validate in the other.

No secret has a usable default. A missing JWT secret raises at import rather
than silently accepting unsigned-equivalent tokens.
"""

from __future__ import annotations

import os
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]


def _load_env_file(path: Path) -> None:
    """Minimal .env reader. Does not overwrite variables already set."""
    if not path.is_file():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        key, value = key.strip(), value.strip().strip('"').strip("'")
        os.environ.setdefault(key, value)


_load_env_file(REPO_ROOT / "backend" / ".env")


class Settings:
    DATABASE_URL: str = os.environ.get(
        "DATABASE_URL", "postgresql://postgres@localhost:5432/SmartAI"
    )
    # psycopg2 is what is installed; SQLAlchemy needs the driver named.
    SQLALCHEMY_URL: str = DATABASE_URL.replace(
        "postgresql://", "postgresql+psycopg2://", 1
    )

    JWT_SECRET: str = os.environ.get("JWT_SECRET", "")
    JWT_ALGORITHM: str = "HS256"

    #: Where original uploads are written. Local disk today; the storage
    #: interface is deliberately narrow so MinIO/S3 can replace it without
    #: touching callers.
    STORAGE_ROOT: Path = Path(
        os.environ.get("PLATFORM_STORAGE_ROOT", str(REPO_ROOT / "var" / "documents"))
    )

    MAX_UPLOAD_BYTES: int = int(os.environ.get("MAX_FILE_SIZE", 12 * 1024 * 1024))

    #: Accepted upload types, checked against the file's actual magic bytes
    #: rather than the browser-supplied Content-Type.
    ALLOWED_MIME: tuple[str, ...] = (
        "application/pdf",
        "image/jpeg",
        "image/png",
        "image/webp",
    )

    CORS_ORIGINS: tuple[str, ...] = tuple(
        o.strip()
        for o in os.environ.get("CORS_ORIGIN", "http://localhost:3003").split(",")
        if o.strip()
    )

    API_PREFIX: str = "/api/v1"


settings = Settings()


def require_jwt_secret() -> str:
    if not settings.JWT_SECRET:
        raise RuntimeError(
            "JWT_SECRET is not set. It must match the value used by the Express "
            "service, otherwise tokens issued at login will not validate here."
        )
    return settings.JWT_SECRET
