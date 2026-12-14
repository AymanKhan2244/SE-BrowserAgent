"""Tests for heavy-task wave scheduling and budgeted context helpers."""

from backend.pipeline import FileSpec, _group_specs_into_waves, _build_budgeted_context


def test_group_specs_into_waves_respects_dependencies():
    specs = [
        FileSpec(path="main.py", responsibility="entrypoint", imports_from=["routes.py"]),
        FileSpec(path="routes.py", responsibility="routes", imports_from=["models.py", "schemas.py"]),
        FileSpec(path="models.py", responsibility="db models", imports_from=[]),
        FileSpec(path="schemas.py", responsibility="pydantic schemas", imports_from=[]),
        FileSpec(path="requirements.txt", responsibility="deps", imports_from=[]),
    ]
    waves = _group_specs_into_waves(specs)
    assert [f.path for f in waves[0]] == ["models.py", "schemas.py"]
    assert [f.path for f in waves[1]] == ["routes.py"]
    assert [f.path for f in waves[2]] == ["main.py"]
    assert [f.path for f in waves[3]] == ["requirements.txt"]


def test_build_budgeted_context_caps_total_size():
    items = [
        ("a.py", "x" * 2000),
        ("b.py", "y" * 2000),
        ("c.py", "z" * 2000),
    ]
    ctx = _build_budgeted_context(items, max_total_chars=2500, per_file_limit=1500)
    assert "a.py" in ctx
    assert len(ctx) <= 2600
    assert "c.py" not in ctx
