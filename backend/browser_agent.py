import os
import re
import sys
import time
import signal
import shutil
import socket
import logging
import tempfile
import subprocess
import urllib.request
import urllib.error
from pathlib import Path
from typing import Dict, Any, Optional, Tuple

logger = logging.getLogger("forgeai")


def _get_free_port(preferred: int = 8080) -> int:
    """Find a free port on localhost, trying preferred first."""
    for p in [preferred, 5000, 3000, 8081, 8082, 9000]:
        try:
            with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
                s.bind(('127.0.0.1', p))
                return p
        except OSError:
            continue
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(('127.0.0.1', 0))
        return s.getsockname()[1]


def _detect_port(run_command: str) -> int:
    m = re.search(r'--port[=\s]+(\d+)', run_command)
    if m:
        return int(m.group(1))
    cmd = run_command.lower()
    if 'flask' in cmd or 'app.py' in cmd:
        return 5000
    if 'node' in cmd or 'npm' in cmd:
        return 3000
    if 'uvicorn' in cmd or 'fastapi' in cmd:
        return 8000
    return 8000


def _is_web_server_command(run_command: str, root: Path) -> bool:
    """Determine whether the command runs a persistent web server or a CLI/batch script."""
    cmd = run_command.lower()
    web_keywords = ['uvicorn', 'fastapi', 'flask', 'gunicorn', 'http.server', 'streamlit', 'node', 'npm', 'yarn', 'serve']
    if any(k in cmd for k in web_keywords):
        return True
    # Check entry file content for web frameworks
    py_files = list(root.glob("*.py")) + list(root.glob("*/*.py"))
    for pf in py_files[:5]:
        try:
            text = pf.read_text(encoding="utf-8", errors="ignore").lower()
            if any(k in text for k in ['fastapi', 'flask', 'aiohttp', 'tornado', 'bottle', 'uvicorn', 'wsgiref', 'http.server']):
                return True
        except Exception:
            pass
    return False


def _find_chromium_executable() -> Optional[str]:
    """
    Auto-discover the Playwright Chromium executable installed on this machine.
    Looks in the standard ms-playwright directory for the latest chromium-XXXX
    folder and returns the path to chrome.exe / chrome.
    Returns None if not found (playwright will fall back to its default).
    """
    import os
    import glob

    candidates = []
    custom_pw = os.getenv("PLAYWRIGHT_BROWSERS_PATH", "").strip()
    if custom_pw:
        candidates.append(custom_pw)
    candidates.extend([
        os.path.expandvars(r"%LOCALAPPDATA%\ms-playwright"),
        os.path.expanduser("~/.cache/ms-playwright"),
        os.path.expanduser("~/Library/Caches/ms-playwright"),
    ])

    for base in candidates:
        if not os.path.isdir(base):
            continue

        pattern = os.path.join(base, "chromium-*")
        dirs = sorted(
            [d for d in glob.glob(pattern) if os.path.isdir(d) and "headless" not in d],
            reverse=True,
        )
        for d in dirs:
            for exe_name in ("chrome-win64/chrome.exe", "chrome-linux/chrome", "chrome-mac/Chromium.app/Contents/MacOS/Chromium"):
                exe = os.path.join(d, exe_name)
                if os.path.isfile(exe):
                    return exe
    return None


def _wait_for_server(host: str, port: int, app_process: subprocess.Popen, timeout: int = 15) -> bool:
    url = f'http://{host}:{port}/'
    deadline = time.time() + timeout
    while time.time() < deadline:
        # If subprocess already exited, stop waiting immediately
        if app_process.poll() is not None:
            return False
        try:
            urllib.request.urlopen(url, timeout=1.5)
            return True
        except urllib.error.HTTPError:
            return True
        except (urllib.error.URLError, OSError):
            time.sleep(0.5)
    return False


def _find_requirements_file(root: Path) -> Optional[Path]:
    """Return the generated project's requirements.txt if present and non-empty."""
    for candidate in (root / "requirements.txt", root / "backend" / "requirements.txt"):
        if candidate.is_file():
            try:
                content = candidate.read_text(encoding="utf-8", errors="ignore")
                has_pkg = any(
                    line.strip() and not line.strip().startswith("#")
                    for line in content.splitlines()
                )
                if has_pkg:
                    return candidate
            except Exception:
                return candidate
    return None


def _needs_python_venv(root: Path, run_command: str) -> Tuple[bool, Optional[Path]]:
    """Determine whether the generated project should be tested inside a temporary Python venv."""
    req_file = _find_requirements_file(root)
    cmd = run_command.strip().lower()

    # Pure static HTML served with http.server and no requirements.txt does not need a venv
    if "http.server" in cmd and req_file is None:
        return False, None

    # Pure Node / frontend commands without Python requirements do not need a Python venv
    if (cmd.startswith(("node ", "npm ", "yarn ", "pnpm ", "npx ")) or "next " in cmd) and req_file is None:
        return False, None

    if req_file is not None:
        return True, req_file

    py_keywords = ("python", "uvicorn", "fastapi", "flask", "gunicorn", "streamlit", "pytest")
    if any(k in cmd for k in py_keywords):
        return True, None

    return False, None


def _get_venv_paths(venv_dir: Path) -> Tuple[Path, Path]:
    """Return (venv_bin_dir, venv_python_exe) for the current OS."""
    bin_dir = venv_dir / ("Scripts" if os.name == "nt" else "bin")
    python_exe = bin_dir / ("python.exe" if os.name == "nt" else "python")
    return bin_dir, python_exe


def _create_ephemeral_venv(
    req_file: Optional[Path],
    base_env: Dict[str, str],
    timeout: int = 120,
) -> Tuple[Optional[Path], Optional[Path], Optional[Path], Optional[str], Optional[str]]:
    """
    Create a temporary isolated Python virtual environment (preferring `uv` for speed,
    falling back to `python -m venv`) and install requirements.txt when present.

    Returns: (venv_dir, venv_bin, venv_python, backend_name, error_message)
    """
    venv_dir = Path(tempfile.mkdtemp(prefix="forgeai_browser_venv_"))
    uv_exe = shutil.which("uv")
    backend = "uv" if uv_exe else "venv"

    try:
        if uv_exe:
            logger.info(f"     Creating ephemeral venv with uv: {venv_dir}")
            create_cmd = [uv_exe, "venv", str(venv_dir), "--python", sys.executable]
        else:
            logger.info(f"     Creating ephemeral venv with python -m venv: {venv_dir}")
            create_cmd = [sys.executable, "-m", "venv", str(venv_dir)]

        create_proc = subprocess.run(
            create_cmd,
            env=base_env,
            capture_output=True,
            text=True,
            timeout=timeout,
        )
        if create_proc.returncode != 0:
            detail = (create_proc.stderr or create_proc.stdout or "").strip()[:400]
            shutil.rmtree(venv_dir, ignore_errors=True)
            return None, None, None, backend, f"Failed to create virtual environment ({backend}): {detail}"

        venv_bin, venv_python = _get_venv_paths(venv_dir)
        if not venv_python.exists():
            shutil.rmtree(venv_dir, ignore_errors=True)
            return None, None, None, backend, f"Virtual environment interpreter missing at {venv_python}"

        if req_file is not None:
            logger.info(f"     Installing dependencies from {req_file.name} into ephemeral venv...")
            if uv_exe:
                install_cmd = [uv_exe, "pip", "install", "--python", str(venv_python), "-r", str(req_file)]
            else:
                install_cmd = [
                    str(venv_python),
                    "-m",
                    "pip",
                    "install",
                    "--disable-pip-version-check",
                    "-q",
                    "-r",
                    str(req_file),
                ]

            install_proc = subprocess.run(
                install_cmd,
                env={
                    **base_env,
                    "VIRTUAL_ENV": str(venv_dir),
                    "PATH": f"{venv_bin}{os.pathsep}{base_env.get('PATH', '')}",
                },
                capture_output=True,
                text=True,
                timeout=timeout,
            )
            if install_proc.returncode != 0:
                detail = (install_proc.stderr or install_proc.stdout or "").strip()[:500]
                shutil.rmtree(venv_dir, ignore_errors=True)
                return (
                    None,
                    None,
                    None,
                    backend,
                    f"Dependency installation failed in ephemeral venv ({req_file.name}): {detail}",
                )

        return venv_dir, venv_bin, venv_python, backend, None
    except subprocess.TimeoutExpired:
        shutil.rmtree(venv_dir, ignore_errors=True)
        return None, None, None, backend, f"Ephemeral venv setup timed out after {timeout}s."
    except Exception as exc:
        shutil.rmtree(venv_dir, ignore_errors=True)
        return None, None, None, backend, f"Ephemeral venv error: {exc}"


def _rewrite_command_for_venv(run_command: str, venv_bin: Path, venv_python: Path) -> str:
    """Rewrite a Python/ASGI/WSGI command so it runs inside the ephemeral virtual environment."""
    cmd = run_command.strip()
    quoted_sys = f'"{sys.executable}"'
    quoted_venv_py = f'"{venv_python}"'

    if cmd.startswith(quoted_sys):
        return f"{quoted_venv_py}{cmd[len(quoted_sys):]}"
    if cmd.startswith("python3 "):
        return f"{quoted_venv_py} {cmd[8:]}"
    if cmd.startswith("python "):
        return f"{quoted_venv_py} {cmd[7:]}"

    first_token = cmd.split(maxsplit=1)[0].strip('"')
    remainder = cmd[len(cmd.split(maxsplit=1)[0]):].lstrip()
    if first_token.lower() in ("uvicorn", "flask", "streamlit", "gunicorn", "pytest"):
        return f"{quoted_venv_py} -m {first_token} {remainder}".strip()

    tool_path = shutil.which(first_token, path=str(venv_bin))
    if tool_path:
        return f'"{tool_path}" {remainder}'.strip()

    return cmd


def _terminate_process(proc: subprocess.Popen) -> None:
    """Terminate a spawned subprocess and its child tree safely."""
    if proc.poll() is not None:
        return
    if os.name == "nt":
        try:
            subprocess.run(
                ["taskkill", "/F", "/T", "/PID", str(proc.pid)],
                capture_output=True,
                timeout=5,
            )
        except Exception:
            proc.kill()
    else:
        try:
            os.killpg(os.getpgid(proc.pid), signal.SIGKILL)
        except Exception:
            proc.kill()
    try:
        proc.wait(timeout=5)
    except Exception:
        pass


def _cleanup_venv(venv_dir: Optional[Path]) -> None:
    """Remove an ephemeral virtual environment directory safely."""
    if venv_dir is None or not venv_dir.exists():
        return
    try:
        shutil.rmtree(venv_dir, ignore_errors=False)
        logger.info(f"     Cleaned up ephemeral venv: {venv_dir}")
    except Exception:
        # Windows may take a brief moment to release executable locks
        time.sleep(0.3)
        shutil.rmtree(venv_dir, ignore_errors=True)


def browser_agent(
    project_root: str,
    run_command: str,
    host: str = '127.0.0.1',
    use_venv: Optional[bool] = None,
) -> Dict[str, Any]:
    logger.info('[6/6] Browser Agent testing the generated app...')
    root = Path(project_root)

    from backend.sandbox import _sanitized_env
    from backend.config import settings

    effective_use_venv = settings.browser_test_use_venv if use_venv is None else use_venv
    venv_timeout = settings.browser_test_venv_timeout
    base_env = _sanitized_env()

    # Sanitize run_command: handle macOS/Linux open commands for static HTML apps & sys.executable for python
    cmd_parts = run_command.strip()
    if cmd_parts.startswith(("open ", "xdg-open ", "start ")) or cmd_parts.endswith(".html"):
        serve_dir = "frontend" if (root / "frontend" / "index.html").exists() else "."
        adjusted_run_command = f'"{sys.executable}" -m http.server 8000 --directory {serve_dir}'
    elif cmd_parts.startswith("python "):
        adjusted_run_command = f'"{sys.executable}" {cmd_parts[7:]}'
    elif cmd_parts.startswith("python3 "):
        adjusted_run_command = f'"{sys.executable}" {cmd_parts[8:]}'
    else:
        adjusted_run_command = cmd_parts

    is_web = _is_web_server_command(adjusted_run_command, root)

    venv_dir: Optional[Path] = None
    venv_backend: Optional[str] = None
    proc_env = dict(base_env)

    try:
        # Spin up an ephemeral isolated Python venv when appropriate
        if effective_use_venv:
            needs_venv, req_file = _needs_python_venv(root, adjusted_run_command)
            if needs_venv:
                venv_dir, venv_bin, venv_python, venv_backend, venv_err = _create_ephemeral_venv(
                    req_file=req_file,
                    base_env=base_env,
                    timeout=venv_timeout,
                )
                if venv_err or venv_dir is None or venv_bin is None or venv_python is None:
                    logger.warning(f"     {venv_err}")
                    return {
                        'success': False,
                        'url': 'cli://execution' if not is_web else f'http://{host}:{_detect_port(adjusted_run_command)}/',
                        'page_title': '',
                        'status_code': -1,
                        'errors': [venv_err or 'Failed to initialize ephemeral virtual environment.'],
                        'screenshot_path': None,
                        'venv_used': False,
                        'venv_backend': venv_backend,
                    }

                adjusted_run_command = _rewrite_command_for_venv(adjusted_run_command, venv_bin, venv_python)
                proc_env.pop("PYTHONPATH", None)
                proc_env["VIRTUAL_ENV"] = str(venv_dir)
                proc_env["PATH"] = f"{venv_bin}{os.pathsep}{proc_env.get('PATH', '')}"

        # If it's a CLI / script application, execute it directly with a short timeout
        if not is_web:
            logger.info(f"     CLI/Batch application detected. Executing: {adjusted_run_command}")
            try:
                proc = subprocess.run(
                    adjusted_run_command,
                    cwd=str(root),
                    env=proc_env,
                    shell=True,
                    capture_output=True,
                    text=True,
                    timeout=15,
                )
                success = (proc.returncode == 0)
                errors = [proc.stderr.strip()] if proc.returncode != 0 and proc.stderr else []
                return {
                    'success': success,
                    'url': 'cli://execution',
                    'page_title': 'CLI / Script Output',
                    'status_code': proc.returncode,
                    'errors': errors,
                    'screenshot_path': None,
                    'output': proc.stdout[:1000] if proc.stdout else '',
                    'venv_used': venv_dir is not None,
                    'venv_backend': venv_backend,
                }
            except subprocess.TimeoutExpired:
                return {
                    'success': False,
                    'url': 'cli://execution',
                    'page_title': '',
                    'status_code': -1,
                    'errors': ['CLI execution timed out after 15s.'],
                    'screenshot_path': None,
                    'venv_used': venv_dir is not None,
                    'venv_backend': venv_backend,
                }
            except Exception as exc:
                return {
                    'success': False,
                    'url': 'cli://execution',
                    'page_title': '',
                    'status_code': -1,
                    'errors': [str(exc)],
                    'screenshot_path': None,
                    'venv_used': venv_dir is not None,
                    'venv_backend': venv_backend,
                }

        # Web application flow
        port = _detect_port(adjusted_run_command)
        # Ensure port does not conflict with ForgeAI (port 8000)
        if port == 8000:
            port = _get_free_port(preferred=8080)
            if re.search(r"http\.server\s+8000\b", adjusted_run_command):
                adjusted_run_command = re.sub(r"(http\.server\s+)8000\b", rf"\g<1>{port}", adjusted_run_command)
            elif re.search(r"--port[=\s]+8000\b", adjusted_run_command):
                adjusted_run_command = re.sub(r"(--port[=\s]+)8000\b", rf"\g<1>{port}", adjusted_run_command)
            elif "--port" not in adjusted_run_command and any(
                k in adjusted_run_command.lower() for k in ("uvicorn", "fastapi", "streamlit")
            ):
                adjusted_run_command += f" --port {port}"

        url = f'http://{host}:{port}/'
        logger.info(f'     App URL      : {url}')
        logger.info(f'     Run command  : {adjusted_run_command}')

        proc_env["PORT"] = str(port)
        try:
            app_process = subprocess.Popen(
                adjusted_run_command,
                cwd=str(root),
                env=proc_env,
                shell=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.PIPE,
                start_new_session=(os.name != "nt"),
            )
        except Exception as exc:
            logger.error(f'     ERROR: Could not start the app: {exc}')
            return {
                'success': False,
                'url': url,
                'page_title': '',
                'status_code': None,
                'errors': [str(exc)],
                'screenshot_path': None,
                'venv_used': venv_dir is not None,
                'venv_backend': venv_backend,
            }

        logger.info('     Waiting for server to be ready...')
        ready = _wait_for_server(host, port, app_process=app_process, timeout=30)
        if not ready:
            poll_code = app_process.poll()
            stderr_output = ""
            try:
                _, stderr_bytes = app_process.communicate(timeout=2)
                stderr_output = stderr_bytes.decode("utf-8", errors="ignore")
            except Exception:
                pass
            _terminate_process(app_process)

            error_msg = f"Server exited prematurely with code {poll_code}: {stderr_output[:300]}" if poll_code is not None else "Server did not start within 30 seconds."
            logger.warning(f'     Server wait failed: {error_msg}')
            return {
                'success': False,
                'url': url,
                'page_title': '',
                'status_code': poll_code,
                'errors': [error_msg],
                'screenshot_path': None,
                'venv_used': venv_dir is not None,
                'venv_backend': venv_backend,
            }
        logger.info('     Server READY')

        screenshot_path = str(root / 'browser_test_screenshot.png')
        errors = []
        page_title = ''
        status_code = None

        try:
            from playwright.sync_api import sync_playwright

            with sync_playwright() as pw:
                chromium_exe = _find_chromium_executable()
                launch_kwargs = dict(headless=True)
                if chromium_exe:
                    launch_kwargs['executable_path'] = chromium_exe
                browser = pw.chromium.launch(**launch_kwargs)
                context = browser.new_context()
                page = context.new_page()

                page.on("pageerror", lambda err: errors.append(f"Uncaught JS error: {err}"))
                page.on(
                    "console",
                    lambda msg: errors.append(f"Console error: {msg.text}")
                    if msg.type == "error" and "favicon.ico" not in msg.text
                    else None,
                )

                try:
                    response = page.goto(url, wait_until='networkidle', timeout=30000)
                    status_code = response.status if response else None
                    if status_code and status_code >= 400:
                        errors.append(f'HTTP {status_code} returned by the server.')
                except Exception as nav_exc:
                    errors.append(f'Navigation failed: {nav_exc}')

                page.wait_for_timeout(2000)

                body_text = ''
                try:
                    body_text = page.locator('body').inner_text(timeout=5000)
                    if len(body_text.strip()) < 5:
                        errors.append('Page body appears empty - the app may have crashed.')
                except Exception:
                    errors.append('Could not read page body content.')

                page_title = page.title()
                if not page_title.strip():
                    if len(body_text.strip()) < 5 or status_code is None or status_code >= 400:
                        errors.append('Page title is empty - the page may not have loaded correctly.')
                    else:
                        logger.info('     Page title   : (empty, but body rendered OK)')
                else:
                    logger.info(f'     Page title   : {page_title}')

                page.screenshot(path=screenshot_path, full_page=True)
                logger.info(f'     Screenshot   : {screenshot_path}')

                context.close()
                browser.close()

        except ImportError:
            errors.append('Playwright not installed. Run: pip install playwright && playwright install')
        except Exception as exc:
            errors.append(f'Playwright error: {exc}')
        finally:
            _terminate_process(app_process)

        success = len(errors) == 0
        if success:
            logger.info('     All smoke tests passed!')
        else:
            logger.warning(f'     {len(errors)} smoke test(s) failed:')
            for err in errors:
                logger.warning(f'       - {err}')

        return {
            'success': success,
            'url': url,
            'page_title': page_title,
            'status_code': status_code,
            'errors': errors,
            'screenshot_path': screenshot_path if Path(screenshot_path).exists() else None,
            'venv_used': venv_dir is not None,
            'venv_backend': venv_backend,
        }
    finally:
        _cleanup_venv(venv_dir)


def browser_agent_node(state: dict) -> dict:
    result = browser_agent(
        project_root=state['project_root'],
        run_command=state['manifest'].run_command,
    )
    return {'browser_result': result}
