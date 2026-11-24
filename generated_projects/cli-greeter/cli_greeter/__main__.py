"""Entry point for the ``cli_greeter`` package.

This module ties the command‑line interface (CLI) parsing logic with the core
greeting service. It can be executed directly with ``python -m cli_greeter`` or
invoked via the ``cli_greeter`` console script if one is defined.
"""

from __future__ import annotations

import sys
from typing import List, Optional

from .cli import parse_arguments, prompt_for_name
from .greeter import generate_greeting

__all__: List[str] = ["main"]


def main(argv: Optional[List[str]] = None) -> int:
    """Run the CLI greeter.

    Args:
        argv: Optional list of command‑line arguments. If ``None`` (the default),
            ``sys.argv[1:]`` is used.

    Returns:
        Exit status code: ``0`` for success, non‑zero for failure.
    """
    try:
        # Parse command‑line arguments; ``parse_arguments`` returns an ``argparse.Namespace``.
        args = parse_arguments(argv)
        name: Optional[str] = getattr(args, "name", None)

        # If the user did not supply a name, fall back to interactive prompting.
        if not name:
            name = prompt_for_name()

        # Generate and display the greeting.
        greeting = generate_greeting(name)
        print(greeting)
        return 0

    except KeyboardInterrupt:
        # Gracefully handle user‑initiated cancellation (Ctrl‑C).
        print("\nOperation cancelled by user.", file=sys.stderr)
        return 1

    except Exception as exc:  # pragma: no cover
        # Catch‑all for unexpected errors; report to stderr and exit with error code.
        print(f"Error: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())