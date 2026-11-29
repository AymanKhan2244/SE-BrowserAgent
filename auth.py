"""
ForgeAI — Authentication & Authorization
==========================================
JWT-based authentication with API key fallback.
Provides middleware and dependency injection for FastAPI.
"""

import time
import logging
from typing import Optional, Dict
from dataclasses import dataclass, field

from fastapi import Request, HTTPException

logger = logging.getLogger("forgeai.auth")


# ── JWT Token Handling ────────────────────────────────────────────────────────

try:
    import jwt as pyjwt
    HAS_PYJWT = True
except ImportError:
    pyjwt = None
    HAS_PYJWT = False
    logger.warning("PyJWT not installed — using API key auth only")


@dataclass
class User:
    """Authenticated user context."""
    user_id: str
    email: str = ""
    roles: list = field(default_factory=lambda: ["user"])

    @property
    def is_admin(self) -> bool:
        return "admin" in self.roles


def create_token(
    user_id: str,
    email: str = "",
    roles: list = None,
    secret: str = "",
    algorithm: str = "HS256",
    expiry_minutes: int = 60,
) -> str:
    """Create a JWT token for authenticated sessions."""
    if not HAS_PYJWT:
        raise RuntimeError("PyJWT required for token creation. Install with: pip install PyJWT")

    payload = {
        "sub": user_id,
        "email": email,
        "roles": roles or ["user"],
        "iat": int(time.time()),
        "exp": int(time.time()) + (expiry_minutes * 60),
    }
    return pyjwt.encode(payload, secret, algorithm=algorithm)


def decode_token(token: str, secret: str = "", algorithm: str = "HS256") -> Optional[User]:
    """Decode and validate a JWT token."""
    if not HAS_PYJWT:
        return None
    try:
        payload = pyjwt.decode(token, secret, algorithms=[algorithm])
        return User(
            user_id=payload.get("sub", ""),
            email=payload.get("email", ""),
            roles=payload.get("roles", ["user"]),
        )
    except pyjwt.ExpiredSignatureError:
        logger.warning("JWT token expired")
        return None
    except pyjwt.InvalidTokenError as e:
        logger.warning(f"Invalid JWT token: {e}")
        return None


# ── Session Ownership Registry ────────────────────────────────────────────────

class SessionOwnership:
    """Track which user owns which session for authorization checks."""

    def __init__(self):
        self._owners: Dict[str, str] = {}  # session_id -> user_id

    def register(self, session_id: str, user_id: str) -> None:
        self._owners[session_id] = user_id

    def check(self, session_id: str, user_id: str) -> bool:
        """Check if user owns the session. Returns True if no owner registered."""
        owner = self._owners.get(session_id)
        return owner is None or owner == user_id

    def remove(self, session_id: str) -> None:
        self._owners.pop(session_id, None)


session_ownership = SessionOwnership()


# ── FastAPI Auth Dependencies ─────────────────────────────────────────────────

class AuthMiddleware:
    """
    Flexible authentication that supports:
    1. JWT Bearer tokens (when PyJWT is installed and JWT_SECRET is set)
    2. Static API key via X-API-Key header (legacy/simple deployments)
    3. No auth (when neither is configured — development mode)
    """

    def __init__(self, api_key: str = "", jwt_secret: str = "", jwt_algorithm: str = "HS256"):
        self.api_key = api_key.strip()
        self.jwt_secret = jwt_secret.strip()
        self.jwt_algorithm = jwt_algorithm

    async def __call__(self, request: Request) -> Optional[User]:
        """Authenticate the request. Returns User or None for open mode."""

        # 1. Try JWT Bearer token
        if self.jwt_secret and HAS_PYJWT:
            auth_header = request.headers.get("Authorization", "")
            if auth_header.startswith("Bearer "):
                token = auth_header[7:].strip()
                user = decode_token(token, self.jwt_secret, self.jwt_algorithm)
                if user:
                    return user
                raise HTTPException(status_code=401, detail="Invalid or expired token")

        # 2. Try static API key
        if self.api_key:
            header_key = request.headers.get("X-API-Key", "").strip()
            if header_key == self.api_key:
                return User(user_id="api-key-user", roles=["user", "admin"])

            # If JWT was also not provided, reject
            if not request.headers.get("Authorization"):
                raise HTTPException(
                    status_code=401,
                    detail="Authentication required. Provide X-API-Key header or Bearer token.",
                )

        # 3. Open mode (no auth configured)
        if not self.api_key and not self.jwt_secret:
            return None  # Anonymous access allowed

        raise HTTPException(status_code=401, detail="Invalid credentials")

    def require_session_owner(self, session_id: str, user: Optional[User]) -> None:
        """Verify the authenticated user owns the given session."""
        if user is None:
            return  # Open mode
        if not session_ownership.check(session_id, user.user_id):
            raise HTTPException(status_code=403, detail="Access denied: you do not own this session")
