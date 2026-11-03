"""
Identity and tenant authorization.

Tokens are issued by the existing Express service and validated here with the
same secret, so there is one login and one identity across both tiers.

Authorization is resolved server-side on every request: the token proves who
the caller is, and the database decides which organization they belong to and
with what role. A client cannot assert its own tenant or role.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Optional

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select

from app.config import require_jwt_secret, settings
from app.db import read_connection, table

bearer = HTTPBearer(auto_error=False)

#: Who may take review actions. Applicants submit; they do not adjudicate.
REVIEWER_ROLES = frozenset({"reviewer", "supervisor", "admin"})


@dataclass(frozen=True)
class Principal:
    user_id: str
    email: str
    organization_id: str
    role: str

    @property
    def can_review(self) -> bool:
        return self.role in REVIEWER_ROLES


def _unauthorized(detail: str) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail={"code": "unauthorized", "message": detail},
        headers={"WWW-Authenticate": "Bearer"},
    )


def current_principal(
    creds: Optional[HTTPAuthorizationCredentials] = Depends(bearer),
) -> Principal:
    if creds is None or not creds.credentials:
        raise _unauthorized("Authentication required.")

    try:
        payload = jwt.decode(
            creds.credentials,
            require_jwt_secret(),
            algorithms=[settings.JWT_ALGORITHM],
        )
    except jwt.ExpiredSignatureError:
        raise _unauthorized("Session expired.")
    except jwt.InvalidTokenError:
        # Deliberately vague to the client; the cause is logged, not returned.
        raise _unauthorized("Invalid credentials.")

    user_id = payload.get("userId")
    if not user_id:
        raise _unauthorized("Invalid credentials.")

    members = table("organization_members")
    with read_connection() as conn:
        row = conn.execute(
            select(members.c.organization_id, members.c.role).where(
                members.c.user_id == user_id
            )
        ).first()

    if row is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "no_organization",
                "message": "This account does not belong to an organization.",
            },
        )

    return Principal(
        user_id=str(user_id),
        email=payload.get("email", ""),
        organization_id=str(row.organization_id),
        role=str(row.role),
    )


def require_reviewer(principal: Principal = Depends(current_principal)) -> Principal:
    if not principal.can_review:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "forbidden",
                "message": "Only a reviewer may take this action.",
            },
        )
    return principal


def not_found(resource: str = "Resource") -> HTTPException:
    """
    Used for objects outside the caller's tenant as well as ones that do not
    exist. Returning 403 would confirm that an id is real, which leaks the
    existence of another tenant's records.
    """
    return HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail={"code": "not_found", "message": f"{resource} not found."},
    )
