# basic-calculator

## Project Overview
A lightweight, web‑based calculator that performs the four basic arithmetic operations (addition, subtraction, multiplication, division). The UI is responsive, works on desktop and mobile browsers, and requires no backend or database—everything runs client‑side with HTML, CSS, and vanilla JavaScript.

## Features
- **Responsive UI** – display screen, digit buttons, operators, clear (C) and backspace (⌫) keys.
- **Arithmetic** – addition, subtraction, multiplication, division.
- **Keyboard support** – type numbers and operators directly from the keyboard.
- **Error handling** – graceful messages for division by zero and malformed expressions.
- **Zero external dependencies** – pure front‑end implementation.

## Prerequisites
- **Node.js** (v14 or newer) – only needed to run the development server.
- **npm** (comes with Node.js).

## Installation
```bash
# Clone the repository
git clone https://github.com/your-username/basic-calculator.git
cd basic-calculator

# Install the development server (http-server) defined in package.json
npm install
```

## Running the Application
```bash
npm start
```
The command launches a local static server (via `http-server`) and opens the calculator at `http://127.0.0.1:8080` (default port). The site works in any modern browser.

## Usage
- Click the on‑screen buttons or use your keyboard:
  - Numbers: `0–9`
  - Decimal point: `.`
  - Operators: `+`, `-`, `*`, `/`
  - Evaluate: `Enter` or `=` button
  - Clear: `C` button or `Escape` key
  - Backspace: `⌫` button or `Backspace` key
- The display shows the current expression and the result after evaluation.
- Errors (e.g., division by zero) appear in the display and can be cleared with `C`.

## Project Structure
```
basic-calculator/
├─ index.html   # UI markup and script/style imports
├─ style.css    # Responsive styling
├─ script.js    # Calculator logic, button handling, keyboard support
├─ package.json # npm scripts and dev dependency (http-server)
└─ README.md    # This documentation
```

## Development
- **Edit UI** – modify `index.html` or `style.css`.
- **Update logic** – edit `script.js`. The file is self‑contained; no external modules are imported.
- **Live reload** – after changes, restart `npm start` or use any static‑file watcher of your choice.

## License
This project is released under the MIT License. Feel free to fork, modify, and use it in your own projects.