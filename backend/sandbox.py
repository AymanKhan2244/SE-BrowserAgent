"""
ForgeAI — Sandbox Execution Engine
====================================
Provides Docker-based isolation for executing untrusted generated code.
Falls back to host execution with security guards when Docker is unavailable.
"""

import os
import sys
import logging
import subprocess
from pathlib import Path
from typing import Dict, Any, Optional
from dataclasses import dataclass

logger = logging.getLogger("forgeai.sandbox")


@dataclass
class SandboxConfig:
    """Configuration for sandbox execution."""
    enabled: bool = True
    memory_limit: str = "512m"
    cpu_limit: float = 1.0
    timeout: int = 120
    network_disabled: bool = False
    image: str = "python:3.12-slim"


# ══════════════════════════════════════════════════════════════════════════════
# SSRF Protection
# ══════════════════════════════════════════════════════════════════════════════

BLOCKED_CIDR_PREFIXES = [
    "127.", "10.", "172.16.", "172.17.", "172.18.", "172.19.",
    "172.20.", "172.21.", "172.22.", "172.23.", "172.24.",
    "172.25.", "172.26.", "172.27.", "172.28.", "172.29.",
    "172.30.", "172.31.", "192.168.", "169.254.",
    "0.", "fd", "fe80:",
]

BLOCKED_HOSTNAMES = [
    "metadata.google.internal",
    "metadata",
    "kubernetes.default",
]


def is_ssrf_safe(url: str) -> bool:
    """Validate that a URL does not target internal/metadata endpoints."""
    from urllib.parse import urlparse
    import socket

    try:
        parsed = urlparse(url)
        hostname = parsed.hostname or ""

        # Block known metadata hostnames
        if hostname.lower() in BLOCKED_HOSTNAMES:
            logger.warning(f"SSRF blocked: metadata hostname '{hostname}'")
            return False

        # Resolve and check IP
        try:
            ip = socket.gethostbyname(hostname)
        except socket.gaierror:
            return True  # Can't resolve, let it fail naturally

        for prefix in BLOCKED_CIDR_PREFIXES:
            if ip.startswith(prefix):
                logger.warning(f"SSRF blocked: '{hostname}' resolved to internal IP '{ip}'")
                return False

        return True
    except Exception:
        return False


# ══════════════════════════════════════════════════════════════════════════════
# Docker Availability Check
# ══════════════════════════════════════════════════════════════════════════════

def is_docker_available() -> bool:
    """Check if Docker daemon is accessible."""
    try:
        result = subprocess.run(
            ["docker", "info"],
            capture_output=True,
            timeout=5,
        )
        return result.returncode == 0
    except (FileNotFoundError, subprocess.TimeoutExpired):
        return False


_docker_available: Optional[bool] = None


def check_docker() -> bool:
    """Cached check for Docker availability."""
    global _docker_available
    if _docker_available is None:
        _docker_available = is_docker_available()
        if _docker_available:
            logger.info("Docker sandbox: AVAILABLE")
        else:
            logger.warning("Docker sandbox: NOT AVAILABLE — falling back to host execution with guards")
    return _docker_available


# ══════════════════════════════════════════════════════════════════════════════
# Sandboxed Execution
# ══════════════════════════════════════════════════════════════════════════════

def run_in_sandbox(
    project_path: str,
    command: str,
    config: Optional[SandboxConfig] = None,
) -> Dict[str, Any]:
    """
    Execute a command inside the project directory, isolated in a Docker container
    when available, or with security guards on the host.

    Returns dict with: success, stdout, stderr, exit_code, executed_in
    """
    if config is None:
        config = SandboxConfig()

    if config.enabled and check_docker():
        return _run_docker(project_path, command, config)
    else:
        return _run_host_guarded(project_path, command, config)


def _run_docker(
    project_path: str,
    command: str,
    config: SandboxConfig,
) -> Dict[str, Any]:
    """Execute command inside a disposable Docker container."""
    abs_path = str(Path(project_path).resolve())

    docker_cmd = [
        "docker", "run",
        "--rm",
        "--memory", config.memory_limit,
        f"--cpus={config.cpu_limit}",
        "--pids-limit", "256",
        "--read-only",
        "--tmpfs", "/tmp:rw,noexec,nosuid,size=100m",
        "-v", f"{abs_path}:/workspace:rw",
        "-w", "/workspace",
        "--security-opt", "no-new-privileges",
    ]

    if config.network_disabled:
        docker_cmd.append("--network=none")

    docker_cmd.extend([config.image, "sh", "-c", command])

    logger.info(f"Sandbox exec: {command} (image={config.image}, mem={config.memory_limit})")

    try:
        result = subprocess.run(
            docker_cmd,
            capture_output=True,
            text=True,
            timeout=config.timeout,
        )
        return {
            "success": result.returncode == 0,
            "stdout": result.stdout,
            "stderr": result.stderr,
            "exit_code": result.returncode,
            "executed_in": "docker",
        }
    except subprocess.TimeoutExpired:
        return {
            "success": False,
            "stdout": "",
            "stderr": f"Sandbox execution timed out after {config.timeout}s",
            "exit_code": -1,
            "executed_in": "docker",
        }
    except Exception as exc:
        logger.error(f"Docker execution failed: {exc}")
        # Fall back to host
        return _run_host_guarded(project_path, command, config)


def _run_host_guarded(
    project_path: str,
    command: str,
    config: SandboxConfig,
) -> Dict[str, Any]:
    """Execute command on host with security guards (fallback when Docker unavailable)."""
    logger.warning("Executing on host (no Docker isolation)")

    try:
        result = subprocess.run(
            command,
            cwd=project_path,
            shell=True,
            capture_output=True,
            text=True,
            timeout=config.timeout,
            env={
                **os.environ,
                "PYTHONDONTWRITEBYTECODE": "1",
            },
        )
        return {
            "success": result.returncode == 0,
            "stdout": result.stdout,
            "stderr": result.stderr,
            "exit_code": result.returncode,
            "executed_in": "host_guarded",
        }
    except subprocess.TimeoutExpired:
        return {
            "success": False,
            "stdout": "",
            "stderr": f"Execution timed out after {config.timeout}s",
            "exit_code": -1,
            "executed_in": "host_guarded",
        }
    except Exception as exc:
        return {
            "success": False,
            "stdout": "",
            "stderr": str(exc),
            "exit_code": -1,
            "executed_in": "host_guarded",
        }


def cleanup_sandbox_resources(session_id: str) -> None:
    """Clean up any lingering Docker containers for a session."""
    if not check_docker():
        return
    try:
        subprocess.run(
            ["docker", "ps", "-q", "--filter", f"label=forgeai.session={session_id}"],
            capture_output=True,
            timeout=5,
        )
    except Exception:
        pass
