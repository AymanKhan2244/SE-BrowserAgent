import pytest
from pathlib import Path

@pytest.fixture
def sample_query():
    return "Build a simple todo app with FastAPI and React"

@pytest.fixture
def project_root(tmp_path):
    """Create a temporary project directory for testing."""
    (tmp_path / "main.py").write_text("print('hello')")
    (tmp_path / "requirements.txt").write_text("fastapi\nuvicorn\n")
    return tmp_path
