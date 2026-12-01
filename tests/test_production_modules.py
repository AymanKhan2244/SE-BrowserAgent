"""
Tests for Phase 1-5 Production Hardening Modules
==================================================
Covers:
- Sandbox isolation and SSRF protection (sandbox.py)
- JWT authentication and API key verification (auth.py)
- State persistence with Redis / In-Memory (state.py)
- Structured logging and metrics (observability.py)
- LLM multi-provider configuration and failover (llm_provider.py)
"""

import pytest
import os
import sys
import time
from pathlib import Path

# ── 1. Sandbox & SSRF Tests ───────────────────────────────────────────────────
from backend.sandbox import is_ssrf_safe, SandboxConfig, run_in_sandbox, check_docker

class TestSandboxAndSSRF:
    def test_ssrf_blocks_metadata_services(self):
        assert is_ssrf_safe("http://metadata.google.internal/computeMetadata/v1/") is False
        assert is_ssrf_safe("http://169.254.169.254/latest/meta-data/") is False

    def test_ssrf_blocks_loopback_and_internal_ranges(self):
        assert is_ssrf_safe("http://127.0.0.1:8000/private") is False
        assert is_ssrf_safe("http://10.0.0.1:9000/") is False
        assert is_ssrf_safe("http://192.168.1.1/") is False

    def test_ssrf_allows_public_urls(self):
        assert is_ssrf_safe("https://example.com/api") is True
        assert is_ssrf_safe("https://raw.githubusercontent.com/") is True

    def test_host_guarded_fallback_execution(self, tmp_path):
        test_file = tmp_path / "hello.py"
        test_file.write_text("print('sandbox_test_ok')")
        
        cfg = SandboxConfig(enabled=False, timeout=10)
        res = run_in_sandbox(str(tmp_path), f'"{sys.executable}" hello.py', cfg)
        assert res["success"] is True
        assert "sandbox_test_ok" in res["stdout"]


# ── 2. Auth & Tenancy Tests ───────────────────────────────────────────────────
from backend.auth import AuthMiddleware, User, create_token, decode_token, session_ownership, HAS_PYJWT
from fastapi import Request, HTTPException

class TestAuthAndTenancy:
    def test_session_ownership(self):
        session_id = "sess-1234"
        user_id = "user-alice"
        session_ownership.register(session_id, user_id)
        
        assert session_ownership.check(session_id, "user-alice") is True
        assert session_ownership.check(session_id, "user-bob") is False
        
        session_ownership.remove(session_id)
        # Unowned or removed session allows access
        assert session_ownership.check(session_id, "user-bob") is True

    @pytest.mark.skipif(not HAS_PYJWT, reason="PyJWT not installed in current env")
    def test_jwt_create_and_decode(self):
        secret = "test-secret-key-1234567890-abcdef"
        token = create_token(user_id="user-123", email="user@example.com", secret=secret, expiry_minutes=10)
        user = decode_token(token, secret=secret)
        assert user is not None
        assert user.user_id == "user-123"
        assert user.email == "user@example.com"

    @pytest.mark.asyncio
    async def test_auth_middleware_api_key(self):
        middleware = AuthMiddleware(api_key="valid-secret-key")
        
        # Test valid API key
        class MockRequest:
            headers = {"X-API-Key": "valid-secret-key"}
        user = await middleware(MockRequest())
        assert user is not None
        assert user.user_id == "api-key-user"

        # Test invalid API key
        class MockBadReq:
            headers = {"X-API-Key": "wrong-key"}
        with pytest.raises(HTTPException) as exc:
            await middleware(MockBadReq())
        assert exc.value.status_code == 401


# ── 3. State Management Tests ─────────────────────────────────────────────────
from backend.state import InMemoryBackend, SessionManager

class TestStateManagement:
    def test_in_memory_backend_lifecycle(self):
        backend = InMemoryBackend()
        backend.set("test-key", {"name": "ForgeAI", "version": 3})
        
        assert backend.exists("test-key") is True
        val = backend.get("test-key")
        assert val["name"] == "ForgeAI"
        
        backend.delete("test-key")
        assert backend.exists("test-key") is False

    def test_session_manager(self):
        backend = InMemoryBackend()
        sm = SessionManager(backend)
        
        sm.create_session("sess-abc", {"plan": "build a store"})
        sess = sm.get_session("sess-abc")
        assert sess is not None
        assert sess["plan"] == "build a store"
        assert sess["status"] == "running"
        
        sm.update_session("sess-abc", {"status": "completed"})
        updated = sm.get_session("sess-abc")
        assert updated["status"] == "completed"
        
        sessions = sm.list_sessions()
        assert "sess-abc" in sessions


# ── 4. Observability & Metrics Tests ──────────────────────────────────────────
from backend.observability import metrics, trace_agent

class TestObservability:
    def test_metrics_collection(self):
        initial_runs = metrics.pipeline_runs.value()
        metrics.pipeline_runs.inc()
        assert metrics.pipeline_runs.value() == initial_runs + 1

        metrics.llm_requests.inc()
        metrics.llm_latency.observe(0.45)
        
        d = metrics.to_dict()
        assert "pipeline" in d
        assert "llm" in d

    def test_trace_agent_context_manager(self):
        with trace_agent("test_agent"):
            time.sleep(0.01)
        # Agent execution recorded in histogram and counter


# ── 5. LLM Multi-Provider Tests ───────────────────────────────────────────────
from backend.llm_provider import ProviderConfig, LLMProviderManager, CircuitBreaker

class TestLLMProviders:
    def test_circuit_breaker(self):
        cb = CircuitBreaker(failure_threshold=2, reset_timeout=1.0)
        assert cb.allow_request() is True
        
        cb.record_failure()
        assert cb.allow_request() is True
        
        cb.record_failure() # Reaches threshold
        assert cb.allow_request() is False
        assert cb.state == "open"

    def test_llm_provider_priority(self):
        mgr = LLMProviderManager()
        p1 = ProviderConfig(name="primary", model="gpt-oss-120b", api_key="k1", priority=0)
        p2 = ProviderConfig(name="fallback", model="llama-3.3", api_key="k2", priority=1)
        
        mgr.register_provider(p2)
        mgr.register_provider(p1)
        
        sorted_p = mgr.get_providers_by_priority()
        assert sorted_p[0].name == "primary"
        assert sorted_p[1].name == "fallback"
