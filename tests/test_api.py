"""Test FastAPI endpoint responses."""
import pytest
from fastapi.testclient import TestClient
from backend.workflow import app


@pytest.fixture
def client():
    return TestClient(app)


class TestHealthEndpoint:
    def test_health_returns_ok(self, client):
        response = client.get("/api/health")
        assert response.status_code == 200
        data = response.json()
        assert data["status"] == "ok"
        assert "version" in data

    def test_health_contains_service_name(self, client):
        response = client.get("/api/health")
        data = response.json()
        assert "ForgeAI" in data["service"]


class TestProjectsEndpoint:
    def test_list_projects_returns_list(self, client):
        response = client.get("/api/forge/projects")
        assert response.status_code == 200
        data = response.json()
        assert "projects" in data
        assert isinstance(data["projects"], list)


class TestSessionEndpoints:
    def test_get_files_invalid_session(self, client):
        response = client.get("/api/forge/nonexistent-session/files")
        assert response.status_code == 404

    def test_download_invalid_session(self, client):
        response = client.get("/api/forge/nonexistent-session/download")
        assert response.status_code == 404
