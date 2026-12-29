"""
Tests for Local Auth, OAuth 2.0 / OIDC, Database, and Project Deletion
======================================================================
"""

from fastapi.testclient import TestClient
from backend.database import DatabaseManager
from backend.auth import OIDCClient, hash_password, verify_password
from backend.workflow import app, OUTPUT_BASE


class TestLocalAndOIDCAuth:
    def test_password_hashing(self):
        pw = "SuperSecret123!"
        hashed = hash_password(pw)
        assert verify_password(pw, hashed) is True
        assert verify_password("wrong", hashed) is False

    def test_register_login_me_logout_and_login_page(self):
        client = TestClient(app)
        email = "auth_test_user@example.com"

        res = client.post(
            "/api/auth/register",
            json={"email": email, "password": "securePassword123", "name": "Auth Tester"},
        )
        if res.status_code == 409:
            res = client.post(
                "/api/auth/token",
                json={"email": email, "password": "securePassword123"},
            )
        assert res.status_code == 200
        data = res.json()
        assert data["authenticated"] is True
        assert data["user"]["email"] == email

        me = client.get("/api/auth/me")
        assert me.status_code == 200
        assert me.json()["authenticated"] is True
        assert me.json()["user"]["email"] == email

        login_page = client.get("/login")
        assert login_page.status_code == 200

        out = client.post("/api/auth/logout")
        assert out.status_code == 200
        me_after = client.get("/api/auth/me")
        assert me_after.json()["authenticated"] is False

    def test_oidc_client_flag(self):
        assert OIDCClient().is_configured is False
        assert OIDCClient(issuer="https://accounts.google.com", client_id="c", client_secret="s").is_configured is True

    def test_google_auth_status_and_health(self):
        client = TestClient(app)
        me = client.get("/api/auth/me")
        assert me.status_code == 200
        assert "google_configured" in me.json()

        health = client.get("/api/health")
        assert health.status_code == 200
        assert "google_configured" in health.json()


class TestDatabaseAndDeleteAPI:
    def test_database_crud_and_delete(self, tmp_path):
        db = DatabaseManager(f"sqlite:///{tmp_path / 'test.db'}")
        db.init_db()
        db.save_project_record(
            project_id="p1",
            slug="p1",
            name="Test Proj",
            files=[{"path": "app.py", "content": "print(1)"}],
        )
        assert len(db.list_projects()) == 1
        assert len(db.get_project_files("p1")) == 1
        assert db.delete_project("p1") is True
        assert db.list_projects() == []

    def test_delete_project_endpoint(self):
        from backend.auth import create_token
        from backend.workflow import auth

        client = TestClient(app)
        slug = "temp-delete-check"
        proj_dir = OUTPUT_BASE / slug
        proj_dir.mkdir(parents=True, exist_ok=True)
        (proj_dir / "main.py").write_text("print('ok')", encoding="utf-8")
        token = create_token(
            user_id="test-admin",
            email="admin@test.local",
            roles=["user", "admin"],
            secret=auth.get_token_secret(),
        )
        headers = {"Authorization": f"Bearer {token}"}

        try:
            res_list = client.get("/api/forge/projects")
            assert slug in [p["id"] for p in res_list.json()["projects"]]

            res_del = client.delete(f"/api/forge/projects/{slug}", headers=headers)
            assert res_del.status_code == 200
            assert not proj_dir.exists()
        finally:
            import shutil
            if proj_dir.exists():
                shutil.rmtree(proj_dir, ignore_errors=True)

    def test_mysql_url_normalization(self):
        db = DatabaseManager("mysql://user:pass@localhost:3306/forgeai")
        assert db.url == "mysql+pymysql://user:pass@localhost:3306/forgeai"
        assert db.engine.dialect.name == "mysql"

    def test_per_user_project_isolation(self, tmp_path):
        db = DatabaseManager(f"sqlite:///{tmp_path / 'isolation.db'}")
        db.init_db()
        db.upsert_user(user_id="google:111", email="alice@gmail.com", name="Alice", provider="google")
        db.upsert_user(user_id="google:222", email="bob@gmail.com", name="Bob", provider="google")

        db.save_project_record(
            project_id="proj-a",
            slug="proj-a",
            name="Alice App",
            user_id="google:111",
            files=[{"path": "app.py", "content": "print('alice')"}],
        )
        db.save_project_record(
            project_id="proj-b",
            slug="proj-b",
            name="Bob App",
            user_id="google:222",
            files=[{"path": "app.py", "content": "print('bob')"}],
        )
        db.save_project_record(
            project_id="proj-anon",
            slug="proj-anon",
            name="Legacy Anon",
            user_id=None,
        )

        alice_projects = db.list_projects(user_id="google:111")
        bob_projects = db.list_projects(user_id="google:222")
        assert [p["id"] for p in alice_projects] == ["proj-a"]
        assert [p["id"] for p in bob_projects] == ["proj-b"]
