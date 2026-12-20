"""
ForgeAI — Authentication & Authorization (Local + OAuth 2.0 / OIDC)
===================================================================
Supports:
1. Local Email + Password authentication (PBKDF2-SHA256)
2. OAuth 2.0 Authorization Code Flow with PKCE & OpenID Connect (OIDC)
3. JWT Bearer tokens & HttpOnly session cookies
4. Static API key fallback via X-API-Key header
5. Open development mode when no API key / strict JWT enforcement is configured
"""

import os
import hmac
import time
import base64
import hashlib
import secrets
import logging
from pathlib import Path
from urllib.parse import urlencode
from typing import Optional, Dict, Any
from dataclasses import dataclass, field

import httpx
from fastapi import Request, HTTPException

logger = logging.getLogger("forgeai.auth")

SESSION_COOKIE_NAME = "forgeai_token"


# ── Password Hashing (PBKDF2-HMAC-SHA256) ─────────────────────────────────────

def hash_password(password: str) -> str:
    """Hash a password with a random 16-byte salt using PBKDF2-HMAC-SHA256."""
    salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000)
    return f"pbkdf2_sha256$120000${salt}${dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Verify a password against a stored PBKDF2-HMAC-SHA256 hash."""
    if not stored_hash or "$" not in stored_hash:
        return False
    try:
        algo, iter_str, salt, hex_digest = stored_hash.split("$", 3)
        if algo != "pbkdf2_sha256":
            return False
        dk = hashlib.pbkdf2_hmac(
            "sha256",
            password.encode("utf-8"),
            salt.encode("utf-8"),
            int(iter_str),
        )
        return hmac.compare_digest(dk.hex(), hex_digest)
    except Exception:
        return False


# ── JWT Token Handling ────────────────────────────────────────────────────────

try:
    import jwt as pyjwt
    HAS_PYJWT = True
except ImportError:
    pyjwt = None
    HAS_PYJWT = False
    logger.warning("PyJWT not installed — using API key auth only")


def _load_or_create_local_secret() -> str:
    """Ensure JWT session cookies always have a persistent secret even if JWT_SECRET is unset."""
    secret_file = Path(".forgeai_jwt_secret")
    try:
        if secret_file.exists():
            val = secret_file.read_text(encoding="utf-8").strip()
            if len(val) >= 32:
                return val
        val = secrets.token_urlsafe(48)
        secret_file.write_text(val, encoding="utf-8")
        return val
    except Exception:
        return secrets.token_urlsafe(48)


@dataclass
class User:
    """Authenticated user context."""
    user_id: str
    email: str = ""
    name: str = ""
    picture: str = ""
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
    expiry_minutes: int = 1440,
    name: str = "",
    picture: str = "",
) -> str:
    """Create a JWT token for authenticated sessions."""
    if not HAS_PYJWT:
        raise RuntimeError("PyJWT required for token creation. Install with: pip install PyJWT")

    payload = {
        "sub": user_id,
        "email": email,
        "name": name,
        "picture": picture,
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
            name=payload.get("name", ""),
            picture=payload.get("picture", ""),
            roles=payload.get("roles", ["user"]),
        )
    except pyjwt.ExpiredSignatureError:
        logger.warning("JWT token expired")
        return None
    except pyjwt.InvalidTokenError as e:
        logger.warning(f"Invalid JWT token: {e}")
        return None


# ── OAuth 2.0 + OpenID Connect Client ─────────────────────────────────────────

class OIDCClient:
    """OAuth 2.0 + OpenID Connect client with PKCE support."""

    def __init__(
        self,
        issuer: str = "",
        client_id: str = "",
        client_secret: str = "",
        redirect_uri: str = "",
        scopes: str = "openid email profile",
    ):
        self.issuer = issuer.rstrip("/")
        self.client_id = client_id.strip()
        self.client_secret = client_secret.strip()
        self.redirect_uri = redirect_uri.strip()
        self.scopes = scopes.strip() or "openid email profile"
        self._discovery_cache: Optional[Dict[str, Any]] = None
        self._pending_states: Dict[str, Dict[str, Any]] = {}

    @property
    def is_configured(self) -> bool:
        return bool(self.issuer and self.client_id and self.client_secret)

    async def get_discovery(self) -> Dict[str, Any]:
        """Fetch and cache the OIDC .well-known/openid-configuration document."""
        if self._discovery_cache:
            return self._discovery_cache
        url = f"{self.issuer}/.well-known/openid-configuration"
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get(url)
            resp.raise_for_status()
            self._discovery_cache = resp.json()
            return self._discovery_cache

    def _cleanup_states(self) -> None:
        now = time.time()
        expired = [k for k, v in self._pending_states.items() if v["exp"] < now]
        for k in expired:
            self._pending_states.pop(k, None)

    async def build_authorization_url(self, fallback_redirect_uri: str = "") -> str:
        """Build OIDC authorization URL with PKCE S256 challenge and state/nonce."""
        if not self.is_configured:
            raise HTTPException(status_code=501, detail="OIDC is not configured on this server")

        self._cleanup_states()
        discovery = await self.get_discovery()
        auth_endpoint = discovery["authorization_endpoint"]

        state = secrets.token_urlsafe(24)
        nonce = secrets.token_urlsafe(24)
        code_verifier = secrets.token_urlsafe(48)
        digest = hashlib.sha256(code_verifier.encode("ascii")).digest()
        code_challenge = base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")

        redirect_uri = self.redirect_uri or fallback_redirect_uri
        self._pending_states[state] = {
            "code_verifier": code_verifier,
            "nonce": nonce,
            "redirect_uri": redirect_uri,
            "exp": time.time() + 600,
        }

        params = {
            "response_type": "code",
            "client_id": self.client_id,
            "redirect_uri": redirect_uri,
            "scope": self.scopes,
            "state": state,
            "nonce": nonce,
            "code_challenge": code_challenge,
            "code_challenge_method": "S256",
        }
        return f"{auth_endpoint}?{urlencode(params)}"

    async def exchange_code(self, code: str, state: str) -> Dict[str, Any]:
        """Exchange authorization code for tokens and return normalized user profile."""
        self._cleanup_states()
        pending = self._pending_states.pop(state, None)
        if not pending:
            raise HTTPException(status_code=400, detail="Invalid or expired OAuth state")

        discovery = await self.get_discovery()
        token_endpoint = discovery["token_endpoint"]
        userinfo_endpoint = discovery.get("userinfo_endpoint")

        async with httpx.AsyncClient(timeout=15.0) as client:
            token_resp = await client.post(
                token_endpoint,
                data={
                    "grant_type": "authorization_code",
                    "code": code,
                    "redirect_uri": pending["redirect_uri"],
                    "client_id": self.client_id,
                    "client_secret": self.client_secret,
                    "code_verifier": pending["code_verifier"],
                },
                headers={"Accept": "application/json"},
            )
            if token_resp.status_code >= 400:
                logger.error(f"OIDC token exchange failed: {token_resp.text[:300]}")
                raise HTTPException(status_code=401, detail="OIDC token exchange failed")
            tokens = token_resp.json()

            claims: Dict[str, Any] = {}
            id_token = tokens.get("id_token")
            if id_token and HAS_PYJWT:
                try:
                    claims = pyjwt.decode(id_token, options={"verify_signature": False})
                except Exception as exc:
                    logger.warning(f"Could not decode id_token claims: {exc}")

            access_token = tokens.get("access_token")
            if access_token and userinfo_endpoint and not claims.get("email"):
                ui_resp = await client.get(
                    userinfo_endpoint,
                    headers={"Authorization": f"Bearer {access_token}"},
                )
                if ui_resp.status_code == 200:
                    claims.update(ui_resp.json())

        sub = str(claims.get("sub") or "")
        if not sub:
            raise HTTPException(status_code=401, detail="OIDC response missing subject (sub)")

        return {
            "sub": sub,
            "email": claims.get("email", ""),
            "name": claims.get("name") or claims.get("preferred_username") or claims.get("email", ""),
            "picture": claims.get("picture", ""),
        }


# ── Session Ownership Registry ────────────────────────────────────────────────

class SessionOwnership:
    """Track which user owns which session for authorization checks."""

    def __init__(self):
        self._owners: Dict[str, str] = {}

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
    1. JWT Bearer tokens or HttpOnly session cookie (Local login + OIDC)
    2. Static API key via X-API-Key header
    3. Open mode (when neither API key nor strict JWT enforcement is configured)
    """

    def __init__(
        self,
        api_key: str = "",
        jwt_secret: str = "",
        jwt_algorithm: str = "HS256",
        oidc_configured: bool = False,
    ):
        self.api_key = api_key.strip()
        self.jwt_secret = jwt_secret.strip() or os.getenv("JWT_SECRET", "").strip()
        self.jwt_algorithm = jwt_algorithm
        self.oidc_configured = oidc_configured
        self._session_secret = self.jwt_secret or _load_or_create_local_secret()

    def get_token_secret(self) -> str:
        """Return secret used for signing & verifying session JWTs."""
        return self._session_secret

    def try_get_user(self, request: Request) -> Optional[User]:
        """Non-throwing attempt to extract an authenticated User from Bearer or Cookie."""
        if not HAS_PYJWT:
            return None
        secret = self.get_token_secret()

        auth_header = request.headers.get("Authorization", "")
        if auth_header.startswith("Bearer "):
            token = auth_header[7:].strip()
            user = decode_token(token, secret, self.jwt_algorithm)
            if user:
                return user

        cookies = getattr(request, "cookies", None) or {}
        cookie_token = cookies.get(SESSION_COOKIE_NAME, "").strip()
        if cookie_token:
            user = decode_token(cookie_token, secret, self.jwt_algorithm)
            if user:
                return user

        return None

    async def __call__(self, request: Request) -> Optional[User]:
        """Authenticate the request. Returns User or None for open mode."""
        # 1. Try JWT Bearer token or session cookie
        user = self.try_get_user(request)
        if user:
            return user

        # If strict JWT is configured and an invalid Bearer token was supplied
        if self.jwt_secret and request.headers.get("Authorization", "").startswith("Bearer "):
            raise HTTPException(status_code=401, detail="Invalid or expired token")

        # 2. Try static API key
        if self.api_key:
            header_key = request.headers.get("X-API-Key", "").strip()
            if header_key == self.api_key:
                return User(user_id="api-key-user", name="API Key User", roles=["user", "admin"])

            raise HTTPException(
                status_code=401,
                detail="Authentication required. Provide X-API-Key header or Bearer token.",
            )

        # 3. Open mode (no strict API key or JWT enforcement configured)
        if not self.api_key and not self.jwt_secret:
            return None

        raise HTTPException(status_code=401, detail="Invalid or missing credentials")

    def require_session_owner(self, session_id: str, user: Optional[User]) -> None:
        """Verify the authenticated user owns the given session."""
        if user is None:
            return
        if not session_ownership.check(session_id, user.user_id):
            raise HTTPException(status_code=403, detail="Access denied: you do not own this session")
