"""
ForgeAI — State Management
============================
Redis-backed session and pipeline state persistence.
Falls back to in-memory storage when Redis is unavailable.
"""

import fnmatch
import json
import logging
import threading
import time
from typing import Dict, Any, Optional, List

logger = logging.getLogger("forgeai.state")


# ── Redis Connection ──────────────────────────────────────────────────────────

try:
    import redis
    HAS_REDIS = True
except ImportError:
    redis = None
    HAS_REDIS = False


class StateBackend:
    """Abstract interface for state persistence."""

    def get(self, key: str) -> Optional[Dict[str, Any]]:
        raise NotImplementedError

    def set(self, key: str, value: Dict[str, Any], ttl: int = 3600) -> None:
        raise NotImplementedError

    def delete(self, key: str) -> None:
        raise NotImplementedError

    def exists(self, key: str) -> bool:
        raise NotImplementedError

    def keys(self, pattern: str = "*") -> List[str]:
        raise NotImplementedError

    def health_check(self) -> Dict[str, Any]:
        raise NotImplementedError


class RedisBackend(StateBackend):
    """Redis-backed state storage with tight timeouts and safe error handling."""

    def __init__(self, url: str = "redis://localhost:6379/0"):
        if not HAS_REDIS:
            raise RuntimeError("redis package not installed")
        self._client = redis.from_url(
            url,
            decode_responses=True,
            socket_connect_timeout=1.5,
            socket_timeout=2.0,
            retry_on_timeout=True,
            health_check_interval=30,
        )
        self._prefix = "forgeai:"
        # Test connection immediately so caller can catch and fallback
        self._client.ping()
        logger.info(f"Redis state backend connected: {url}")

    def _key(self, key: str) -> str:
        return f"{self._prefix}{key}"

    def get(self, key: str) -> Optional[Dict[str, Any]]:
        try:
            data = self._client.get(self._key(key))
            return json.loads(data) if data else None
        except Exception as exc:
            logger.warning(f"Redis GET failed for '{key}': {exc}")
            return None

    def set(self, key: str, value: Dict[str, Any], ttl: int = 3600) -> None:
        try:
            self._client.setex(self._key(key), ttl, json.dumps(value, default=str))
        except Exception as exc:
            logger.warning(f"Redis SET failed for '{key}': {exc}")

    def delete(self, key: str) -> None:
        try:
            self._client.delete(self._key(key))
        except Exception as exc:
            logger.warning(f"Redis DELETE failed for '{key}': {exc}")

    def exists(self, key: str) -> bool:
        try:
            return bool(self._client.exists(self._key(key)))
        except Exception as exc:
            logger.warning(f"Redis EXISTS failed for '{key}': {exc}")
            return False

    def keys(self, pattern: str = "*") -> List[str]:
        try:
            prefix_len = len(self._prefix)
            return [k[prefix_len:] for k in self._client.scan_iter(match=self._key(pattern), count=100)]
        except Exception as exc:
            logger.warning(f"Redis SCAN failed for '{pattern}': {exc}")
            return []

    def health_check(self) -> Dict[str, Any]:
        try:
            self._client.ping()
            info = self._client.info("memory")
            return {
                "status": "connected",
                "backend": "redis",
                "used_memory_human": info.get("used_memory_human", "unknown"),
            }
        except Exception as e:
            return {"status": "error", "backend": "redis", "error": str(e)}


class InMemoryBackend(StateBackend):
    """Thread-safe bounded in-memory fallback state storage."""

    def __init__(self, max_entries: int = 1000):
        self._store: Dict[str, Dict[str, Any]] = {}
        self._expiry: Dict[str, float] = {}
        self._max_entries = max_entries
        self._lock = threading.RLock()
        logger.warning("Using in-memory state backend (data will not survive restarts)")

    def _cleanup(self) -> None:
        now = time.time()
        expired = [k for k, exp in self._expiry.items() if exp < now]
        for k in expired:
            self._store.pop(k, None)
            self._expiry.pop(k, None)

    def get(self, key: str) -> Optional[Dict[str, Any]]:
        with self._lock:
            self._cleanup()
            return self._store.get(key)

    def set(self, key: str, value: Dict[str, Any], ttl: int = 3600) -> None:
        with self._lock:
            self._cleanup()
            if key not in self._store and len(self._store) >= self._max_entries:
                oldest = min(self._expiry, key=self._expiry.get)
                self._store.pop(oldest, None)
                self._expiry.pop(oldest, None)
            self._store[key] = value
            self._expiry[key] = time.time() + ttl

    def delete(self, key: str) -> None:
        with self._lock:
            self._store.pop(key, None)
            self._expiry.pop(key, None)

    def exists(self, key: str) -> bool:
        with self._lock:
            self._cleanup()
            return key in self._store

    def keys(self, pattern: str = "*") -> List[str]:
        with self._lock:
            self._cleanup()
            if pattern == "*":
                return list(self._store.keys())
            return [k for k in self._store.keys() if fnmatch.fnmatch(k, pattern)]

    def health_check(self) -> Dict[str, Any]:
        with self._lock:
            return {
                "status": "connected",
                "backend": "in-memory",
                "entries": len(self._store),
            }


def create_backend(redis_url: str = "") -> StateBackend:
    """Create the best available state backend. Falls back to in-memory if Redis is unreachable."""
    if redis_url and HAS_REDIS:
        try:
            backend = RedisBackend(redis_url)
            return backend
        except Exception as e:
            logger.warning(f"Redis unavailable ({e}), automatically falling back to in-memory state store")
    return InMemoryBackend()


# ── Session Manager ───────────────────────────────────────────────────────────

class SessionManager:
    """Manages pipeline session state with persistence."""

    def __init__(self, backend: StateBackend):
        self.backend = backend
        self._lock = threading.Lock()

    def create_session(self, session_id: str, data: Dict[str, Any]) -> None:
        """Create a new pipeline session."""
        session_data = {
            "session_id": session_id,
            "created_at": time.time(),
            "updated_at": time.time(),
            "status": "running",
            **data,
        }
        self.backend.set(f"session:{session_id}", session_data, ttl=86400)  # 24h TTL

    def update_session(self, session_id: str, data: Dict[str, Any]) -> None:
        """Atomically update existing session data."""
        with self._lock:
            existing = self.backend.get(f"session:{session_id}") or {}
            existing.update(data)
            existing["updated_at"] = time.time()
            self.backend.set(f"session:{session_id}", existing, ttl=86400)

    def get_session(self, session_id: str) -> Optional[Dict[str, Any]]:
        """Retrieve session data."""
        return self.backend.get(f"session:{session_id}")

    def delete_session(self, session_id: str) -> None:
        """Delete a session."""
        self.backend.delete(f"session:{session_id}")

    def list_sessions(self) -> List[str]:
        """List all active session IDs."""
        keys = self.backend.keys("session:*")
        return [k.replace("session:", "") for k in keys]

    def health_check(self) -> Dict[str, Any]:
        """Check state backend health."""
        return self.backend.health_check()
