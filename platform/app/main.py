"""
AI Document Review Platform - API service.

Runs alongside the existing Express service, which continues to own
authentication. Both validate the same JWTs, so there is one login.

Start:  uvicorn app.main:app --reload --port 8000
"""

from __future__ import annotations

import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.requests import Request

from app.api.routes import router
from app.config import settings
from app.db import read_connection

logger = logging.getLogger("platform")

app = FastAPI(
    title="AI Document Review Platform",
    version="0.1.0",
    description=(
        "Case intake, document review and evidence-linked findings. "
        "Findings are observations for a human reviewer, never decisions."
    ),
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=list(settings.CORS_ORIGINS),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router, prefix=settings.API_PREFIX)


@app.exception_handler(Exception)
async def unhandled(request: Request, exc: Exception) -> JSONResponse:
    """Log the detail, return a safe message. Never leak a stack trace."""
    logger.exception("unhandled error on %s %s", request.method, request.url.path)
    return JSONResponse(
        status_code=500,
        content={"code": "internal_error", "message": "An internal error occurred."},
    )


@app.get("/health")
def health() -> dict:
    """Liveness only: does not touch the database."""
    return {"status": "ok", "service": "review-platform"}


@app.get("/ready")
def ready() -> JSONResponse:
    """Readiness: verifies the database is reachable."""
    try:
        from sqlalchemy import text

        with read_connection() as conn:
            conn.execute(text("select 1"))
        return JSONResponse({"status": "ready", "database": "connected"})
    except Exception:
        logger.exception("readiness check failed")
        return JSONResponse(
            status_code=503,
            content={"status": "not_ready", "database": "unreachable"},
        )
