class TodoModel {
  #todos = [];
  #nextId = 1;

  /**
   * Returns a defensive copy of all todos.
   * @returns {Array<{id: number, text: string, completed: boolean, createdAt: number}>}
   */
  getAll() {
    return this.#todos.map((todo) => Object.assign({}, todo));
  }

  /**
   * Creates and stores a new todo item.
   * @param {string} text - The todo text.
   * @returns {{id: number, text: string, completed: boolean, createdAt: number}} The newly created todo.
   * @throws {TypeError} If text is not a string.
   * @throws {Error} If text is empty after trimming.
   */
  add(text) {
    if (typeof text !== 'string') {
      throw new TypeError('Todo text must be a string.');
    }

    const trimmed = text.trim();
    if (trimmed.length === 0) {
      throw new Error('Todo text cannot be empty.');
    }

    const todo = {
      id: this.#nextId,
      text: trimmed,
      completed: false,
      createdAt: Date.now(),
    };

    this.#nextId += 1;
    this.#todos.push(todo);

    return Object.assign({}, todo);
  }

  /**
   * Toggles the completed status of an existing todo.
   * @param {number} id - The id of the todo to toggle.
   * @returns {{id: number, text: string, completed: boolean, createdAt: number}|null} The updated todo, or null if not found.
   * @throws {TypeError} If id is not an integer.
   */
  toggle(id) {
    if (typeof id !== 'number' || !Number.isInteger(id)) {
      throw new TypeError('Todo id must be an integer.');
    }

    const todo = this.#todos.find((item) => item.id === id);
    if (!todo) {
      return null;
    }

    todo.completed = !todo.completed;
    return Object.assign({}, todo);
  }

  /**
   * Removes a todo by id.
   * @param {number} id - The id of the todo to delete.
   * @returns {boolean} True if a todo was removed, false otherwise.
   * @throws {TypeError} If id is not an integer.
   */
  delete(id) {
    if (typeof id !== 'number' || !Number.isInteger(id)) {
      throw new TypeError('Todo id must be an integer.');
    }

    const index = this.#todos.findIndex((item) => item.id === id);
    if (index === -1) {
      return false;
    }

    this.#todos.splice(index, 1);
    return true;
  }

  /**
   * Returns the total number of todos.
   * @returns {number}
   */
  getCount() {
    return this.#todos.length;
  }

  /**
   * Returns the number of incomplete todos.
   * @returns {number}
   */
  getActiveCount() {
    return this.#todos.reduce((count, item) => (item.completed ? count : count + 1), 0);
  }

  /**
   * Returns the number of completed todos.
   * @returns {number}
   */
  getCompletedCount() {
    return this.#todos.reduce((count, item) => (item.completed ? count + 1 : count), 0);
  }

  /**
   * Removes all completed todos from the list.
   * @returns {number} The number of todos removed.
   */
  clearCompleted() {
    const previousLength = this.#todos.length;
    this.#todos = this.#todos.filter((item) => !item.completed);
    return previousLength - this.#todos.length;
  }
}

export default TodoModel;