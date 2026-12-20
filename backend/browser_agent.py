import os
import re
import sys
import time
import signal
import socket
import logging
import subprocess
import urllib.request
import urllib.error
from pathlib import Path
from typing import Dict, Any, Optional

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


def browser_agent(
    project_root: str,
    run_command: str,
    host: str = '127.0.0.1',
) -> Dict[str, Any]:
    logger.info('[6/6] Browser Agent testing the generated app...')
    root = Path(project_root)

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

    # If it's a CLI / script application, execute it directly with a short timeout
    if not is_web:
        logger.info(f"     CLI/Batch application detected. Executing: {adjusted_run_command}")
        try:
            proc = subprocess.run(
                adjusted_run_command,
                cwd=str(root),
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
            }
        except subprocess.TimeoutExpired:
            return {
                'success': False,
                'url': 'cli://execution',
                'page_title': '',
                'status_code': -1,
                'errors': ['CLI execution timed out after 15s.'],
                'screenshot_path': None,
            }
        except Exception as exc:
            return {
                'success': False,
                'url': 'cli://execution',
                'page_title': '',
                'status_code': -1,
                'errors': [str(exc)],
                'screenshot_path': None,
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

    from backend.sandbox import _sanitized_env
    proc_env = {**_sanitized_env(), "PORT": str(port)}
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
        app_process.kill()

        error_msg = f"Server exited prematurely with code {poll_code}: {stderr_output[:300]}" if poll_code is not None else "Server did not start within 30 seconds."
        logger.warning(f'     Server wait failed: {error_msg}')
        return {
            'success': False,
            'url': url,
            'page_title': '',
            'status_code': poll_code,
            'errors': [error_msg],
            'screenshot_path': None,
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
        if os.name == "nt":
            try:
                subprocess.run(
                    ["taskkill", "/F", "/T", "/PID", str(app_process.pid)],
                    capture_output=True,
                    timeout=5,
                )
            except Exception:
                app_process.kill()
        else:
            try:
                os.killpg(os.getpgid(app_process.pid), signal.SIGKILL)
            except Exception:
                app_process.kill()
        try:
            app_process.wait(timeout=5)
        except Exception:
            pass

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
    }


def browser_agent_node(state: dict) -> dict:
    result = browser_agent(
        project_root=state['project_root'],
        run_command=state['manifest'].run_command,
    )
    return {'browser_result': result}
