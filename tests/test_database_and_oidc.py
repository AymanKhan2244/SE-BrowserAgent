"""
Tests for Database Persistence, Project Deletion, and OAuth 2.0 / OIDC
=======================================================================
"""

import pytest
from fastapi.testclient import TestClient
from backend.database import DatabaseManager
from backend.auth import OIDCClient
from backend.workflow import app, OUTPUT_BASE


class TestDatabaseManager:
    def test_project_crud_and_files(self, tmp_path):
        db_url = f"sqlite:///{tmp_path / 'test.db'}"
        db = DatabaseManager(db_url)
        db.init_db()

        # Create user
        user = db.upsert_user(
            user_id="oidc:12345",
            email="dev@example.com",
            name="Dev User",
            provider="oidc",
            provider_sub="12345",
        )
        assert user["email"] == "dev@example.com"

        # Save project + files
        proj = db.save_project_record(
            project_id="proj-001",
            slug="todo-api",
            name="Todo Api",
            query="Build a todo API",
            status="COMPLETED",
            user_id="oidc:12345",
            files=[
                {"path": "main.py", "content": "print('hi')"},
                {"path": "README.md", "content": "# Todo"},
            ],
        )
        assert proj["id"] == "proj-001"
        assert proj["file_count"] == 2

        projects = db.list_projects(user_id="oidc:12345")
        assert len(projects) == 1
        assert projects[0]["name"] == "Todo Api"

        files = db.get_project_files("proj-001")
        assert len(files) == 2
        assert files[0]["path"] in ("README.md", "main.py")

        # Delete cascades to files
        assert db.delete_project("proj-001") is True
        assert db.list_projects() == []
        assert db.get_project_files("proj-001") == []


class TestOIDCAndAuthEndpoints:
    def test_auth_me_unauthenticated(self):
        client = TestClient(app)
        res = client.get("/api/auth/me")
        assert res.status_code == 200
        data = res.json()
        assert data["authenticated"] is False
        assert "oidc_configured" in data

    def test_oidc_client_configuration_flag(self):
        unconfigured = OIDCClient()
        assert unconfigured.is_configured is False

        configured = OIDCClient(
            issuer="https://accounts.google.com",
            client_id="cid",
            client_secret="csecret",
        )
        assert configured.is_configured is True


class TestProjectDeleteAPI:
    def test_delete_project_from_disk_and_db(self, tmp_path):
        from backend.auth import create_token
        from backend.workflow import auth

        client = TestClient(app)
        slug = "test-delete-proj-temp"
        proj_dir = OUTPUT_BASE / slug
        proj_dir.mkdir(parents=True, exist_ok=True)
        (proj_dir / "main.py").write_text("print('bye')", encoding="utf-8")
        token = create_token(
            user_id="test-admin",
            email="admin@test.local",
            roles=["user", "admin"],
            secret=auth.get_token_secret(),
        )
        headers = {"Authorization": f"Bearer {token}"}

        try:
            # Ensure it appears in projects list
            res_list = client.get("/api/forge/projects")
            assert res_list.status_code == 200
            ids = [p["id"] for p in res_list.json()["projects"]]
            assert slug in ids

            # Delete it (authenticated)
            res_del = client.delete(f"/api/forge/projects/{slug}", headers=headers)
            assert res_del.status_code == 200
            assert res_del.json()["status"] == "deleted"
            assert not proj_dir.exists()

            # Deleting again returns 404
            res_del_again = client.delete(f"/api/forge/projects/{slug}", headers=headers)
            assert res_del_again.status_code == 404
        finally:
            import shutil
            if proj_dir.exists():
                shutil.rmtree(proj_dir, ignore_errors=True)
