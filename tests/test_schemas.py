"""Test Pydantic schema validation."""
import pytest
from backend.pipeline import PlannerOutput, ProjectManifest, FileSpec, GeneratedFile


class TestPlannerOutput:
    def test_valid_planner_output(self):
        output = PlannerOutput(
            project_name="test-app",
            tech_stack={"backend": "FastAPI", "frontend": "React"},
            features=["User auth", "CRUD operations"],
            description="A simple test application",
        )
        assert output.project_name == "test-app"
        assert len(output.features) == 2

    def test_planner_output_requires_fields(self):
        with pytest.raises(Exception):
            PlannerOutput(project_name="test")


class TestProjectManifest:
    def test_valid_manifest(self):
        manifest = ProjectManifest(
            project_name="test-app",
            files=[
                FileSpec(path="main.py", responsibility="Entry point"),
                FileSpec(path="models.py", responsibility="Data models"),
            ],
            entrypoint="main.py",
            run_command="python main.py",
            install_command="pip install -r requirements.txt",
        )
        assert len(manifest.files) == 2
        assert manifest.entrypoint == "main.py"


class TestGeneratedFile:
    def test_valid_generated_file(self):
        gf = GeneratedFile(
            path="main.py",
            content="print('hello')",
        )
        assert gf.path == "main.py"
        assert "hello" in gf.content
