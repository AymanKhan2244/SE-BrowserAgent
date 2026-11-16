import unittest
import sys
from pathlib import Path

root_dir = Path(__file__).resolve().parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

from workflow import _sanitize_session_id, _safe_resolve_path
from browser_agent import _detect_port
from fastapi import HTTPException


class TestWorkflowSecurity(unittest.TestCase):
    def test_sanitize_session_id_valid(self):
        self.assertEqual(_sanitize_session_id("abc123_-"), "abc123_-")
        self.assertEqual(_sanitize_session_id("project-42"), "project-42")

    def test_sanitize_session_id_invalid_traversal(self):
        # Slashes and dots are stripped
        self.assertEqual(_sanitize_session_id("../../../etc/passwd"), "etcpasswd")
        with self.assertRaises(HTTPException):
            _sanitize_session_id("....////")

    def test_safe_resolve_path(self):
        base = Path(__file__).parent
        resolved = _safe_resolve_path(base, "__init__.py")
        self.assertIsNotNone(resolved)
        self.assertEqual(resolved.name, "__init__.py")

        # Path traversal outside base directory must fail and return None
        traversal = _safe_resolve_path(base, "../../../etc/passwd")
        self.assertIsNone(traversal)

    def test_detect_port(self):
        self.assertEqual(_detect_port("uvicorn main:app --port 8080"), 8080)
        self.assertEqual(_detect_port("python app.py --port=5050"), 5050)
        self.assertEqual(_detect_port("flask run"), 5000)
        self.assertEqual(_detect_port("npm start"), 3000)
        self.assertEqual(_detect_port("uvicorn main:app"), 8000)


if __name__ == "__main__":
    unittest.main()
