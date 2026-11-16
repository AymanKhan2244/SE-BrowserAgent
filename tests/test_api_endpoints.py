import pytest
import sys
from pathlib import Path
from starlette.testclient import TestClient

root_dir = Path(__file__).resolve().parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

from workflow import app


@pytest.fixture
def client():
    return TestClient(app)


def test_health_check(client):
    response = client.get("/api/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert "version" in data
    assert data["service"] == "SE-BrowserAgent Engine"


def test_list_projects(client):
    response = client.get("/api/forge/projects")
    assert response.status_code == 200
    data = response.json()
    assert "projects" in data
    assert isinstance(data["projects"], list)


def test_invalid_session_files_404(client):
    response = client.get("/api/forge/non-existent-session-id/files")
    assert response.status_code == 404
