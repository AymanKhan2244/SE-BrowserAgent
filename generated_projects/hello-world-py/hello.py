#!/usr/bin/env python3
"""Entry point for the hello-world-py project.

When executed, this script prints "Hello, World!" to the console.
"""

from __future__ import annotations


def main() -> None:
    """Print the greeting to standard output.

    Includes a generic exception handler to ensure any unexpected
    errors are reported to standard error rather than causing a silent
    failure.
    """
    try:
        print("Hello, World!")
    except Exception as exc:  # pragma: no cover
        import sys

        print(f"Error printing greeting: {exc}", file=sys.stderr)


if __name__ == "__main__":
    main()