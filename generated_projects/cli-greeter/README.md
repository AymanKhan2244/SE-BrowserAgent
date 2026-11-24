# cli-greeter

A minimal Python command‑line interface (CLI) application that greets the user.  
The program can accept a name via a command‑line argument or, if omitted, will
prompt the user interactively.

## Table of Contents

- [Features](#features)
- [Requirements](#requirements)
- [Installation](#installation)
- [Usage](#usage)
  - [Running as a module](#running-as-a-module)
  - [Command‑line arguments](#command‑line-arguments)
  - [Interactive mode](#interactive-mode)
- [Project Structure](#project-structure)
- [Testing](#testing)
- [License](#license)

## Features

- Accepts a name via `--name` / `-n` flag.
- Falls back to an interactive prompt when no name is supplied.
- Simple, zero‑dependency implementation using only the Python standard library.
- Type‑annotated, production‑ready code with comprehensive docstrings.

## Requirements

- Python **3.8** or newer (standard library only).

## Installation

1. Clone the repository (or copy the source files) to your local machine:

   ```bash
   git clone https://github.com/yourusername/cli-greeter.git
   cd cli-greeter
   ```

2. (Optional) Create a virtual environment to isolate the package:

   ```bash
   python -m venv .venv
   source .venv/bin/activate   # On Windows: .venv\Scripts\activate
   ```

3. Install the package in editable mode (no external dependencies are required):

   ```bash
   pip install -e .
   ```

   The `setup.cfg`/`pyproject.toml` is not required for this minimal project; the
   editable install simply adds the `cli_greeter` package to your Python path.

## Usage

The entry point for the application is the `cli_greeter` package. You can run it
as a module:

```bash
python -m cli_greeter [options]
```

### Running as a module

```bash
python -m cli_greeter
```

If you do not provide a name, the program will ask you to type one.

### Command‑line arguments

| Option | Short | Description |
|--------|-------|-------------|
| `--name` | `-n` | The name to greet. If omitted, the program prompts interactively. |
| `--help` | `-h` | Show the help message and exit. |

**Example with argument:**

```bash
python -m cli_greeter --name Alice
# Output: Hello, Alice! 👋
```

**Example with short flag:**

```bash
python -m cli_greeter -n Bob
# Output: Hello, Bob! 👋
```

### Interactive mode

If you run the program without the `--name` flag, you will be prompted:

```bash
python -m cli_greeter
Enter your name: Charlie
Hello, Charlie! 👋
```

## Project Structure

```
cli-greeter/
├─ cli_greeter/
│  ├─ __init__.py      # Marks the directory as a package
│  ├─ greeter.py       # Core greeting logic
│  ├─ cli.py           # Argument parsing and interactive prompt
│  └─ __main__.py      # Entry point that ties everything together
├─ README.md           # This documentation
├─ requirements.txt    # No external dependencies (empty)
└─ setup.cfg (optional) # Not required for this minimal example
```

- **`greeter.py`** – Contains `GreetingService` with a `greet(name: str) -> str` method.
- **`cli.py`** – Uses `argparse` to parse `--name` and falls back to `input()` when needed.
- **`__main__.py`** – Imports the CLI parser, obtains the name, calls the greeting service,
  and prints the result.

## Testing

Although the project is tiny, you can still run a quick sanity check:

```bash
python -m cli_greeter -n TestUser
# Expected output: Hello, TestUser! 👋
```

For automated testing, you could add a `tests/` directory with `unittest` or `pytest`
cases that import `cli_greeter.greeter.GreetingService` and verify its output.

## License

This project is released under the MIT License. See the `LICENSE` file for details.