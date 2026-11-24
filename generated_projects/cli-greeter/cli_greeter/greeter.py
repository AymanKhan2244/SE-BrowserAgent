"""cli_greeter.greeter
~~~~~~~~~~~~~~~~~~~~

Core greeting logic for the ``cli_greeter`` package.

The module provides a single public function :func:`greet` that
receives a user name and returns a friendly greeting string.  The
function validates its input and raises a :class:`ValueError` for
invalid names (e.g. empty or whitespace‑only strings).

The implementation is deliberately tiny and has no external
dependencies – it only uses the Python standard library.
"""

from __future__ import annotations

import re
from typing import Final

# Regular expression that matches a name consisting of letters,
# hyphens, apostrophes and spaces.  It is deliberately permissive
# to support international names while still rejecting obviously
# malformed input.
_NAME_PATTERN: Final[re.Pattern[str]] = re.compile(r"^[A-Za-zÀ-ÖØ-öø-ÿ' -]+$")


def _validate_name(name: str) -> str:
    """
    Validate and normalise a user name.

    The function strips surrounding whitespace, checks that the
    resulting string is non‑empty and matches the allowed pattern.
    It also collapses consecutive internal whitespace to a single
    space for a tidy output.

    Parameters
    ----------
    name: str
        The raw name supplied by the caller.

    Returns
    -------
    str
        The cleaned and validated name.

    Raises
    ------
    ValueError
        If ``name`` is empty after stripping or contains illegal
        characters.
    """
    cleaned = " ".join(name.strip().split())
    if not cleaned:
        raise ValueError("Name must not be empty or whitespace only.")
    if not _NAME_PATTERN.fullmatch(cleaned):
        raise ValueError(
            f"Name contains invalid characters: {cleaned!r}. "
            "Allowed characters are letters, hyphens, apostrophes and spaces."
        )
    return cleaned


def greet(name: str) -> str:
    """
    Return a friendly greeting for ``name``.

    The function validates the supplied name using :func:`_validate_name`
    and then formats a greeting string.  The greeting is deliberately
    simple but can be extended in the future (e.g. localisation).

    Parameters
    ----------
    name: str
        The name of the person to greet.

    Returns
    -------
    str
        A greeting message, e.g. ``"Hello, Alice!"``.

    Raises
    ------
    ValueError
        If ``name`` fails validation.
    """
    validated_name = _validate_name(name)
    return f"Hello, {validated_name}!"


__all__: list[str] = ["greet"]