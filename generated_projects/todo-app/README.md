# Todo App

A lightweight, single-page todo list application built entirely with HTML, CSS, and vanilla JavaScript. It runs entirely in the browser with no backend or database, storing tasks in memory and rendering them dynamically with minimal DOM manipulation.

## Features

- Add new todo items with a text input
- Mark todos as complete or incomplete
- Delete individual todo items
- View all todos in a simple list
- Persist todos in browser memory for the session

## Tech Stack

- HTML5
- CSS3
- Vanilla JavaScript (ES6+)

## Project Structure

todo-app/
├── index.html
├── css/
│   └── style.css
├── js/
│   ├── app.js
│   ├── todo-model.js
│   ├── todo-view.js
│   └── todo-controller.js
└── README.md

## Getting Started

### Prerequisites

- A modern web browser
- Python 3 (optional, for local development server)

### Running the Application

Option 1: Open directly in browser
Open index.html in your preferred web browser.

Option 2: Serve locally with Python
From the project root directory, run:

    python -m http.server 8000

Then open your browser and navigate to:

    http://localhost:8000

## Usage

1. Type a task into the input field at the top of the page.
2. Click the Add button or press Enter to create the todo item.
3. Click a todo item to toggle its completion status.
4. Click the delete action on a todo item to remove it from the list.

## Architecture

The application follows a Model-View-Controller (MVC) pattern:

- Model (js/todo-model.js): Manages in-memory todo state and CRUD operations.
- View (js/todo-view.js): Handles DOM rendering and updates.
- Controller (js/todo-controller.js): Wires user input events to model and view updates.
- Entry Point (js/app.js): Bootstraps the model, view, and controller.

## Browser Support

Works in all modern evergreen browsers that support ES6 modules.

## License

MIT License