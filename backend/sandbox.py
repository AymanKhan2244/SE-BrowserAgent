"""
ForgeAI — Sandbox Execution Engine
====================================
Provides Docker-based isolation for executing untrusted generated code.
Falls back to host execution with security guards when Docker is unavailable.
"""

import ipaddress
import logging
import os
import socket
import subprocess
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, Any, Optional
from urllib.parse import urlparse

logger = logging.getLogger("forgeai.sandbox")


@dataclass
class SandboxConfig:
    """Configuration for sandbox execution."""
    enabled: bool = True
    memory_limit: str = "512m"
    cpu_limit: float = 1.0
    timeout: int = 120
    network_disabled: bool = False
    fail_closed: bool = False
    image: str = "python:3.12-slim"


# ══════════════════════════════════════════════════════════════════════════════
# SSRF Protection
# ══════════════════════════════════════════════════════════════════════════════

BLOCKED_HOSTNAMES = {
    "metadata.google.internal",
    "metadata",
    "kubernetes.default",
    "kubernetes.default.svc",
    "localhost",
}

_SAFE_HOST_ENV_KEYS = (
    "PATH",
    "PATHEXT",
    "SYSTEMROOT",
    "WINDIR",
    "COMSPEC",
    "TEMP",
    "TMP",
    "HOME",
    "USERPROFILE",
    "LANG",
    "LC_ALL",
    "VIRTUAL_ENV",
    "PYTHONPATH",
)


def _sanitized_env() -> Dict[str, str]:
    """Return a minimal environment without server secrets (API keys, JWT, DB)."""
    env = {k: os.environ[k] for k in _SAFE_HOST_ENV_KEYS if k in os.environ}
    env["PYTHONDONTWRITEBYTECODE"] = "1"
    return env


def _is_ip_blocked(addr: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    """Return True if an IP address is private, loopback, link-local, reserved, multicast, or CGNAT."""
    if isinstance(addr, ipaddress.IPv6Address) and addr.ipv4_mapped is not None:
        return _is_ip_blocked(addr.ipv4_mapped)
    return (
        addr.is_private
        or addr.is_loopback
        or addr.is_link_local
        or addr.is_multicast
        or addr.is_reserved
        or addr.is_unspecified
    )


def is_ssrf_safe(url: str) -> bool:
    """Validate that an external URL uses http/https and does not target internal/metadata endpoints."""
    try:
        parsed = urlparse(url)
        if parsed.scheme not in ("http", "https"):
            logger.warning(f"SSRF blocked: disallowed scheme '{parsed.scheme}'")
            return False

        hostname = (parsed.hostname or "").strip().lower()
        if not hostname:
            return False

        if hostname in BLOCKED_HOSTNAMES or hostname.endswith(".internal") or hostname.endswith(".localhost"):
            logger.warning(f"SSRF blocked: disallowed hostname '{hostname}'")
            return False

        # Direct IP literal check (handles IPv4 and IPv6)
        try:
            ip_obj = ipaddress.ip_address(hostname)
            if _is_ip_blocked(ip_obj):
                logger.warning(f"SSRF blocked: direct internal IP '{hostname}'")
                return False
            return True
        except ValueError:
            pass

        # Resolve both IPv4 and IPv6; fail closed on resolution error
        try:
            infos = socket.getaddrinfo(hostname, None, proto=socket.IPPROTO_TCP)
        except socket.gaierror:
            logger.warning(f"SSRF blocked: could not resolve '{hostname}'")
            return False

        if not infos:
            return False

        for info in infos:
            ip_str = info[4][0]
            try:
                ip_obj = ipaddress.ip_address(ip_str)
            except ValueError:
                return False
            if _is_ip_blocked(ip_obj):
                logger.warning(f"SSRF blocked: '{hostname}' resolved to internal IP '{ip_str}'")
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
    except (FileNotFoundError, subprocess.TimeoutExpired, OSError):
        return False


_docker_available: Optional[bool] = None
_docker_checked_at: float = 0.0
_DOCKER_CACHE_TTL = 60.0


def check_docker() -> bool:
    """TTL-cached check for Docker availability."""
    global _docker_available, _docker_checked_at
    now = time.monotonic()
    if _docker_available is None or (now - _docker_checked_at) > _DOCKER_CACHE_TTL:
        _docker_available = is_docker_available()
        _docker_checked_at = now
        if _docker_available:
            logger.info("Docker sandbox: AVAILABLE")
        else:
            logger.warning("Docker sandbox: NOT AVAILABLE")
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
    if config.enabled and config.fail_closed:
        return {
            "success": False,
            "stdout": "",
            "stderr": "Docker sandbox is required (SANDBOX_FAIL_CLOSED=true) but unavailable.",
            "exit_code": -1,
            "executed_in": "blocked",
        }
    return _run_host_guarded(project_path, command, config)


def _run_docker(
    project_path: str,
    command: str,
    config: SandboxConfig,
    session_id: str = "",
) -> Dict[str, Any]:
    """Execute command inside a disposable Docker container."""
    abs_path = str(Path(project_path).resolve())

    docker_cmd = [
        "docker", "run",
        "--rm",
        "--memory", config.memory_limit,
        f"--cpus={config.cpu_limit}",
        "--pids-limit", "256",
        "--tmpfs", "/tmp:rw,noexec,nosuid,size=256m",
        "-e", "PIP_CACHE_DIR=/tmp/pip-cache",
        "-e", "PIP_TARGET=/workspace/.forgeai_deps",
        "-e", "PYTHONPATH=/workspace/.forgeai_deps",
        "-v", f"{abs_path}:/workspace:rw",
        "-w", "/workspace",
        "--security-opt", "no-new-privileges",
    ]
    if session_id:
        docker_cmd.extend(["--label", f"forgeai.session={session_id}"])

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
        if config.fail_closed:
            return {
                "success": False,
                "stdout": "",
                "stderr": f"Docker execution failed: {exc}",
                "exit_code": -1,
                "executed_in": "docker",
            }
        return _run_host_guarded(project_path, command, config)


def _run_host_guarded(
    project_path: str,
    command: str,
    config: SandboxConfig,
) -> Dict[str, Any]:
    """Execute command on host with sanitized env and security guards."""
    logger.warning("Executing on host (no Docker isolation)")

    try:
        result = subprocess.run(
            command,
            cwd=project_path,
            shell=True,
            capture_output=True,
            text=True,
            timeout=config.timeout,
            env=_sanitized_env(),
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
    """Force-remove any lingering Docker containers labelled for a session."""
    if not session_id or not check_docker():
        return
    try:
        ps = subprocess.run(
            ["docker", "ps", "-aq", "--filter", f"label=forgeai.session={session_id}"],
            capture_output=True,
            text=True,
            timeout=5,
        )
        cids = [line.strip() for line in ps.stdout.splitlines() if line.strip()]
        if cids:
            subprocess.run(["docker", "rm", "-f", *cids], capture_output=True, timeout=10)
    except Exception as exc:
        logger.warning(f"Sandbox cleanup failed for session '{session_id}': {exc}")
