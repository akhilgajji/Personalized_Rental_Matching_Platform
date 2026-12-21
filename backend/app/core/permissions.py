from enum import Enum
from typing import Callable, Iterable
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
import jwt
from sqlalchemy.orm import Session

from app.core.security import decode_token
from app.database.session import get_db


class UserRole(str, Enum):
    GUEST = "guest"
    TENANT = "tenant"
    LANDLORD = "landlord"
    PROPERTY_MANAGER = "property_manager"
    ADMIN = "admin"


# Explicit RBAC permission matrix documented in docs/requirements.md
ROLE_PERMISSIONS = {
    UserRole.GUEST: {
        "listings:read",
        "matches:run",
        "recommendations:read",
        "enquiries:create",
        "searches:manage",
    },
    UserRole.TENANT: {
        "listings:read",
        "matches:run",
        "recommendations:read",
        "enquiries:create",
        "searches:manage",
        "bookings:create",
        "reviews:create",
        "maintenance:create",
    },
    UserRole.LANDLORD: {
        "listings:read",
        "listings:write_own",
        "matches:run",
        "recommendations:read",
        "bookings:manage_own",
        "reviews:respond_own",
        "maintenance:manage_own",
    },
    UserRole.PROPERTY_MANAGER: {
        "listings:read",
        "listings:write_own",
        "matches:run",
        "recommendations:read",
        "bookings:manage_own",
        "reviews:respond_own",
        "maintenance:manage_own",
    },
    UserRole.ADMIN: {
        "listings:read",
        "listings:moderate",
        "listings:write_any",
        "matches:run",
        "recommendations:read",
        "users:manage",
        "reviews:moderate",
        "maintenance:manage_any",
        "audit:read",
    },
}

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/v1/auth/login", auto_error=False)


def get_current_user(
    token: str | None = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
):
    """Resolve the authenticated user from a Bearer JWT access token."""
    from app.database.models import User

    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication credentials were not provided.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    try:
        payload = decode_token(token, expected_type="access")
        user_id = int(payload["sub"])
    except (jwt.PyJWTError, ValueError, KeyError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired access token.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    user = db.get(User, user_id)
    if not user or user.status != "active":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account is inactive or no longer exists.",
        )
    return user


def get_optional_user(
    token: str | None = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
):
    """Resolve user when token is present, otherwise return None for public routes."""
    if not token:
        return None
    try:
        return get_current_user(token=token, db=db)
    except HTTPException:
        return None


def require_roles(*allowed_roles: UserRole | str) -> Callable:
    """FastAPI dependency enforcing role-based authorization on backend endpoints."""
    allowed_set = {r.value if isinstance(r, UserRole) else str(r) for r in allowed_roles}

    def _checker(current_user=Depends(get_current_user)):
        if current_user.role not in allowed_set:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Role '{current_user.role}' is not authorized for this action.",
            )
        return current_user

    return _checker


def has_permission(role: str, permission: str) -> bool:
    """Check whether a role grants a named capability."""
    try:
        enum_role = UserRole(role)
    except ValueError:
        return False
    return permission in ROLE_PERMISSIONS.get(enum_role, set())
