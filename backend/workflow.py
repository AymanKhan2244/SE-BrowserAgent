"""
ForgeAI / SE-BrowserAgent — Main Orchestration Server & API
===========================================================
Production-grade FastAPI application with LangGraph multi-agent pipeline,
Server-Sent Events (SSE) streaming, sandboxed execution guards, and
reverse-proxy app preview capabilities.
"""

import sys as _sys
from pathlib import Path as _Path

_ROOT_DIR = str(_Path(__file__).resolve().parent.parent)
if _ROOT_DIR not in _sys.path:
    _sys.path.insert(0, _ROOT_DIR)

from langgraph.graph import StateGraph, END, START
from backend.pipeline import (
    planner_agent,
    architect_agent,
    coding_agent,
    debugger_agent,
    terminal_agent,
    save_project,
    validate_project,
    _sanitize_slug,
    PlannerOutput,
    ProjectManifest,
    GeneratedFile,
)
from backend.browser_agent import browser_agent
from typing import List, Dict, Any, Optional
from typing_extensions import TypedDict
from pathlib import Path
import os
import json
import uuid
import asyncio
import logging
import threading
import traceback
import socket
import shutil
from dataclasses import dataclass
from contextlib import asynccontextmanager

import httpx
from pydantic import BaseModel
from fastapi import FastAPI, Query, Request, HTTPException
from fastapi.responses import HTMLResponse, FileResponse, JSONResponse, RedirectResponse, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from starlette.responses import StreamingResponse
from dotenv import load_dotenv

# ══════════════════════════════════════════════════════════════════════════════
# Production Modules
# ══════════════════════════════════════════════════════════════════════════════

from backend.config import settings
from backend.auth import (
    AuthMiddleware,
    OIDCClient,
    create_token,
    revoke_token,
    hash_password,
    verify_password,
    session_ownership,
    SESSION_COOKIE_NAME,
)
from backend.database import DatabaseManager
from backend.state import create_backend, SessionManager
from backend.sandbox import _sanitized_env
from backend.observability import setup_logging, metrics
from backend.llm_provider import setup_providers

# ══════════════════════════════════════════════════════════════════════════════
# Logging & Environment Setup
# ══════════════════════════════════════════════════════════════════════════════

load_dotenv()

# Use structured logging in non-debug mode
if not settings.debug:
    setup_logging(level=settings.log_level, json_output=True)
else:
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s [%(name)s] %(levelname)s: %(message)s",
    )
logger = logging.getLogger("forgeai")

# Rate limiting (optional via slowapi)
try:
    from slowapi import Limiter, _rate_limit_exceeded_handler
    from slowapi.util import get_remote_address
    from slowapi.errors import RateLimitExceeded
    limiter = Limiter(key_func=get_remote_address, default_limits=[settings.rate_limit_default])
    HAS_SLOWAPI = True
except ImportError:
    limiter = None
    HAS_SLOWAPI = False

# ══════════════════════════════════════════════════════════════════════════════
# Security Configuration
# ══════════════════════════════════════════════════════════════════════════════

ALLOWED_ORIGINS = settings.allowed_origins

# Initialize OIDC client (OAuth 2.0 + OpenID Connect)
oidc = OIDCClient(
    issuer=settings.oidc_issuer,
    client_id=settings.oidc_client_id,
    client_secret=settings.oidc_client_secret,
    redirect_uri=settings.oidc_redirect_uri,
    scopes=settings.oidc_scopes,
)

# Initialize dedicated Google OAuth 2.0 + OIDC client
google_oidc = OIDCClient(
    issuer="https://accounts.google.com",
    client_id=settings.google_client_id or (
        settings.oidc_client_id if "accounts.google.com" in settings.oidc_issuer else ""
    ),
    client_secret=settings.google_client_secret or (
        settings.oidc_client_secret if "accounts.google.com" in settings.oidc_issuer else ""
    ),
    redirect_uri=settings.google_redirect_uri or settings.oidc_redirect_uri,
    scopes="openid email profile",
)

# Initialize auth middleware
auth = AuthMiddleware(
    api_key=settings.forgeai_api_key,
    jwt_secret=settings.jwt_secret,
    jwt_algorithm=settings.jwt_algorithm,
    oidc_configured=oidc.is_configured or google_oidc.is_configured,
)

# Initialize persistent database
db = DatabaseManager(settings.database_url)
db.init_db()

# Initialize state backend
state_backend = create_backend(settings.redis_url)
session_manager = SessionManager(state_backend)

# Initialize LLM provider manager
llm_manager = setup_providers(
    groq_keys=settings.effective_groq_keys,
    default_model=settings.default_model,
    fallback_model=settings.fallback_model,
    temperature=settings.llm_temperature,
    openai_key=settings.openai_api_key,
    anthropic_key=settings.anthropic_api_key,
    google_key=settings.google_api_key,
)

async def verify_api_key(request: Request):
    """Authenticate request using the new auth middleware."""
    return await auth(request)

def is_safe_path(base_dir: Path, target_path: Path) -> bool:
    """Ensure that the resolved target path is safely contained within base_dir."""
    try:
        resolved_base = base_dir.resolve()
        resolved_target = target_path.resolve()
        return resolved_target.is_relative_to(resolved_base)
    except (ValueError, RuntimeError):
        return False

# ══════════════════════════════════════════════════════════════════════════════
# Process Registry & Lifecycle Management
# ══════════════════════════════════════════════════════════════════════════════

@dataclass
class AppInstance:
    session_id: str
    port: int
    process: asyncio.subprocess.Process
    base_url: str

    @property
    def is_alive(self) -> bool:
        return self.process.returncode is None

registry: Dict[str, AppInstance] = {}

@asynccontextmanager
async def lifespan(app: FastAPI):
    """Manage application lifespan and clean up zombie preview processes on shutdown."""
    logger.info("ForgeAI Server starting up...")
    yield
    logger.info("Cleaning up running preview processes...")
    for sid, instance in list(registry.items()):
        if instance.is_alive:
            try:
                instance.process.terminate()
                await asyncio.wait_for(instance.process.wait(), timeout=5)
            except Exception:
                instance.process.kill()
    registry.clear()
    logger.info("ForgeAI Server stopped.")

# ══════════════════════════════════════════════════════════════════════════════
# LangGraph DAG & State Definition
# ══════════════════════════════════════════════════════════════════════════════

class PipelineState(TypedDict):
    query: str
    output_dir: str
    plan: Optional[PlannerOutput]
    manifest: Optional[ProjectManifest]
    generated_files: Optional[List[GeneratedFile]]
    debugged_files: Optional[List[GeneratedFile]]
    validation_warnings: List[str]
    project_root: Optional[str]
    terminal_result: Optional[Dict[str, Any]]
    browser_result: Optional[Dict[str, Any]]
    retry_count: int
    max_retries: int
    error: Optional[str]

def planner_node(state: PipelineState):
    query = state.get("query", "")
    plan = planner_agent(query)
    return {"plan": plan}

def architect_node(state: PipelineState):
    manifest = architect_agent(state["plan"])
    return {"manifest": manifest}

def coding_node(state: PipelineState):
    generated = coding_agent(state["manifest"], state["plan"])
    return {"generated_files": generated}

def debugger_node(state: PipelineState):
    """Self-healing debugger: reviews and patches files using terminal errors."""
    errors = None
    terminal_result = state.get("terminal_result")
    if terminal_result and not terminal_result.get("success"):
        errors = terminal_result.get("stderr", "")
    
    debugged = debugger_agent(state["generated_files"], errors=errors)
    return {
        "generated_files": debugged,
        "retry_count": state.get("retry_count", 0) + 1,
    }

def save_project_node(state: PipelineState):
    """Save the generated/fixed code files to disk in a collision-free directory."""
    existing_output = state.get("output_dir")
    if existing_output:
        output_dir = existing_output
    else:
        plan = state.get("plan")
        raw_name = plan.project_name if plan and hasattr(plan, "project_name") else "project"
        project_slug = _sanitize_slug(raw_name, "project")
        output_dir = str(OUTPUT_BASE / project_slug)

    root = save_project(state["generated_files"], state["manifest"], root=output_dir)
    return {"project_root": str(root), "output_dir": str(root)}

def terminal_node(state: PipelineState):
    """Install dependencies and perform compilation check."""
    result = terminal_agent(state["project_root"], state["manifest"].install_command)
    return {"terminal_result": result}

def browser_agent_node_fn(state: PipelineState):
    """Execute Playwright browser smoke tests against the running app."""
    result = browser_agent(
        project_root=state["project_root"],
        run_command=state["manifest"].run_command,
    )
    return {"browser_result": result}

def validate_node(state: PipelineState):
    validate_project(state["generated_files"], state["manifest"])
    return {}

def route_after_terminal(state: PipelineState):
    """
    Self-Healing Feedback Loop:
    If terminal build failed and retries remain, loop back to Debugger Agent.
    Otherwise proceed to Browser Smoke Tests.
    """
    terminal_result = state.get("terminal_result")
    retry_count = state.get("retry_count", 0)
    max_retries = state.get("max_retries", 2)

    if terminal_result and not terminal_result.get("success") and retry_count < max_retries:
        logger.warning(f"Terminal check failed. Triggering Self-Healing Debugger (attempt {retry_count + 1}/{max_retries})...")
        return "debugger_agent"
    return "browser_agent_node"

# Construct the DAG
build = StateGraph(PipelineState)

build.add_node("planner_agent", planner_node)
build.add_node("architect_agent", architect_node)
build.add_node("coding_agent", coding_node)
build.add_node("debugger_agent", debugger_node)
build.add_node("save_the_project_agent", save_project_node)
build.add_node("terminal_agent", terminal_node)
build.add_node("browser_agent_node", browser_agent_node_fn)
build.add_node("validate_agent", validate_node)

# Flow: Planner -> Architect -> Coder -> Save -> Terminal
build.add_edge(START, "planner_agent")
build.add_edge("planner_agent", "architect_agent")
build.add_edge("architect_agent", "coding_agent")
build.add_edge("coding_agent", "save_the_project_agent")
build.add_edge("save_the_project_agent", "terminal_agent")

# Conditional Edge from Terminal: Loop back to Debugger if failed, else Browser
build.add_conditional_edges(
    "terminal_agent",
    route_after_terminal,
    {
        "debugger_agent": "debugger_agent",
        "browser_agent_node": "browser_agent_node",
    },
)

# Debugger routes back to Save -> Terminal for re-compilation
build.add_edge("debugger_agent", "save_the_project_agent")

# Terminal -> Browser -> Validator -> END
build.add_edge("browser_agent_node", "validate_agent")
build.add_edge("validate_agent", END)

graph = build.compile()

# ══════════════════════════════════════════════════════════════════════════════
# FastAPI Application
# ══════════════════════════════════════════════════════════════════════════════

app = FastAPI(
    title="ForgeAI",
    description="Multi-Agent Software Engineering Orchestration Engine",
    version="3.0.0",
    lifespan=lifespan,
)

if HAS_SLOWAPI:
    app.state.limiter = limiter
    app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Serve Next.js static export assets (prefer frontend/out/_next over .next)
_FRONTEND_DIR = Path(__file__).resolve().parent.parent / "frontend"
_STATIC_DIR = _FRONTEND_DIR / "out" / "_next" / "static"
if not _STATIC_DIR.exists():
    _STATIC_DIR = _FRONTEND_DIR / ".next" / "static"

if _STATIC_DIR.exists():
    app.mount("/_next/static", StaticFiles(directory=str(_STATIC_DIR)), name="next_static_assets")

_NEXT_ROOT = _FRONTEND_DIR / "out" / "_next"
if not _NEXT_ROOT.exists():
    _NEXT_ROOT = _FRONTEND_DIR / ".next"
if _NEXT_ROOT.exists():
    app.mount("/_next", StaticFiles(directory=str(_NEXT_ROOT)), name="next_root_assets")

sessions: Dict[str, Dict[str, Any]] = {}  # In-memory fallback (session_manager is primary)
OUTPUT_BASE = settings.output_base
OUTPUT_BASE.mkdir(exist_ok=True)

NODE_AGENT_MAP = {
    "planner_agent": "planner",
    "architect_agent": "architect",
    "coding_agent": "coder",
    "debugger_agent": "debugger",
    "save_the_project_agent": None,
    "terminal_agent": "terminal",
    "browser_agent_node": "browser",
    "validate_agent": None,
}

NODE_START_MESSAGES = {
    "planner_agent": ("[PLANNER] Analyzing your prompt...", "primary"),
    "architect_agent": ("[ARCHITECT] Designing project structure...", "secondary"),
    "coding_agent": ("[CODER] Generating code files...", "tertiary"),
    "debugger_agent": ("[DEBUGGER] Reviewing and self-healing code...", "tertiary-fixed"),
    "save_the_project_agent": ("[SAVER] Writing project to disk...", "on-surface"),
    "terminal_agent": ("[TERMINAL] Installing dependencies & compile-checking...", "primary-fixed"),
    "browser_agent_node": ("[BROWSER] Running smoke tests with Playwright...", "secondary-fixed"),
    "validate_agent": ("[VALIDATOR] Running final validation...", "on-surface"),
}

# ── Frontend HTML Route Helpers ───────────────────────────────────────────────

def _serve_next_page(page: str) -> HTMLResponse:
    candidates = [
        _FRONTEND_DIR / "out" / page,
        _FRONTEND_DIR / "out" / page.replace(".html", "") / "index.html",
        _FRONTEND_DIR / ".next" / "server" / "app" / page,
        _FRONTEND_DIR / ".next" / "server" / "app" / page.replace(".html", "") / "index.html",
    ]
    for html_path in candidates:
        if html_path.exists() and html_path.is_file():
            return HTMLResponse(html_path.read_text(encoding="utf-8"))

    return HTMLResponse("<h1>Page not found — run <code>cd frontend && npm run build</code></h1>", status_code=404)

@app.get("/", response_class=HTMLResponse)
async def serve_home():
    return _serve_next_page("index.html")

@app.get("/workspace", response_class=HTMLResponse)
async def serve_workspace():
    return _serve_next_page("workspace.html")

@app.get("/new-task", response_class=HTMLResponse)
async def serve_new_task():
    return _serve_next_page("new-task.html")

@app.get("/tasks", response_class=HTMLResponse)
async def serve_tasks():
    return _serve_next_page("tasks.html")

@app.get("/agent-workspace", response_class=HTMLResponse)
async def serve_agent_workspace():
    return _serve_next_page("agent-workspace.html")

@app.get("/code", response_class=HTMLResponse)
async def serve_code():
    return _serve_next_page("code.html")

@app.get("/login", response_class=HTMLResponse)
async def serve_login():
    return _serve_next_page("login.html")

# ── System Endpoints ──────────────────────────────────────────────────────────

@app.get("/api/health")
async def health_check():
    """Service health, version, and dependency status."""
    state_health = session_manager.health_check()
    db_health = db.health_check()
    return {
        "status": "ok",
        "service": "ForgeAI Multi-Agent Pipeline",
        "version": "3.0.0",
        "database": db_health,
        "state_backend": state_health,
        "auth_mode": "oidc" if (oidc.is_configured or google_oidc.is_configured) else ("jwt" if settings.jwt_secret else ("api_key" if settings.forgeai_api_key else "open")),
        "oidc_configured": oidc.is_configured,
        "google_configured": google_oidc.is_configured,
        "sandbox_enabled": settings.sandbox_enabled,
        "active_previews": len([r for r in registry.values() if r.is_alive]),
    }

# ── Authentication (Local Email/Password + OAuth 2.0 / OIDC) ──────────────────

class RegisterRequest(BaseModel):
    email: str
    password: str
    name: str = ""

class LoginRequest(BaseModel):
    email: str
    password: str

def _issue_session_response(user_record: Dict[str, Any]) -> JSONResponse:
    token = create_token(
        user_id=user_record["id"],
        email=user_record["email"],
        name=user_record["name"],
        picture=user_record.get("picture", ""),
        roles=user_record.get("roles", ["user"]),
        secret=auth.get_token_secret(),
        algorithm=settings.jwt_algorithm,
        expiry_minutes=settings.jwt_expiry_minutes,
    )
    res = JSONResponse({
        "authenticated": True,
        "token": token,
        "user": {
            "id": user_record["id"],
            "email": user_record["email"],
            "name": user_record["name"],
            "picture": user_record.get("picture", ""),
            "roles": user_record.get("roles", ["user"]),
        },
    })
    res.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=token,
        httponly=True,
        samesite="lax",
        max_age=settings.jwt_expiry_minutes * 60,
    )
    return res

@app.post("/api/auth/register")
async def auth_register(body: RegisterRequest):
    """Create a new local user account and issue a session cookie."""
    email = body.email.strip().lower()
    if not email or "@" not in email:
        raise HTTPException(status_code=400, detail="Valid email address is required")
    if len(body.password) < 6:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters")
    if db.get_user_by_email(email):
        raise HTTPException(status_code=409, detail="An account with this email already exists")

    user_id = f"local:{uuid.uuid4().hex[:12]}"
    user_record = db.upsert_user(
        user_id=user_id,
        email=email,
        name=body.name.strip() or email.split("@")[0],
        provider="local",
        password_hash=hash_password(body.password),
    )
    return _issue_session_response(user_record)

@app.post("/api/auth/token")
async def auth_login_local(body: LoginRequest):
    """Authenticate with email and password and issue a session cookie."""
    email = body.email.strip().lower()
    user_record = db.get_user_by_email(email)
    if not user_record or not verify_password(body.password, user_record.get("password_hash", "")):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    return _issue_session_response(user_record)

@app.get("/api/auth/me")
async def auth_me(request: Request):
    """Return current authenticated user and OIDC configuration status."""
    user = auth.try_get_user(request)
    if user:
        return {
            "authenticated": True,
            "oidc_configured": oidc.is_configured,
            "google_configured": google_oidc.is_configured,
            "user": {
                "id": user.user_id,
                "email": user.email,
                "name": user.name,
                "picture": user.picture,
                "roles": user.roles,
            },
        }
    return {
        "authenticated": False,
        "oidc_configured": oidc.is_configured,
        "google_configured": google_oidc.is_configured,
        "user": None,
    }

def _issue_oidc_redirect_response(user_record: Dict[str, Any]) -> RedirectResponse:
    token = create_token(
        user_id=user_record["id"],
        email=user_record["email"],
        name=user_record["name"],
        picture=user_record["picture"],
        roles=user_record["roles"],
        secret=auth.get_token_secret(),
        algorithm=settings.jwt_algorithm,
        expiry_minutes=settings.jwt_expiry_minutes,
    )
    response = RedirectResponse(url="/")
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=token,
        httponly=True,
        samesite="lax",
        max_age=settings.jwt_expiry_minutes * 60,
    )
    return response

@app.get("/api/auth/login")
async def auth_login(request: Request):
    """Initiate OAuth 2.0 + OIDC Authorization Code Flow with PKCE."""
    fallback_redirect = str(request.url_for("auth_callback"))
    auth_url = await oidc.build_authorization_url(fallback_redirect_uri=fallback_redirect)
    return RedirectResponse(url=auth_url)

@app.get("/api/auth/callback")
async def auth_callback(request: Request, code: str = Query(...), state: str = Query(...)):
    """Handle OIDC provider callback, upsert user in DB, and issue session cookie."""
    profile = await oidc.exchange_code(code=code, state=state)
    user_id = f"oidc:{profile['sub']}"
    user_record = db.upsert_user(
        user_id=user_id,
        email=profile.get("email", ""),
        name=profile.get("name", ""),
        picture=profile.get("picture", ""),
        provider="oidc",
        provider_sub=profile["sub"],
    )
    return _issue_oidc_redirect_response(user_record)

@app.get("/api/auth/google/login")
async def google_auth_login(request: Request):
    """Initiate Google OAuth 2.0 + OIDC Authorization Code Flow with PKCE."""
    fallback_redirect = str(request.url_for("google_auth_callback"))
    auth_url = await google_oidc.build_authorization_url(fallback_redirect_uri=fallback_redirect)
    return RedirectResponse(url=auth_url)

@app.get("/api/auth/google/callback")
async def google_auth_callback(request: Request, code: str = Query(...), state: str = Query(...)):
    """Handle Google OAuth callback, upsert user in DB, and issue session cookie."""
    profile = await google_oidc.exchange_code(code=code, state=state)
    user_id = f"google:{profile['sub']}"
    user_record = db.upsert_user(
        user_id=user_id,
        email=profile.get("email", ""),
        name=profile.get("name", ""),
        picture=profile.get("picture", ""),
        provider="google",
        provider_sub=profile["sub"],
    )
    return _issue_oidc_redirect_response(user_record)

@app.post("/api/auth/logout")
async def auth_logout(request: Request):
    """Revoke current session token and clear session cookie."""
    token = ""
    auth_header = request.headers.get("Authorization", "")
    if auth_header.startswith("Bearer "):
        token = auth_header[7:].strip()
    if not token:
        token = (request.cookies.get(SESSION_COOKIE_NAME, "") or "").strip()
    if token:
        revoke_token(token, secret=auth.get_token_secret(), algorithm=settings.jwt_algorithm)
    response = JSONResponse({"status": "logged_out"})
    response.delete_cookie(SESSION_COOKIE_NAME)
    return response

@app.get("/api/metrics")
async def get_metrics(request: Request):
    """JSON application and database metrics."""
    await verify_api_key(request)
    data = metrics.to_dict()
    data["database"] = db.health_check()
    return data


@app.get("/metrics")
async def prometheus_metrics():
    """Prometheus text exposition endpoint scraped by Prometheus/Grafana."""
    lines = [
        "# HELP forgeai_pipeline_runs_total Total pipeline executions",
        "# TYPE forgeai_pipeline_runs_total counter",
        f"forgeai_pipeline_runs_total {metrics.pipeline_runs.value()}",
        "# HELP forgeai_pipeline_errors_total Total pipeline errors",
        "# TYPE forgeai_pipeline_errors_total counter",
        f"forgeai_pipeline_errors_total {metrics.pipeline_errors.value()}",
        "# HELP forgeai_pipeline_duration_seconds_avg Average pipeline duration in seconds",
        "# TYPE forgeai_pipeline_duration_seconds_avg gauge",
        f"forgeai_pipeline_duration_seconds_avg {metrics.pipeline_duration.avg:.4f}",
        "# HELP forgeai_llm_requests_total Total LLM API requests",
        "# TYPE forgeai_llm_requests_total counter",
        f"forgeai_llm_requests_total {metrics.llm_requests.value()}",
        "# HELP forgeai_llm_errors_total Total LLM API errors",
        "# TYPE forgeai_llm_errors_total counter",
        f"forgeai_llm_errors_total {metrics.llm_errors.value()}",
        "# HELP forgeai_sandbox_runs_total Total sandbox executions",
        "# TYPE forgeai_sandbox_runs_total counter",
        f"forgeai_sandbox_runs_total {metrics.sandbox_runs.value()}",
        "# HELP forgeai_active_previews Currently active preview instances",
        "# TYPE forgeai_active_previews gauge",
        f"forgeai_active_previews {len([r for r in registry.values() if r.is_alive])}",
    ]
    lines.extend(db.prometheus_metrics())
    return Response(content="\n".join(lines) + "\n", media_type="text/plain; version=0.0.4; charset=utf-8")

def _check_project_owner(project_id: str, user) -> Optional[Dict[str, Any]]:
    """Return DB project record if accessible, or raise 403 if owned by another user."""
    proj_record = db.get_project(project_id)
    if proj_record and proj_record.get("user_id") and user:
        if proj_record["user_id"] != user.user_id and "admin" not in (user.roles or []):
            raise HTTPException(status_code=403, detail="You do not own this project")
    return proj_record

@app.get("/api/forge/projects")
async def list_projects(request: Request):
    """List synthesized projects for the authenticated user (or all in open mode)."""
    user = auth.try_get_user(request)
    db_projects = db.list_projects(user_id=user.user_id if user else None)
    known_ids = {p["id"] for p in db_projects}
    known_slugs = {p.get("slug") for p in db_projects}

    # Only sync untracked disk projects in unauthenticated/open mode, and never overwrite another user's project
    if not user and OUTPUT_BASE.exists():
        for d in sorted(OUTPUT_BASE.iterdir(), key=lambda p: p.stat().st_mtime, reverse=True):
            if d.is_dir() and d.name not in known_ids and d.name not in known_slugs:
                if db.get_project(d.name):
                    continue
                disk_files = []
                for f in sorted(d.rglob("*")):
                    if f.is_file() and not f.name.endswith(".zip") and ".git" not in str(f) and "node_modules" not in str(f):
                        try:
                            rel = f.relative_to(d).as_posix()
                            content = f.read_text(encoding="utf-8", errors="replace")
                            disk_files.append({"path": rel, "content": content})
                        except Exception:
                            pass
                synced = db.save_project_record(
                    project_id=d.name,
                    slug=d.name,
                    name=d.name.replace("-", " ").title(),
                    status="COMPLETED",
                    output_dir=str(d),
                    files=disk_files,
                )
                db_projects.append(synced)

    return {"projects": db_projects}

@app.delete("/api/forge/projects/{project_id}")
@app.delete("/api/forge/{project_id}")
async def delete_project_endpoint(project_id: str, request: Request):
    """Delete a project/task from database, session store, and disk."""
    user = await verify_api_key(request)
    auth.require_session_owner(project_id, user)
    proj_record = _check_project_owner(project_id, user)

    instance = registry.get(project_id)
    if instance and instance.is_alive:
        try:
            instance.process.terminate()
        except Exception:
            pass
    registry.pop(project_id, None)

    sessions.pop(project_id, None)
    try:
        session_manager.delete_session(project_id)
    except Exception:
        pass

    candidates = [OUTPUT_BASE / project_id]
    if proj_record and proj_record.get("slug"):
        candidates.append(OUTPUT_BASE / proj_record["slug"])
    if proj_record and proj_record.get("path"):
        candidates.append(Path(proj_record["path"]))

    deleted_disk = False
    for target in candidates:
        resolved = target.resolve()
        if is_safe_path(OUTPUT_BASE, resolved) and resolved.exists() and resolved.is_dir():
            shutil.rmtree(resolved, ignore_errors=True)
            deleted_disk = True
        zip_file = Path(str(resolved) + ".zip")
        if is_safe_path(OUTPUT_BASE, zip_file) and zip_file.exists() and zip_file.is_file():
            zip_file.unlink(missing_ok=True)

    deleted_db = db.delete_project(project_id)

    if not deleted_db and not deleted_disk:
        raise HTTPException(status_code=404, detail="Project or task not found")

    return {"status": "deleted", "id": project_id}

# ── SSE Streaming Endpoint ────────────────────────────────────────────────────

@app.get("/api/forge/stream")
async def forge_stream(
    request: Request,
    query: str = Query(..., description="Project description"),
    mode: Optional[str] = Query(None),
    tech_stack: Optional[str] = Query(None),
    browser_tests: Optional[str] = Query(None),
    auto_fix: Optional[str] = Query(None),
):
    """
    SSE endpoint running the full LangGraph pipeline and streaming real-time events.
    """
    user = await verify_api_key(request)

    session_id = str(uuid.uuid4())[:8]
    if user:
        session_ownership.register(session_id, user.user_id)
    metrics.pipeline_runs.inc()
    loop = asyncio.get_running_loop()
    pipeline_start_time = loop.time()
    queue: asyncio.Queue = asyncio.Queue()

    def emit(event: Optional[dict]):
        loop.call_soon_threadsafe(queue.put_nowait, event)

    def emit_log(text: str, color: str = "on-surface"):
        emit({"type": "agent_log", "text": text, "color": color})

    def run_pipeline_thread():
        try:
            initial_state = {
                "query": query,
                "output_dir": "",
                "plan": None,
                "manifest": None,
                "generated_files": None,
                "debugged_files": None,
                "validation_warnings": [],
                "project_root": None,
                "terminal_result": None,
                "browser_result": None,
                "retry_count": 0,
                "max_retries": 2,
                "error": None,
            }

            accumulated_state = dict(initial_state)

            emit({"type": "agent_start", "agent": "planner"})
            emit_log("[PLANNER] Analyzing your prompt...", "primary")

            for chunk in graph.stream(initial_state, stream_mode="updates"):
                for node_name, node_output in chunk.items():
                    if isinstance(node_output, dict):
                        accumulated_state.update(node_output)

                    if node_name == "planner_agent":
                        plan = node_output.get("plan")
                        if plan:
                            emit_log(f"  Project : {plan.project_name}", "on-surface")
                            emit_log(f"  Stack   : {json.dumps(plan.tech_stack)}", "on-surface")
                            emit_log(f"  Features: {len(plan.features)} identified", "on-surface")
                            emit({
                                "type": "agent_complete",
                                "agent": "planner",
                                "data": {
                                    "project_name": plan.project_name,
                                    "tech_stack": plan.tech_stack,
                                    "features": plan.features,
                                    "description": plan.description,
                                },
                            })
                        emit({"type": "agent_start", "agent": "architect"})
                        emit_log("[ARCHITECT] Designing project structure...", "secondary")

                    elif node_name == "architect_agent":
                        manifest = node_output.get("manifest")
                        if manifest:
                            emit_log(f"  Files planned : {len(manifest.files)}", "on-surface")
                            emit_log(f"  Entrypoint    : {manifest.entrypoint}", "on-surface")
                            emit_log(f"  Run command   : {manifest.run_command}", "on-surface")
                            emit({
                                "type": "agent_complete",
                                "agent": "architect",
                                "data": {
                                    "files_count": len(manifest.files),
                                    "entrypoint": manifest.entrypoint,
                                    "run_command": manifest.run_command,
                                    "install_command": manifest.install_command,
                                    "file_list": [f.path for f in manifest.files],
                                },
                            })
                        emit({"type": "agent_start", "agent": "coder"})
                        emit_log("[CODER] Generating code files...", "tertiary")

                    elif node_name == "coding_agent":
                        files = node_output.get("generated_files", [])
                        for gf in files:
                            emit_log(f"  ✓ {gf.path} ({len(gf.content)} bytes)", "on-surface")
                        emit({
                            "type": "agent_complete",
                            "agent": "coder",
                            "data": {"files_generated": len(files)},
                        })
                        emit({"type": "agent_start", "agent": "terminal"})
                        emit_log("[TERMINAL] Installing dependencies & compile-checking...", "primary-fixed")

                    elif node_name == "save_the_project_agent":
                        project_root = node_output.get("project_root", "")
                        emit_log(f"  Project saved to: {project_root}", "on-surface")

                    elif node_name == "terminal_agent":
                        terminal_result = node_output.get("terminal_result", {})
                        if terminal_result.get("success"):
                            emit_log("  All compile checks passed!", "tertiary")
                        else:
                            stderr = terminal_result.get("stderr", "")
                            for line in stderr.splitlines()[:5]:
                                emit_log(f"  ⚠ {line.strip()}", "error")

                        emit({
                            "type": "agent_complete",
                            "agent": "terminal",
                            "data": {
                                "success": terminal_result.get("success", False),
                                "commands": terminal_result.get("executed_commands", []),
                            },
                        })

                        # If failed and retries left, next node will be debugger
                        retry_count = accumulated_state.get("retry_count", 0)
                        max_retries = accumulated_state.get("max_retries", 2)
                        if not terminal_result.get("success") and retry_count < max_retries:
                            emit({"type": "agent_start", "agent": "debugger"})
                            emit_log(f"[DEBUGGER] Reviewing errors & self-healing (retry {retry_count + 1}/{max_retries})...", "tertiary-fixed")
                        else:
                            emit({"type": "agent_start", "agent": "browser"})
                            emit_log("[BROWSER] Running smoke tests with Playwright...", "secondary-fixed")

                    elif node_name == "debugger_agent":
                        files = node_output.get("generated_files", [])
                        emit_log(f"  Debug pass complete — {len(files)} files patched", "on-surface")
                        emit({
                            "type": "agent_complete",
                            "agent": "debugger",
                            "data": {"files_reviewed": len(files)},
                        })
                        emit_log("[SAVER] Re-saving patched code to disk...", "on-surface")

                    elif node_name == "browser_agent_node":
                        browser_result = node_output.get("browser_result", {})
                        if browser_result.get("success"):
                            emit_log(f"  Page title: {browser_result.get('page_title', 'N/A')}", "on-surface")
                            emit_log("  All smoke tests passed!", "tertiary")
                        else:
                            for err in browser_result.get("errors", []):
                                emit_log(f"  ⚠ {err}", "error")
                        emit({
                            "type": "agent_complete",
                            "agent": "browser",
                            "data": {
                                "success": browser_result.get("success", False),
                                "page_title": browser_result.get("page_title", ""),
                                "screenshot": browser_result.get("screenshot_path"),
                            },
                        })

                    elif node_name == "validate_agent":
                        emit_log("  Validation complete", "on-surface")

            # Finalize session
            plan = accumulated_state.get("plan")
            manifest = accumulated_state.get("manifest")
            current_files = accumulated_state.get("generated_files", [])
            terminal_result = accumulated_state.get("terminal_result", {})
            browser_result = accumulated_state.get("browser_result", {})
            output_dir = accumulated_state.get("output_dir", "")

            session_payload = {
                "files": [
                    {"path": gf.path if hasattr(gf, "path") else gf["path"], "content": gf.content if hasattr(gf, "content") else gf["content"]}
                    for gf in current_files
                ],
                "manifest": manifest.model_dump() if hasattr(manifest, "model_dump") else (manifest.dict() if hasattr(manifest, "dict") else str(manifest)),
                "plan": plan.model_dump() if hasattr(plan, "model_dump") else (plan.dict() if hasattr(plan, "dict") else str(plan)),
                "output_dir": output_dir,
                "terminal_result": terminal_result,
                "browser_result": browser_result,
            }
            sessions[session_id] = session_payload
            try:
                session_manager.create_session(session_id, session_payload)
            except Exception as e:
                logger.warning(f"Could not persist session to state backend: {e}")

            project_name = plan.project_name if plan else "unknown"
            project_slug = project_name.strip().lower().replace(" ", "-") if project_name else session_id
            try:
                db.save_project_record(
                    project_id=session_id,
                    slug=project_slug,
                    name=project_name.replace("-", " ").title() if project_name else session_id,
                    query=query,
                    description=plan.description if plan else "",
                    status="COMPLETED",
                    user_id=user.user_id if user else None,
                    tech_stack=plan.tech_stack if plan else {},
                    entrypoint=manifest.entrypoint if manifest else "",
                    run_command=manifest.run_command if manifest else "",
                    output_dir=output_dir,
                    terminal_success=terminal_result.get("success", False) if terminal_result else False,
                    browser_success=browser_result.get("success", False) if browser_result else False,
                    files=session_payload["files"],
                )
            except Exception as e:
                logger.warning(f"Could not persist project to database: {e}")

            duration_s = loop.time() - pipeline_start_time
            metrics.pipeline_duration.observe(duration_s)

            emit_log(f"\n[SYSTEM] Pipeline complete! Project: {project_name}", "tertiary")
            emit({
                "type": "pipeline_complete",
                "session_id": session_id,
                "data": {
                    "project_name": project_name,
                    "description": plan.description if plan else "",
                    "tech_stack": plan.tech_stack if plan else {},
                    "features": plan.features if plan else [],
                    "files_count": len(current_files) if current_files else 0,
                    "entrypoint": manifest.entrypoint if manifest else "",
                    "run_command": manifest.run_command if manifest else "",
                    "install_command": manifest.install_command if manifest else "",
                    "terminal_success": terminal_result.get("success", False) if terminal_result else False,
                    "browser_success": browser_result.get("success", False) if browser_result else False,
                    "preview_url": f"/preview/{session_id}/",
                },
            })

        except Exception as exc:
            tb = traceback.format_exc()
            metrics.pipeline_errors.inc()
            logger.error(f"Pipeline error: {exc}\n{tb}")
            emit_log(f"\n[ERROR] Pipeline failed: {exc}", "error")
            event_payload = {"type": "error", "message": str(exc)}
            if settings.debug:
                event_payload["traceback"] = tb
            emit(event_payload)
        finally:
            emit(None)

    thread = threading.Thread(target=run_pipeline_thread, daemon=True)
    thread.start()

    async def event_generator():
        yield f"data: {json.dumps({'type': 'session', 'session_id': session_id})}\n\n"
        while True:
            event = await queue.get()
            if event is None:
                yield f"data: {json.dumps({'type': 'done'})}\n\n"
                break
            yield f"data: {json.dumps(event)}\n\n"

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )

# ── File and Artifact Retrieval ───────────────────────────────────────────────

def _resolve_session_dir(session_id: str) -> Optional[Path]:
    """Resolve an exact session/project directory inside OUTPUT_BASE (no substring matching)."""
    proj = db.get_project(session_id)
    candidates: List[Path] = []
    if proj and proj.get("path"):
        candidates.append(Path(proj["path"]))
    if proj and proj.get("slug"):
        candidates.append(OUTPUT_BASE / proj["slug"])
    candidates.append(OUTPUT_BASE / session_id)
    for cand in candidates:
        resolved = cand.resolve()
        if is_safe_path(OUTPUT_BASE, resolved) and resolved.exists() and resolved.is_dir():
            return resolved
    return None


def _get_session_data(session_id: str) -> Optional[Dict[str, Any]]:
    """Fetch session data from in-memory cache or state_backend (session_manager)."""
    data = sessions.get(session_id)
    if data:
        return data
    try:
        persisted = session_manager.get_session(session_id)
        if persisted:
            return persisted
    except Exception as exc:
        logger.warning(f"State backend read failed for session '{session_id}': {exc}")
    return None


def _extract_attr(obj: Any, key: str, default: Any = None) -> Any:
    """Safely read a field from either a Pydantic model or a plain dict."""
    if obj is None:
        return default
    if isinstance(obj, dict):
        return obj.get(key, default)
    return getattr(obj, key, default)


@app.get("/api/forge/{session_id}/files")
async def get_files(session_id: str, request: Request):
    """Retrieve generated file content with path containment and ownership checks."""
    user = await verify_api_key(request)
    _check_project_owner(session_id, user)
    session = _get_session_data(session_id)
    if session and "files" in session and session["files"]:
        return {
            "files": [
                {
                    "path": gf.path if hasattr(gf, "path") else gf["path"],
                    "content": gf.content if hasattr(gf, "content") else gf["content"],
                }
                for gf in session["files"]
            ]
        }

    db_files = db.get_project_files(session_id)
    if db_files:
        return {"files": db_files}

    target_dir = _resolve_session_dir(session_id)
    if target_dir is not None:
        disk_files = []
        for f in sorted(target_dir.rglob("*")):
            if f.is_file() and not f.name.endswith(".zip") and ".git" not in str(f) and "node_modules" not in str(f):
                try:
                    rel = f.relative_to(target_dir).as_posix()
                    content = f.read_text(encoding="utf-8", errors="replace")
                    disk_files.append({"path": rel, "content": content})
                except Exception:
                    pass
        return {"files": disk_files}

    return JSONResponse({"error": "Session not found"}, status_code=404)

@app.get("/api/forge/{session_id}/download")
async def download_zip(session_id: str, request: Request):
    """Securely download project zip archive."""
    user = await verify_api_key(request)
    _check_project_owner(session_id, user)
    session = _get_session_data(session_id)
    zip_path = None
    project_name = session_id

    if session and session.get("output_dir"):
        zip_path = Path(session["output_dir"] + ".zip")
        plan_name = _extract_attr(session.get("plan"), "project_name")
        if plan_name:
            project_name = _sanitize_slug(str(plan_name), session_id)

    if not zip_path or not zip_path.exists():
        proj_dir = _resolve_session_dir(session_id)
        if proj_dir is not None:
            candidate_zip = proj_dir.with_name(proj_dir.name + ".zip")
            if candidate_zip.exists():
                zip_path = candidate_zip
            else:
                shutil.make_archive(str(proj_dir), "zip", str(proj_dir))
                zip_path = candidate_zip
            project_name = proj_dir.name

    if not zip_path or not zip_path.exists() or not is_safe_path(OUTPUT_BASE, zip_path):
        return JSONResponse({"error": "ZIP not found"}, status_code=404)

    return FileResponse(
        str(zip_path),
        media_type="application/zip",
        filename=f"{project_name}.zip",
    )

# ── Preview App Hosting & Reverse Proxy ───────────────────────────────────────

async def get_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]

async def launch_app(session_id: str, project_root: str, run_command: str) -> AppInstance:
    port = await get_free_port()
    env = _sanitized_env()
    env["PORT"] = str(port)

    process = await asyncio.create_subprocess_shell(
        run_command,
        cwd=project_root,
        env=env,
        stdout=asyncio.subprocess.DEVNULL,
        stderr=asyncio.subprocess.PIPE,
    )

    instance = AppInstance(
        session_id=session_id,
        port=port,
        process=process,
        base_url=f"http://127.0.0.1:{port}",
    )
    registry[session_id] = instance
    return instance

@app.post("/api/forge/{session_id}/preview")
async def launch_preview(session_id: str, request: Request):
    """Launch preview process or return existing running instance."""
    user = await verify_api_key(request)
    _check_project_owner(session_id, user)
    existing = registry.get(session_id)
    if existing and existing.is_alive:
        return {
            "status": "already_running",
            "preview_url": f"/preview/{session_id}/",
            "port": existing.port,
            "base_url": existing.base_url,
        }

    session = _get_session_data(session_id)
    output_dir = session.get("output_dir") if session else None
    manifest = session.get("manifest") if session else None

    if not output_dir or not Path(output_dir).exists() or not is_safe_path(OUTPUT_BASE, Path(output_dir)):
        resolved_dir = _resolve_session_dir(session_id)
        output_dir = str(resolved_dir) if resolved_dir else None

    if not output_dir:
        return JSONResponse({"error": "No output directory found for session"}, status_code=400)

    run_cmd = _extract_attr(manifest, "run_command")
    if not run_cmd:
        proj = db.get_project(session_id)
        if proj and proj.get("run_command"):
            run_cmd = proj["run_command"]
    if not run_cmd:
        if (Path(output_dir) / "package.json").exists():
            run_cmd = "npm start"
        elif (Path(output_dir) / "main.py").exists():
            run_cmd = "python main.py"
        elif (Path(output_dir) / "app.py").exists():
            run_cmd = "python app.py"

    if run_cmd:
        try:
            app_instance = await launch_app(
                session_id=session_id,
                project_root=output_dir,
                run_command=run_cmd,
            )
            return {
                "status": "started",
                "preview_url": f"/preview/{session_id}/",
                "port": app_instance.port,
                "base_url": app_instance.base_url,
            }
        except Exception as e:
            logger.error(f"Error launching app process: {e}")

    return {
        "status": "static_ready",
        "preview_url": f"/preview/{session_id}/",
        "port": settings.port,
        "base_url": f"http://localhost:{settings.port}/preview/{session_id}/",
    }

@app.post("/api/forge/{session_id}/preview/stop")
async def stop_preview_endpoint(session_id: str, request: Request):
    """Terminate running preview instance."""
    user = await verify_api_key(request)
    _check_project_owner(session_id, user)
    instance = registry.get(session_id)
    if instance and instance.is_alive:
        try:
            instance.process.terminate()
            del registry[session_id]
            return {"status": "stopped", "session_id": session_id}
        except Exception as e:
            return JSONResponse({"error": str(e)}, status_code=500)
    return JSONResponse({"error": "No active preview for this session"}, status_code=404)

@app.api_route("/preview/{session_id}/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"])
@app.api_route("/preview/{session_id}", methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"])
async def serve_preview(session_id: str, request: Request, path: str = ""):
    """Async, binary-safe reverse proxy to a registered local preview instance or static fallback."""
    user = await verify_api_key(request)
    _check_project_owner(session_id, user)

    instance = registry.get(session_id)
    if instance and instance.is_alive:
        qs = f"?{request.url.query}" if request.url.query else ""
        target_url = f"http://127.0.0.1:{instance.port}/{path}{qs}"
        body = await request.body()
        forward_headers = {
            k: v for k, v in request.headers.items()
            if k.lower() not in ("host", "content-length", "cookie", "authorization", "x-api-key")
        }
        try:
            async with httpx.AsyncClient(timeout=10.0, follow_redirects=False) as client:
                proxied = await client.request(
                    method=request.method,
                    url=target_url,
                    headers=forward_headers,
                    content=body if body else None,
                )
            resp_headers = {}
            for hk in ("content-type", "cache-control", "location"):
                if hk in proxied.headers:
                    resp_headers[hk] = proxied.headers[hk]
            return Response(
                content=proxied.content,
                status_code=proxied.status_code,
                headers=resp_headers,
            )
        except Exception as exc:
            logger.debug(f"Preview proxy fallback for '{session_id}': {exc}")

    # Static fallback from disk (exact directory lookup)
    target_dir = _resolve_session_dir(session_id)
    if target_dir is not None:
        file_to_serve = (target_dir / (path if path else "index.html")).resolve()
        if is_safe_path(target_dir, file_to_serve) and file_to_serve.is_file():
            if file_to_serve.suffix == ".html":
                return HTMLResponse(file_to_serve.read_text(encoding="utf-8", errors="replace"))
            return FileResponse(str(file_to_serve))

    return HTMLResponse(
        f"""
        <!DOCTYPE html>
        <html>
        <head><title>Preview - {session_id}</title><style>body {{ background: #0A0D14; color: #E2E8F0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; }} .box {{ text-align: center; padding: 2.5rem; border-radius: 1.5rem; background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08); box-shadow: 0 20px 40px rgba(0,0,0,0.5); backdrop-filter: blur(20px); }} h2 {{ margin-top: 0; color: #60A5FA; }} code {{ background: rgba(255,255,255,0.08); padding: 0.2rem 0.5rem; border-radius: 0.4rem; }}</style></head>
        <body>
            <div class="box">
                <h2>Autonomous Sandbox App</h2>
                <p>Project Identifier: <code>{session_id}</code></p>
                <p style="color: #94A3B8; font-size: 14px;">Files active in Workspace Code Inspector.</p>
            </div>
        </body>
        </html>
        """
    )

# ══════════════════════════════════════════════════════════════════════════════
# Entry Point
# ══════════════════════════════════════════════════════════════════════════════

if __name__ == "__main__":
    import uvicorn
    logger.info(f"Starting ForgeAI Server on http://{settings.host}:{settings.port}")
    uvicorn.run(app, host=settings.host, port=settings.port, log_level=settings.log_level)
