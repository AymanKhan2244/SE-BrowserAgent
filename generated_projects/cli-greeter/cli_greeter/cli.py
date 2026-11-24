import argparse
import sys
from typing import Optional, Sequence


__all__ = ["parse_args", "get_user_name"]


def parse_args(argv: Optional[Sequence[str]] = None) -> argparse.Namespace:
    """
    Parse command‑line arguments.

    Parameters
    ----------
    argv : Sequence[str] | None
        Argument list to parse. If ``None`` (default), ``sys.argv[1:]`` is used.

    Returns
    -------
    argparse.Namespace
        Parsed arguments with a ``name`` attribute (may be ``None``).
    """
    parser = argparse.ArgumentParser(
        prog="cli-greeter",
        description="A minimal CLI that greets the user.",
        formatter_class=argparse.ArgumentDefaultsHelpFormatter,
    )
    parser.add_argument(
        "-n",
        "--name",
        type=str,
        help="Name of the person to greet. If omitted, the program will prompt interactively.",
    )
    return parser.parse_args(argv)


def _prompt_for_name(prompt: str = "Enter your name: ") -> str:
    """
    Prompt the user for a name via ``input``.

    Parameters
    ----------
    prompt : str
        The prompt displayed to the user.

    Returns
    -------
    str
        The non‑empty name entered by the user.

    Raises
    ------
    RuntimeError
        If the input stream is closed (e.g., EOF).
    ValueError
        If the user provides an empty string.
    """
    try:
        name = input(prompt).strip()
    except EOFError as exc:
        raise RuntimeError("No input received; input stream closed.") from exc

    if not name:
        raise ValueError("Name cannot be empty.")
    return name


def get_user_name(args: argparse.Namespace) -> str:
    """
    Resolve the user name from parsed arguments or interactive input.

    Parameters
    ----------
    args : argparse.Namespace
        Parsed command‑line arguments (as returned by :func:`parse_args`).

    Returns
    -------
    str
        The name to be used for greeting.

    Raises
    ------
    RuntimeError
        Propagated from :func:`_prompt_for_name` when interactive input fails.
    ValueError
        Propagated from :func:`_prompt_for_name` when the user supplies an empty name.
    """
    if getattr(args, "name", None):
        return args.name.strip()
    return _prompt_for_name()


if __name__ == "__main__":
    # Simple manual test when the module is executed directly.
    try:
        parsed = parse_args()
        user_name = get_user_name(parsed)
        sys.stdout.write(f"Name resolved: {user_name}\n")
    except Exception as exc:  # pragma: no cover
        sys.stderr.write(f"Error: {exc}\n")
        sys.exit(1)