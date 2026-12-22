"""
ForgeAI — LLM Provider Management
===================================
Multi-provider LLM orchestration with automatic failover,
circuit breaking, and rate limit handling.
"""

import threading
import time
import re
import logging
from typing import Optional, List, Dict, Any
from dataclasses import dataclass, field

logger = logging.getLogger("forgeai.llm")


@dataclass
class ProviderConfig:
    """Configuration for a single LLM provider."""
    name: str
    model: str
    api_key: str
    temperature: float = 0.2
    priority: int = 0  # Lower = higher priority
    max_retries: int = 3

    @property
    def is_configured(self) -> bool:
        return bool(self.api_key.strip())


@dataclass
class CircuitBreaker:
    """Thread-safe circuit breaker to avoid hammering failing providers."""
    failure_count: int = 0
    failure_threshold: int = 3
    reset_timeout: float = 60.0  # seconds
    last_failure_time: float = 0.0
    state: str = "closed"  # closed, open, half-open
    _lock: threading.Lock = field(default_factory=threading.Lock, repr=False)

    def record_failure(self) -> None:
        with self._lock:
            self.failure_count += 1
            self.last_failure_time = time.time()
            if self.failure_count >= self.failure_threshold:
                self.state = "open"
                logger.warning(f"Circuit breaker OPENED after {self.failure_count} failures")

    def record_success(self) -> None:
        with self._lock:
            self.failure_count = 0
            self.state = "closed"

    def allow_request(self) -> bool:
        with self._lock:
            if self.state == "closed":
                return True
            if self.state == "open":
                if time.time() - self.last_failure_time > self.reset_timeout:
                    self.state = "half-open"
                    return True
                return False
            return True


class LLMProviderManager:
    """
    Manages multiple LLM providers with automatic failover.

    Priority order:
    1. Primary provider (Groq with specified model)
    2. Fallback Groq model (smaller/different model)
    3. Alternative providers (OpenAI, Anthropic, Google)
    """

    def __init__(self):
        self._providers: Dict[str, ProviderConfig] = {}
        self._circuit_breakers: Dict[str, CircuitBreaker] = {}
        self._llm_cache: Dict[str, Any] = {}

    def register_provider(self, config: ProviderConfig) -> None:
        """Register an LLM provider."""
        if config.is_configured:
            self._providers[config.name] = config
            self._circuit_breakers[config.name] = CircuitBreaker()
            logger.info(f"Registered LLM provider: {config.name} (model={config.model})")

    def get_providers_by_priority(self) -> List[ProviderConfig]:
        """Get available providers sorted by priority."""
        available = []
        for name, config in self._providers.items():
            cb = self._circuit_breakers[name]
            if cb.allow_request():
                available.append(config)
        return sorted(available, key=lambda p: p.priority)

    def create_llm(self, provider_name: str = "", role: str = "default") -> Any:
        """
        Create an LLM instance with failover support.

        Args:
            provider_name: Specific provider to use, or empty for auto-selection.
            role: Agent role for per-agent key selection.

        Returns:
            A LangChain ChatModel instance.
        """
        providers = self.get_providers_by_priority()
        if not providers:
            raise RuntimeError("No LLM providers configured. Set GROQ_API_KEY in .env")

        # Try specific provider first
        if provider_name and provider_name in self._providers:
            provider = self._providers[provider_name]
            try:
                return self._create_instance(provider)
            except Exception as e:
                logger.warning(f"Requested provider '{provider_name}' failed: {e}")

        # Try providers in priority order
        for provider in providers:
            try:
                llm = self._create_instance(provider)
                return llm
            except Exception as e:
                cb = self._circuit_breakers[provider.name]
                cb.record_failure()
                logger.warning(f"Provider '{provider.name}' failed: {e}")
                continue

        raise RuntimeError("All LLM providers failed")

    def _create_instance(self, provider: ProviderConfig) -> Any:
        """Create a LangChain LLM instance for the given provider."""
        key_suffix = hash(provider.api_key) & 0xFFFFFFFF
        cache_key = f"{provider.name}:{provider.model}:{provider.temperature}:{key_suffix}"
        if cache_key in self._llm_cache:
            return self._llm_cache[cache_key]

        if "groq" in provider.name.lower():
            from langchain_groq import ChatGroq
            llm = ChatGroq(
                model=provider.model,
                temperature=provider.temperature,
                api_key=provider.api_key,
                max_retries=provider.max_retries,
            )
        elif "openai" in provider.name.lower():
            try:
                # pyrefly: ignore[missing-import]
                from langchain_openai import ChatOpenAI
                llm = ChatOpenAI(
                    model=provider.model,
                    temperature=provider.temperature,
                    api_key=provider.api_key,
                )
            except ImportError:
                raise RuntimeError("langchain-openai not installed")
        elif "anthropic" in provider.name.lower():
            try:
                # pyrefly: ignore[missing-import]
                from langchain_anthropic import ChatAnthropic
                llm = ChatAnthropic(
                    model=provider.model,
                    temperature=provider.temperature,
                    api_key=provider.api_key,
                )
            except ImportError:
                raise RuntimeError("langchain-anthropic not installed")
        elif "google" in provider.name.lower():
            try:
                # pyrefly: ignore[missing-import]
                from langchain_google_genai import ChatGoogleGenerativeAI
                llm = ChatGoogleGenerativeAI(
                    model=provider.model,
                    temperature=provider.temperature,
                    google_api_key=provider.api_key,
                )
            except ImportError:
                raise RuntimeError("langchain-google-genai not installed")
        else:
            raise ValueError(f"Unknown provider type: {provider.name}")

        self._llm_cache[cache_key] = llm
        return llm

    def invoke_with_failover(
        self, prompt_chain: Any, inputs: Dict[str, Any], role: str = "default"
    ) -> Any:
        """
        Invoke a prompt chain with automatic provider failover.
        Handles rate limits with exponential backoff.
        """
        providers = self.get_providers_by_priority()
        last_error = None

        for provider in providers:
            cb = self._circuit_breakers[provider.name]
            if not cb.allow_request():
                continue

            for attempt in range(provider.max_retries):
                try:
                    llm = self._create_instance(provider)
                    chain = prompt_chain | llm
                    result = chain.invoke(inputs)
                    cb.record_success()
                    return result

                except Exception as exc:
                    exc_str = str(exc)

                    # Rate limit: backoff and retry with same provider
                    if "429" in exc_str or "rate_limit" in exc_str.lower():
                        last_error = exc
                        wait_match = re.search(r"try again in (\d+\.?\d*)", exc_str)
                        wait_time = (
                            float(wait_match.group(1)) + 1.0
                            if wait_match
                            else (5.0 * (attempt + 1))
                        )
                        logger.warning(
                            f"Rate limited on {provider.name}, waiting {wait_time:.1f}s"
                        )
                        if attempt + 1 < provider.max_retries:
                            time.sleep(wait_time)
                            continue
                        cb.record_failure()
                        break

                    # Other errors: try next provider
                    cb.record_failure()
                    last_error = exc
                    logger.warning(
                        f"Provider {provider.name} error (attempt {attempt+1}): {exc}"
                    )
                    break

        raise RuntimeError(f"All providers exhausted. Last error: {last_error}")


def setup_providers(
    groq_keys: Dict[str, str],
    default_model: str = "openai/gpt-oss-120b",
    fallback_model: str = "llama-3.3-70b-versatile",
    temperature: float = 0.2,
    openai_key: str = "",
    anthropic_key: str = "",
    google_key: str = "",
) -> LLMProviderManager:
    """Initialize the LLM provider manager with available providers."""
    manager = LLMProviderManager()

    # Primary Groq provider
    default_key = groq_keys.get("default", "")
    if default_key:
        manager.register_provider(
            ProviderConfig(
                name="groq-primary",
                model=default_model,
                api_key=default_key,
                temperature=temperature,
                priority=0,
            )
        )

        # Groq fallback with smaller model
        manager.register_provider(
            ProviderConfig(
                name="groq-fallback",
                model=fallback_model,
                api_key=default_key,
                temperature=temperature,
                priority=1,
            )
        )

    # OpenAI fallback
    if openai_key:
        manager.register_provider(
            ProviderConfig(
                name="openai",
                model="gpt-4o-mini",
                api_key=openai_key,
                temperature=temperature,
                priority=2,
            )
        )

    # Anthropic fallback
    if anthropic_key:
        manager.register_provider(
            ProviderConfig(
                name="anthropic",
                model="claude-3-5-haiku-latest",
                api_key=anthropic_key,
                temperature=temperature,
                priority=3,
            )
        )

    # Google fallback
    if google_key:
        manager.register_provider(
            ProviderConfig(
                name="google",
                model="gemini-2.0-flash",
                api_key=google_key,
                temperature=temperature,
                priority=4,
            )
        )

    return manager
