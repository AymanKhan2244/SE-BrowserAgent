"""
ForgeAI — Centralized Configuration
====================================
Single source of truth for all application settings.
Loaded from environment variables with .env file support.
"""

from pathlib import Path
from typing import List
from pydantic_settings import BaseSettings
from pydantic import Field, field_validator

_PROJECT_ROOT = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    # ── Server ──
    host: str = Field(default="0.0.0.0", alias="HOST")
    port: int = Field(default=8000, alias="PORT")
    log_level: str = Field(default="info", alias="LOG_LEVEL")
    debug: bool = Field(default=False, alias="DEBUG")

    # ── Security & OAuth 2.0 / OIDC ──
    forgeai_api_key: str = Field(default="", alias="FORGEAI_API_KEY")
    jwt_secret: str = Field(default="", alias="JWT_SECRET")
    jwt_secret_file: Path = Field(default=_PROJECT_ROOT / "data" / ".forgeai_jwt_secret", alias="JWT_SECRET_FILE")
    jwt_algorithm: str = Field(default="HS256", alias="JWT_ALGORITHM")
    jwt_expiry_minutes: int = Field(default=1440, alias="JWT_EXPIRY_MINUTES")
    cookie_secure: bool = Field(default=False, alias="COOKIE_SECURE")
    oidc_issuer: str = Field(default="", alias="OIDC_ISSUER")
    oidc_client_id: str = Field(default="", alias="OIDC_CLIENT_ID")
    oidc_client_secret: str = Field(default="", alias="OIDC_CLIENT_SECRET")
    oidc_redirect_uri: str = Field(default="", alias="OIDC_REDIRECT_URI")
    oidc_scopes: str = Field(default="openid email profile", alias="OIDC_SCOPES")
    google_client_id: str = Field(default="", alias="GOOGLE_CLIENT_ID")
    google_client_secret: str = Field(default="", alias="GOOGLE_CLIENT_SECRET")
    google_redirect_uri: str = Field(default="", alias="GOOGLE_REDIRECT_URI")
    allowed_origins: List[str] = Field(
        default=[
            "http://localhost:3000",
            "http://localhost:8000",
            "http://127.0.0.1:3000",
            "http://127.0.0.1:8000",
        ],
    )

    # ── Database ──
    database_url: str = Field(
        default=f"sqlite:///{(_PROJECT_ROOT / 'data' / 'forgeai.db').as_posix()}",
        alias="DATABASE_URL",
    )

    # ── LLM Providers ──
    nvidia_api_key: str = Field(default="", alias="NVIDIA_API_KEY")
    nvidia_api_key1: str = Field(default="", alias="NVIDIA_API_KEY1")
    nvidia_api_key2: str = Field(default="", alias="NVIDIA_API_KEY2")
    nvidia_api_key3: str = Field(default="", alias="NVIDIA_API_KEY3")
    nvidia_api_key4: str = Field(default="", alias="NVIDIA_API_KEY4")

    groq_api_key: str = Field(default="", alias="GROQ_API_KEY")
    groq_api_key1: str = Field(default="", alias="GROQ_API_KEY1")
    groq_api_key2: str = Field(default="", alias="GROQ_API_KEY2")
    groq_api_key3: str = Field(default="", alias="GROQ_API_KEY3")
    groq_api_key4: str = Field(default="", alias="GROQ_API_KEY4")

    # Fallback providers (optional)
    openai_api_key: str = Field(default="", alias="OPENAI_API_KEY")
    anthropic_api_key: str = Field(default="", alias="ANTHROPIC_API_KEY")
    google_api_key: str = Field(default="", alias="GOOGLE_API_KEY")

    default_model: str = Field(default="openai/gpt-oss-120b", alias="DEFAULT_MODEL")
    fallback_model: str = Field(default="llama-3.3-70b-versatile", alias="FALLBACK_MODEL")
    llm_temperature: float = Field(default=0.2, alias="LLM_TEMPERATURE")
    llm_max_retries: int = Field(default=3, alias="LLM_MAX_RETRIES")

    # ── Redis ──
    redis_url: str = Field(default="redis://localhost:6379/0", alias="REDIS_URL")

    # ── Sandbox ──
    sandbox_enabled: bool = Field(default=True, alias="SANDBOX_ENABLED")
    sandbox_fail_closed: bool = Field(default=False, alias="SANDBOX_FAIL_CLOSED")
    sandbox_memory_limit: str = Field(default="512m", alias="SANDBOX_MEMORY_LIMIT")
    sandbox_cpu_limit: float = Field(default=1.0, alias="SANDBOX_CPU_LIMIT")
    sandbox_timeout: int = Field(default=120, alias="SANDBOX_TIMEOUT")
    sandbox_network_disabled: bool = Field(default=False, alias="SANDBOX_NETWORK_DISABLED")
    browser_test_use_venv: bool = Field(default=True, alias="BROWSER_TEST_USE_VENV")
    browser_test_venv_timeout: int = Field(default=120, alias="BROWSER_TEST_VENV_TIMEOUT")

    # ── Paths ──
    output_base: Path = Field(default=_PROJECT_ROOT / "generated_projects", alias="OUTPUT_BASE")
    static_dir: Path = Field(default=_PROJECT_ROOT / "frontend" / "out", alias="STATIC_DIR")

    # ── Rate Limiting ──
    rate_limit_default: str = Field(default="30/minute", alias="RATE_LIMIT_DEFAULT")
    rate_limit_stream: str = Field(default="5/minute", alias="RATE_LIMIT_STREAM")

    # ── Observability ──
    enable_tracing: bool = Field(default=False, alias="ENABLE_TRACING")
    otel_endpoint: str = Field(default="", alias="OTEL_EXPORTER_OTLP_ENDPOINT")
    langsmith_api_key: str = Field(default="", alias="LANGSMITH_API_KEY")
    langsmith_project: str = Field(default="forgeai", alias="LANGSMITH_PROJECT")

    @field_validator("debug", mode="before")
    @classmethod
    def _coerce_debug(cls, v):
        if isinstance(v, bool):
            return v
        if isinstance(v, str):
            return v.strip().lower() in ("1", "true", "yes", "on", "debug")
        return bool(v)

    @property
    def effective_nvidia_keys(self) -> dict:
        """Return resolved per-agent NVIDIA API keys with fallback to default."""
        default = (
            self.nvidia_api_key
            or self.nvidia_api_key1
            or self.nvidia_api_key2
            or self.nvidia_api_key3
            or self.nvidia_api_key4
        ).strip()
        return {
            "planner": (self.nvidia_api_key1.strip() or default),
            "architect": (self.nvidia_api_key2.strip() or default),
            "coder": (self.nvidia_api_key3.strip() or default),
            "debugger": (self.nvidia_api_key4.strip() or default),
            "default": default,
        }

    @property
    def effective_groq_keys(self) -> dict:
        """Return resolved per-agent API keys with fallback to default."""
        default = (
            self.groq_api_key
            or self.groq_api_key1
            or self.groq_api_key2
            or self.groq_api_key3
            or self.groq_api_key4
        ).strip()
        return {
            "planner": (self.groq_api_key1.strip() or default),
            "architect": (self.groq_api_key2.strip() or default),
            "coder": (self.groq_api_key3.strip() or default),
            "debugger": (self.groq_api_key4.strip() or default),
            "default": default,
        }

    model_config = {
        "env_file": ".env",
        "env_file_encoding": "utf-8",
        "extra": "ignore",
        "populate_by_name": True,
    }


# Singleton
settings = Settings()
