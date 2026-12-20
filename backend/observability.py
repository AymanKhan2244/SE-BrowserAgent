"""
ForgeAI — Observability
========================
Structured JSON logging, Prometheus-style metrics, and
OpenTelemetry / LangSmith tracing integration.
"""

from collections import deque
import threading
import time
import json
import logging
import sys
from typing import Dict, Any, Optional
from dataclasses import dataclass, field
from contextlib import contextmanager
from functools import wraps

logger = logging.getLogger("forgeai")


# ══════════════════════════════════════════════════════════════════════════════
# Structured JSON Logging
# ══════════════════════════════════════════════════════════════════════════════

class JSONFormatter(logging.Formatter):
    """JSON log formatter with correlation ID support."""

    def format(self, record: logging.LogRecord) -> str:
        log_entry = {
            "timestamp": self.formatTime(record),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }

        # Add correlation IDs if present
        for attr in ("session_id", "request_id", "trace_id", "user_id"):
            value = getattr(record, attr, None)
            if value:
                log_entry[attr] = value

        # Add exception info
        if record.exc_info and record.exc_info[0]:
            log_entry["exception"] = self.formatException(record.exc_info)

        # Add extra fields
        for key in ("agent", "node", "duration_ms", "token_count", "model"):
            value = getattr(record, key, None)
            if value is not None:
                log_entry[key] = value

        return json.dumps(log_entry, default=str)


def setup_logging(level: str = "INFO", json_output: bool = True) -> None:
    """Configure structured logging for the application."""
    root_logger = logging.getLogger()
    root_logger.setLevel(getattr(logging, level.upper(), logging.INFO))

    # Clear existing handlers
    root_logger.handlers.clear()

    handler = logging.StreamHandler(sys.stdout)
    if json_output:
        handler.setFormatter(JSONFormatter())
    else:
        handler.setFormatter(logging.Formatter(
            "%(asctime)s [%(name)s] %(levelname)s: %(message)s"
        ))

    root_logger.addHandler(handler)

    # Suppress noisy libraries
    for lib in ("httpx", "httpcore", "urllib3", "openai", "anthropic"):
        logging.getLogger(lib).setLevel(logging.WARNING)


# ══════════════════════════════════════════════════════════════════════════════
# Application Metrics (Prometheus-compatible)
# ══════════════════════════════════════════════════════════════════════════════

@dataclass
class Counter:
    """Thread-safe counter metric."""
    name: str
    description: str
    _value: float = 0.0
    _labels: Dict[str, float] = field(default_factory=dict)
    _lock: threading.Lock = field(default_factory=threading.Lock, repr=False)

    def inc(self, amount: float = 1.0, labels: Optional[Dict[str, str]] = None) -> None:
        with self._lock:
            if labels:
                key = json.dumps(labels, sort_keys=True)
                self._labels[key] = self._labels.get(key, 0.0) + amount
            else:
                self._value += amount

    def value(self, labels: Optional[Dict[str, str]] = None) -> float:
        with self._lock:
            if labels:
                key = json.dumps(labels, sort_keys=True)
                return self._labels.get(key, 0.0)
            return self._value


@dataclass
class Histogram:
    """Thread-safe bounded histogram metric for tracking distributions."""
    name: str
    description: str
    max_samples: int = 1000
    _values: deque = field(default_factory=lambda: deque(maxlen=1000))
    _total_count: int = 0
    _total_sum: float = 0.0
    _lock: threading.Lock = field(default_factory=threading.Lock, repr=False)

    def observe(self, value: float) -> None:
        with self._lock:
            self._values.append(value)
            self._total_count += 1
            self._total_sum += value

    @property
    def count(self) -> int:
        with self._lock:
            return self._total_count

    @property
    def sum(self) -> float:
        with self._lock:
            return self._total_sum

    @property
    def avg(self) -> float:
        with self._lock:
            return self._total_sum / self._total_count if self._total_count > 0 else 0.0


class Metrics:
    """Central metrics registry."""

    def __init__(self):
        # Pipeline metrics
        self.pipeline_runs = Counter("pipeline_runs_total", "Total pipeline executions")
        self.pipeline_errors = Counter("pipeline_errors_total", "Total pipeline errors")
        self.pipeline_duration = Histogram("pipeline_duration_seconds", "Pipeline execution duration")

        # Agent metrics
        self.agent_calls = Counter("agent_calls_total", "Total agent invocations")
        self.agent_errors = Counter("agent_errors_total", "Total agent errors")
        self.agent_duration = Histogram("agent_duration_seconds", "Agent execution duration")

        # LLM metrics
        self.llm_requests = Counter("llm_requests_total", "Total LLM API requests")
        self.llm_errors = Counter("llm_errors_total", "Total LLM API errors")
        self.llm_tokens_used = Counter("llm_tokens_total", "Total LLM tokens consumed")
        self.llm_latency = Histogram("llm_latency_seconds", "LLM request latency")

        # Sandbox metrics
        self.sandbox_runs = Counter("sandbox_runs_total", "Total sandbox executions")
        self.sandbox_timeouts = Counter("sandbox_timeouts_total", "Sandbox execution timeouts")

        # Preview metrics
        self.active_previews = Counter("active_previews", "Currently active preview instances")

    def to_dict(self) -> Dict[str, Any]:
        """Export metrics as a dict for the /metrics endpoint."""
        return {
            "pipeline": {
                "total_runs": self.pipeline_runs.value(),
                "total_errors": self.pipeline_errors.value(),
                "avg_duration_s": round(self.pipeline_duration.avg, 2),
            },
            "llm": {
                "total_requests": self.llm_requests.value(),
                "total_errors": self.llm_errors.value(),
                "total_tokens": self.llm_tokens_used.value(),
                "avg_latency_s": round(self.llm_latency.avg, 3),
            },
            "sandbox": {
                "total_runs": self.sandbox_runs.value(),
                "total_timeouts": self.sandbox_timeouts.value(),
            },
        }


# Singleton
metrics = Metrics()


# ══════════════════════════════════════════════════════════════════════════════
# Tracing Utilities
# ══════════════════════════════════════════════════════════════════════════════

@contextmanager
def trace_agent(agent_name: str, session_id: str = ""):
    """Context manager to trace agent execution with timing and metrics."""
    start = time.time()
    metrics.agent_calls.inc(labels={"agent": agent_name})

    extra = {"agent": agent_name}
    if session_id:
        extra["session_id"] = session_id

    logger.info(f"Agent '{agent_name}' started", extra=extra)

    try:
        yield
    except Exception as exc:
        metrics.agent_errors.inc(labels={"agent": agent_name})
        duration = time.time() - start
        logger.error(
            f"Agent '{agent_name}' failed after {duration:.2f}s: {exc}",
            extra={**extra, "duration_ms": int(duration * 1000)},
        )
        raise
    else:
        duration = time.time() - start
        metrics.agent_duration.observe(duration)
        logger.info(
            f"Agent '{agent_name}' completed in {duration:.2f}s",
            extra={**extra, "duration_ms": int(duration * 1000)},
        )


def trace_llm_call(func):
    """Decorator to trace LLM API calls with timing and token metrics."""
    @wraps(func)
    def wrapper(*args, **kwargs):
        start = time.time()
        metrics.llm_requests.inc()
        try:
            result = func(*args, **kwargs)
            duration = time.time() - start
            metrics.llm_latency.observe(duration)
            return result
        except Exception:
            metrics.llm_errors.inc()
            raise
    return wrapper
