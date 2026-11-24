# Todo App

A simple client‑side Todo List web application. Users can add, edit, mark as complete, and delete tasks. All data is stored in the browser's **localStorage**, so the list persists across page reloads without any server or database.

## Table of Contents

- [Features](#features)
- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [Setup & Run](#setup--run)
- [Usage Guide](#usage-guide)
- [Development Notes](#development-notes)
- [License](#license)

## Features

- Add new todo items
- Edit existing items inline
- Toggle completion status
- Delete items
- Persist data in `localStorage`
- Responsive design for desktop and mobile
- No backend or database required

## Tech Stack

| Layer      | Technology                     |
|------------|--------------------------------|
| Frontend   | HTML5, CSS3, JavaScript (ES6+) |
| Backend    | None (static site)             |
| Database   | None (localStorage)            |

## Project Structure

```
todo-app/
├── index.html      # Root HTML page, loads UI and scripts
├── style.css       # Styling for the application
├── app.js          # JavaScript handling CRUD operations & persistence
├── README.md       # This file
└── .gitignore      # Git ignore rules
```

## Setup & Run

1. **Clone the repository**

   ```bash
   git clone https://github.com/yourusername/todo-app.git
   cd todo-app
   ```

2. **(Optional) Verify files are present**

   Ensure `index.html`, `style.css`, `app.js`, `README.md`, and `.gitignore` exist.

3. **Start a local HTTP server**

   The app is a static site, so you only need a simple web server. Python's built‑in server works out of the box:

   ```bash
   python -m http.server 8000
   ```

   The server will serve files from the current directory at `http://localhost:8000`.

4. **Open the app in a browser**

   Navigate to `http://localhost:8000` in any modern browser (Chrome, Firefox, Edge, Safari).

## Usage Guide

1. **Add a Todo**
   - Type a task description into the input field at the top.
   - Press **Enter** or click the **Add** button.
   - The new task appears in the list.

2. **Edit a Todo**
   - Click the **✎** (edit) icon next to a task.
   - The text becomes editable; modify it.
   - Press **Enter** or click outside the input to save.

3. **Mark as Complete**
   - Click the checkbox next to a task.
   - Completed tasks are styled with a strikethrough.

4. **Delete a Todo**
   - Click the **🗑️** (trash) icon next to a task.
   - The task is removed instantly.

5. **Persistence**
   - All changes are saved to `localStorage` automatically.
   - Closing or refreshing the browser retains the current list.

## Development Notes

- **No build step** – the app runs directly from static files.
- **ES6 Modules** are not used to keep compatibility with the simple HTTP server.
- **Accessibility** – all interactive elements have appropriate `aria-label`s.
- **Responsive Design** – CSS uses flexbox and media queries to adapt to various screen sizes.
- **Error Handling** – JavaScript validates input (non‑empty strings) and catches `localStorage` errors (e.g., quota exceeded) with console warnings.

If you wish to extend the project (e.g., add a backend API), you can replace the `localStorage` layer with `fetch` calls to a server of your choice.

## License

This project is released under the MIT License. See the `LICENSE` file for details.