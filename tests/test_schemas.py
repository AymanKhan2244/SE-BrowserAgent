import unittest
import sys
from pathlib import Path

root_dir = Path(__file__).resolve().parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

from pipeline import PlannerOutput, FileSpec, ProjectManifest, GeneratedFile, _strip_markdown_fences


class TestSchemas(unittest.TestCase):
    def test_planner_output_schema(self):
        data = {
            "project_name": "todo-service",
            "tech_stack": {"backend": "fastapi", "frontend": "react", "database": "sqlite"},
            "features": ["User login", "Create task", "Delete task"],
            "description": "A lightweight todo application",
        }
        output = PlannerOutput(**data)
        self.assertEqual(output.project_name, "todo-service")
        self.assertEqual(len(output.features), 3)
        self.assertEqual(output.tech_stack["backend"], "fastapi")

    def test_project_manifest_schema(self):
        file1 = FileSpec(path="main.py", responsibility="Application entrypoint", imports_from=[])
        file2 = FileSpec(path="routes.py", responsibility="API routes", imports_from=["main.py"])

        manifest = ProjectManifest(
            project_name="my-app",
            files=[file1, file2],
            entrypoint="main.py",
            run_command="python main.py",
            install_command="pip install -r requirements.txt",
        )
        self.assertEqual(manifest.project_name, "my-app")
        self.assertEqual(len(manifest.files), 2)
        self.assertEqual(manifest.entrypoint, "main.py")

    def test_strip_markdown_fences(self):
        raw_code = "```python\ndef hello():\n    return 'world'\n```"
        cleaned = _strip_markdown_fences(raw_code)
        self.assertEqual(cleaned, "def hello():\n    return 'world'")

        plain_code = "print('hello')"
        self.assertEqual(_strip_markdown_fences(plain_code), "print('hello')")


if __name__ == "__main__":
    unittest.main()
