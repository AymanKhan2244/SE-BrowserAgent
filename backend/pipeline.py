"""
Multi-Agent Software Engineering Pipeline
==========================================
Flow:
  1. Planner Agent    – turns the user's request into a structured spec
  2. Architect Agent  – produces an explicit file manifest from the spec
  3. Coding Agent     – generates production-ready source code for every file
  4. Debugger Agent   – reviews & fixes each file
  5. Saver            – writes the project to disk

Run:
  python pipeline.py
  python pipeline.py --query "Build a REST API for a blog with posts and comments"
  python pipeline.py --query "..." --output ./my_project
"""

import sys as _sys
from pathlib import Path as _Path

_ROOT_DIR = str(_Path(__file__).resolve().parent.parent)
if _ROOT_DIR not in _sys.path:
    _sys.path.insert(0, _ROOT_DIR)

from backend.browser_agent import browser_agent
import argparse
import concurrent.futures
import json
import logging
import os
import random as _rand
import re as _re
import shlex
import subprocess
import sys
import time as _time
import zipfile
from pathlib import Path
from typing import List, Dict, Any, Optional

logger = logging.getLogger("forgeai")

from dotenv import load_dotenv
load_dotenv()

from langchain_groq import ChatGroq
from langchain_nvidia_ai_endpoints import ChatNVIDIA
default_key = (
    os.getenv("NVIDIA_API_KEY")
    or os.getenv("NVIDIA_API_KEY1")
    or os.getenv("NVIDIA_API_KEY2")
    or os.getenv("NVIDIA_API_KEY3")
    or os.getenv("NVIDIA_API_KEY4")
    or ""
).strip()

planner_key = (os.getenv("NVIDIA_API_KEY1") or "").strip() or default_key
architect_key = (os.getenv("NVIDIA_API_KEY2") or "").strip() or default_key
coder_key = (os.getenv("NVIDIA_API_KEY3") or "").strip() or default_key
debugger_key = (os.getenv("NVIDIA_API_KEY4") or "").strip() or default_key

if default_key:
    os.environ["NVIDIA_API_KEY"] = default_key
if planner_key:
    os.environ["NVIDIA_API_KEY1"] = planner_key
if architect_key:
    os.environ["NVIDIA_API_KEY2"] = architect_key
if coder_key:
    os.environ["NVIDIA_API_KEY3"] = coder_key
if debugger_key:
    os.environ["NVIDIA_API_KEY4"] = debugger_key



llm_planner = ChatNVIDIA(model="nvidia/nemotron-3.5-super-vl-120b-a12b", temperature=0.2, max_completion_tokens=8192, api_key=planner_key)
llm_architect = ChatNVIDIA(model="nvidia/nemotron-3.5-super-vl-120b-a12b", temperature=0.2, max_completion_tokens=8192, api_key=architect_key)
llm_coder = ChatNVIDIA(model="nvidia/nemotron-3.5-super-vl-120b-a12b", temperature=0.15, max_completion_tokens=16384, api_key=coder_key)
llm_debugger = ChatNVIDIA(model="nvidia/nemotron-3.5-super-vl-120b-a12b", temperature=0.1, max_completion_tokens=16384, api_key=debugger_key)
llm_fallback = ChatNVIDIA(model="nvidia/nemotron-3.5-super-vl-120b-a12b", temperature=0.2, max_completion_tokens=16384, api_key=default_key)

# Optional secondary fallback via Groq when NVIDIA keys are rate-limited/unavailable
_groq_key = (os.getenv("GROQ_API_KEY") or os.getenv("GROQ_API_KEY1") or "").strip()
llm_groq_fallback = (
    ChatGroq(model=os.getenv("FALLBACK_MODEL", "llama-3.3-70b-versatile"), temperature=0.15, max_tokens=8192, api_key=_groq_key)
    if _groq_key
    else None
)
# ── LLM setup ──────────────────────────────────────────────────────────────────
from langchain_core.prompts import ChatPromptTemplate
from pydantic import BaseModel, Field
import re
import shlex


ALLOWED_INSTALL_PREFIXES = (
    ("pip", "install"),
    ("pip3", "install"),
    ("npm", "install"),
    ("yarn", "install"),
    ("python", "-m", "pip", "install"),
    ("python3", "-m", "pip", "install"),
)

_SHELL_META_RE = re.compile(r"[;&|`$<>()\r\n]")


def _sanitize_slug(name: str, fallback: str = "project") -> str:
    """Convert an arbitrary project name into a safe single-segment filesystem slug."""
    raw = (name or "").strip().lower()
    slug = re.sub(r"[^a-z0-9_-]+", "-", raw).strip("-_")
    if not slug or slug in (".", ".."):
        return fallback
    return slug[:80]


def _is_command_allowed(command: str) -> bool:
    """Allow only single install commands with no shell metacharacters or chaining."""
    cmd = (command or "").strip()
    if not cmd or _SHELL_META_RE.search(cmd):
        return False
    try:
        tokens = tuple(shlex.split(cmd, posix=(os.name != "nt")))
    except ValueError:
        return False
    if not tokens:
        return False
    return any(tokens[: len(prefix)] == prefix for prefix in ALLOWED_INSTALL_PREFIXES)


def _validate_cwd(cwd: str, expected_base: str) -> bool:
    """Verify the working directory is under the expected project base."""
    cwd_resolved = Path(cwd).resolve()
    base_resolved = Path(expected_base).resolve()
    return cwd_resolved.is_relative_to(base_resolved)




# ══════════════════════════════════════════════════════════════════════════════
# Pydantic schemas
# ══════════════════════════════════════════════════════════════════════════════

class PlannerOutput(BaseModel):
    project_name: str = Field(description="Short slug-style project name, e.g. 'todo-app'")
    tech_stack: Dict[str, Any] = Field(
        description="Dict with keys 'backend', 'frontend', 'database'"
    )
    features: List[str] = Field(description="Bullet-list of user-visible features")
    description: str = Field(description="One-paragraph description of the project")


class FileSpec(BaseModel):
    path: str = Field(description="Relative file path, e.g. 'backend/main.py'")
    responsibility: str = Field(description="Single sentence: the ONE thing this file owns")
    imports_from: List[str] = Field(
        default_factory=list,
        description="Paths of other project files this file imports from",
    )


class ProjectManifest(BaseModel):
    project_name: str
    files: List[FileSpec]
    entrypoint: str = Field(
        description="The single file that starts the whole app, e.g. 'backend/main.py'"
    )
    run_command: str = Field(
        description="Shell command to start the app after installing deps, "
                    "e.g. 'uvicorn backend.main:app --reload'"
    )
    install_command: str = Field(
        description="Dependency install command, e.g. 'pip install -r requirements.txt'"
    )


class GeneratedFile(BaseModel):

    path: str = Field(description="Relative file path")
    content: str = Field(description="Complete, production-ready source code for this file")


def _extract_json_object(raw_text: str) -> str:
    """Extract a JSON object from raw LLM text or markdown fences."""
    text = raw_text.strip()
    if text.startswith("```"):
        lines = text.splitlines()
        if lines[-1].strip() == "```":
            text = "\n".join(lines[1:-1]).strip()
        else:
            text = "\n".join(lines[1:]).strip()
    start = text.find("{")
    end = text.rfind("}")
    if start != -1 and end != -1 and end > start:
        return text[start : end + 1]
    return text


def _is_transient_llm_error(exc: Exception) -> bool:
    """Return True if an LLM error is likely transient (rate limit, timeout, 5xx, network)."""
    msg = str(exc).lower()
    return any(
        tok in msg
        for tok in ("429", "rate_limit", "rate limit", "timeout", "timed out", "502", "503", "504", "500", "connection", "reset")
    )


def _retry_delay_from_error(exc: Exception, attempt: int) -> float:
    """Compute backoff delay in seconds, honoring server retry hints when present."""
    wait_match = _re.search(r"try again in (\d+\.?\d*)", str(exc))
    if wait_match:
        return min(float(wait_match.group(1)) + 1.0, 30.0)
    base = 3.0 * (2 ** attempt)
    return min(base + _rand.uniform(0.2, 1.2), 25.0)


def _invoke_with_fallback(primary_llm: Any, messages_or_inputs: Any, prompt_template: Optional[ChatPromptTemplate] = None, max_attempts: int = 4) -> Any:
    """Invoke an LLM with exponential backoff on transient errors, metrics, and automatic fallback."""
    from backend.observability import metrics

    candidates = [primary_llm, llm_fallback]
    if llm_groq_fallback is not None:
        candidates.append(llm_groq_fallback)

    last_exc: Optional[Exception] = None
    for attempt in range(max_attempts):
        active_llm = candidates[min(attempt, len(candidates) - 1)]
        start_t = _time.monotonic()
        metrics.llm_requests.inc()
        try:
            if prompt_template is not None:
                result = (prompt_template | active_llm).invoke(messages_or_inputs)
            else:
                result = active_llm.invoke(messages_or_inputs)
            metrics.llm_latency.observe(_time.monotonic() - start_t)
            return result
        except Exception as exc:
            last_exc = exc
            metrics.llm_errors.inc()
            if attempt < max_attempts - 1 and _is_transient_llm_error(exc):
                delay = _retry_delay_from_error(exc, attempt)
                logger.warning(f"     [LLM RETRY {attempt + 1}/{max_attempts}] transient error, backing off {delay:.1f}s: {str(exc)[:160]}")
                _time.sleep(delay)
                continue
            if attempt < max_attempts - 1:
                logger.warning(f"     [LLM FALLBACK {attempt + 1}/{max_attempts}] switching provider/model: {str(exc)[:160]}")
                continue
    if last_exc is not None:
        raise last_exc
    raise RuntimeError("LLM invocation failed after all retry attempts")


def _invoke_structured(prompt_template: ChatPromptTemplate, llm: Any, schema_cls: Any, inputs: Dict[str, Any]) -> Any:
    """
    Invoke an LLM and parse a strict Pydantic model with error-feedback self-correction
    and metrics tracking, without relying on provider-specific `guided_json` payloads.
    """
    from backend.observability import metrics

    schema_json = json.dumps(schema_cls.model_json_schema(), indent=2)
    base_messages = prompt_template.format_messages(**inputs)
    base_messages.append(
        (
            "system",
            "Return ONLY a single valid JSON object matching this JSON Schema. "
            "Do NOT include markdown fences, comments, or any text outside the JSON object.\n\n"
            f"JSON Schema:\n{schema_json}",
        )
    )

    last_exc: Optional[Exception] = None
    candidates = [llm, llm_fallback] + ([llm_groq_fallback] if llm_groq_fallback else [])
    messages = list(base_messages)
    for attempt in range(4):
        active_llm = candidates[min(attempt, len(candidates) - 1)]
        start_t = _time.monotonic()
        metrics.llm_requests.inc()
        try:
            resp = active_llm.invoke(messages)
            metrics.llm_latency.observe(_time.monotonic() - start_t)
            raw = resp.content if hasattr(resp, "content") else str(resp)
            json_str = _extract_json_object(raw)
            return schema_cls.model_validate_json(json_str)
        except Exception as exc:
            last_exc = exc
            metrics.llm_errors.inc()
            if attempt < 3 and _is_transient_llm_error(exc):
                _time.sleep(_retry_delay_from_error(exc, attempt))
                continue
            logger.warning(f"Structured output parse attempt {attempt + 1} failed: {exc}")
            # Feed validation error back so the next attempt self-corrects accurately
            if attempt < 3:
                messages = list(base_messages) + [
                    (
                        "user",
                        f"Your previous output failed JSON schema validation: {str(exc)[:500]}. "
                        "Return ONLY a corrected valid JSON object matching the schema.",
                    )
                ]
    if last_exc is not None:
        raise last_exc
    raise RuntimeError("Structured LLM invocation failed after all retry attempts")


# ══════════════════════════════════════════════════════════════════════════════
# Agent 1 – Planner
# ══════════════════════════════════════════════════════════════════════════════

PLANNER_PROMPT = ChatPromptTemplate.from_template(
    """You are a senior software architect. Given the user's project description,
produce a structured plan.

RULES:
- Carefully analyze the user's request to determine the required tech stack.
- If the user specifies a tech stack, strictly adhere to it.
- If the user DOES NOT explicitly request a database, DO NOT include a database in the architecture (use simple in-memory data structures or mock data instead).
- Match the scope and depth to the complexity of the user's request: for complex or multi-feature systems, plan complete modular components, APIs, state management, and UI views; keep everything cleanly runnable.

User request:
{query}
"""
)

def planner_agent(query: str) -> PlannerOutput:
    logger.info("[1/4] Planner Agent running...")
    result = _invoke_structured(PLANNER_PROMPT, llm_planner, PlannerOutput, {"query": query})
    logger.info(f"     Project  : {result.project_name}")
    logger.info(f"     Stack    : {result.tech_stack}")
    logger.info(f"     Features : {len(result.features)} features")
    return result


# ══════════════════════════════════════════════════════════════════════════════
# Agent 2 – Architect
# ══════════════════════════════════════════════════════════════════════════════

ARCHITECT_PROMPT = ChatPromptTemplate.from_template(
    """You are a Principal Software Architect. Given the project specification below,
produce the COMPLETE file manifest for a fully runnable project.

CRITICAL RULES:
1. Follow the exact tech stack specified in the project plan.
2. If the plan does NOT include a database, DO NOT generate any database setup, ORM, or migration files.
3. Every entity or core logic should be well-organized into separate files (e.g., routes, services, models) according to the chosen framework's best practices.
4. Include ALL necessary files: source code, frontend assets (if applicable), configuration, requirements/package files, and README.md.
5. Aim for enough files to be real but not bloated (typically 5-15 files).
6. The app must run with a single main command (e.g., `npm start`, `python main.py`, `uvicorn ...`). For static HTML/CSS/JS apps, `run_command` MUST be `python -m http.server 8000` (or `python -m http.server 8000 --directory frontend`), NEVER `open index.html` or `xdg-open`.

Specification:
{spec}
"""
)

def architect_agent(plan: PlannerOutput) -> ProjectManifest:
    logger.info("[2/4] Architect Agent running...")
    spec_text = (
        f"Project: {plan.project_name}\n"
        f"Description: {plan.description}\n"
        f"Tech Stack: {plan.tech_stack}\n"
        f"Features:\n" + "\n".join(f"  - {f}" for f in plan.features)
    )
    result = _invoke_structured(ARCHITECT_PROMPT, llm_architect, ProjectManifest, {"spec": spec_text})
    logger.info(f"     Files planned : {len(result.files)}")
    logger.info(f"     Entrypoint    : {result.entrypoint}")
    logger.info(f"     Run with      : {result.run_command}")
    return result


# ══════════════════════════════════════════════════════════════════════════════
# Agent 3 – Coding Agent
# ══════════════════════════════════════════════════════════════════════════════

CODING_PROMPT = ChatPromptTemplate.from_template(
    """You are a Principal Full-Stack Software Engineer with 20+ years of experience.
Your job is to generate flawless, production-ready, immediately executable source code
for the single file specified below.

=========================================================
PROJECT OVERVIEW & SPECIFICATION
=========================================================
Project Name: {project_name}
Description : {project_description}
Tech Stack  : {tech_stack}
Features    :
{features}
Entrypoint  : {entrypoint}
Run Command : {run_command}

=========================================================
PROJECT ARCHITECTURE (ALL FILES)
=========================================================
{all_files}

=========================================================
PREVIOUSLY GENERATED FILES (GROUND TRUTH CONTEXT)
Use these exact signatures, class names, functions, models, and endpoints:
=========================================================
{context_files}

=========================================================
TARGET FILE TO IMPLEMENT
=========================================================
File Path      : {file_path}
Responsibility : {responsibility}
Direct Imports : {imports_from}

=========================================================
STRICT ACCURACY & PRODUCTION QUALITY RULES
=========================================================
1. ZERO COMPILATION / RUNTIME ERRORS:
   - Ensure syntactically flawless code for the target language.
   - For Python: Include all necessary imports from the standard library or dependencies.
   - Never import from files or modules that do not exist in the project or are not standard packages.
   - Ensure complete type hints, function docstrings, and robust exception handling.

2. ABSOLUTE COMPLETENESS - NO SHORTCUTS:
   - Write 100% complete, fully implemented logic.
   - STRICTLY FORBIDDEN: `TODO`, `pass` placeholders, `...`, or `# implement here`.
   - Implement real, functional helper functions, algorithms, and business logic.

3. ARCHITECTURAL & INTER-FILE ACCURACY:
   - Cross-File Contract: If importing from an already generated file, use the EXACT class names, function names, and variable names present in "PREVIOUSLY GENERATED FILES".
   - Entrypoint Wiring: If this is an entrypoint file (e.g., `main.py`, `app.py`, `index.js`, `server.js`):
     * You MUST actively instantiate the application, register/include all routers, controllers, blueprints, or routes.
     * Configure CORS middleware (allow origins *, allow methods *, allow headers *).
     * Provide a health/root endpoint (e.g., @app.get("/") returning status ok).
   - Static / UI Files: If writing HTML/CSS/JS, always include a non-empty `<title>` tag in `<head>`, and ensure all script tags, stylesheets, and fetch/API endpoints match the exact backend routes and paths defined in the project.

4. DEPENDENCY & STACK CONSTRAINTS:
   - If this is `requirements.txt`: List exact, modern, compatible package versions for every external library imported across the project (e.g. fastapi>=0.100.0, uvicorn>=0.23.0). Do not include Python standard library modules (e.g. sqlite3, sys, math, os, re, json, pathlib).
   - If no database was requested: DO NOT use SQL/Postgres/Mongo. Implement thread-safe in-memory data structures (dictionaries, lists) or file-based JSON storage.

5. OUTPUT FORMAT:
   - Return ONLY the raw source code of the file.
   - Do NOT wrap code in markdown fences (no backtick blocks ```).
   - Do NOT include markdown commentary, conversational notes, or explanations before or after the code.
"""
)

def _sort_files_by_dependencies(files: List[FileSpec]) -> List[FileSpec]:
    """
    Topologically sort files so foundational dependencies (models, utilities, schemas)
    are generated before files that import them (routes, services, entrypoints).
    """
    file_map = {f.path: f for f in files}
    ordered: List[FileSpec] = []
    visited = set()
    visiting = set()

    def visit(path: str):
        if path in visiting or path not in file_map or path in visited:
            return
        visiting.add(path)
        spec = file_map[path]
        for dep in spec.imports_from:
            if dep in file_map and dep not in visited:
                visit(dep)
        visiting.remove(path)
        visited.add(path)
        ordered.append(spec)

    for f in files:
        if f.path not in visited:
            visit(f.path)

    # Ensure dependency manifests like requirements.txt or package.json are evaluated last
    # so they can accurately scan all generated code if needed
    dep_names = {"requirements.txt", "package.json", "setup.py", "pyproject.toml", "README.md"}
    code_files = [f for f in ordered if Path(f.path).name not in dep_names]
    meta_files = [f for f in ordered if Path(f.path).name in dep_names]
    return code_files + meta_files


def _group_specs_into_waves(files: List[FileSpec]) -> List[List[FileSpec]]:
    """
    Group files into topological waves so independent files in the same wave can
    be generated in parallel while still respecting dependency order.
    """
    ordered = _sort_files_by_dependencies(files)
    dep_names = {"requirements.txt", "package.json", "setup.py", "pyproject.toml", "README.md"}
    code_files = [f for f in ordered if Path(f.path).name not in dep_names]
    meta_files = [f for f in ordered if Path(f.path).name in dep_names]

    waves: List[List[FileSpec]] = []
    completed: set = set()
    remaining = list(code_files)

    while remaining:
        wave = [
            f for f in remaining
            if all((dep in completed or dep not in {r.path for r in code_files}) for dep in f.imports_from)
        ]
        if not wave:
            # Cycle fallback: emit next single file to guarantee progress
            wave = [remaining[0]]
        waves.append(wave)
        for f in wave:
            completed.add(f.path)
            remaining.remove(f)

    if meta_files:
        waves.append(meta_files)
    return waves


def _build_budgeted_context(
    items: List[tuple],
    max_total_chars: int = 16000,
    per_file_limit: int = 3000,
) -> str:
    """Assemble cross-file context within a strict character budget to prevent prompt overflow."""
    parts: List[str] = []
    used = 0
    for path, content in items:
        if used >= max_total_chars:
            break
        remaining_budget = max_total_chars - used
        limit = min(per_file_limit, remaining_budget)
        if limit < 200:
            break
        snippet = content if len(content) <= limit else (content[:limit] + "\n# ... (truncated for length)")
        block = f"--- {path} ---\n{snippet}"
        parts.append(block)
        used += len(block)
    return "\n\n".join(parts)


def coding_agent(manifest: ProjectManifest, plan: PlannerOutput) -> List[GeneratedFile]:
    logger.info(f"[3/4] Coding Agent generating {len(manifest.files)} files in dependency waves...")
    features_txt = (
        "\n".join(f"  - {f}" for f in plan.features)
        if plan.features
        else "  - Core application functionality"
    )
    all_files_txt = "\n".join(
        f"  {f.path}  ->  {f.responsibility} (imports: {', '.join(f.imports_from) or 'none'})"
        for f in manifest.files
    )
    tech_stack_str = (
        json.dumps(plan.tech_stack)
        if isinstance(plan.tech_stack, dict)
        else str(plan.tech_stack)
    )

    waves = _group_specs_into_waves(manifest.files)
    generated_map: Dict[str, GeneratedFile] = {}
    total_files = len(manifest.files)
    completed_count = 0

    def _generate_one(file_spec: FileSpec, context_files: str) -> GeneratedFile:
        inputs = {
            "project_name": manifest.project_name,
            "project_description": plan.description,
            "tech_stack": tech_stack_str,
            "features": features_txt,
            "entrypoint": manifest.entrypoint,
            "run_command": manifest.run_command,
            "all_files": all_files_txt,
            "context_files": context_files,
            "file_path": file_spec.path,
            "responsibility": file_spec.responsibility,
            "imports_from": ", ".join(file_spec.imports_from) or "none",
        }
        try:
            response = _invoke_with_fallback(llm_coder, inputs, prompt_template=CODING_PROMPT, max_attempts=4)
            raw_text = (response.content or "").strip()
            content = _strip_markdown_fences(raw_text)
        except Exception as exc:
            logger.error(f"     Failed to generate {file_spec.path}: {exc}")
            content = f"# Generation failed: {exc}\n"
        return GeneratedFile(path=file_spec.path, content=content)

    for wave_idx, wave in enumerate(waves, 1):
        logger.info(f"     [Wave {wave_idx}/{len(waves)}] Generating {len(wave)} file(s)...")
        wave_tasks = []
        for file_spec in wave:
            is_manifest_file = Path(file_spec.path).name in {"requirements.txt", "package.json", "pyproject.toml"}
            prioritized = []
            for path, gf in generated_map.items():
                is_direct_dep = (path in file_spec.imports_from) or any(d in path for d in file_spec.imports_from)
                is_core = any(k in path.lower() for k in ["model", "schema", "config", "util", "types", "route", "main", "app", "index"])
                if is_direct_dep:
                    prioritized.insert(0, (path, gf.content))
                elif is_core or is_manifest_file:
                    prioritized.append((path, gf.content))
            context_files = _build_budgeted_context(
                prioritized,
                max_total_chars=16000,
                per_file_limit=1200 if is_manifest_file else 3200,
            ) or "(No prior dependencies generated yet.)"
            wave_tasks.append((file_spec, context_files))

        workers = min(4, len(wave_tasks))
        if workers <= 1:
            results = [_generate_one(spec, ctx) for spec, ctx in wave_tasks]
        else:
            with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
                results = list(pool.map(lambda pair: _generate_one(pair[0], pair[1]), wave_tasks))

        for gf in results:
            completed_count += 1
            generated_map[gf.path] = gf
            logger.info(f"     [{completed_count:02d}/{total_files:02d}] {gf.path} OK ({len(gf.content)} bytes)")

    # Preserve original manifest order
    return [
        generated_map.get(f.path, GeneratedFile(path=f.path, content=""))
        for f in manifest.files
    ]


# ══════════════════════════════════════════════════════════════════════════════
# Agent 4 – Debugger Agent
# ══════════════════════════════════════════════════════════════════════════════

DEBUGGER_PROMPT = ChatPromptTemplate.from_template(
    """You are a Principal Software Engineer with 20+ years of experience.
You are acting as an autonomous Debugger Agent.

=========================================================
PROJECT STRUCTURE
=========================================================
{project_structure}

=========================================================
OTHER PROJECT FILES (for cross-file consistency checking)
=========================================================
{cross_file_context}

=========================================================
CURRENT FILE TO DEBUG
=========================================================
Path: {file_path}

=========================================================
GENERATED SOURCE CODE
=========================================================
{code}
{error_section}
=========================================================
YOUR TASK
=========================================================
Thoroughly review the code above and fix ALL issues including:

CODE QUALITY:
- Syntax errors, typos, missing brackets/parens
- Import errors / missing imports / wrong import paths
- Circular imports
- Undefined variables, functions, or classes
- Incorrect API usage or wrong function signatures
- Runtime exceptions (NoneType, KeyError, IndexError, etc.)

FRAMEWORK & LIBRARY:
- Flask: Ensure blueprints are properly registered with the app, routes use correct decorators
- Express/Node: Ensure middleware order is correct, routes are mounted properly
- Missing CORS headers when frontend and backend are separate
- Ensure the entrypoint file actually imports and registers all routes/blueprints
- Async/Await mistakes (missing await, sync calls in async context)

CROSS-FILE CONSISTENCY:
- Verify all imports reference functions/classes that actually exist in the other files
- Check that function signatures match how they are called from other files
- Ensure HTML files reference correct CSS/JS file paths
- Ensure API endpoint URLs in frontend JS match the backend route definitions
- Verify model/schema field names are consistent across files

DEPENDENCY FILES:
- If this is requirements.txt or package.json, ensure ALL packages used in the code are listed
- Verify version compatibility

Also improve: exception handling, type hints, logging, structure.

=========================================================
STRICT RULES
=========================================================
- Return ONLY the corrected source code. NO markdown fences. NO explanations.
- Do NOT wrap the code in ``` backtick blocks.
- Do NOT truncate. Return the COMPLETE file.
- Do NOT add TODO comments or placeholders.
- PRESERVE all existing functionality.
- If the file is already correct, return it as-is.
"""
)

import concurrent.futures
import time as _time
import re as _re


def _strip_markdown_fences(content: str) -> str:
    """Remove markdown code fences from LLM output, handling various formats."""
    content = content.strip()
    # Match opening fence with optional language tag: ```python, ```js, ```html, etc.
    if _re.match(r'^```\w*\s*$', content.splitlines()[0] if content else ''):
        lines = content.splitlines()
        # Find the closing fence
        if lines[-1].strip() == '```':
            content = '\n'.join(lines[1:-1])
        else:
            content = '\n'.join(lines[1:])
    return content


def debugger_agent(generated_files: List[GeneratedFile], errors: str = None) -> List[GeneratedFile]:
    """
    Debug all generated files with cross-file context awareness.
    Uses sequential processing with retry/backoff to avoid rate limits.
    """
    blacklist_extensions = {
        '.md', '.txt', '.png', '.jpg', '.jpeg', '.gif', '.ico',
        '.gitignore', '.env', '.toml', '.lock', '.zip', '.svg',
    }

    files_to_debug = []
    skipped_files = []

    for gf in generated_files:
        ext = Path(gf.path).suffix.lower()
        if ext in blacklist_extensions:
            skipped_files.append(gf)
            continue

        if errors:
            filename = Path(gf.path).name
            if gf.path in errors or filename in errors:
                files_to_debug.append(gf)
            else:
                skipped_files.append(gf)
        else:
            files_to_debug.append(gf)

    logger.info(f"[DEBUGGER] Reviewing {len(files_to_debug)}/{len(generated_files)} files (skipped {len(skipped_files)})...")
    if not files_to_debug:
        return generated_files

    project_structure = "\n".join(f"  {f.path}" for f in generated_files)
    chain = DEBUGGER_PROMPT | llm_debugger

    error_section = ""
    if errors:
        # Truncate very long error output to avoid token limits
        truncated_errors = errors[:3000] if len(errors) > 3000 else errors
        error_section = (
            f"\n=========================================================\n"
            f"PREVIOUS ERRORS (Address these!)\n"
            f"=========================================================\n"
            f"{truncated_errors}\n"
        )

    def _build_cross_file_context(current_path: str) -> str:
        """Build a budgeted summary of other files for cross-file consistency checking."""
        items = [(gf.path, gf.content) for gf in generated_files if gf.path != current_path]
        return _build_budgeted_context(items, max_total_chars=16000, per_file_limit=2000) or "(No other files in the project)"

    def debug_file_with_retry(gf: GeneratedFile) -> GeneratedFile:
        """Debug a single file with transient retry/backoff and automatic fallback."""
        cross_context = _build_cross_file_context(gf.path)
        logger.info(f"     [>] Debugging {gf.path} ...")
        try:
            response = _invoke_with_fallback(
                llm_debugger,
                {
                    "project_structure": project_structure,
                    "cross_file_context": cross_context,
                    "file_path": gf.path,
                    "code": gf.content,
                    "error_section": error_section,
                },
                prompt_template=DEBUGGER_PROMPT,
                max_attempts=4,
            )
            content = _strip_markdown_fences((response.content or "").strip())
            if not content:
                return gf
            logger.info(f"     [OK] {gf.path}")
            return GeneratedFile(path=gf.path, content=content)
        except Exception as exc:
            logger.error(f"     [FAILED] {gf.path} (keeping original — {exc})")
            return gf

    # Run files in bounded parallel pool for heavy multi-file projects
    workers = min(4, len(files_to_debug))
    if workers <= 1:
        fixed_files = [debug_file_with_retry(gf) for gf in files_to_debug]
    else:
        with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
            fixed_files = list(pool.map(debug_file_with_retry, files_to_debug))

    debug_map = {gf.path: gf for gf in fixed_files}
    result = []
    for gf in generated_files:
        if gf.path in debug_map:
            result.append(debug_map[gf.path])
        else:
            result.append(gf)

    return result



# ══════════════════════════════════════════════════════════════════════════════
# Saver – write files to disk + create zip
# ══════════════════════════════════════════════════════════════════════════════

# ══════════════════════════════════════════════════════════════════════════════
# Agent 5 – Terminal Agent (install deps + compile check)
# ══════════════════════════════════════════════════════════════════════════════

import subprocess

def terminal_agent(project_path: str, install_command: str) -> dict:
    """
    Runs inside the generated project folder:
    1. Validated install command (e.g. pip install -r requirements.txt)
    2. python -m py_compile on every .py file
    3. JSON and optional JS syntax checks
    Returns a dict with success, executed_commands, stdout, stderr, exit_code.
    """
    from backend.config import settings
    from backend.observability import metrics
    from backend.sandbox import run_in_sandbox, SandboxConfig

    logger.info(f"[5/5] Terminal Agent running in '{project_path}'...")
    root = Path(project_path).resolve()
    commands: list = []
    stdout_logs: list = []
    stderr_logs: list = []
    final_exit_code = 0

    projects_base = str(settings.output_base.resolve())
    if not _validate_cwd(str(root), projects_base):
        logger.error(f"     SECURITY: project path '{root}' is not under '{projects_base}', refusing to execute")
        return {
            "success": False,
            "executed_commands": [],
            "stdout": "",
            "stderr": "Security error: project path is outside allowed base directory",
            "exit_code": -1,
        }

    install_cmd = (install_command or "").strip()
    no_op_install = not install_cmd or install_cmd.startswith("#") or install_cmd.lower() in {"none", "n/a", "skip"}

    if (root / "requirements.txt").exists() and not no_op_install:
        if _is_command_allowed(install_cmd):
            if install_cmd.startswith("pip install") or install_cmd.startswith("pip3 install"):
                sub_args = install_cmd.split(maxsplit=2)[-1] if len(install_cmd.split()) > 2 else ""
                py_exe = subprocess.list2cmdline([sys.executable]) if os.name == "nt" else shlex.quote(sys.executable)
                install_cmd = f"{py_exe} -m pip install {sub_args}".strip()
            commands.append(install_cmd)
        else:
            logger.warning(f"     SECURITY: install command '{install_cmd}' not in whitelist, skipping")
    elif (root / "package.json").exists() and not no_op_install:
        if _is_command_allowed(install_cmd):
            commands.append(install_cmd)
    else:
        logger.info("     No dependency install required, skipping install")

    py_files = [p.relative_to(root).as_posix() for p in sorted(root.rglob("*.py"))]
    if py_files:
        if os.name == "nt":
            relative_paths = " ".join(subprocess.list2cmdline([p]) for p in py_files)
            py_exe = subprocess.list2cmdline([sys.executable])
        else:
            relative_paths = " ".join(shlex.quote(p) for p in py_files)
            py_exe = shlex.quote(sys.executable)
        commands.append(f"{py_exe} -m py_compile {relative_paths}")

    json_files = [p for p in root.rglob("*.json") if "node_modules" not in str(p)]
    for jf in json_files:
        try:
            json.loads(jf.read_text(encoding="utf-8", errors="ignore"))
        except Exception as exc:
            stderr_logs.append(f"\n===== JSON check: {jf.relative_to(root)} =====\nInvalid JSON: {exc}")
            final_exit_code = -1

    js_files = [p.relative_to(root).as_posix() for p in sorted(root.rglob("*.js")) if "node_modules" not in str(p)]
    if js_files:
        import shutil as _shutil
        if _shutil.which("node"):
            if os.name == "nt":
                checks = " && ".join(f"node --check {subprocess.list2cmdline([jsf])}" for jsf in js_files[:30])
            else:
                checks = " && ".join(f"node --check {shlex.quote(jsf)}" for jsf in js_files[:30])
            commands.append(checks)

    sandbox_cfg = SandboxConfig(
        enabled=settings.sandbox_enabled,
        memory_limit=settings.sandbox_memory_limit,
        cpu_limit=settings.sandbox_cpu_limit,
        timeout=settings.sandbox_timeout,
        network_disabled=settings.sandbox_network_disabled,
        fail_closed=settings.sandbox_fail_closed,
    )

    for command in commands:
        logger.info(f"     $ {command}")
        try:
            metrics.sandbox_runs.inc()
            res = run_in_sandbox(str(root), command, sandbox_cfg)
            if "timed out" in (res.get("stderr") or "").lower():
                metrics.sandbox_timeouts.inc()
            stdout_logs.append(f"\n===== {command} =====\n{res['stdout']}")
            stderr_logs.append(f"\n===== {command} =====\n{res['stderr']}")
            if not res["success"]:
                final_exit_code = res["exit_code"] if res["exit_code"] != 0 else -1
                logger.error(f"     FAILED (exit {final_exit_code}) [runner: {res.get('executed_in')}]")
                if res["stderr"]:
                    logger.error(f"     {res['stderr'][:300]}")
            else:
                logger.info(f"     OK [runner: {res.get('executed_in')}]")
        except Exception as exc:
            stderr_logs.append(f"\n===== {command} =====\n{exc}")
            final_exit_code = -1
            logger.error(f"     ERROR: {exc}")

    result_dict = {
        "success": final_exit_code == 0,
        "executed_commands": commands,
        "stdout": "\n".join(stdout_logs),
        "stderr": "\n".join(stderr_logs),
        "exit_code": final_exit_code,
    }
    if result_dict["success"]:
        logger.info("     All checks passed!")
    else:
        logger.warning("     Some checks failed - see stderr above")
    return result_dict


# ══════════════════════════════════════════════════════════════════════════════
# Saver – write files to disk + create zip
# ══════════════════════════════════════════════════════════════════════════════

def save_project(
    files: List[GeneratedFile],
    manifest: ProjectManifest,
    root: str = "",
) -> Path:
    from backend.config import settings

    if not root:
        root = str(settings.output_base / _sanitize_slug(manifest.project_name, "generated_project"))
    root_path = Path(root).resolve()
    root_path.mkdir(parents=True, exist_ok=True)

    written_files: List[tuple[Path, str]] = []
    for gf in files:
        rel_raw = (gf.path or "").replace("\\", "/").lstrip("/")
        if not rel_raw or ".." in Path(rel_raw).parts:
            logger.warning(f"SECURITY: skipping unsafe generated file path '{gf.path}'")
            continue
        full_path = (root_path / rel_raw).resolve()
        if not full_path.is_relative_to(root_path):
            logger.warning(f"SECURITY: path traversal blocked for '{gf.path}'")
            continue
        full_path.parent.mkdir(parents=True, exist_ok=True)
        full_path.write_text(gf.content, encoding="utf-8")
        arcname = full_path.relative_to(root_path).as_posix()
        written_files.append((full_path, arcname))

    setup_md = (
        f"# {manifest.project_name}\n\n"
        f"## Setup\n\n"
        f"```bash\n"
        f"cd {root_path.name}\n"
        f"{manifest.install_command}\n"
        f"```\n\n"
        f"## Run\n\n"
        f"```bash\n"
        f"{manifest.run_command}\n"
        f"```\n\n"
        f"## Entrypoint\n"
        f"`{manifest.entrypoint}`\n"
    )
    (root_path / "SETUP.md").write_text(setup_md, encoding="utf-8")

    zip_path = root_path.with_name(root_path.name + ".zip")
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
        for full_path, arcname in written_files:
            zf.write(full_path, arcname)
        zf.writestr("SETUP.md", setup_md)

    logger.info(f"Project saved  ->  {root_path}")
    logger.info(f"Zip archive    ->  {zip_path.resolve()}")
    return root_path


# ══════════════════════════════════════════════════════════════════════════════
# Validation – quick sanity check
# ══════════════════════════════════════════════════════════════════════════════

def validate_project(files: List[GeneratedFile], manifest: ProjectManifest) -> None:
    logger.info("Validating project...")
    paths = {gf.path for gf in files}

    if manifest.entrypoint in paths:
        logger.info(f"     Entrypoint found     : {manifest.entrypoint}")
    else:
        logger.warning(f"     WARNING: Entrypoint MISSING : {manifest.entrypoint}")

    if any("requirements.txt" in p for p in paths):
        logger.info("     requirements.txt found")
    else:
        logger.warning("     WARNING: requirements.txt NOT found")

    tiny = [gf.path for gf in files if len(gf.content.strip()) < 10]
    if tiny:
        logger.warning(f"     WARNING: Suspiciously short files: {tiny}")
    else:
        logger.info(f"     All {len(files)} files have content")


# ══════════════════════════════════════════════════════════════════════════════
# Main pipeline
# ══════════════════════════════════════════════════════════════════════════════

def run_pipeline(query: str, output_dir: str = "generated_project") -> None:
    logger.info("=" * 60)
    logger.info("  Multi-Agent Software Engineering Pipeline")
    logger.info("=" * 60)
    logger.info(f"Query: {query}")

    # 1. Plan
    plan = planner_agent(query)

    # 2. Architect
    manifest = architect_agent(plan)

    # 3. Code
    current_files = coding_agent(manifest, plan)

    # iterative debug
    max_iterations = 3
    errors = None
    terminal_result = None
    root = None

    for iteration in range(max_iterations):
        if iteration > 0:
            logger.info(f"--- Debug Iteration {iteration + 1} ---")
            
        # 4. Debug
        current_files = debugger_agent(current_files, errors=errors)

        # 5. Validate
        validate_project(current_files, manifest)

        # 6. Save to disk first (so terminal agent can operate on files)
        root = save_project(current_files, manifest, root=output_dir)

        # 7. Terminal agent – install + compile check
        terminal_result = terminal_agent(
            project_path=str(root),
            install_command=manifest.install_command,
        )
        
        if terminal_result["success"]:
            logger.info("  No errors found, stopping iteration.")
            break
        else:
            errors = terminal_result["stderr"]
            logger.info("  Errors found, passing to next debug iteration...")

    if not terminal_result["success"]:
        logger.warning("  NOTE: Some install/compile checks failed after maximum iterations.")
        logger.warning("  Review the generated project and fix errors manually.")
        logger.warning("  stderr summary:")
        for line in terminal_result["stderr"].splitlines()[:20]:
            logger.warning(f"    {line}")

    # 8. Browser Agent – smoke test the running app
    browser_result = browser_agent(
        project_root=str(root),
        run_command=manifest.run_command,
    )

    logger.info("=" * 60)
    logger.info("  Pipeline complete!")
    logger.info("=" * 60)
    logger.info(f"  Project : {manifest.project_name}")
    logger.info(f"  Files   : {len(current_files)}")
    logger.info(f"  Folder  : {root.resolve()}")
    status_icon = "OK" if terminal_result["success"] else "WARNINGS"
    logger.info(f"  Install check  : {status_icon}")
    browser_icon = "OK" if browser_result["success"] else "WARNINGS"
    logger.info(f"  Browser tests  : {browser_icon}")
    if browser_result.get("screenshot_path"):
        logger.info(f"  Screenshot     : {browser_result['screenshot_path']}")
    logger.info(f"  To run the app:")
    logger.info(f"    cd {root}")
    logger.info(f"    {manifest.install_command}")
    logger.info(f"    {manifest.run_command}")



# ══════════════════════════════════════════════════════════════════════════════
# CLI entry point
# ══════════════════════════════════════════════════════════════════════════════

if __name__ == "__main__":
    parser = argparse.ArgumentParser(
        description="Multi-Agent Software Engineering Pipeline",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  python pipeline.py
  python pipeline.py --query "Build a REST API for a blog with posts and comments"
  python pipeline.py --query "..." --output ./blog_project
        """,
    )
    parser.add_argument(
        "--query",
        type=str,
        default=None,
        help="Describe the project you want to build",
    )
    parser.add_argument(
        "--output",
        type=str,
        default="generated_project",
        help="Output directory for the generated project (default: generated_project)",
    )
    args = parser.parse_args()

    if args.query:
        query = args.query
    else:
        logger.info("Describe the project you want to build.")
        logger.info("Examples:")
        logger.info("  - A todo list app with add, complete, and delete")
        logger.info("  - A blog REST API with posts and comments")
        logger.info("  - A student grade tracker")
        query = input("Your request: ").strip()
        if not query:
            logger.info("No query provided. Exiting.")
            sys.exit(1)

    run_pipeline(query, output_dir=args.output)
