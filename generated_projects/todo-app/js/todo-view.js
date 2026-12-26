class TodoView {
  /**
   * Handles DOM rendering and updates for the todo list.
   * Exposes methods for the controller to bind user interactions
   * and render the current todo state.
   *
   * @param {Object} [options] - DOM element selectors
   * @param {string} [options.input='#todo-input'] - Input element selector
   * @param {string} [options.addButton='#add-button'] - Add button selector
   * @param {string} [options.todoList='#todo-list'] - Todo list container selector
   */
  constructor({ input = '#todo-input', addButton = '#add-button', todoList = '#todo-list' } = {}) {
    this._input = document.querySelector(input);
    this._addButton = document.querySelector(addButton);
    this._todoList = document.querySelector(todoList);

    if (!this._input) {
      throw new Error(`TodoView: input element not found for selector "${input}"`);
    }
    if (!this._addButton) {
      throw new Error(`TodoView: add button not found for selector "${addButton}"`);
    }
    if (!this._todoList) {
      throw new Error(`TodoView: todo list not found for selector "${todoList}"`);
    }
  }

  /**
   * Bind a handler to the add todo action (button click and Enter key).
   * @param {Function} handler - Callback receiving the trimmed input text
   */
  bindAddTodo(handler) {
    if (typeof handler !== 'function') {
      throw new TypeError('TodoView.bindAddTodo: handler must be a function');
    }

    const onAdd = () => {
      const text = this._input.value.trim();
      if (text.length > 0) {
        handler(text);
        this.clearInput();
      }
    };

    this._addButton.addEventListener('click', onAdd);

    this._input.addEventListener('keypress', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        onAdd();
      }
    });
  }

  /**
   * Bind a handler to toggle todo completion using event delegation.
   * @param {Function} handler - Callback receiving the todo id
   */
  bindToggleTodo(handler) {
    if (typeof handler !== 'function') {
      throw new TypeError('TodoView.bindToggleTodo: handler must be a function');
    }

    this._todoList.addEventListener('change', (event) => {
      const checkbox = event.target.closest('.todo-checkbox');
      if (checkbox) {
        const id = checkbox.dataset.id;
        if (id !== undefined && id !== null) {
          handler(id);
        }
      }
    });
  }

  /**
   * Bind a handler to delete a todo using event delegation.
   * @param {Function} handler - Callback receiving the todo id
   */
  bindDeleteTodo(handler) {
    if (typeof handler !== 'function') {
      throw new TypeError('TodoView.bindDeleteTodo: handler must be a function');
    }

    this._todoList.addEventListener('click', (event) => {
      const button = event.target.closest('.todo-delete');
      if (button) {
        const id = button.dataset.id;
        if (id !== undefined && id !== null) {
          handler(id);
        }
      }
    });
  }

  /**
   * Render the full list of todos, replacing existing list content.
   * @param {Array<Object>} todos - Array of todo objects { id, text, completed }
   */
  render(todos) {
    if (!Array.isArray(todos)) {
      throw new TypeError('TodoView.render: todos must be an array');
    }

    this._todoList.innerHTML = '';

    const fragment = document.createDocumentFragment();

    for (const todo of todos) {
      if (!todo || typeof todo !== 'object') {
        continue;
      }

      const item = document.createElement('li');
      item.className = `todo-item${todo.completed ? ' todo-item--completed' : ''}`;
      item.dataset.id = todo.id;

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.className = 'todo-checkbox';
      checkbox.dataset.id = todo.id;
      checkbox.checked = !!todo.completed;
      checkbox.setAttribute(
        'aria-label',
        `Mark "${String(todo.text)}" as ${todo.completed ? 'incomplete' : 'complete'}`
      );

      const label = document.createElement('label');
      label.className = 'todo-label';
      label.textContent = String(todo.text ?? '');

      const deleteButton = document.createElement('button');
      deleteButton.type = 'button';
      deleteButton.className = 'todo-delete';
      deleteButton.dataset.id = todo.id;
      deleteButton.textContent = 'Delete';
      deleteButton.setAttribute('aria-label', `Delete "${String(todo.text)}"`);

      item.appendChild(checkbox);
      item.appendChild(label);
      item.appendChild(deleteButton);
      fragment.appendChild(item);
    }

    this._todoList.appendChild(fragment);
  }

  /**
   * Clear the input field and return focus to it.
   */
  clearInput() {
    this._input.value = '';
    this._input.focus();
  }

  /**
   * Get the current trimmed value of the input field.
   * @returns {string}
   */
  getInputValue() {
    return this._input.value.trim();
  }
}

export default TodoView;