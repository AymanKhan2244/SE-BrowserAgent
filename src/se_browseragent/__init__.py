"""
SE-BrowserAgent: Autonomous Multi-Agent Software Engineering and Browser Smoke Testing Platform
"""

import sys
from pathlib import Path

# Ensure root directory is in sys.path
root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

from workflow import app, graph, main
from pipeline import (
    planner_agent,
    architect_agent,
    coding_agent,
    debugger_agent,
    terminal_agent,
    save_project,
    validate_project,
)
from browser_agent import browser_agent

__all__ = [
    "app",
    "graph",
    "main",
    "planner_agent",
    "architect_agent",
    "coding_agent",
    "debugger_agent",
    "terminal_agent",
    "browser_agent",
    "save_project",
    "validate_project",
]
