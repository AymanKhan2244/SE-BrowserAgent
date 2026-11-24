"""cli_greeter package initialization.

This file marks the ``cli_greeter`` directory as a Python package and
exposes the public interface of the package. Currently the package
does not expose any symbols at the top level; all functionality is
available through the submodules ``greeter``, ``cli`` and ``__main__``.
"""

# Define the package version. Keeping it in a single place makes it easy
# to bump during releases.
__version__: str = "0.1.0"

# Explicitly define the public API of the package. Submodules are
# imported lazily by users as needed.
__all__: list[str] = []